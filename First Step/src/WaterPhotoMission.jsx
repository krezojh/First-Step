import { useEffect, useRef, useState } from 'react';

// Re-encode locally to reduce upload size and remove photo metadata.
async function preparePhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('JPG, PNG, WEBP 사진을 선택해 주세요.');
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('10MB 이하의 사진을 선택해 주세요.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export default function WaterPhotoMission({ onClose, onComplete }) {
  const dialogRef = useRef(null);
  const uploadRef = useRef(null);
  const cameraRef = useRef(null);
  const abortRef = useRef(null);
  const selectionRef = useRef(0);
  const mountedRef = useRef(false);
  const [photo, setPhoto] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [provider, setProvider] = useState('AI 서비스');
  const locked = status === 'preparing' || status === 'checking';

  useEffect(() => {
    mountedRef.current = true;
    dialogRef.current.showModal();
    const configController = new AbortController();
    fetch('/api/verification-config', { signal: configController.signal })
      .then(response => response.ok ? response.json() : null)
      .then(config => {
        if (mountedRef.current && ['OpenRouter', 'OpenAI'].includes(config?.provider)) setProvider(config.provider);
      }).catch(() => {});
    const dialog = dialogRef.current;
    return () => { mountedRef.current = false; selectionRef.current++; configController.abort(); abortRef.current?.abort(); dialog.close(); };
  }, []);

  const selectPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const selection = ++selectionRef.current;
    setPhoto(null); setMessage(''); setStatus('preparing');
    try {
      const image = await preparePhoto(file);
      if (selection !== selectionRef.current) return;
      setPhoto(image); setStatus('ready');
    } catch (error) {
      if (selection !== selectionRef.current) return;
      setMessage(error.message || '사진을 열기 어려워요. 다른 사진을 선택해 주세요.'); setStatus('error');
    }
  };

  const verify = async () => {
    if (!photo || locked || abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 55000);
    setStatus('checking'); setMessage('');
    try {
      const response = await fetch('/api/verify-water', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: photo }), signal: controller.signal,
      });
      const result = await response.json();
      if (!mountedRef.current) return;
      if (!response.ok) throw new Error(result.message || '잠시 후 다시 시도해 주세요.');
      if (!['accepted', 'retry', 'uncertain'].includes(result.verdict)) throw new Error('확인 결과를 받지 못했어요. 다시 시도해 주세요.');
      setStatus(result.verdict);
      setMessage(result.verdict === 'accepted' ? '물이 든 컵을 확인했어요. 꽃에게 줄 물이 모였어요.'
        : result.verdict === 'uncertain' ? '컵 안의 물이 잘 보이지 않아요. 물이 보이도록 다시 찍어볼까요?'
        : '물이 든 컵이 보이는 사진을 선택해 주세요. 천천히 다시 해도 괜찮아요.');
    } catch (error) {
      if (!mountedRef.current) return;
      setStatus('error');
      setMessage(error.name === 'AbortError' ? '확인이 오래 걸리고 있어요. 다시 시도해 주세요.' : error.message);
    } finally { clearTimeout(timeout); abortRef.current = null; }
  };

  return (
    <dialog ref={dialogRef} className="water-photo-dialog" aria-labelledby="water-photo-title" onCancel={onClose}>
      <header className="water-photo-header">
        <span>꽃에게 줄 물</span>
        <button type="button" aria-label="사진 인증 닫기" onClick={onClose}>×</button>
      </header>
      <h2 id="water-photo-title">물 마시기</h2>
      <p>물 한 잔을 마시고, 물이 든 컵을 찍어주세요.<br />컵 안의 물이 보이면 더 좋아요.</p>
      <div className="water-photo-preview">
        {photo ? <img src={photo} alt="선택한 물 마시기 미션 사진" /> : <span>물이 든 컵의 사진을 담아주세요</span>}
      </div>
      <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={selectPhoto} />
      <input ref={uploadRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={selectPhoto} />
      {status !== 'accepted' && <div className="water-photo-choices">
        <button type="button" disabled={locked} onClick={() => cameraRef.current.click()}>사진 촬영</button>
        <button type="button" disabled={locked} onClick={() => uploadRef.current.click()}>사진 업로드</button>
      </div>}
      <p className="water-photo-privacy">확인하기를 누르면 사진이 AI 판단을 위해 {provider}{provider === 'OpenRouter' ? '를 거쳐 OpenAI' : ''}로 전송돼요. 앱 서버에는 사진을 저장하지 않아요. 얼굴이나 개인정보는 담지 않아도 돼요.</p>
      <p className="water-photo-status" role="status" aria-live="polite">
        {status === 'preparing' ? '사진을 준비하고 있어요…' : status === 'checking' ? '컵에 담긴 물을 확인하고 있어요…' : message}
      </p>
      {status === 'accepted'
        ? <button type="button" className="water-photo-primary" onClick={onComplete}>물 모으기</button>
        : <button type="button" className="water-photo-primary" disabled={!photo || locked} onClick={verify}>{status === 'checking' ? '확인 중…' : 'AI로 사진 확인하기'}</button>}
      <button type="button" className="water-photo-later" onClick={onClose}>나중에 할게요</button>
    </dialog>
  );
}

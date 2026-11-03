import { useEffect, useRef, useState } from 'react';
import { COLOR_FLOWERS, COLOR_RULES } from '../shared/flowerColor.js';
import { analyzeFlowerPhoto } from './localFlowerPhoto.js';
import './first-flower.css';

const RETRY_MESSAGES = {
  'too-little-color': '색이 조금 흐리거나 어두워요. 밝은 곳에서 마음에 드는 색을 가운데 크게 담아볼까요?',
  'mixed-colors': '여러 색이 함께 보여요. 마음에 드는 한 가지 색을 가운데 크게 담아볼까요?',
};

export default function FirstFlowerAcquisition({ onAcquire, flowerGuide }) {
  const camera = useRef(null);
  const selection = useRef(0);
  const photoUrl = useRef(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const [photo, setPhoto] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const locked = status === 'checking' || status === 'saving';
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      selection.current++;
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    };
  }, []);

  const selectPhoto = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy.current) return; // Native cancellation keeps the previous result.
    const token = ++selection.current;
    busy.current = true;
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = null;
    setPhoto(null); setResult(null); setMessage(''); setStatus('checking');
    try {
      const analyzed = await analyzeFlowerPhoto(file);
      if (!mounted.current || token !== selection.current) { URL.revokeObjectURL(analyzed.url); return; }
      photoUrl.current = analyzed.url;
      setPhoto(analyzed.url);
      setResult(analyzed.result);
      setStatus(analyzed.result.verdict);
      if (analyzed.result.verdict === 'retry') setMessage(RETRY_MESSAGES[analyzed.result.reason]);
    } catch (error) {
      if (mounted.current && token === selection.current) {
        setStatus('retry');
        setMessage(error.message || '사진을 읽기 어려워요. 다시 담아주세요.');
      }
    } finally { busy.current = false; }
  };

  const acquire = async () => {
    if (busy.current || result?.verdict !== 'accepted') return;
    busy.current = true;
    setStatus('saving'); setMessage('');
    try { await onAcquire(result.color); }
    catch {
      if (mounted.current) {
        setStatus('accepted');
        setMessage('씨앗을 아직 저장하지 못했어요. 연결을 확인한 뒤 다시 눌러주세요. 사진은 다시 찍지 않아도 돼요.');
      }
    } finally { busy.current = false; }
  };

  const flower = COLOR_FLOWERS[result?.color];
  return <div className="fs-shell"><main className="fs-page fs-first-flower" aria-label="첫 꽃의 색 찾기">
    <header className="fs-brand"><span>First Step 🍃</span></header>
    <div className="fs-page-body">
      <h1>마음에 드는 색을<br />찾아볼까요?</h1>
      <p className="fs-subtitle">함께 키울 꽃을 살펴보고, 마음에 드는 꽃의 색을 주변에서 찾아 사진 가운데 크게 담아주세요.</p>
      {flowerGuide}
      <div className="fs-color-preview">
        {photo ? <div className="fs-color-photo" style={{ '--fs-color-region': `${COLOR_RULES.centerFraction * 100}%` }}><img src={photo} alt="색을 찾기 위해 촬영한 사진" /><span className="fs-color-roi" aria-hidden="true" /></div>
          : <div className="fs-color-placeholder"><span aria-hidden="true">⌗</span><p>마음에 드는 색을 가운데에</p></div>}
      </div>
      <p className="fs-color-guide">사진 가운데 네모 안의 색을 살펴봐요.</p>
      <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={selectPhoto} aria-label="색 찾기 사진" />
      <p className="fs-color-status" role="status" aria-live="polite">
        {status === 'checking' ? '사진의 색을 살펴보고 있어요…'
          : status === 'saving' ? '씨앗을 저장하고 있어요…'
          : message || (flower ? `${flower.label} 계열에서 ${flower.name} 씨앗을 찾았어요!` : '')}
      </p>
      {flower && <button type="button" className="fs-primary" disabled={locked} onClick={acquire}>{status === 'saving' ? '저장하는 중…' : `${flower.name} 씨앗 받고 키우기`}</button>}
      <button type="button" className={flower ? 'fs-text-button' : 'fs-primary'} disabled={locked} onClick={() => camera.current.click()}>{photo || status === 'retry' ? '다시 촬영하기' : '사진 촬영하기'}</button>
      <p className="fs-color-privacy">사진은 이 기기 안에서만 분석하고 보관하지 않아요. 계정에는 발견한 색과 씨앗 정보만 저장해요.</p>
    </div>
  </main></div>;
}

import { useEffect, useRef, useState } from 'react';
import { readMissionPhoto } from '../../shared/missionHistory.js';

// 기록에 남은 사진이나 소리. 녹음 미션(method 'record')은 소리로, 나머지는 사진으로 보여 준다
export const isSoundRecord = record => record.method === 'record';

export default function StoredPhoto({ userId, record, onOpen }) {
  const ref = useRef(null);
  const sound = isSoundRecord(record);
  // 저장이 끝나기 전에는 방금 담은 Blob이나 data URL을 그대로 쓴다
  const [url, setUrl] = useState(() => (typeof record.photo === 'string' ? record.photo : null));
  useEffect(() => {
    if (record.photo instanceof Blob) {
      const objectUrl = URL.createObjectURL(record.photo);
      setUrl(objectUrl);
      return () => URL.revokeObjectURL(objectUrl);
    }
    if (record.photo || !userId) return undefined;
    let cancelled = false;
    let objectUrl;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      readMissionPhoto(userId, record.id).then(blob => {
        if (!cancelled && blob) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
      }).catch(() => {});
    }, { rootMargin: '200px' });
    observer.observe(ref.current);
    return () => { cancelled = true; observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [userId, record.id, record.photo]);
  if (sound) {
    return <div ref={ref} className="fs-history-thumbnail fs-history-sound">
      {url ? <audio src={url} controls preload="none" aria-label={`${record.title} 소리`} /> : <span>소리 불러오는 중…</span>}
      <button type="button" className="fs-text-button" disabled={!url} onClick={() => onOpen({ ...record, photo: url })}>소리 지우기</button>
    </div>;
  }
  return <button ref={ref} type="button" className="fs-history-thumbnail" disabled={!url}
    aria-label={`${record.title} 인증 사진 크게 보기`} onClick={() => onOpen({ ...record, photo: url })}>
    {url ? <img src={url} alt={`${record.title} 인증 사진`} loading="lazy" /> : <span>사진 불러오는 중…</span>}
    <span>사진 크게 보기</span>
  </button>;
}

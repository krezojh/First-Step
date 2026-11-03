import { useEffect, useRef, useState } from 'react';
import { readMissionPhoto } from '../../shared/missionHistory.js';

export default function StoredPhoto({ userId, record, onOpen }) {
  const ref = useRef(null);
  const [url, setUrl] = useState(record.photo || null);
  useEffect(() => {
    if (record.photo || !userId) return;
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
  return <button ref={ref} type="button" className="fs-history-thumbnail" disabled={!url}
    aria-label={`${record.title} 인증 사진 크게 보기`} onClick={() => onOpen({ ...record, photo: url })}>
    {url ? <img src={url} alt={`${record.title} 인증 사진`} loading="lazy" /> : <span>사진 불러오는 중…</span>}
    <span>사진 크게 보기</span>
  </button>;
}

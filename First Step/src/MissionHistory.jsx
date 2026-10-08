import { useEffect, useRef, useState } from 'react';
import ResourceIcon from './ResourceIcon.jsx';
import { resourceThemeStyle } from '../shared/resourceThemes.js';

function MemoryPhoto({ record, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="fs-dialog fs-history-photo-dialog" aria-labelledby="memory-photo-title" onCancel={onClose}>
    <div className="fs-dialog-header"><h2 id="memory-photo-title">{record.title} 인증 사진</h2><button type="button" onClick={onClose} aria-label="인증 사진 닫기">×</button></div>
    <img src={record.photo} alt={`${record.title} 완료 시 인증한 사진`} />
    <time dateTime={record.completedAt}>{formatTime(record.completedAt)}</time>
  </dialog>;
}

const formatTime = value => new Date(value).toLocaleString('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit',
});

export default function MissionHistory({ records, loading, error, retrying, onRetry }) {
  const [selected, setSelected] = useState(null);
  return <section className="fs-history" aria-labelledby="mission-history-title">
    <h2 id="mission-history-title">완료한 미션</h2>
    <p className="fs-history-note">기록과 인증 사진은 이 기기에 보관돼요.</p>
    {error && <div className="fs-history-error" role="alert"><p>기록을 저장하거나 불러오지 못했어요. 새로고침하기 전에 다시 시도해 주세요.</p><button type="button" onClick={onRetry} disabled={retrying}>{retrying ? '저장 중…' : '다시 시도하기'}</button></div>}
    {loading && <p role="status">기록을 불러오고 있어요…</p>}
    {!loading && records.length === 0 && <p className="fs-history-empty">아직 완료한 미션이 없어요.<br />작은 미션을 마치면 이곳에 기억이 쌓여요.</p>}
    <ol className="fs-history-list">{records.map(record => <li key={record.id} className="fs-history-card" style={resourceThemeStyle(record.kind)}>
      <div className="fs-history-heading"><ResourceIcon kind={record.kind} /><div><h3>{record.title}</h3><time dateTime={record.completedAt}>{formatTime(record.completedAt)}</time></div></div>
      <span className="fs-history-method">{record.method === 'photo' ? 'AI 사진 인증 완료' : record.method === 'timer' ? '1분 명상 완료' : '미션 완료'}</span>
      {record.photo && <button type="button" className="fs-history-thumbnail" aria-label={`${record.title} 인증 사진 크게 보기`} onClick={() => setSelected(record)}><img src={record.photo} alt={`${record.title} 인증 사진`} loading="lazy" /><span>사진 크게 보기</span></button>}
    </li>)}</ol>
    {selected && <MemoryPhoto record={selected} onClose={() => setSelected(null)} />}
  </section>;
}

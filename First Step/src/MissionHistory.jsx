import { useState } from 'react';
import Dialog from './components/Dialog.jsx';
import StoredPhoto, { isSoundRecord } from './components/StoredPhoto.jsx';
import { deleteMissionPhoto } from '../shared/missionHistory.js';
import ResourceIcon from './ResourceIcon.jsx';
import { resourceThemeStyle } from '../shared/resourceThemes.js';

function MemoryPhoto({ record, onClose, onDelete }) {
  const sound = isSoundRecord(record);
  return <Dialog title={record.title + (sound ? ' 소리' : ' 인증 사진')} onClose={onClose} className="fs-history-photo-dialog">
    {sound ? <audio src={record.photo} controls /> : <img src={record.photo} alt={record.title + ' 완료 시 인증한 사진'} />}
    <time dateTime={record.completedAt}>{formatDetailTime(record.completedAt)}</time>
    <button type="button" className="fs-text-button" onClick={onDelete}>{sound ? '이 기기의 소리 삭제' : '이 기기의 사진 삭제'}</button>
  </Dialog>;
}

const formatTime = value => new Date(value).toLocaleTimeString('ko-KR', {
  hour: 'numeric', minute: '2-digit',
});

const formatDetailTime = value => new Date(value).toLocaleString('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

const dayKey = value => {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

const dayNumber = value => {
  const date = new Date(value);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
};

const dayLabel = (value, now) => {
  const difference = dayNumber(now) - dayNumber(value);
  if (difference === 0) return '오늘';
  if (difference === 1) return '어제';
  const date = new Date(value);
  return date.toLocaleDateString('ko-KR', {
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    month: 'long', day: 'numeric',
  });
};

export default function MissionHistory({ userId, records, loading, error, retrying, onRetry, now = new Date() }) {
  const [selected, setSelected] = useState(null);
  const [deleted, setDeleted] = useState(new Set());
  const [limit, setLimit] = useState(40);
  const [photoError, setPhotoError] = useState('');
  const groups = records.slice(0, limit).reduce((result, record) => {
    const key = dayKey(record.completedAt);
    const current = result[result.length - 1];
    if (current?.key === key) current.records.push(record);
    else result.push({ key, label: dayLabel(record.completedAt, now), records: [record] });
    return result;
  }, []);
  return <section className="fs-history" aria-labelledby="mission-history-title">
    <h2 id="mission-history-title">완료한 미션</h2>
    <p className="fs-history-note">사진과 소리는 이 기기에만 저장돼요.</p>
    {error && <div className="fs-history-error" role="alert"><p>기록을 저장하거나 불러오지 못했어요. 다시 시도해 주세요.</p><button type="button" onClick={onRetry} disabled={retrying}>{retrying ? '저장 중…' : '다시 시도하기'}</button></div>}
    {loading && <p role="status">기록을 불러오고 있어요…</p>}
    {!loading && records.length === 0 && <p className="fs-history-empty">아직 완료한 미션이 없어요.<br />미션을 마치면 여기에 쌓여요.</p>}
    <div className="fs-history-days">{groups.map(group => <section className="fs-history-day" key={group.key} aria-labelledby={`history-day-${group.key}`}>
      <h3 id={`history-day-${group.key}`}>{group.label}</h3>
      <ol className="fs-history-list">{group.records.map(record => <li key={record.id} className="fs-history-card" style={resourceThemeStyle(record.kind)}>
        <div className="fs-history-heading"><ResourceIcon kind={record.kind} /><div><h4>{record.title}</h4><time dateTime={record.completedAt}>{formatTime(record.completedAt)}</time></div></div>
        {(record.photo || record.hasPhoto) && !deleted.has(record.id) && <StoredPhoto userId={userId} record={record} onOpen={setSelected} />}
      </li>)}</ol>
    </section>)}</div>
    {records.length > limit && <button type="button" className="fs-text-button" onClick={() => setLimit(value => value + 40)}>기록 더 보기</button>}
    {photoError && <p role="alert">{photoError}</p>}
    {selected && <MemoryPhoto record={selected} onClose={() => setSelected(null)} onDelete={async () => {
      try { await deleteMissionPhoto(userId, selected.id); window.dispatchEvent(new CustomEvent('first-step:photos-deleted', { detail: { userId, id: selected.id } })); setDeleted(current => new Set([...current, selected.id])); setSelected(null); }
      catch { setPhotoError('지우지 못했어요. 다시 시도해 주세요.'); }
    }} />}
  </section>;
}

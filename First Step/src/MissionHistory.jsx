import { useEffect, useState } from 'react';
import Dialog from './components/Dialog.jsx';
import StoredPhoto, { isSoundRecord } from './components/StoredPhoto.jsx';
import { deleteMissionPhoto } from '../shared/missionHistory.js';
import { deviceStorage, readContent, writeContent } from '../shared/localMissionContent.js';
import { FLOWERS } from '../shared/gardenRules.js';
import { assetUrl } from '../shared/imageAssets.js';
import ResourceIcon from './ResourceIcon.jsx';
import { resourceThemeStyle } from '../shared/resourceThemes.js';

const BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
const BLOOM_STAGE = 5;
// 정원에서 일어난 일. 단계가 새 모습으로 올라온 순간이다(App이 이 기기에 적는다)
const EVENT_TEXT = { 1: '새싹이 올라왔어요', 2: '줄기가 올라왔어요', 3: '봉오리가 올라왔어요', 4: '꽃잎이 올라왔어요', 5: '꽃이 피었어요' };
// 안내 문구는 처음 몇 번만 보인다
const NOTE_VIEWS = 3;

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

const formatDay = value => new Date(value).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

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

// 메모 미션에 쓴 글은 기기에 따로 적힌다. 같은 미션을 마친 시각에 가장 가까운 글을 그 기록의 글로 본다
const NOTE_WINDOW = 10 * 60000;
function noteFor(record, notes) {
  const at = Date.parse(record.completedAt);
  let best = null;
  for (const note of notes) {
    if (note?.id !== record.missionId || typeof note.text !== 'string') continue;
    const gap = Math.abs(note.at - at);
    if (gap <= NOTE_WINDOW && (!best || gap < best.gap)) best = { gap, text: note.text };
  }
  return best?.text ?? null;
}

const readList = (userId, type) => {
  const value = readContent(deviceStorage(), userId, type, []);
  return Array.isArray(value) ? value : [];
};

// 기록과 정원의 일을 날짜별로 묶는다
function groupByDay(items, now) {
  return items.reduce((result, item) => {
    const key = dayKey(item.at);
    const current = result[result.length - 1];
    if (current?.key === key) current.items.push(item);
    else result.push({ key, label: dayLabel(item.at, now), items: [item] });
    return result;
  }, []);
}

export default function MissionHistory({ userId, records, loading, error, retrying, onRetry, now = new Date() }) {
  const [selected, setSelected] = useState(null);
  const [deleted, setDeleted] = useState(new Set());
  const [limit, setLimit] = useState(40);
  const [photoError, setPhotoError] = useState('');
  const [notes] = useState(() => readList(userId, 'notes'));
  const [events, setEvents] = useState(() => readList(userId, 'garden-events'));
  // 옆에서 누가 볼 때를 위해 사진을 흐리게 가린다. 고른 상태는 이 기기에 남는다
  const [veiled, setVeiled] = useState(() => Boolean(readContent(deviceStorage(), userId, 'historyVeil', false)));
  const [showNote] = useState(() => Number(readContent(deviceStorage(), userId, 'historyNoteViews', 0)) < NOTE_VIEWS);

  useEffect(() => {
    try { writeContent(deviceStorage(), userId, 'historyNoteViews', Number(readContent(deviceStorage(), userId, 'historyNoteViews', 0)) + 1); }
    catch { /* 못 세면 계속 보인다 */ }
  }, [userId]);
  useEffect(() => {
    const refresh = () => setEvents(readList(userId, 'garden-events'));
    window.addEventListener('first-step:garden-event', refresh);
    return () => window.removeEventListener('first-step:garden-event', refresh);
  }, [userId]);
  const toggleVeil = () => {
    const next = !veiled;
    setVeiled(next);
    try { writeContent(deviceStorage(), userId, 'historyVeil', next); } catch { /* 이번에만 적용 */ }
  };

  const shown = records.slice(0, limit);
  const oldestShown = shown.length ? Date.parse(shown[shown.length - 1].completedAt) : Infinity;
  const items = [
    ...shown.map(record => ({ type: 'record', at: record.completedAt, record })),
    // 보이는 기록 범위 안의 일만 끼운다. 더 오래된 일은 '기록 더 보기'로 함께 나온다
    ...events.filter(event => Number.isFinite(event?.at) && EVENT_TEXT[event.stage] && (records.length <= limit || event.at >= oldestShown))
      .map(event => ({ type: 'event', at: new Date(event.at).toISOString(), event })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  // 꽃이 핀 순간마다 그때까지의 기록을 한 송이로 묶어 접는다. 가장 최근 것부터
  const blooms = events.filter(event => event?.stage === BLOOM_STAGE && Number.isFinite(event.at)).sort((a, b) => b.at - a.at);
  const chapters = [];
  let rest = items;
  let upper = Infinity;
  const current = [];
  for (const item of rest) if (Date.parse(item.at) > (blooms[0]?.at ?? -Infinity)) current.push(item);
  rest = rest.filter(item => !current.includes(item));
  blooms.forEach((bloom, index) => {
    const lower = blooms[index + 1]?.at ?? -Infinity;
    upper = bloom.at;
    const inside = rest.filter(item => { const t = Date.parse(item.at); return t <= upper && t > lower; });
    if (inside.length) chapters.push({ bloom, items: inside });
  });

  const renderItem = item => {
    if (item.type === 'event') {
      const flower = FLOWERS[item.event.flower] ?? FLOWERS.crocus;
      return <li key={`event-${item.event.at}`} className="fs-history-event">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 13c-8 3-11-6-6-7 1-7 8-7 9-1 7-2 9 6 3 8-2 1-4 1-6 0Z" /><path d="M12 10v12" /></svg><p>{flower.name} · {EVENT_TEXT[item.event.stage]}</p><time dateTime={item.at}>{formatTime(item.at)}</time>
      </li>;
    }
    const { record } = item;
    const text = noteFor(record, notes);
    return <li key={record.id} className="fs-history-card" style={resourceThemeStyle(record.kind)}>
      <div className="fs-history-heading"><ResourceIcon kind={record.kind} /><div><h4>{record.title}</h4><time dateTime={record.completedAt}>{formatTime(record.completedAt)}</time></div></div>
      {text && <p className="fs-history-text">{text}</p>}
      {(record.photo || record.hasPhoto) && !deleted.has(record.id) && <StoredPhoto userId={userId} record={record} onOpen={setSelected} />}
    </li>;
  };
  const renderDays = list => <div className="fs-history-days">{groupByDay(list, now).map(group => <section className="fs-history-day" key={group.key} aria-labelledby={`history-day-${group.key}`}>
    <h3 id={`history-day-${group.key}`}>{group.label}</h3>
    <ol className="fs-history-list">{group.items.map(renderItem)}</ol>
  </section>)}</div>;

  return <section className={`fs-history${veiled ? ' is-veiled' : ''}`} aria-labelledby="mission-history-title">
    <div className="fs-history-top">
      <h2 id="mission-history-title">완료한 미션</h2>
      {records.length > 0 && <button type="button" className="fs-text-button" aria-pressed={veiled} onClick={toggleVeil}>{veiled ? '사진 보이기' : '사진 가리기'}</button>}
    </div>
    {showNote && <p className="fs-history-note">사진과 소리는 이 기기에만 저장돼요.</p>}
    {error && <div className="fs-history-error" role="alert"><p>기록을 저장하거나 불러오지 못했어요. 다시 시도해 주세요.</p><button type="button" onClick={onRetry} disabled={retrying}>{retrying ? '저장 중…' : '다시 시도하기'}</button></div>}
    {loading && <p role="status">기록을 불러오고 있어요…</p>}
    {!loading && records.length === 0 && <p className="fs-history-empty">아직 완료한 미션이 없어요.<br />미션을 마치면 여기에 쌓여요.</p>}
    {current.length > 0 && renderDays(current)}
    {chapters.map(({ bloom, items: list }) => {
      const flower = FLOWERS[bloom.flower] ?? FLOWERS.crocus;
      const first = list[list.length - 1].at;
      const count = list.filter(item => item.type === 'record').length;
      return <details key={`bloom-${bloom.at}`} className="fs-history-chapter">
        <summary>
          <img src={assetUrl(`${flower.art}13`, BASE_URL)} alt="" />
          <span><strong>{flower.name} 한 송이</strong><small>{formatDay(first)} – {formatDay(bloom.at)} · 미션 {count}개</small></span>
        </summary>
        {renderDays(list)}
      </details>;
    })}
    {records.length > limit && <button type="button" className="fs-text-button" onClick={() => setLimit(value => value + 40)}>기록 더 보기</button>}
    {photoError && <p role="alert">{photoError}</p>}
    {selected && <MemoryPhoto record={selected} onClose={() => setSelected(null)} onDelete={async () => {
      try { await deleteMissionPhoto(userId, selected.id); window.dispatchEvent(new CustomEvent('first-step:photos-deleted', { detail: { userId, id: selected.id } })); setDeleted(current => new Set([...current, selected.id])); setSelected(null); }
      catch { setPhotoError('지우지 못했어요. 다시 시도해 주세요.'); }
    }} />}
  </section>;
}

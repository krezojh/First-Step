import { Activity, useEffect, useRef, useState } from 'react';
import App from './App.jsx';
import './tabs.css';
import useMissionHistory from './useMissionHistory.js';
import MissionHistory from './MissionHistory.jsx';

const TABS = [ ['flower', '꽃'], ['missions', '미션'], ['journal', '기록'], ['me', '나'] ];
const STAGES = ['씨앗', '새싹', '성장', '꽃봉오리', '개화'];
const MISSIONS = [
  { id: 'color', art: 'palette', title: '내 꽃의 색을 찾아보세요', description: '당신의 꽃은 어떤 색으로 피어날까요?', reward: '나만의 꽃 색상', instruction: '주변에서 마음에 드는 색 하나를 찾아보세요. 옷, 책, 컵처럼 가까이 있는 물건도 좋아요.' },
  { id: 'sun', art: 'sun', title: '햇빛이 드는 곳을 찾아보세요', description: '내가 있는 곳에서 천천히 둘러봐요.', reward: '햇빛 +1', instruction: '창가나 바닥에 내려앉은 햇빛을 찾아보세요. 밖에 나가지 않아도 괜찮아요.' },
];

function readSaved(key, fallback) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); }
  catch { return fallback; }
}

function useSaved(key, fallback, valid) {
  const [value, setValue] = useState(() => { const saved = readSaved(key, fallback); return valid(saved) ? saved : fallback; });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable. */ } }, [key, value]);
  return [value, setValue];
}

export function Icon({ name, ...props }) {
  const paths = {
    flower: <><path d="M12 13c-8 3-11-6-6-7 1-7 8-7 9-1 7-2 9 6 3 8-2 1-4 1-6 0Z"/><path d="M12 10v12m0-4c-5 1-7-1-7-3m7 3c5 1 7-1 7-3"/></>,
    missions: <><rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 4h6m-6 4h3"/></>,
    journal: <><path d="M12 5C9 2 5 2 2 4v17c3-2 7-2 10 0 3-2 7-2 10 0V4c-3-2-7-2-10 1Zm0 0v16"/></>,
    me: <><circle cx="12" cy="6" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/></>,
    leaf: <><path d="M3 21 18 5M7 17C-1 7 9 2 22 2c0 13-5 21-15 15Z"/><path d="m8 9 1 6 6 1"/></>,
    bell: <><path d="M5 9a7 7 0 0 1 14 0c0 8 3 8 3 10H2c0-2 3-2 3-10Zm4 10a3 3 0 0 0 6 0M12 1v1"/></>,
    accessibility: <><circle cx="12" cy="3" r="2"/><path d="m3 7 9 1 9-1v3l-6 1 3 11h-3l-3-7-3 7H6l3-11-6-1Z"/></>,
    settings: <><path d="m9 2-1 3-3 1-2 3 2 3-1 4 3 2 3-1 3 3 3-2v-3l4-2v-4l-3-1-1-4-4 1Z"/><circle cx="11" cy="11" r="3"/></>,
    info: <><circle cx="12" cy="12" r="10"/><path d="M12 11v7m0-12v1"/></>,
    chevron: <path d="m9 4 8 8-8 8"/>,
    close: <path d="m6 6 12 12M6 18 18 6"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.leaf}</svg>;
}

function Art({ kind, className = '' }) {
  return <span aria-hidden="true" className={`fs-art fs-art-${kind} ${className}`} />;
}

function Brand({ onSettings }) {
  return <header className="fs-brand"><span>First Step <Icon name="leaf" /></span>{onSettings && <button type="button" className="fs-icon-button" aria-label="환경 설정" onClick={onSettings}><Icon name="settings" /></button>}</header>;
}

function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="fs-dialog" aria-labelledby="fs-dialog-title" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="fs-dialog-header"><h2 id="fs-dialog-title">{title}</h2><button type="button" className="fs-icon-button" onClick={onClose} aria-label="닫기"><Icon name="close" /></button></div>
    {children}
  </dialog>;
}

function MissionDetail({ mission, onClose }) {
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  return <Dialog title={mission.title} onClose={onClose}>
    <Art kind={mission.art} className="fs-detail-art" />
    <p>{mission.instruction}</p>
    <p className="fs-detail-reward">보상 · {mission.reward}</p>
    <label className="fs-photo-picker">사진 선택하기<input type="file" accept="image/*" onChange={e => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) { setError('10MB 이하의 이미지 파일을 선택해주세요.'); return; }
      setError(''); setPhoto(URL.createObjectURL(file));
    }} /></label>
    {error && <p role="alert">{error}</p>}
    {photo && <img className="fs-photo-preview" src={photo} alt="선택한 미션 사진 미리보기" />}
    <p className="fs-detail-note">사진 인증과 보상 지급 기능은 준비 중이에요. 선택한 사진은 이 화면에서만 미리 볼 수 있어요.</p>
    <button type="button" className="fs-primary" onClick={onClose}>돌아가기</button>
  </Dialog>;
}

function Missions() {
  const [filter, setFilter] = useState('available');
  const [mission, setMission] = useState(null);
  return <>
    <Brand />
    <div className="fs-page-body">
      <h1>오늘의 작은 미션</h1><p className="fs-subtitle">지금 할 수 있는 만큼, 하나씩 만나보세요.</p>
      <div className="fs-segmented" role="group" aria-label="미션 상태">
        <button type="button" aria-pressed={filter === 'available'} onClick={() => setFilter('available')}>할 수 있어요</button>
        <button type="button" aria-pressed={filter === 'completed'} onClick={() => setFilter('completed')}>완료한 미션</button>
      </div>
      {filter === 'available' ? <div className="fs-mission-list">{MISSIONS.map((item, i) => <article className="fs-mission-card" key={item.id}>
        <div className="fs-mission-overview"><Art kind={item.art} /><div>{i === 0 && <span className="fs-badge">첫 번째 미션</span>}<h2>{item.title}</h2><p>{item.description}</p><div className="fs-reward"><span>보상</span> {item.reward}</div></div></div>
        <button type="button" className="fs-primary" aria-label={`${item.title} 시작하기`} onClick={() => setMission(item)}>시작하기</button>
      </article>)}</div> : <div className="fs-empty" role="status"><Art kind="sprout" /><h2>아직 완료한 미션이 없어요</h2><p>준비가 되었을 때, 작은 발견부터 시작해요.</p><button type="button" className="fs-text-button" onClick={() => setFilter('available')}>할 수 있는 미션 보기</button></div>}
      <p className="fs-handwritten fs-mission-note"><Art kind="tiny-sprout" />꽃이 자라면 더 많은 미션을 만나요.</p>
    </div>
    {mission && <MissionDetail mission={mission} onClose={() => setMission(null)} />}
  </>;
}

function Journal({ startedAt, days, stage, history }) {
  const date = new Date(startedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  return <><Brand /><div className="fs-page-body">
    <h1>함께 쌓은 기억</h1><p className="fs-subtitle">작은 발견도, 쉬어간 날도 우리의 이야기.</p>
    <div className="fs-stats"><div><span>함께한 날</span><strong>{days}<small>일</small></strong></div><div><span>완료한 미션</span><strong>{history.records.length}<small>개</small></strong></div></div>
    <MissionHistory records={history.records} loading={history.loading} error={history.error} retrying={history.retrying} onRetry={history.retry} />
    <section className="fs-growth" aria-labelledby="growth-title"><h2 id="growth-title">우리의 성장 이야기</h2><ol>{STAGES.map((label, i) => <li key={label} className={i === stage ? 'is-current' : ''} aria-current={i === stage ? 'step' : undefined}><Art kind={`stage-${i}`} /><span>{label}</span>{i === stage && <span className="fs-sr-only">현재 단계</span>}</li>)}</ol></section>
    <article className="fs-memory-card"><Art kind="seed-memory" /><div><time dateTime={startedAt}>{date}</time><h2>새싹과 처음 만난 날</h2><p>우리의 이야기가 시작됐어요.</p></div></article>
    <p className="fs-handwritten fs-journal-note">다음 페이지에는<br />어떤 발견이 담길까요? <Icon name="leaf" /></p>
  </div></>;
}

function Profile({ days, stage, largeText, setLargeText, onGarden, panel, setPanel, useRealTime, setUseRealTime, currentHour, setCurrentHour }) {
  const items = [['flower', 'leaf', '내 꽃 정보'], ['notifications', 'bell', '알림 설정'], ['accessibility', 'accessibility', '접근성 설정'], ['environment', 'settings', '환경 설정'], ['about', 'info', '앱 정보']];
  const title = items.find(([id]) => id === panel)?.[2];
  const openGarden = () => { setPanel(null); onGarden(); };
  return <><Brand onSettings={() => setPanel('environment')} /><div className="fs-page-body">
    <h1>나의 작은 정원</h1><p className="fs-subtitle">내가 편한 방식으로 함께해요.</p>
    <section className="fs-profile-card" aria-label="내 프로필"><Art kind="avatar" /><div><h2>작은 정원사</h2><p>함께한 지 {days}일</p><p>나의 꽃 · {STAGES[stage]}</p></div></section>
    <div className="fs-settings-list">{items.map(([id, icon, label]) => <button type="button" key={id} onClick={() => setPanel(id)}><Icon name={icon} /><span>{label}</span><Icon name="chevron" /></button>)}</div>
    <footer className="fs-profile-footer"><p className="fs-handwritten">쉬어가도, 꽃은 여기 있을게요. <Icon name="leaf" /></p><p className="fs-version">First Step · 0.1</p></footer>
  </div>
  {panel && <Dialog title={title} onClose={() => setPanel(null)}>
    {panel === 'flower' && <><Art kind={`stage-${stage}`} className="fs-detail-art" /><p>지금 나의 꽃은 <strong>{STAGES[stage]}</strong> 단계예요.</p><p>물, 공기, 흙, 햇빛과 함께 천천히 자라나요.</p><button type="button" className="fs-primary" onClick={openGarden}>내 꽃 만나러 가기</button></>}
    {panel === 'notifications' && <><p>알림 기능을 준비하고 있어요.</p><p className="fs-detail-note">지금은 앱에서 알림을 보내지 않아요. 내가 편한 시간에 찾아와 주세요.</p></>}
    {panel === 'accessibility' && <><label className="fs-setting-toggle"><span>큰 글씨로 보기</span><input type="checkbox" checked={largeText} onChange={e => setLargeText(e.target.checked)} /></label><p className="fs-detail-note">미션, 기록, 나 화면의 글씨 크기를 키워요.</p></>}
    {panel === 'environment' && <>
      <label className="fs-setting-toggle"><span>실제 시간에 맞추기</span><input type="checkbox" checked={useRealTime} onChange={e => setUseRealTime(e.target.checked)} /></label>
      <p className="fs-detail-note">{useRealTime ? '지금 시간에 맞춰 정원의 빛과 하늘이 변해요.' : '원하는 시간의 정원을 만나보세요.'}</p>
      {!useRealTime && <label className="fs-time-slider">정원의 시간 · {Math.floor(currentHour)}시 {Math.floor((currentHour % 1) * 60)}분
        <input type="range" aria-label="정원의 시간" aria-valuetext={`${Math.floor(currentHour)}시 ${Math.floor((currentHour % 1) * 60)}분`} min="0" max="23.99" step="0.05" value={currentHour} onChange={e => setCurrentHour(Number(e.target.value))} />
      </label>}
    </>}
    {panel === 'about' && <><p><strong>First Step · 0.1</strong></p><p>작은 한 걸음에서 당신의 꽃이 자라기 시작해요.</p><p className="fs-detail-note">현재는 프로토타입이에요. 꽃 화면의 미션 완료 기록과 인증 사진, 함께한 날짜와 글씨 크기 설정은 이 기기에 저장돼요.</p></>}
  </Dialog>}</>;
}

export default function TabApp() {
  const [tab, setTab] = useState('flower');
  const history = useMissionHistory();
  const [profilePanel, setProfilePanel] = useState(null);
  const [useRealTime, setUseRealTime] = useState(true);
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours() + new Date().getMinutes() / 60);
  const navigate = nextTab => { setProfilePanel(null); setTab(nextTab); };
  const openEnvironment = () => { setProfilePanel('environment'); setTab('me'); };
  useEffect(() => {
    if (!useRealTime) return;
    const updateTime = () => {
      const now = new Date();
      setCurrentHour(now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [useRealTime]);
  const [gardenStage, setGardenStage] = useState(0);
  const [startedAt] = useSaved('first-step:started-at', new Date().toISOString(), value => typeof value === 'string' && Number.isFinite(Date.parse(value)));
  const [largeText, setLargeText] = useSaved('first-step:large-text', false, value => typeof value === 'boolean');
  const pageRef = useRef(null);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setToday(new Date()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (pageRef.current) pageRef.current.scrollTop = 0; }, [tab]);
  const firstDay = new Date(startedAt);
  const calendarDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.max(1, Math.floor((calendarDay(today) - calendarDay(firstDay)) / 86400000) + 1);
  const stage = gardenStage;
  return <div className={`fs-shell${largeText ? ' fs-large-text' : ''}`}>
    <div className="fs-content" ref={pageRef}>
      <Activity mode={tab === 'flower' ? 'visible' : 'hidden'}><div className="fs-garden"><App onMissionComplete={history.addRecord} onStageChange={setGardenStage} currentHour={currentHour} onOpenSettings={openEnvironment} /></div></Activity>
      {tab !== 'flower' && <main className={`fs-page fs-page-${tab}`} aria-label={TABS.find(([id]) => id === tab)[1]}>
        {tab === 'missions' && <Missions />}
        {tab === 'journal' && <Journal startedAt={startedAt} days={days} stage={stage} history={history} />}
        {tab === 'me' && <Profile days={days} stage={stage} largeText={largeText} setLargeText={setLargeText} onGarden={() => navigate('flower')} panel={profilePanel} setPanel={setProfilePanel} useRealTime={useRealTime} setUseRealTime={setUseRealTime} currentHour={currentHour} setCurrentHour={setCurrentHour} />}
      </main>}
    </div>
    <nav className="fs-bottom-nav" aria-label="하단 메뉴">{TABS.map(([id, label]) => <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon name={id} /><span>{label}</span></button>)}</nav>
  </div>;
}

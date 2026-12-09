import LoadingScreen from './LoadingScreen.jsx';
import ReminderSettings from './components/ReminderSettings.jsx';
import EncouragementStickers from './EncouragementStickers.jsx';
import { Activity, useEffect, useRef, useState } from 'react';
import App from './App.jsx';
import { clearDevicePhotos } from '../shared/missionHistory.js';
import { contentKey } from '../shared/localMissionContent.js';
import { CONSENT_DOCUMENTS } from '../shared/consents.js';
import Dialog from './components/Dialog.jsx';
import BrandMark from './components/BrandMark.jsx';
import './tabs.css';
import useMissionHistory from './useMissionHistory.js';
import MissionHistory from './MissionHistory.jsx';
import { STAGES, FLOWERS } from '../shared/gardenRules.js';
import FirstFlowerAcquisition from './FirstFlowerAcquisition.jsx';
import useUserFlower from './useUserFlower.js';
import useGarden from './useGarden.js';
import useSoundscape from './useSoundscape.js';
import { COLOR_FLOWERS } from '../shared/flowerColor.js';

const TABS = [ ['flower', '꽃'], ['missions', '미션'], ['journal', '기록'], ['me', '나'] ];
// 꽃 그림은 직접 그린 SVG. App.jsx의 FLOWERS와 id를 맞춘다
const FLOWER_ART = {
  crocus: (
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <path d="M36 68V32" stroke="#7aa05c" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M33 64c-9-4-13-12-13-23 9 3 14 11 13 23z" fill="#9cc47a" />
      <path d="M39 62c8-4 12-12 11-22-8 3-12 11-11 22z" fill="#b6d697" />
      <path d="M26 30c0-9 4-17 10-21 6 4 10 12 10 21 0 7-4 12-10 12s-10-5-10-12z" fill="#9b7ad1" />
      <path d="M26 30c-4-6-8-4-9 2-1 7 4 13 10 14 0-5 0-11-1-16z" fill="#8768c4" />
      <path d="M46 30c4-6 8-4 9 2 1 7-4 13-10 14 0-5 0-11 1-16z" fill="#b093e0" />
      <path d="M36 13c2 6 3 13 3 21" stroke="#efe6ff" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  ),
  daisy: (
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <path d="M36 68V40" stroke="#7aa05c" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M33 62c-8-3-12-10-12-18 8 2 13 9 12 18z" fill="#9cc47a" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <ellipse key={angle} cx="36" cy="17" rx="5.5" ry="13" fill="#fdfbf5"
          stroke="#e3dcc7" strokeWidth="1.3" transform={`rotate(${angle} 36 32)`} />
      ))}
      <circle cx="36" cy="32" r="8" fill="#f0bf49" />
      <circle cx="36" cy="32" r="4" fill="#e0a92f" />
    </svg>
  ),
  anemone: (
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <path d="M36 68V42" stroke="#7aa05c" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M39 62c8-3 12-10 11-18-8 2-12 9-11 18z" fill="#9cc47a" />
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <ellipse key={angle} cx="36" cy="18" rx="8.5" ry="13.5" fill="#d9536a"
          stroke="#bb4157" strokeWidth="1.3" transform={`rotate(${angle} 36 32)`} />
      ))}
      <circle cx="36" cy="32" r="7.5" fill="#2f2b3c" />
      <circle cx="36" cy="32" r="3.2" fill="#6d6684" />
    </svg>
  ),
};
const FLOWER_CHOICES = [
  { id: 'crocus', name: '크로커스' },
  { id: 'daisy', name: '데이지' },
  { id: 'anemone', name: '아네모네' },
];
// 받침이 있으면 앞의 조사를, 없으면 뒤의 조사를 붙인다 (크로커스는 · 나의 꽃은)
const withJosa = (word, withBatchim, withoutBatchim) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 ? withBatchim : withoutBatchim);
};
// 꽃마다 가장 많이 필요한 것. 다른 꽃을 고를 때 카드에 보여 준다
const LIKES = { water: '물', sun: '햇빛', air: '공기', soil: '흙' };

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
    signout: <><path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5"/><path d="m15 16 4-4-4-4m4 4H8"/></>,
    chevron: <path d="m9 4 8 8-8 8"/>,
    close: <path d="m6 6 12 12M6 18 18 6"/>,
    phone: <path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2Z"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.leaf}</svg>;
}

function Art({ kind, className = '' }) {
  return <span aria-hidden="true" className={`fs-art fs-art-${kind} ${className}`} />;
}

function Brand({ onSettings }) {
  return <header className="fs-brand"><BrandMark />{onSettings && <button type="button" className="fs-icon-button" aria-label="환경 설정" onClick={onSettings}><Icon name="settings" /></button>}</header>;
}

function Journal({ userId, startedAt, days, stage, history }) {
  const date = new Date(startedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  return <><Brand /><div className="fs-page-body">
    <h1>함께 쌓은 기억</h1>
    <div className="fs-stats"><div><span>함께한 날</span><strong>{days}<small>일</small></strong></div><div><span>완료한 미션</span><strong>{history.records.length}<small>개</small></strong></div></div>
    <MissionHistory userId={userId} records={history.records} loading={history.loading} error={history.error} retrying={history.retrying} onRetry={history.retry} />
    <section className="fs-growth" aria-labelledby="growth-title"><h2 id="growth-title">꽃의 성장 이야기</h2><ol>{STAGES.map((label, i) => <li key={label} className={i === stage ? 'is-current' : ''} aria-current={i === stage ? 'step' : undefined}><Art kind={`stage-${i}`} /><span>{label}</span>{i === stage && <span className="fs-sr-only">현재 단계</span>}</li>)}</ol></section>
    <article className="fs-memory-card"><Art kind="seed-memory" /><div><time dateTime={startedAt}>{date}</time><h2>씨앗과 처음 만난 날</h2><p>우리의 이야기가 시작됐어요.</p></div></article>
  </div></>;
}

function Profile({ userId, displayName, days, stage, flowerName, flowerError, flowerChanging, onChangeFlower, largeText, setLargeText, onGarden, panel, setPanel, useRealTime, setUseRealTime, currentHour, setCurrentHour, onSignOut, soundscape }) {
  // 꽃 바꾸기는 목록에 두지 않고 '내 꽃 정보 → 다른 꽃 고르기'로만 들어간다.
  // 소리·알림·접근성은 환경 설정 한 곳에 모은다
  const items = [['flower', 'leaf', '내 꽃 정보'], ['environment', 'settings', '환경 설정'], ['help', 'phone', '힘들 때 연락할 곳'], ['privacy-data', 'journal', '기기 데이터 관리'], ['policies', 'info', '약관과 개인정보 안내'], ['about', 'info', '앱 정보'], ['signout', 'signout', '로그아웃']];
  const [dataMessage, setDataMessage] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const title = panel === 'change-flower' ? '다른 꽃 고르기' : items.find(([id]) => id === panel)?.[2];
  const openGarden = () => { setPanel(null); onGarden(); };
  return <><Brand onSettings={() => setPanel('environment')} /><div className="fs-page-body">
    <h1>나의 작은 정원</h1>
    <section className="fs-profile-card" aria-label="내 프로필"><Art kind="avatar" /><div><h2>{displayName || '정원사'}</h2><p>함께한 지 {days}일</p><p>{flowerName} · {STAGES[stage]}</p></div></section>
    <div className="fs-settings-list">{items.map(([id, icon, label]) => <button type="button" key={id} onClick={() => setPanel(id)}><Icon name={icon} /><span>{label}</span><Icon name="chevron" /></button>)}</div>
    <footer className="fs-profile-footer"><p className="fs-handwritten">쉬어가도, 꽃은 여기 있을게요. <Icon name="leaf" /></p><p className="fs-version">First Step · 0.1</p></footer>
  </div>
  {panel && <Dialog title={title} onClose={() => setPanel(null)}>
    {panel === 'flower' && <><Art kind={`stage-${stage}`} className="fs-detail-art" /><p>지금 나의 <strong>{flowerName}</strong>{withJosa(flowerName, '은', '는').slice(flowerName.length)} <strong>{STAGES[stage]}</strong> 단계예요.</p><p>물, 햇빛, 공기, 흙과 함께 천천히 자라나요.</p><button type="button" className="fs-primary" onClick={openGarden}>내 꽃 만나러 가기</button><button type="button" className="fs-text-button" onClick={() => setPanel('change-flower')}>다른 꽃 고르기</button><p className="fs-detail-note">꽃을 바꿔도 지금까지 자란 단계는 그대로예요.</p></>}
    {panel === 'change-flower' && <>
      <p>함께 키울 꽃을 다시 골라 주세요.</p>
      <p className="fs-detail-note">바꿔도 지금까지 자란 단계와 기록은 그대로예요.</p>
      <FlowerOptions currentFlower={FLOWER_CHOICES.find(item => item.name === flowerName)?.id} disabled={flowerChanging} onPick={onChangeFlower} />
      {flowerChanging && <p role="status">꽃을 저장하고 있어요…</p>}
      {flowerError && <p role="alert">{flowerError}</p>}
      <button type="button" className="fs-text-button" onClick={() => setPanel('flower')}>취소</button>
    </>}
    {panel === 'environment' && <>
      <section className="fs-setting-group" aria-labelledby="setting-sound">
        <h3 id="setting-sound">소리</h3>
        <label className="fs-setting-toggle"><span>배경음악</span><input type="checkbox" checked={soundscape.musicEnabled} onChange={e => soundscape.changeMusic(e.target.checked)} /></label>
        <p className="fs-detail-note">기본곡 The Tree of Life - Fantasy RPG · geoffharvey</p>
        <label className="fs-setting-toggle"><span>버튼과 자연 요소 효과음</span><input type="checkbox" checked={soundscape.effectsEnabled} onChange={e => soundscape.setEffectsEnabled(e.target.checked)} /></label>
        {/* CC BY 4.0 음원이라 앱 안에 출처를 밝힌다 */}
        <p className="fs-detail-note">명상 끝 새소리 "Bird Whistling, Single, Robin, A.wav" · InspectorJ (www.jshaw.co.uk), Freesound.org · CC BY 4.0</p>
      </section>
      <ReminderSettings />
      <section className="fs-setting-group" aria-labelledby="setting-accessibility">
        <h3 id="setting-accessibility">접근성</h3>
        <label className="fs-setting-toggle"><span>큰 글씨로 보기</span><input type="checkbox" checked={largeText} onChange={e => setLargeText(e.target.checked)} /></label>
      </section>
      {/* 정원의 시간을 고르는 기능은 개발 빌드에서만 보인다. 출시 빌드는 늘 지금 시간을 따른다 */}
      {import.meta.env.DEV && <section className="fs-setting-group" aria-labelledby="setting-time">
        <h3 id="setting-time">정원의 시간 (개발용)</h3>
        <label className="fs-setting-toggle"><span>실제 시간에 맞추기</span><input type="checkbox" checked={useRealTime} onChange={e => setUseRealTime(e.target.checked)} /></label>
        <p className="fs-detail-note">{useRealTime ? '지금 시간에 맞춰 정원의 빛과 하늘이 변해요.' : '원하는 시간의 정원을 만나보세요.'}</p>
        {!useRealTime && <label className="fs-time-slider">정원의 시간 · {Math.floor(currentHour)}시 {Math.floor((currentHour % 1) * 60)}분
          <input type="range" aria-label="정원의 시간" aria-valuetext={`${Math.floor(currentHour)}시 ${Math.floor((currentHour % 1) * 60)}분`} min="0" max="23.99" step="0.05" value={currentHour} onChange={e => setCurrentHour(Number(e.target.value))} />
        </label>}
      </section>}
    </>}
    {panel === 'privacy-data' && <><p>이 기기의 인증 사진과 메모를 지워요. 정원과 미션 기록은 남아요.</p>
      {!confirmClear ? <button type="button" className="fs-text-button" onClick={() => setConfirmClear(true)}>사진과 메모 삭제</button> : <><p>삭제한 사진과 메모는 복구할 수 없어요.</p><button type="button" className="fs-primary" onClick={async () => {
        try { window.dispatchEvent(new CustomEvent('first-step:photos-deleted', { detail: { userId } })); await clearDevicePhotos(userId); localStorage.removeItem(contentKey(userId, 'notes')); localStorage.removeItem(contentKey(userId, 'bracket')); setDataMessage('이 기기의 사진과 메모를 삭제했어요.'); setConfirmClear(false); }
        catch { setDataMessage('일부 자료를 지우지 못했어요. 다시 시도해 주세요.'); }
      }}>삭제하기</button><button type="button" className="fs-text-button" onClick={() => setConfirmClear(false)}>취소</button></>}
      {dataMessage && <p role="status">{dataMessage}</p>}</>}
    {panel === 'policies' && <>{CONSENT_DOCUMENTS.map(document => <details key={document.id}><summary>{document.title}</summary>{document.paragraphs.map(text => <p key={text}>{text}</p>)}</details>)}<p>문의·탈퇴 요청: <a href="mailto:rezonance@kaist.ac.kr">rezonance@kaist.ac.kr</a></p></>}
    {/* 은둔 청년 대상 앱이라 위기 연락처를 늘 같은 자리에 둔다. 번호는 2026년 12월 기준 */}
    {panel === 'help' && <div className="fs-help">
      <a href="tel:109"><strong>109</strong><span>자살예방상담 · 24시간</span></a>
      <a href="tel:15770199"><strong>1577-0199</strong><span>정신건강위기상담 · 24시간</span></a>
      <p>전화가 어려우면 카카오톡에서 '마들랜'을 찾아 글로 상담할 수 있어요.</p>
      <p className="fs-detail-note">지금 위험하다면 112나 119에 전화해 주세요.</p>
    </div>}
    {panel === 'about' && <><p><strong>First Step · 0.1</strong></p><p>작은 한 걸음에서 나의 꽃이 자라기 시작해요.</p></>}
    {panel === 'signout' && <><p>이 기기에서 로그아웃할까요?</p><p className="fs-detail-note">정원은 계정에 남아 있어요.</p><button type="button" className="fs-primary" onClick={onSignOut}>로그아웃</button></>}
  </Dialog>}</>;
}

function FlowerOptions({ currentFlower, onPick, disabled = false, showColors = false }) {
  const Card = onPick ? 'button' : 'div';
  return <div className={`fs-flower-list${showColors ? ' fs-flower-guide' : ''}`} role={showColors ? 'group' : undefined} aria-label={showColors ? '만날 수 있는 꽃과 찾을 색' : undefined}>
    {FLOWER_CHOICES.map(item => (
      <Card type={onPick ? 'button' : undefined} key={item.id} className="fs-flower-card" disabled={onPick ? disabled : undefined}
        aria-label={onPick ? `${item.name} 고르기` : undefined} aria-pressed={onPick && currentFlower ? currentFlower === item.id : undefined}
        onClick={onPick ? () => onPick(item.id) : undefined}>
        {FLOWER_ART[item.id]}
        <strong>{item.name}</strong>
        {onPick && FLOWERS[item.id] && <span className="fs-flower-likes">{withJosa(LIKES[FLOWERS[item.id].main], '을', '를')} 가장 좋아해요</span>}
        {showColors && Object.entries(COLOR_FLOWERS).filter(([, flower]) => flower.id === item.id).map(([color, flower]) => <span key={color} className={`fs-flower-color fs-flower-color-${color}`}><span aria-hidden="true" />{flower.rangeLabel}</span>)}
        {currentFlower === item.id && <span className="fs-flower-current">현재 꽃</span>}
      </Card>
    ))}
  </div>;
}

export default function TabApp(props) {
  // Switching accounts must also discard in-memory photo, flower, and garden state.
  return <UserTabApp key={props.userId || 'anonymous'} {...props} />;
}

function UserTabApp({ userId, displayName = '', unavailableEnvironment = [], onSignOut }) {
  const [tab, setTab] = useState('flower');
  const soundscape = useSoundscape();

  const [missionRequest, setMissionRequest] = useState(null);
  const [profilePanel, setProfilePanel] = useState(null);
  const [useRealTime, setUseRealTime] = useState(true);
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours() + new Date().getMinutes() / 60);
  const navigate = nextTab => { setProfilePanel(null); setTab(nextTab); };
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
  const userFlower = useUserFlower(userId);
  const flower = userFlower.record?.flower_id;
  const garden = useGarden(userId, Boolean(flower));
  const history = useMissionHistory(userId, garden.completions);
  const startedAt = userFlower.record?.acquired_at || new Date().toISOString();
  const [largeText, setLargeText] = useSaved('first-step:large-text', false, value => typeof value === 'boolean');
  const pageRef = useRef(null);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setToday(new Date()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (pageRef.current) pageRef.current.scrollTop = 0; }, [tab]);
  const firstDay = new Date(startedAt);
  const calendarDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.max(1, Math.floor((calendarDay(today) - calendarDay(firstDay)) / 86400000) + 1);
  const stage = gardenStage;
  if (!flower && userFlower.loading) return <LoadingScreen />;
  if (!flower && userFlower.error) return <div className="fs-shell"><main className="fs-page"><Brand /><div className="fs-page-body">
    <p role="status">{userFlower.loading ? '나의 씨앗을 불러오고 있어요…' : userFlower.error}</p>
    {!userFlower.loading && <><button type="button" className="fs-primary" onClick={userFlower.retry}>다시 불러오기</button><button type="button" className="fs-text-button" onClick={onSignOut}>로그아웃</button></>}
  </div></main></div>;
  if (!flower) return <FirstFlowerAcquisition onAcquire={userFlower.acquire} flowerGuide={<FlowerOptions showColors />} />;
  if (!garden.ready && !garden.error) return <LoadingScreen />;
  if (!garden.ready) return <div className="fs-shell"><main className="fs-page"><Brand /><div className="fs-page-body">
    <p role="status">{garden.error ? '정원을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' : '나의 정원을 불러오고 있어요…'}</p>
    {garden.error && <><button type="button" className="fs-primary" onClick={garden.retry}>다시 불러오기</button><button type="button" className="fs-text-button" onClick={onSignOut}>로그아웃</button></>}
  </div></main></div>;
  return <div className={`fs-shell${largeText ? ' fs-large-text' : ''}`}>
    {userFlower.error && <p className="fs-flower-sync" role="status">{userFlower.error}<button type="button" onClick={userFlower.retry}>다시 연결</button></p>}
    {garden.error && <p className="fs-flower-sync" role="status">{garden.conflict ? '다른 기기에서 정원이 바뀌었어요. 최신 정원을 불러올게요.' : '정원을 서버에 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'}<button type="button" onClick={garden.retry}>{garden.conflict ? '최신 정원 불러오기' : '다시 연결'}</button></p>}
    <div className="fs-content" ref={pageRef} inert={garden.conflict}>
      <Activity mode={tab === 'flower' || tab === 'missions' ? 'visible' : 'hidden'}><div className="fs-garden" data-view={tab}><App userId={userId} key={garden.generation} view={tab === 'missions' ? 'missions' : 'flower'} flower={flower} initialGarden={garden.state} onGardenChange={garden.update} onCommitMission={garden.complete} missionRequest={missionRequest} onMissionRequestHandled={() => setMissionRequest(null)} onMissionComplete={history.addRecord} onStageChange={setGardenStage} currentHour={currentHour} onOpenMissions={() => navigate('missions')} unavailableEnvironment={unavailableEnvironment} onPlaySound={soundscape.playEffect} stickerOverlay={userId ? <EncouragementStickers flowerArt={FLOWER_ART} /> : null} /></div></Activity>
      {tab !== 'flower' && tab !== 'missions' && <main className={`fs-page fs-page-${tab}`} aria-label={TABS.find(([id]) => id === tab)[1]}>
        {tab === 'journal' && <Journal userId={userId} startedAt={startedAt} days={days} stage={stage} history={history} />}
        {tab === 'me' && <Profile userId={userId} displayName={displayName} days={days} stage={stage} flowerName={FLOWER_CHOICES.find(item => item.id === flower)?.name ?? '나의 꽃'} flowerError={userFlower.error} flowerChanging={userFlower.changing} onChangeFlower={async nextFlower => { if (await userFlower.change(nextFlower)) navigate('flower'); }} largeText={largeText} setLargeText={setLargeText} onGarden={() => navigate('flower')} panel={profilePanel} setPanel={setProfilePanel} useRealTime={useRealTime} setUseRealTime={setUseRealTime} currentHour={currentHour} setCurrentHour={setCurrentHour} onSignOut={onSignOut} soundscape={soundscape} />}
      </main>}
    </div>
    <nav className="fs-bottom-nav" aria-label="하단 메뉴">{TABS.map(([id, label]) => <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon name={id} /><span>{label}</span></button>)}</nav>
  </div>;
}

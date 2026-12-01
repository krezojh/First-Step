import { useContext, useEffect, useRef, useState } from 'react';
import { verificationConfig, verifyPhoto } from './verificationApi.js';
import './mission-dialog.css';
import MissionSaveContext from './components/MissionSaveContext.js';
import Dialog from './components/Dialog.jsx';
import { deviceStorage, readContent, writeContent } from '../shared/localMissionContent.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';
import { resourceThemeStyle } from '../shared/resourceThemes.js';
import { useCamera, useCharging } from './cameraStream.js';
import { createAutoShutter, sharpness, toGray } from '../shared/streamDetect.js';

// 인증 창 모음. 모든 미션이 같은 작은 창을 쓴다.
// 설명은 미션마다 다르고(RESOURCE_MISSIONS의 guide), 인증 방식만 창의 내용을 바꾼다.
// 원칙: 증거가 빠져도 완료된다. 앱은 한 번 묻고 두 번 묻지 않는다.
// AI 판정이 붙은 사진 미션도 마찬가지다. 판정은 묻기는 하되 가두지 않는다.
//   accepted            → 바로 완료
//   retry · uncertain   → 둘 다 '다시'로 다룬다. 같은 안내(미션의 retry 문구)로 한 번 더 찍게 하고,
//                         두 번째부터는 '그래도 했어요'를 연다. 흐린 사진이 저절로 통과하지는 않는다
//   (서버는 uncertain을 따로 돌려준다. 어떤 미션이 자주 애매한지 보는 데 쓸 수 있다)

const TITLE = { margin: 0, fontSize: 19, fontWeight: 600, color: '#24383c' };
const GUIDE = { margin: 0, fontSize: 13.5, lineHeight: 1.7, color: '#56676a' };
const NOTE = { margin: 0, fontSize: 11.5, lineHeight: 1.6, color: '#95a1a3' };
const STATUS = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--resource-accent, #3c6f63)', minHeight: 20 };
const BTN = {
  flex: 1, padding: '13px 14px', borderRadius: 14, border: '1.5px solid #dcd9cd',
  background: '#fff', fontSize: 14, fontWeight: 600, color: '#24383c',
  cursor: 'pointer', fontFamily: 'inherit',
};
const PRIMARY = { ...BTN, border: 'none', background: 'var(--resource-accent, #3c6f63)', color: '#fffdf8' };
const LATER = { ...BTN, border: 'none', background: 'transparent', color: '#8a9799', fontWeight: 500 };
const FRAME = {
  display: 'grid', placeItems: 'center', minHeight: 120, borderRadius: 16,
  background: 'var(--resource-soft, #f1efe6)', color: '#8a9799',
  fontSize: 13, textAlign: 'center', padding: 10, overflow: 'hidden',
};
const SHOT = { width: '100%', borderRadius: 16, display: 'block', maxHeight: 220, objectFit: 'cover' };
const BIG = { margin: 0, fontSize: 42, fontWeight: 300, textAlign: 'center', color: 'var(--resource-accent, #3c6f63)' };

function Shell({ kind, mission, children, onClose }) {
  const saveError = useContext(MissionSaveContext);
  return <Dialog title={mission.label} onClose={onClose} showHeading={false} className="mission-verify-dialog" style={resourceThemeStyle(kind)}>
    <h2 style={TITLE}>{mission.label}</h2><p style={GUIDE}>{mission.guide}</p>
    {children}{saveError && <p role="alert">{saveError}</p>}<button type="button" style={LATER} onClick={onClose}>나중에 할게요</button>
  </Dialog>;
}

// 업로드 전에 기기에서 다시 그려 크기를 줄이고 사진 메타데이터를 지운다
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

// ── AI 판정 ───────────────────────────────────────────────────
// 사진·캡처 인증은 모두 AI 판정을 거친다. 서버가 미션별 기준을 읽어 판단한다
function useJudge(kind, mission) {
  const judge = PHOTO_MISSIONS[mission.id]?.kind === kind ? PHOTO_MISSIONS[mission.id] : null;
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [tries, setTries] = useState(0);
  const [provider, setProvider] = useState('AI 서비스');
  const abortRef = useRef(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    if (!judge) return () => { aliveRef.current = false; };
    const controller = new AbortController();
    verificationConfig(controller.signal)
      .then((response) => (response.ok ? response.json() : null))
      .then((config) => {
        if (aliveRef.current && ['OpenRouter', 'OpenAI'].includes(config?.provider)) setProvider(config.provider);
      }).catch(() => {});
    return () => { aliveRef.current = false; controller.abort(); abortRef.current?.abort(); };
  }, [judge]);

  const verify = async (image) => {
    if (!aliveRef.current || !image || !judge || abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 55000);
    setStatus('checking'); setMessage('');
    try {
      const response = await verifyPhoto(image, mission.id, controller.signal);
      const result = await response.json();
      if (!aliveRef.current) return;
      if (!response.ok) throw new Error(result.message || '잠시 후 다시 시도해 주세요.');
      if (!['accepted', 'retry', 'uncertain'].includes(result.verdict)) {
        throw new Error('확인하지 못했어요. 다시 올려 주세요.');
      }
      setTries(tries + 1);
      const accepted = result.verdict === 'accepted';
      setStatus(accepted ? 'accepted' : 'retry');
      setMessage(accepted ? judge.accepted
        : judge.retry);
    } catch (error) {
      if (!aliveRef.current) return;
      setStatus('error');
      setMessage(error.name === 'AbortError'
        ? '확인하지 못했어요. 다시 올려 주세요.'
        : error.message);
    } finally { clearTimeout(timer); abortRef.current = null; }
  };

  // 꼭 필요한 것만 적는다. 전송되는 곳과 저장되지 않는다는 사실
  const notice = judge
    ? `확인을 위해 ${provider === 'OpenRouter' ? 'OpenRouter를 거쳐 OpenAI' : provider}로 전송돼요. 앱 서버에는 저장하지 않아요.`
    : '이 기기에만 저장돼요.';

  // 판정이 끝났다고 볼 수 있는가. 통과했을 때만 더 묻지 않는다
  const settled = status === 'accepted';
  return { judge, status, setStatus, message, setMessage, verify, notice, tries, settled };
}

function Judged({ status, message }) {
  if (status !== 'checking' && status !== 'preparing' && !message) return null;
  return (
    <p style={STATUS} role="status" aria-live="polite">
      {status === 'preparing' || status === 'checking' ? '사진을 확인하고 있어요…' : message}
    </p>
  );
}

// ── 사진 · 화면 캡처 ────────────────────────────────────────────
// 버튼은 하나다. 누르면 기기가 촬영과 보관함 중에 고르게 해 주고, 올리면 바로 판독한다.
// 통과하면 한 번 더 누르게 하지 않는다. 결과만 잠깐 보여 주고 그대로 닫는다.
//
// 카메라 스트림(mission.stream, 없으면 판정이 있는 사진 미션은 'auto'):
//   auto      비추다 멈추면 또렷한 한 장을 골라 AI 판정에 보낸다(자동 셔터). 판정 기준은 사진 올리기와 같다
//   charge    카메라 없이 충전 중인지 본다. 충전기를 꽂으면 끝난다
//   off       카메라를 켜지 않는다(마음에 드는 것처럼 고르는 일 자체가 미션일 때)
// 카메라가 켜지면 앨범에서 고를 수 없다(예전 사진, 퍼온 사진을 막는다). 카메라를 못 쓸 때만 사진 올리기가 열린다.
// 화면 캡처도 받는 미션(photoOrCapture)은 캡처를 앨범에서 골라야 하니 늘 올릴 수 있다
const VIDEO = { ...SHOT, height: 220, background: '#1d2a2c' };
const streamModeOf = (mission, judge) => {
  if (mission.stream === 'off') return null;
  if (mission.stream) return mission.stream;
  return (mission.verify === 'photo' || mission.verify === 'photoOrCapture') && judge ? 'auto' : null;
};

export function ShotMission({ kind, mission, onDone, onClose }) {
  const { judge, status, setStatus, message, setMessage, verify, notice, tries, settled } = useJudge(kind, mission);
  const mode = streamModeOf(mission, judge);
  const [photo, setPhoto] = useState(null);
  const [uploaded, setUploaded] = useState(false);
  const [streamNote, setStreamNote] = useState('');
  // 개발 서버에서만: 자동 셔터가 왜 안 찍는지 보이게 상태와 숫자를 띄운다
  const [debug, setDebug] = useState('');
  const debugTickRef = useRef(0);
  const fileRef = useRef(null);
  const pickRef = useRef(0);
  const leavingRef = useRef(false);
  const statusRef = useRef(status);
  const doneRef = useRef(false);
  const shutterRef = useRef(null);
  if (!shutterRef.current) shutterRef.current = createAutoShutter();
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => () => { pickRef.current++; }, []);
  const busy = status === 'preparing' || status === 'checking';
  const upload = () => { if (!busy) fileRef.current?.click(); };

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const turn = ++pickRef.current;
    setUploaded(true);
    setMessage(''); setStatus('preparing');
    try {
      const image = await preparePhoto(file);
      if (turn !== pickRef.current) return;
      setPhoto(image);
      if (judge) await verify(image);
      else setStatus('ready');
    } catch (error) {
      if (turn !== pickRef.current) return;
      setMessage(error.message || '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.');
      setStatus('error');
    }
  };

  // 판정이 끝났으면 떠날 차례다. 통과하면 결과 문구를 읽을 틈만 두고 닫고,
  // 판정이 없는 미션은 사진이 준비되는 대로 닫는다
  const leaving = settled || status === 'ready' || status === 'streamed';
  useEffect(() => {
    if (!leaving || leavingRef.current) return;
    leavingRef.current = true;
    const timer = setTimeout(() => onDone(photo), judge || status === 'streamed' ? 1200 : 300);
    return () => clearTimeout(timer);
  }, [leaving]);

  // ── 카메라 ──
  const usesCamera = mode === 'auto';
  const cameraOn = usesCamera && !leaving && !uploaded;
  // 자동 셔터나 '지금 찍기'로 고른 한 장을 판정에 보낸다
  const shoot = () => {
    if (!judge || statusRef.current === 'checking' || doneRef.current) return;
    const frame = camera.capture();
    if (!frame) return;
    setPhoto(frame);
    verify(frame);
  };
  const onSample = (image, t) => {
    if (doneRef.current || statusRef.current === 'checking') return;
    const gray = toGray(image.data);
    const sharp = sharpness(gray, image.width, image.height);
    const result = shutterRef.current.push({ t, gray, sharp });
    if (import.meta.env.DEV && (debugTickRef.current++ % 4 === 0 || result === 'shoot')) {
      const diff = shutterRef.current.lastDiff;
      setDebug(`[개발] ${result} · 흔들림 ${Number.isFinite(diff) ? diff.toFixed(1) : '-'}(10 이하) · 또렷함 ${sharp.toFixed(0)}(12 이상) · 보낸 수 ${shutterRef.current.shots}`);
    }
    if (result === 'shoot') shoot();
    if (result === 'exhausted') setStreamNote('자동으로는 더 보내지 않아요. 아래 버튼으로 찍거나 올려 주세요.');
  };
  const camera = useCamera({ active: cameraOn, onSample });


  // ── 충전 ──
  const charging = useCharging(mode === 'charge' && !leaving && !uploaded);
  useEffect(() => {
    if (mode !== 'charge' || leaving || uploaded || doneRef.current) return;
    if (charging === true) {
      doneRef.current = true;
      setMessage('충전 중이에요.');
      setStatus('streamed');
    } else if (charging === false) {
      setStreamNote('충전기를 꽂으면 저절로 끝나요.');
    }
  }, [charging]);

  const label = mission.verify === 'capture' || judge?.uploadOnly ? '캡처' : '사진';
  const live = cameraOn && camera.state === 'live';
  // 비디오 요소는 카메라를 쓰는 동안 늘 붙여 둔다(떼었다 붙이면 영상이 끊긴다). 판정 중에는 보낸 장면을 대신 보여 준다
  const showVideo = cameraOn && (camera.state === 'live' || camera.state === 'starting') && status !== 'checking';
  const hint = '찍을 것을 비추고 잠깐 멈추면 저절로 찍혀요.';
  const cameraNote = !cameraOn ? ''
    : camera.state === 'starting' ? '카메라를 켜고 있어요…'
    : camera.state === 'denied' || camera.state === 'unsupported' ? '카메라를 쓸 수 없어요. 사진을 올려 주세요.'
    : streamNote || hint;

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {cameraOn && (
        <video ref={camera.videoRef} muted playsInline autoPlay aria-label="카메라 화면"
          style={{ ...VIDEO, display: showVideo ? 'block' : 'none' }} />
      )}
      {!showVideo && photo && <img src={photo} alt="" style={SHOT} />}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
        hidden onChange={pick} />
      {cameraNote && !leaving && <p style={STATUS} aria-live="polite">{cameraNote}</p>}
      {import.meta.env.DEV && cameraOn && debug && <p style={{ ...NOTE, fontFamily: 'monospace' }}>{debug}</p>}
      {mode === 'charge' && streamNote && !leaving && <p style={STATUS} aria-live="polite">{streamNote}</p>}
      <p style={NOTE}>{usesCamera ? `카메라 화면은 이 기기 밖으로 나가지 않아요. ${judge ? notice : ''}` : notice}</p>
      <Judged status={status} message={message} />

      {live && judge && !leaving && (
        <button type="button" style={PRIMARY} disabled={busy} onClick={shoot}>
          {busy ? '확인 중…' : '지금 찍기'}
        </button>
      )}
      {!leaving && (!cameraOn || mission.verify === 'photoOrCapture' || camera.state === 'denied' || camera.state === 'unsupported') && (
        <button type="button" style={live ? BTN : PRIMARY} disabled={busy} onClick={upload}>
          {busy && !live ? '확인 중…' : photo && uploaded ? `${label} 다시 올리기` : `${label} 올리기`}
        </button>
      )}
      {tries >= 2 && !leaving && (
        <button type="button" style={BTN} onClick={() => onDone(photo)}>그래도 했어요</button>
      )}
    </Shell>
  );
}

// ── 시종버튼 ──────────────────────────────────────────────────
// 시작을 누르면 폰을 내려놓고, 끝나면 돌아와 누른다.
// 끝 버튼을 잊어도 완료할 수 있고, 길이는 재지만 평가하거나 기록하지 않는다
export function BracketMission({ userId, kind, mission, onDone, onClose }) {
  const [startedAt, setStartedAt] = useState(() => {
    const open = readContent(deviceStorage(), userId, 'bracket');
    return open && open.kind === kind && open.id === mission.id ? open.startedAt : null;
  });

  const start = () => {
    const now = Date.now();
    setStartedAt(now);
    try { writeContent(deviceStorage(), userId, 'bracket', { kind, id: mission.id, startedAt: now }); } catch { /* Session can continue. */ }
  };

  const finish = () => { try { writeContent(deviceStorage(), userId, 'bracket', null); } catch { /* Session can continue. */ } onDone(null); };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {startedAt
        ? <button type="button" style={PRIMARY} onClick={finish}>끝났어요</button>
        : <button type="button" style={PRIMARY} onClick={start}>시작</button>}
    </Shell>
  );
}

// ── 타이머 ────────────────────────────────────────────────────
// 길이가 내용의 일부인 미션만 쓴다. 다 기다리지 않아도 완료할 수 있다
export function TimerMission({ kind, mission, onDone, onClose }) {
  const total = mission.seconds ?? 60;
  const [left, setLeft] = useState(total);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running || left === 0) return undefined;
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [running, left]);

  const done = left === 0;

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      <p style={BIG}>
        {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
      </p>
      {!done && (
        <button type="button" style={BTN} onClick={() => setRunning((value) => !value)}>
          {running ? '잠깐 멈춤' : '시작'}
        </button>
      )}
      <button type="button" style={PRIMARY} onClick={() => onDone(null)}>
        {done ? '다 했어요' : '했어요'}
      </button>
    </Shell>
  );
}

// ── 안내식 ────────────────────────────────────────────────────
// 호흡이나 스트레칭처럼 '무엇을 얼마나'가 내용인 미션. 화면이 단계를 하나씩 알려 준다.
// 숫자만 줄어드는 타이머는 기다리기지 호흡하기가 아니다.
// 다른 미션과 같은 원칙: 끝까지 따라가지 않아도 완료된다
const guidedPhases = (mission) => {
  const phases = mission.phases ?? [];
  const rounds = Math.max(1, mission.repeat ?? 1);
  const all = [];
  for (let round = 0; round < rounds; round += 1) all.push(...phases);
  return all;
};

export function GuidedMission({ kind, mission, onDone, onClose }) {
  const phases = guidedPhases(mission);
  const total = phases.reduce((sum, phase) => sum + phase.seconds, 0);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const done = total === 0 || elapsed >= total;

  useEffect(() => {
    if (!running || done) return undefined;
    const timer = setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [running, done]);

  // 지난 시간 하나로 현재 단계를 끌어낸다. 단계마다 타이머를 두면 서로 어긋난다
  let index = 0;
  let into = elapsed;
  while (index < phases.length - 1 && into >= phases[index].seconds) {
    into -= phases[index].seconds;
    index += 1;
  }
  const phase = phases[index];
  const left = done ? 0 : Math.max(0, phase.seconds - into);
  const rounds = Math.max(1, mission.repeat ?? 1);
  const perRound = Math.max(1, (mission.phases ?? []).length);
  const round = Math.min(rounds, Math.floor(index / perRound) + 1);

  // 들숨에 커지고 날숨에 작아진다. 1초마다 그려도 전환이 이어 붙여 준다
  const ratio = phase && phase.seconds ? Math.min(1, into / phase.seconds) : 0;
  const scale = phase?.scale === 'in' ? 0.55 + 0.45 * ratio
    : phase?.scale === 'out' ? 1 - 0.45 * ratio : 1;

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {phase?.scale && (
        <div style={{ ...FRAME, minHeight: 150 }}>
          <div style={{
            width: 100, height: 100, borderRadius: '50%',
            background: 'var(--resource-accent, #3c6f63)', opacity: 0.25,
            transform: `scale(${(done ? 0.55 : scale).toFixed(3)})`,
            transition: 'transform 1s linear',
          }} />
        </div>
      )}
      <p style={{ ...STATUS, textAlign: 'center', fontWeight: 600 }}>
        {done ? '끝났어요' : `${phase.label}${rounds > 1 ? ` · ${round}/${rounds}번째` : ''}`}
      </p>
      {!done && phase.hint && <p style={{ ...NOTE, textAlign: 'center' }}>{phase.hint}</p>}
      <p style={BIG}>{left}</p>
      {!done && (
        <button type="button" style={BTN} onClick={() => setRunning((value) => !value)}>
          {running ? '잠깐 멈춤' : elapsed ? '이어서' : '시작'}
        </button>
      )}
      <button type="button" style={PRIMARY} onClick={() => onDone(null)}>
        {done ? '다 했어요' : '했어요'}
      </button>
    </Shell>
  );
}

// ── 메모 ──────────────────────────────────────────────────────


export function NoteMission({ userId, kind, mission, onDone, onClose }) {
  const [text, setText] = useState('');
  const [saveError, setSaveError] = useState('');

  const save = () => {
    const trimmed = text.trim();
    if (trimmed) {
      try {
        const notes = readContent(deviceStorage(), userId, 'notes', []);
        notes.push({ at: Date.now(), id: mission.id, text: trimmed });
        writeContent(deviceStorage(), userId, 'notes', notes);
      } catch { setSaveError('메모를 저장하지 못했어요. 다시 눌러 주세요.'); return; }
    }
    onDone(null);
  };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={4} maxLength={2000} aria-label="오늘의 메모"
        placeholder="오늘은"
        style={{
          width: '100%', padding: 12, borderRadius: 14, border: '1.5px solid #dcd9cd',
          background: '#fff', fontSize: 15, lineHeight: 1.6, resize: 'none',
          fontFamily: 'inherit', color: '#24383c', boxSizing: 'border-box',
        }}
      />
      <p style={NOTE}>이 기기에만 저장돼요.</p>{saveError && <p role="alert">{saveError}</p>}
      <button type="button" style={PRIMARY} onClick={save}>남기기</button>
    </Shell>
  );
}

// ── 녹음 ──────────────────────────────────────────────────────
export function RecordMission({ kind, mission, onDone, onClose }) {
  const [state, setState] = useState('idle'); // idle · recording · ready · blocked
  const [url, setUrl] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);

  const aliveRef = useRef(false);
  const startingRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (recorderRef.current) recorderRef.current.onstop = null;
      try { recorderRef.current?.stop(); } catch { /* Already stopped. */ }
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const start = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!aliveRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!aliveRef.current) return;
        setUrl(URL.createObjectURL(new Blob(chunksRef.current, { type: recorder.mimeType })));
        setState('ready');
      };
      recorder.start();
      recorderRef.current = recorder;
      setState('recording');
    } catch { if (aliveRef.current) setState('blocked'); }
    finally { startingRef.current = false; }
  };

  const stop = () => { try { recorderRef.current?.stop(); } catch { setState('blocked'); } };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {/* 노래처럼 자기 목소리가 담기는 미션은 되들려주지 않는다. 들린다는 생각만으로도 입이 닫힌다 */}
      {url && mission.replay !== false ? <audio src={url} controls style={{ width: '100%' }} /> : null}
      {state === 'recording'
        ? <button type="button" style={BTN} onClick={stop}>멈추기</button>
        : state !== 'blocked'
          ? <button type="button" style={BTN} onClick={start}>{url ? '다시 담기' : '담기'}</button>
          : null}
      <p style={NOTE}>
        {state === 'blocked'
          ? "마이크를 쓸 수 없어요. '했어요'를 눌러 주세요."
          : mission.replay === false
            ? '다시 들려주지 않고, 기기 밖으로 보내지 않아요.'
            : '이 기기에만 저장돼요.'}
      </p>
      <button type="button" style={PRIMARY} onClick={() => onDone(null)}>했어요</button>
    </Shell>
  );
}

// ── 만보기 ────────────────────────────────────────────────────
// 가속도계의 흔들림 봉우리를 걸음으로 센다. 정확한 보수계가 아니다
export function StepMission({ kind, mission, onDone, onClose }) {
  const goal = mission.steps ?? 100;
  const [count, setCount] = useState(0);
  const [state, setState] = useState('idle'); // idle · counting · blocked
  const lastRef = useRef({ magnitude: 0, at: 0, rising: false });

  useEffect(() => {
    if (state !== 'counting') return undefined;
    const onMotion = (event) => {
      const a = event.accelerationIncludingGravity;
      if (!a) return;
      const magnitude = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2);
      const now = Date.now();
      const last = lastRef.current;
      const rising = magnitude - last.magnitude > 0;
      // 250ms 안의 중복은 한 걸음으로 본다
      if (rising && !last.rising && magnitude - last.magnitude > 1.1 && now - last.at > 250) {
        setCount((value) => value + 1);
        lastRef.current = { magnitude, at: now, rising };
        return;
      }
      lastRef.current = { magnitude, at: last.at, rising };
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [state]);

  const start = async () => {
    const api = window.DeviceMotionEvent;
    if (!api) { setState('blocked'); return; }
    try {
      if (typeof api.requestPermission === 'function') {
        const granted = await api.requestPermission();
        if (granted !== 'granted') { setState('blocked'); return; }
      }
      setState('counting');
    } catch { setState('blocked'); }
  };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {state === 'counting' && (
        <p style={BIG}>{count}<span style={{ fontSize: 16, color: '#8a9799' }}> / {goal}</span></p>
      )}
      {state === 'idle' && <button type="button" style={BTN} onClick={start}>세기 시작</button>}
      {state === 'blocked' && (
        <p style={NOTE}>걸음을 셀 수 없어요. 걷고 나서 '했어요'를 눌러 주세요.</p>
      )}
      <button type="button" style={PRIMARY} onClick={() => onDone(null)}>
        {count >= goal ? '다 걸었어요' : '했어요'}
      </button>
    </Shell>
  );
}

// ── 창 고르기 ─────────────────────────────────────────────────
export function MissionVerify({ userId, kind, mission, onDone, onClose }) {
  if (!mission) return null;
  const props = { userId, kind, mission, onDone, onClose };
  switch (mission.verify) {
    case 'capture':
    case 'photoOrCapture': return <ShotMission {...props} />;
    case 'bracket': return <BracketMission {...props} />;
    case 'timer': return <TimerMission {...props} />;
    case 'guided': return <GuidedMission {...props} />;
    case 'note': return <NoteMission {...props} />;
    case 'record': return <RecordMission {...props} />;
    case 'steps': return <StepMission {...props} />;
    case 'photo':
    default: return <ShotMission {...props} />;
  }
}

export default MissionVerify;

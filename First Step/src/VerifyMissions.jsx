import { useContext, useEffect, useRef, useState } from 'react';
import { verificationConfig, verifyPhoto } from './verificationApi.js';
import './mission-dialog.css';
import MissionSaveContext from './components/MissionSaveContext.js';
import Dialog from './components/Dialog.jsx';
import { deviceStorage, readContent, writeContent } from '../shared/localMissionContent.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';
import { resourceThemeStyle } from '../shared/resourceThemes.js';

// 인증 창 모음. 모든 미션이 같은 작은 창을 쓴다.
// 설명은 미션마다 다르고(RESOURCE_MISSIONS의 guide), 인증 방식만 창의 내용을 바꾼다.
// 원칙: 증거가 빠져도 완료된다. 앱은 한 번 묻고 두 번 묻지 않는다.
// AI 판정이 붙은 사진 미션도 마찬가지다. 판정은 묻기는 하되 가두지 않는다.
//   accepted  → 바로 완료
//   uncertain → 통과시킨다. 흐린 사진을 이유로 한 사람을 반박할 수는 없다
//   retry     → 한 번 더 권하고, 두 번째부터는 '그래도 했어요'를 연다

const TITLE = { margin: 0, fontSize: 19, fontWeight: 600, color: '#24383c' };
const GUIDE = { margin: 0, fontSize: 13.5, lineHeight: 1.7, color: '#56676a' };
const NOTE = { margin: 0, fontSize: 11.5, lineHeight: 1.6, color: '#95a1a3' };
const STATUS = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--resource-accent, #3c6f63)', minHeight: 20 };
const ROW = { display: 'flex', gap: 8 };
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
        throw new Error('확인 결과를 받지 못했어요. 다시 시도해 주세요.');
      }
      const attempt = tries + 1;
      setTries(attempt);
      setStatus(result.verdict);
      setMessage(result.verdict === 'accepted' ? judge.accepted
        // 흐리거나 애매하다는 것은 안 했다는 뜻이 아니다. 알려만 주고 넘어가게 둔다
        : result.verdict === 'uncertain' ? `${judge.uncertain} 그대로 넘어가도 괜찮아요.`
        : attempt >= 2 ? `${judge.retry} 맞게 하셨다면 그대로 넘어가도 괜찮아요.`
        : `${judge.retry} 천천히 다시 해도 괜찮아요.`);
    } catch (error) {
      if (!aliveRef.current) return;
      setStatus('error');
      setMessage(error.name === 'AbortError'
        ? '확인이 오래 걸리고 있어요. 다시 시도해 주세요.'
        : error.message);
    } finally { clearTimeout(timer); abortRef.current = null; }
  };

  // 꼭 필요한 것만 적는다. 전송되는 곳과 저장되지 않는다는 사실
  const notice = judge
    ? `확인을 위해 ${provider === 'OpenRouter' ? 'OpenRouter를 거쳐 OpenAI' : provider}로 전송돼요. 앱 서버에는 저장하지 않아요.`
    : '기기에만 남아요.';

  // 판정이 끝났다고 볼 수 있는가. accepted와 uncertain은 더 묻지 않는다
  const settled = status === 'accepted' || status === 'uncertain';
  return { judge, status, setStatus, message, setMessage, verify, notice, tries, settled };
}

function Judged({ status, message }) {
  if (status !== 'checking' && status !== 'preparing' && !message) return null;
  return (
    <p style={STATUS} role="status" aria-live="polite">
      {status === 'preparing' ? '사진을 준비하고 있어요…'
        : status === 'checking' ? '사진을 확인하고 있어요…'
        : message}
    </p>
  );
}

// ── 사진 · 화면 캡처 ────────────────────────────────────────────
// 버튼은 하나다. 올리면 바로 AI가 판독한다
export function ShotMission({ kind, mission, onDone, onClose }) {
  const { judge, status, setStatus, message, setMessage, verify, notice, tries, settled } = useJudge(kind, mission);
  const [photo, setPhoto] = useState(null);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const pickRef = useRef(0);
  useEffect(() => () => { pickRef.current++; }, []);
  const busy = status === 'preparing' || status === 'checking';
  const upload = () => { if (!busy) fileRef.current?.click(); };

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const turn = ++pickRef.current;
    setMessage(''); setStatus('preparing');
    try {
      const image = await preparePhoto(file);
      if (turn !== pickRef.current) return;
      setPhoto(image);
      if (judge) await verify(image);
      else setStatus('ready');
    } catch (error) {
      if (turn !== pickRef.current) return;
      setMessage(error.message || '사진을 열기 어려워요. 다른 사진을 골라 주세요.');
      setStatus('error');
    }
  };

  const label = mission.verify === 'capture' || judge?.uploadOnly ? '캡처' : '사진';

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {photo && <img src={photo} alt="" style={SHOT} />}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
        hidden onChange={pick} />

      {mission.verify !== 'capture' && !judge?.uploadOnly && <><input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={pick} /><button type="button" style={BTN} disabled={busy} onClick={() => cameraRef.current?.click()}>사진 촬영</button></>}
      {!judge && <button type="button" style={BTN} disabled={busy} onClick={upload}>사진 올리기</button>}
      <p style={NOTE}>{notice}</p>
      <Judged status={status} message={message} />

      {settled || !judge
        ? <button type="button" style={PRIMARY} onClick={() => onDone(photo)}>
            {status === 'idle' ? '했어요' : '다 했어요'}
          </button>
        : <>
            <button type="button" style={PRIMARY} disabled={busy} onClick={upload}>
              {busy ? '확인 중…' : photo ? `${label} 다시 올리기` : `${label} 올리기`}
            </button>
            {tries >= 2 && (
              <button type="button" style={BTN} onClick={() => onDone(photo)}>그래도 했어요</button>
            )}
          </>}
    </Shell>
  );
}

// ── 사진 두 장 (전후) ──────────────────────────────────────────
// 판정은 '후' 사진만 거친다. '전' 사진은 기기에만 남고 전송되지 않는다
export function BeforeAfterMission({ kind, mission, onDone, onClose }) {
  const { judge, status, setStatus, message, setMessage, verify, notice, tries, settled } = useJudge(kind, mission);
  const [shots, setShots] = useState({ before: null, after: null });
  const beforeRef = useRef(null);
  const afterRef = useRef(null);
  const busy = status === 'preparing' || status === 'checking';

  const pick = (slot) => async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMessage(''); setStatus('preparing');
    try {
      const image = await preparePhoto(file);
      setShots((prev) => ({ ...prev, [slot]: image }));
      // '후'를 올리는 순간 판독한다
      if (slot === 'after' && judge) await verify(image);
      else setStatus('ready');
    } catch (error) {
      setMessage(error.message || '사진을 열기 어려워요. 다른 사진을 골라 주세요.');
      setStatus('error');
    }
  };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      <div style={ROW}>
        {[['before', beforeRef], ['after', afterRef]].map(([slot, ref]) => (
          <button key={slot} type="button" disabled={busy}
            aria-label={`${slot === 'before' ? '치우기 전' : '치운 뒤'} 사진 올리기`}
            style={{ ...FRAME, border: 'none', cursor: busy ? 'default' : 'pointer',
                     flex: 1, minHeight: 110, padding: 0 }}
            onClick={() => ref.current?.click()}>
            {shots[slot]
              ? <img src={shots[slot]} alt="" style={{ ...SHOT, height: 110 }} />
              : (slot === 'before' ? '전' : '후')}
          </button>
        ))}
      </div>
      <input ref={beforeRef} type="file" accept="image/jpeg,image/png,image/webp"
        hidden onChange={pick('before')} />
      <input ref={afterRef} type="file" accept="image/jpeg,image/png,image/webp"
        hidden onChange={pick('after')} />

      <p style={NOTE}>
        {judge ? "'전' 사진은 기기에만 남고, '후' 사진만 전송돼요." : notice}
      </p>
      <Judged status={status} message={message} />

      {settled || !judge
        ? <button type="button" style={PRIMARY} onClick={() => onDone(shots.after ?? shots.before)}>
            {status === 'idle' ? '했어요' : '다 했어요'}
          </button>
        : tries >= 2 && (
            <button type="button" style={BTN} onClick={() => onDone(shots.after ?? shots.before)}>그래도 했어요</button>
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
        {done ? '다 하셨어요' : `${phase.label}${rounds > 1 ? ` · ${round}/${rounds}번째` : ''}`}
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
      } catch { setSaveError('메모를 저장하지 못했어요. 저장공간을 확인하거나 내용을 비우고 다시 눌러주세요.'); return; }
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
      <p style={NOTE}>기기에만 남아요. 비워 두어도 괜찮아요.</p>{saveError && <p role="alert">{saveError}</p>}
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
          ? '마이크를 쓸 수 없어요. 그냥 완료해도 괜찮아요.'
          : mission.replay === false
            ? '다시 들려주지 않고 기기 밖으로도 나가지 않아요.'
            : '기기에만 남아요.'}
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
        <p style={NOTE}>걸음을 세지 못해요. 걷고 나서 그냥 완료해 주세요.</p>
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
    case 'beforeAfter': return <BeforeAfterMission {...props} />;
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

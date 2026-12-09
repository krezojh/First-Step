import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import { verificationConfig, verifyPhoto } from './verificationApi.js';
import './mission-dialog.css';
import MissionSaveContext from './components/MissionSaveContext.js';
import Dialog from './components/Dialog.jsx';
import { deviceStorage, readContent, writeContent } from '../shared/localMissionContent.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';
import { resourceThemeStyle } from '../shared/resourceThemes.js';
import { requestMotionPermission, useCamera, useCharging, useStillness } from './cameraStream.js';
import { createAutoShutter, sharpness, toGray } from '../shared/streamDetect.js';
import { playBird, playChime, playTick, prepareBird, wakeSound } from './gentleSound.js';

// 인증 창 모음. 모든 미션이 같은 작은 창을 쓴다.
// 설명은 미션마다 다르고(RESOURCE_MISSIONS의 guide), 인증 방식만 창의 내용을 바꾼다.
// 원칙: 증거가 빠져도 완료된다. 앱은 한 번 묻고 두 번 묻지 않는다.
// AI 판정이 붙은 사진 미션도 마찬가지다. 판정은 묻기는 하되 가두지 않는다.
//   accepted            → 바로 완료
//   retry · uncertain   → 둘 다 '다시'로 다룬다. 같은 안내(미션의 retry 문구)로 한 번 더 찍게 하고,
//                         두 번째부터는 '인식이 안 되지만 했어요'를 연다. 흐린 사진이 저절로 통과하지는 않는다
//   오류(판정을 못 받음) → 이것도 한 번으로 센다. 실패든 오류든 두 번이면 위 버튼이 열린다
//   (서버는 uncertain을 따로 돌려준다. 어떤 미션이 자주 애매한지 보는 데 쓸 수 있다)

const TITLE = { margin: 0, fontSize: 19, fontWeight: 600, color: '#24383c' };
const GUIDE = { margin: 0, fontSize: 13.5, lineHeight: 1.7, color: '#56676a', wordBreak: 'keep-all' };
const NOTE = { margin: 0, fontSize: 11.5, lineHeight: 1.6, color: '#95a1a3', wordBreak: 'keep-all' };
const STATUS = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--resource-accent, #3c6f63)', minHeight: 20, wordBreak: 'keep-all' };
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
// 미션 창의 원칙: 하는 동안 보이는 것(숫자, 그림, 상태)은 요소 색 상자 안에 모으고, 지금 누를 버튼은 요소 색으로 채운다.
// 상자 밖에는 설명 한 줄까지만 둔다
const IN_BOX = { margin: 0, fontSize: 14, fontWeight: 600, textAlign: 'center', color: 'var(--resource-accent, #3c6f63)', whiteSpace: 'nowrap' };

// 상자 안 안내는 문장마다 한 줄씩 끊는다. 화면 폭에 따라 문장 중간이 아무 데서나 꺾이지 않게 한다
const sentences = (text) => String(text).split(/(?<=[.?!])\s+/).filter(Boolean);
function Lines({ text }) {
  return sentences(text).map((line) => <span key={line} style={{ display: 'block', wordBreak: 'keep-all' }}>{line}</span>);
}

function Shell({ kind, mission, children, onClose, track }) {
  const saveError = useContext(MissionSaveContext);
  return <Dialog title={mission.label} onClose={onClose} showHeading={false} className="mission-verify-dialog" style={resourceThemeStyle(kind)}>
    {track && <StepTrack {...track} />}
    <h2 style={TITLE}>{mission.label}</h2><p style={GUIDE}>{mission.guide}</p>
    {children}{saveError && <p role="alert">{saveError}</p>}<button type="button" style={LATER} onClick={onClose}>나중에 할게요</button>
  </Dialog>;
}

// ── 진행 표시 ─────────────────────────────────────────────────
// 하는 동작이 단계마다 바뀌는 미션(준비 단계가 있는 미션, 스트레칭)에만 위에 o─o─o 길을 그린다.
// 같은 동작을 이어 하는 미션(명상, 호흡, 걷기, 녹음, 한 장 찍기)에는 그리지 않는다. 그건 진행이 아니라 시간이 흐르는 것이다. 지난 단계는 채워지고, 지금 단계는 테두리로, 남은 단계는 흐리게.
// 다음으로 넘어가면 이음선이 천천히 차오르며 한 칸 나아간다. 숫자나 '잘했어요' 같은 말은 붙이지 않는다.
// done은 소수도 된다. 1.4면 두 번째 칸에 서 있고 세 번째 칸으로 가는 선이 40% 차 있다(걸음 수, 흐른 시간, 겨누기).
// done이 total이면 마지막 칸까지 다 채운 것이다
const NODE = (state) => ({
  flex: 'none', width: 12, height: 12, borderRadius: '50%', boxSizing: 'border-box',
  border: `2px solid ${state === 'next' ? 'var(--resource-line, #dcd9cd)' : 'var(--resource-accent, #3c6f63)'}`,
  background: state === 'done' ? 'var(--resource-accent, #3c6f63)' : '#fffdf8',
  transform: state === 'now' ? 'scale(1.25)' : 'scale(1)',
  transition: 'background .35s ease .3s, border-color .35s ease .3s, transform .35s ease .3s',
});

function StepTrack({ total, done }) {
  // 창이 바뀌며 새로 그려질 때도 한 칸 전에서 시작해 차오른다. 앞 단계에서 이어 걷는 느낌이 끊기지 않게
  const target = Math.min(done, total);
  const [at, setAt] = useState(() => Math.max(0, target - 1));
  useEffect(() => {
    const timer = setTimeout(() => setAt(target), 40);
    return () => clearTimeout(timer);
  }, [target]);
  const here = Math.floor(at);
  return (
    <div role="img" aria-label={at >= total ? `${total}단계 모두` : `${total}단계 중 ${here + 1}번째`}
      style={{ display: 'flex', alignItems: 'center', width: '100%', maxWidth: 60 * total, margin: '0 auto', padding: '2px 0 4px' }}>
      {Array.from({ length: total }, (_, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span style={{ flex: 1, height: 2, margin: '0 5px', borderRadius: 1, background: 'var(--resource-line, #dcd9cd)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.max(0, Math.min(1, at - (i - 1))) * 100)}%`, background: 'var(--resource-accent, #3c6f63)', transition: 'width .4s ease' }} />
            </span>
          )}
          <span style={NODE(i < here || at >= total ? 'done' : i === here ? 'now' : 'next')} />
        </Fragment>
      ))}
    </div>
  );
}

// 무언가 진행 중일 때 말끝에 점이 . → .. → ... 으로 돈다. 화면이 멈춰 있지 않다는 표시다.
// 글자 폭이 흔들리지 않게 남은 점 자리는 비워 둔다. 움직임 줄이기 설정이면 ...로 멈춘다
function Dots() {
  const [n, setN] = useState(1);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setN(3); return undefined; }
    const timer = setInterval(() => setN((value) => (value % 3) + 1), 500);
    return () => clearInterval(timer);
  }, []);
  return <span aria-hidden="true" style={{ whiteSpace: 'nowrap' }}>{'.'.repeat(n)}<span style={{ visibility: 'hidden' }}>{'.'.repeat(3 - n)}</span></span>;
}

// 한 걸음 딛을 때 아주 짧게 떨린다. 진동이 없거나 꺼진 기기에서는 아무 일도 없다
const tap = () => { try { navigator.vibrate?.(12); } catch { /* 진동이 없는 기기 */ } };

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
      setTries((value) => value + 1);
      const accepted = result.verdict === 'accepted';
      setStatus(accepted ? 'accepted' : 'retry');
      // 통과는 짧게만 알린다. 무엇을 봤는지 읊으면 감시받는 느낌이 든다
      setMessage(accepted ? '확인했어요' : judge.retry);
    } catch (error) {
      if (!aliveRef.current) return;
      // 판정을 못 받은 것(네트워크, 시간 초과, 한도, 서버 문제)도 한 번으로 센다.
      // 앱 쪽 문제로 막혀도 두 번이면 '인식이 안 되지만 했어요'로 끝낼 수 있어야 한다
      setTries((value) => value + 1);
      setStatus('error');
      setMessage(error.name === 'AbortError'
        ? '확인하지 못했어요. 다시 올려 주세요.'
        : error.message);
    } finally { clearTimeout(timer); abortRef.current = null; }
  };

  // 꼭 필요한 것만 적는다. 전송되는 곳과 저장되지 않는다는 사실
  const to = provider === 'OpenRouter' ? 'OpenAI(OpenRouter 경유)' : provider;
  const notice = judge ? `확인을 위해 ${to}로 보내요. 앱 서버에는 남지 않아요.` : '이 기기에만 저장돼요.';
  const cameraNotice = `찍힌 한 장만 ${to}로 보내 확인해요. 앱 서버에는 남지 않아요.`;

  // 판정이 끝났다고 볼 수 있는가. 통과했을 때만 더 묻지 않는다
  const settled = status === 'accepted';
  return { judge, status, setStatus, message, setMessage, verify, notice, cameraNotice, tries, settled };
}

// ── 사진 · 화면 캡처 ────────────────────────────────────────────
// 버튼은 하나다. 누르면 기기가 촬영과 보관함 중에 고르게 해 주고, 올리면 바로 판독한다.
// 통과하면 한 번 더 누르게 하지 않는다. 결과만 잠깐 보여 주고 그대로 닫는다.
//
// 카메라 스트림(mission.stream, 없으면 판정이 있는 사진 미션은 'auto'):
//   auto      비추다 멈추면 또렷한 한 장을 골라 AI 판정에 보낸다(자동 셔터). 판정 기준은 사진 올리기와 같다.
//             자동으로는 한 장만 보낸다. 다시 하라는 판정이 오면 안내를 보고 고쳐서 '지금 찍기'로 직접 보낸다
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

export function ShotMission({ userId, kind, mission, onDone, onClose, prepSteps = 0 }) {
  const { judge, status, setStatus, message, setMessage, verify, notice, cameraNotice, tries, settled } = useJudge(kind, mission);
  // 처음 한 번은 카메라를 켜기 전에 자동으로 찍혀 보내진다는 걸 알린다
  const [cameraAgreed, setCameraAgreed] = useState(() => Boolean(readContent(deviceStorage(), userId, 'cameraNotice', false)));
  const agreeCamera = () => {
    requestMotionPermission();
    try { writeContent(deviceStorage(), userId, 'cameraNotice', true); } catch { /* 이번만 켠다 */ }
    setCameraAgreed(true);
  };
  const mode = streamModeOf(mission, judge);
  const [photo, setPhoto] = useState(null);
  const [uploaded, setUploaded] = useState(false);
  const [streamNote, setStreamNote] = useState('');
  const [aim, setAim] = useState(0);
  // 개발 서버에서만: 자동 셔터가 왜 안 찍는지 보이게 상태와 숫자를 띄운다
  const [debug, setDebug] = useState('');
  const debugTickRef = useRef(0);
  const fileRef = useRef(null);
  const pickRef = useRef(0);
  const leavingRef = useRef(false);
  const statusRef = useRef(status);
  const doneRef = useRef(false);
  const shutterRef = useRef(null);
  if (!shutterRef.current) shutterRef.current = createAutoShutter({ maxShots: 1, stableMs: 450, warmupMs: 800 });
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
    const timer = setTimeout(() => onDone(photo), judge || status === 'streamed' ? 800 : 300);
    return () => clearTimeout(timer);
  }, [leaving]);

  // ── 카메라 ──
  const usesCamera = mode === 'auto';
  const cameraOn = usesCamera && cameraAgreed && !leaving && !uploaded;
  const askCamera = usesCamera && !cameraAgreed && !uploaded && !leaving;
  // 흔들림은 휴대폰의 움직임 센서로 잰다. 센서가 없으면 화면 변화로 본다
  const isStill = useStillness(cameraOn);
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
    const still = isStill(t);
    const result = shutterRef.current.push({ t, gray, sharp, still });
    // 멈춘 정도를 길에 보여 준다. 숫자가 조금 바뀔 때마다 다시 그리지 않게 0.1 단위로만 옮긴다
    const steady = Math.round(shutterRef.current.steadiness * 10) / 10;
    setAim((value) => (value === steady ? value : steady));
    if (import.meta.env.DEV && (debugTickRef.current++ % 4 === 0 || result === 'shoot')) {
      const diff = shutterRef.current.lastDiff;
      const shake = typeof still === 'boolean' ? `센서 ${still ? '멈춤' : '움직임'}` : `화면 흔들림 ${Number.isFinite(diff) ? diff.toFixed(1) : '-'}(10 이하)`;
      setDebug(`[개발] ${result} · ${shake} · 또렷함 ${sharp.toFixed(0)}(12 이상) · 보낸 수 ${shutterRef.current.shots}`);
    }
    if (result === 'shoot') shoot();
    if (result === 'exhausted') setStreamNote("안내대로 고쳐서 비추고 '지금 찍기'를 눌러 주세요.");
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

  // 상태는 화면 아래 한 줄로 모은다. 확인 중 > 판정 결과 > 카메라·충전 안내 순으로 하나만 보인다
  const statusText = busy ? <>확인하고 있어요<Dots /></>
    : message || (leaving ? '' : mode === 'charge' ? streamNote : cameraNote);
  const canUpload = !usesCamera || uploaded || mission.verify === 'photoOrCapture'
    || camera.state === 'denied' || camera.state === 'unsupported';
  // 준비 단계를 밟고 왔으면 찍기가 길의 마지막 칸이다. 겨누다 멈추면 그 칸으로 가는 선이 조금씩 차고,
  // 확인하는 동안 더 차고, 통과하면 끝까지 찬다
  const shotStage = leaving ? 3
    : busy ? 2
    : live ? Math.min(1, aim)
    : 0;
  const track = prepSteps ? { total: prepSteps + 1, done: prepSteps + shotStage / 3 } : null;

  return (
    <Shell kind={kind} mission={mission} onClose={onClose} track={track}>
      {askCamera && (
        <div style={{ ...FRAME, gap: 12, padding: 16, color: '#56676a', lineHeight: 1.6 }}>
          <span>카메라에 비추고 잠깐 멈추면 한 장이 저절로 찍혀요. 그 한 장만 확인을 위해 보내고, 앱 서버에는 남지 않아요.</span>
          <button type="button" style={{ ...PRIMARY, flex: 'none', width: '100%' }} onClick={agreeCamera}>카메라 켜기</button>
        </div>
      )}
      {cameraOn && (
        <video ref={camera.videoRef} muted playsInline autoPlay aria-label="카메라 화면"
          style={{ ...VIDEO, display: showVideo ? 'block' : 'none' }} />
      )}
      {!showVideo && photo && <img src={photo} alt="" style={SHOT} />}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
        hidden onChange={pick} />
      {statusText && <p style={STATUS} role="status" aria-live="polite">{statusText}</p>}
      {import.meta.env.DEV && cameraOn && debug && <p style={{ ...NOTE, fontFamily: 'monospace' }}>{debug}</p>}

      {live && judge && !leaving && (
        <button type="button" style={PRIMARY} disabled={busy} onClick={shoot}>
          {busy ? '확인 중…' : '지금 찍기'}
        </button>
      )}
      {!leaving && canUpload && (
        <button type="button" style={live ? BTN : PRIMARY} disabled={busy} onClick={upload}>
          {busy && !live ? '확인 중…' : photo && uploaded ? `${label} 다시 올리기` : `${label} 올리기`}
        </button>
      )}
      {tries >= 2 && !leaving && (
        <button type="button" style={BTN} onClick={() => onDone(photo)}>인식이 안 되지만 했어요</button>
      )}
      {!askCamera && <p style={NOTE}>{cameraOn ? cameraNotice : notice}</p>}
    </Shell>
  );
}

// ── 시종버튼 ──────────────────────────────────────────────────
// 시작을 누르면 폰을 내려놓고, 끝나면 돌아와 누른다.
// 끝 버튼을 잊어도 완료할 수 있다. 시간은 재지 않는다. 씻는 일에 걸린 시간을 세는 건 지켜보는 일이 된다
const openBracketAt = (userId, kind, mission) => {
  try {
    const open = readContent(deviceStorage(), userId, 'bracket');
    return open && open.kind === kind && open.id === mission.id ? open.startedAt : null;
  } catch { return null; }
};

export function BracketMission({ userId, kind, mission, onDone, onClose, autoStart = false, prepSteps = 0 }) {
  const [startedAt, setStartedAt] = useState(() => openBracketAt(userId, kind, mission));
  const [finished, setFinished] = useState(false);

  const start = () => {
    const at = Date.now();
    setStartedAt(at);
    try { writeContent(deviceStorage(), userId, 'bracket', { kind, id: mission.id, startedAt: at }); } catch { /* Session can continue. */ }
  };
  // 준비 단계의 마지막을 눌렀으면 시작을 한 번 더 누르게 하지 않는다
  useEffect(() => { if (autoStart && !startedAt) start(); }, []);

  const finish = () => {
    if (finished) return;
    try { writeContent(deviceStorage(), userId, 'bracket', null); } catch { /* Session can continue. */ }
    // 길이 있으면 마지막 칸이 차오르는 걸 보고 닫힌다
    if (!prepSteps) { onDone(null); return; }
    tap(); setFinished(true);
    setTimeout(() => onDone(null), 650);
  };
  // 준비 단계를 밟고 왔으면 '하는 중'이 마지막 칸이다
  const track = prepSteps ? { total: prepSteps + 1, done: finished ? prepSteps + 1 : prepSteps } : null;

  return (
    <Shell kind={kind} mission={mission} onClose={onClose} track={track}>
      {startedAt && (
        <div style={{ ...FRAME, minHeight: 96, padding: 18, color: '#24383c', fontSize: 16, lineHeight: 1.6 }}>
          <span role="status" style={{ whiteSpace: 'nowrap' }}>{mission.during ?? '하는 중'}{!finished && <Dots />}</span>
        </div>
      )}
      {startedAt
        ? <button type="button" style={PRIMARY} onClick={finish}>끝났어요</button>
        : <button type="button" style={PRIMARY} onClick={start}>시작</button>}
    </Shell>
  );
}

// ── 준비 단계 ─────────────────────────────────────────────────
// 시작이 어려운 큰 미션(mission.prep)은 하러 가기까지를 몇 단계로 나눠 하나씩 보여 준다.
// 한 번에 한 단계만 보이고, 누르면 칭찬 없이 다음으로 넘어간다. 언제든 건너뛰고 바로 할 수 있다.
// 확인 방식이 'manual'인 미션은 단계 자체가 미션이라 건너뛰기가 없고, 마지막 단계를 누르면 끝난다.
// 위의 길(StepTrack)은 준비 단계에 마지막 한 칸(하기 · 찍기)을 더해 그린다. 'manual'은 준비 단계가 곧 전부다
const STEP_IN = '@keyframes fs-step-in { from { opacity: 0; transform: translateY(4px); } } @media (prefers-reduced-motion: reduce) { .fs-step-text { animation: none !important; } }';

function PrepSteps({ kind, mission, onReady, onClose }) {
  const steps = mission.prep;
  const manual = mission.verify === 'manual';
  const [index, setIndex] = useState(0);
  const step = steps[Math.min(index, steps.length - 1)];
  const next = () => {
    if (index >= steps.length) return;
    tap();
    if (index + 1 < steps.length) { setIndex(index + 1); return; }
    // 마지막 단계: 'manual'은 마지막 칸이 차오르는 걸 보고 끝나고, 나머지는 하기 · 찍기 칸으로 넘어간다
    if (manual) { setIndex(steps.length); setTimeout(() => onReady(false), 650); return; }
    onReady(false);
  };
  return (
    <Shell kind={kind} mission={mission} onClose={onClose} track={{ total: steps.length + (manual ? 0 : 1), done: index }}>
      <style>{STEP_IN}</style>
      <div style={{ ...FRAME, minHeight: 96, padding: 18, color: '#24383c', fontSize: 16, lineHeight: 1.6 }}>
        <span key={index} className="fs-step-text" role="status" aria-live="polite" style={{ animation: 'fs-step-in .35s ease' }}><Lines text={step.label} /></span>
      </div>
      <button type="button" style={PRIMARY} onClick={next}>{step.done}</button>
      {!manual && (
        <button type="button" style={BTN} onClick={() => onReady(true)}>{mission.verify === 'bracket' ? '바로 시작' : '바로 찍기'}</button>
      )}
    </Shell>
  );
}

// ── 화면 켜 두기 ───────────────────────────────────────────────
// 화면이 꺼지면 걸음도 못 세고 명상 끝 소리도 제때 못 울린다. 하는 동안만 화면을 켜 둔다(지원하는 기기만)
function useWakeLock(active) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock) return undefined;
    let lock = null;
    let alive = true;
    const request = () => navigator.wakeLock.request('screen')
      .then((sentinel) => { if (!alive) { sentinel.release(); return; } lock = sentinel; setAwake(true); })
      .catch(() => setAwake(false));
    request();
    // 다른 앱에 다녀오면 잠금이 풀리므로 돌아올 때 다시 건다
    const onVisible = () => { if (!document.hidden) request(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); lock?.release().catch(() => {}); setAwake(false); };
  }, [active]);
  return awake;
}

// ── 타이머 ────────────────────────────────────────────────────
// 길이가 내용의 일부인 미션만 쓴다. 다 기다리지 않아도 완료할 수 있다
export function TimerMission({ kind, mission, onDone, onClose }) {
  const total = mission.seconds ?? 60;
  const elapsed = useElapsed(total);
  const left = Math.max(0, total - elapsed.seconds);
  const done = elapsed.started && left === 0;
  // 눈을 감고 있으니 화면 대신 소리로 같이 있는다. 시작은 조용히, 끝날 때 새소리가 한 번 들린다
  useWakeLock(elapsed.started && !done);
  // 새소리가 들리고 눈을 뜰 틈을 둔 뒤 저절로 닫힌다. 버튼을 한 번 더 누르게 하지 않는다
  useEffect(() => {
    if (!done) return undefined;
    playBird();
    const timer = setTimeout(() => onDone(null), 2500);
    return () => clearTimeout(timer);
  }, [done]);
  // 새소리는 끝을 알리는 일이라 효과음 설정과 따로 간다(소리 크기는 기기 음량을 따른다). 시작할 때 미리 받아 둔다
  const begin = () => { wakeSound(); prepareBird(); elapsed.start(); };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      <div style={{ ...FRAME, minHeight: 120, gap: 4 }}>
        <p style={BIG}>
          {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
        </p>
        {done && <p style={IN_BOX}>끝났어요</p>}
      </div>
      {!elapsed.started && <button type="button" style={PRIMARY} onClick={begin}>시작</button>}
    </Shell>
  );
}

// ── 시간 재기 ──────────────────────────────────────────────────
// 시작한 시각에서 지난 초를 센다. 화면이 꺼졌다 켜져도 어긋나지 않는다. 다 되면 한 번 진동한다
function useElapsed(total) {
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(0);
  const seconds = startedAt ? Math.min(total, Math.floor((now - startedAt) / 1000)) : 0;
  const finished = startedAt !== null && seconds >= total;
  useEffect(() => {
    if (!startedAt || finished) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [startedAt, finished]);
  useEffect(() => {
    if (finished) { try { navigator.vibrate?.(200); } catch { /* 진동이 없는 기기 */ } }
  }, [finished]);
  const start = () => { const at = Date.now(); setNow(at); setStartedAt(at); };
  return { started: startedAt !== null, seconds, start };
}

// ── 스트레칭 그림 ──────────────────────────────────────────────
// 의자에 앉은 사람 선 그림. 동작을 천천히 되풀이해 미리 보여 준다. 움직임 줄이기 설정이면 멈춘 자세로 보여 준다
// 한 동작 시간 동안 한 번만 오간다. 자세로 들어가 오래 머무르고 천천히 돌아온다.
// 좌우가 있는 동작은 앞 절반에 한쪽, 뒤 절반에 반대쪽을 한다
const POSE_CSS = `
.fs-pose * { transform-box: view-box; }
.fs-pose .fs-anim { animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
@keyframes fs-reach-l { 0%,100% { transform: rotate(-165deg); } 12%,88% { transform: rotate(0deg); } }
@keyframes fs-reach-r { 0%,100% { transform: rotate(165deg); } 12%,88% { transform: rotate(0deg); } }
@keyframes fs-reach-lf { 0%,100% { transform: rotate(0deg); } 12%,88% { transform: rotate(20deg); } }
@keyframes fs-reach-rf { 0%,100% { transform: rotate(0deg); } 12%,88% { transform: rotate(-20deg); } }
@keyframes fs-reach-body { 0%,100% { transform: scaleY(1); } 12%,88% { transform: scaleY(1.05); } }
@keyframes fs-side-body { 0%,50%,100% { transform: rotate(0deg); } 9%,41% { transform: rotate(-18deg); } 59%,91% { transform: rotate(18deg); } }
@keyframes fs-side-r { 0%,50%,100% { transform: rotate(170deg); } 9%,41% { transform: rotate(0deg); } }
@keyframes fs-side-rf { 0%,50%,100% { transform: rotate(0deg); } 9%,41% { transform: rotate(-60deg); } }
@keyframes fs-side-l { 0%,50%,100% { transform: rotate(-170deg); } 59%,91% { transform: rotate(0deg); } }
@keyframes fs-side-lf { 0%,50%,100% { transform: rotate(0deg); } 59%,91% { transform: rotate(60deg); } }
@keyframes fs-neck { 0%,50%,100% { transform: rotate(0deg); } 9%,41% { transform: rotate(-38deg); } 59%,91% { transform: rotate(38deg); } }
@keyframes fs-leg { 0%,50%,100% { transform: rotate(0deg); } 9%,41% { transform: rotate(-82deg); } }
@keyframes fs-foot { 0%,13%,38%,100% { transform: rotate(0deg); } 18%,34% { transform: rotate(-35deg); } }
@keyframes fs-leg2 { 0%,50%,100% { transform: rotate(0deg); } 59%,91% { transform: rotate(-82deg); } }
@keyframes fs-foot2 { 0%,63%,88%,100% { transform: rotate(0deg); } 68%,84% { transform: rotate(-35deg); } }
@media (prefers-reduced-motion: reduce) { .fs-pose .fs-anim { animation-name: none !important; } }
`;

function StretchFigure({ pose, seconds }) {
  const line = { fill: 'none', stroke: 'var(--resource-accent, #3c6f63)', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const chair = { ...line, strokeWidth: 3, opacity: 0.3 };
  const anim = (name, origin, still) => ({
    className: 'fs-anim',
    style: { animationName: name, animationDuration: `${seconds}s`, transformOrigin: origin, transform: still },
  });
  // 정면 의자와 다리. 엉덩이 (60,84), 어깨 (52,56)·(68,56)
  const frontBase = (
    <>
      <path d="M44 84 V60 H76 V84 M40 84 H80 M43 84 V110 M77 84 V110" style={chair} />
      <path d="M54 84 L52 109 L46 109 M66 84 L68 109 L74 109" style={line} />
    </>
  );
  let figure = null;
  if (pose === 'reach' || pose === 'side') {
    const reach = pose === 'reach';
    const name = reach ? 'fs-reach' : 'fs-side';
    // 팔은 위팔(어깨에서 돈다)과 아래팔(팔꿈치에서 돈다) 두 마디다. 내린 팔은 곧게 늘어지고, 올린 팔은 머리 바깥으로 돌아 모인다
    const arm = (side) => {
      const l = side === 'l';
      const sx = l ? 52 : 68;
      const ex = l ? 48 : 72;
      const hx = l ? 44 : 76;
      return (
        <g {...anim(`${name}-${side}`, `${sx}px 56px`, 'rotate(0deg)')}>
          <path d={`M${sx} 56 L${ex} 38`} style={line} />
          <g {...anim(`${name}-${side}f`, `${ex}px 38px`, `rotate(${(reach ? 20 : 60) * (l ? 1 : -1)}deg)`)}>
            <path d={`M${ex} 38 L${hx} 20`} style={line} />
          </g>
        </g>
      );
    };
    figure = (
      <>
        {frontBase}
        <g {...anim(`${name}-body`, '60px 84px', reach ? 'scaleY(1.05)' : 'rotate(-18deg)')}>
          <path d="M60 84 V51 M52 56 H68" style={line} />
          <circle cx="60" cy="42" r="8" style={line} />
          {arm('l')}
          {arm('r')}
        </g>
      </>
    );
  } else if (pose === 'neck') {
    // 정면. 고개만 어깨 쪽으로 기울인다
    figure = (
      <>
        {frontBase}
        <path d="M60 84 V56 M52 56 H68 M52 56 L50 82 M68 56 L70 82" style={line} />
        <g {...anim('fs-neck', '60px 56px', 'rotate(-38deg)')}>
          <path d="M60 56 V51" style={line} />
          <circle cx="60" cy="42" r="8" style={line} />
        </g>
      </>
    );
  } else {
    // 옆모습. 오른쪽을 보고 앉아 앞쪽 다리, 뒤쪽 다리를 차례로 뻗고 발끝을 당긴다
    figure = (
      <>
        <path d="M36 50 V84 H70 M38 84 V110 M68 84 V110" style={chair} />
        <path d="M46 82 L52 54" style={line} />
        <circle cx="55" cy="42" r="8.5" style={line} />
        <path d="M51 58 L60 70 L70 78" style={line} />
        <g style={{ opacity: 0.45 }}>
          <path d="M46 82 L74 84" style={line} />
          <g {...anim('fs-leg2', '74px 84px', 'rotate(0deg)')}>
            <path d="M74 84 L74 108" style={line} />
            <g {...anim('fs-foot2', '74px 108px', 'rotate(0deg)')}>
              <path d="M74 108 L80 108" style={line} />
            </g>
          </g>
        </g>
        <path d="M46 82 L74 82" style={line} />
        <g {...anim('fs-leg', '74px 82px', 'rotate(-82deg)')}>
          <path d="M74 82 L74 106" style={line} />
          <g {...anim('fs-foot', '74px 106px', 'rotate(-35deg)')}>
            <path d="M74 106 L81 106" style={line} />
          </g>
        </g>
      </>
    );
  }
  return (
    <>
      <style>{POSE_CSS}</style>
      <svg className="fs-pose" viewBox="0 0 120 120" width="160" height="160" aria-hidden="true">
        {figure}
      </svg>
    </>
  );
}

// ── 안내식 ────────────────────────────────────────────────────
// 호흡이나 스트레칭처럼 '무엇을 얼마나'가 내용인 미션. 화면이 단계를 하나씩 알려 준다.
// 숫자만 줄어드는 타이머는 기다리기지 호흡하기가 아니다.
// 끝까지 따라가야 끝난다. 시작하면 멈추지 않는다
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
  const clock = useElapsed(total);
  const elapsed = clock.seconds;
  const done = total === 0 || (clock.started && elapsed >= total);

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

  // 들숨에 커지고 날숨에 작아진다. 단계가 바뀌는 순간 그 단계의 끝 크기를 주고, 단계 길이 그대로 천천히 옮겨 가게 한다.
  // (1초마다 조금씩 키우면 화면이 한 박자 늦게 따라와 글자와 어긋나 보인다)
  const scale = !clock.started || done ? 0.55 : phase?.scale === 'in' ? 1 : phase?.scale === 'out' ? 0.55 : 1;
  const breath = !clock.started || done ? 'transform .6s ease' : `transform ${phase.seconds}s ease-in-out`;
  const label = done ? '끝났어요' : clock.started ? phase.label : '';
  // 끝까지 따라왔으면 '끝났어요'를 잠깐 보여 주고 저절로 닫힌다
  useEffect(() => {
    if (!done || !clock.started) return undefined;
    const timer = setTimeout(() => onDone(null), 1500);
    return () => clearTimeout(timer);
  }, [done, clock.started]);

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}
      track={phases.some((row) => row.pose)
        ? { total: phases.length, done: done ? phases.length : clock.started ? index + into / phase.seconds : 0 }
        : null}>
      {phase?.scale && (
        <div style={{ ...FRAME, minHeight: 170, gap: 8 }}>
          {/* 동그라미는 숨을 따라 커지고 작아지고, 남은 초는 그 한가운데에 가만히 있다 */}
          <div style={{ position: 'relative', width: 110, height: 110, display: 'grid', placeItems: 'center' }}>
            <div style={{
              position: 'absolute', inset: 5, borderRadius: '50%',
              background: 'var(--resource-accent, #3c6f63)', opacity: 0.25,
              transform: `scale(${scale})`, transition: breath,
            }} />
            {clock.started && !done && <span style={{ ...BIG, position: 'relative', fontSize: 34 }}>{left}</span>}
          </div>
          {label && <p style={IN_BOX}>{label}{!done && rounds > 1 ? ` · ${round}/${rounds}` : ''}</p>}
        </div>
      )}
      {phase?.pose && (
        <div style={{ ...FRAME, minHeight: 150, gap: 4 }}>
          {!done && <StretchFigure key={`${index}-${clock.started}`} pose={phase.pose} seconds={phase.seconds} />}
          {label && <p style={IN_BOX}>{label}{clock.started && !done ? ` · ${left}` : ''}</p>}
        </div>
      )}
      {clock.started && !done && phase.hint && <p style={{ ...NOTE, textAlign: 'center' }}>{phase.hint}</p>}
      {!clock.started && total > 0 && <button type="button" style={PRIMARY} onClick={clock.start}>시작</button>}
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
          width: '100%', padding: 12, borderRadius: 14, border: '1.5px solid var(--resource-line, #dcd9cd)',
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
const MIN_RECORD_MS = 1500;
export function RecordMission({ kind, mission, onDone, onClose }) {
  const [state, setState] = useState('idle'); // idle · recording · ready · blocked
  const [url, setUrl] = useState(null);
  const [clip, setClip] = useState(null);
  const [tooShort, setTooShort] = useState(false);
  const recorderRef = useRef(null);
  const startedAtRef = useRef(0);
  // 앱이 같이 듣고 있다는 표시. 들리는 소리 크기만큼 동그라미가 부푼다. 파형처럼 분석하는 화면은 쓰지 않는다
  const [level, setLevel] = useState(0);
  const listenRef = useRef(null);
  const stopListening = () => {
    const listen = listenRef.current;
    listenRef.current = null;
    if (!listen) return;
    cancelAnimationFrame(listen.frame);
    listen.context.close().catch(() => {});
    setLevel(0);
  };
  const listenTo = (stream) => {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      const context = new Context();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const listen = { context, frame: 0, at: 0 };
      const tick = (t) => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += ((v - 128) / 128) ** 2;
        // 1초에 열다섯 번쯤만 다시 그린다
        if (t - listen.at > 66) { listen.at = t; setLevel(Math.min(1, Math.sqrt(sum / data.length) * 5)); }
        listen.frame = requestAnimationFrame(tick);
      };
      listen.frame = requestAnimationFrame(tick);
      listenRef.current = listen;
    } catch { /* 동그라미 없이도 녹음은 된다 */ }
  };
  const streamRef = useRef(null);
  const chunksRef = useRef([]);

  const aliveRef = useRef(false);
  const startingRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopListening();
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
        stopListening();
        stream.getTracks().forEach((track) => track.stop());
        if (!aliveRef.current) return;
        // 너무 짧으면 눌렀다 뗀 것으로 보고 담지 않는다
        if (Date.now() - startedAtRef.current < MIN_RECORD_MS) { setTooShort(true); setState('idle'); return; }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setClip(blob);
        setUrl(URL.createObjectURL(blob));
        setState('ready');
      };
      startedAtRef.current = Date.now();
      setTooShort(false);
      recorder.start();
      recorderRef.current = recorder;
      listenTo(stream);
      setState('recording');
    } catch { if (aliveRef.current) setState('blocked'); }
    finally { startingRef.current = false; }
  };

  const stop = () => { try { recorderRef.current?.stop(); } catch { setState('blocked'); } };

  return (
    <Shell kind={kind} mission={mission} onClose={onClose}>
      {state === 'recording' && (
        <div style={{ ...FRAME, minHeight: 150, gap: 6 }}>
          <div aria-hidden="true" style={{
            width: 100, height: 100, borderRadius: '50%',
            background: 'var(--resource-accent, #3c6f63)', opacity: 0.25,
            transform: `scale(${(0.55 + 0.45 * level).toFixed(3)})`,
            transition: 'transform .12s linear',
          }} />
          <p style={IN_BOX} role="status">담는 중<Dots /></p>
        </div>
      )}

      {/* 노래처럼 자기 목소리가 담기는 미션은 되들려주지 않는다. 들린다는 생각만으로도 입이 닫힌다 */}
      {url && mission.replay !== false ? <audio src={url} controls style={{ width: '100%' }} /> : null}
      {state === 'recording'
        ? <button type="button" style={PRIMARY} onClick={stop}>멈추기</button>
        : state !== 'blocked'
          ? <button type="button" style={url ? BTN : PRIMARY} onClick={start}>{url ? '다시 담기' : '담기'}</button>
          : null}
      <p style={NOTE}>
        {state === 'blocked'
          ? '마이크를 쓸 수 없어요. 설정에서 마이크를 허용해 주세요.'
          : tooShort
            ? '조금 더 길게 담아 주세요.'
            : mission.replay === false
              ? '다시 들려주지 않고, 기기 밖으로 보내지 않아요.'
              : '기록 탭에 남고, 이 기기에만 저장돼요.'}
      </p>
      {/* 담은 소리가 있어야 끝난다. 노래는 남기지 않는다 */}
      {state === 'ready' && clip && (
        <button type="button" style={PRIMARY} onClick={() => onDone(mission.replay === false ? null : clip)}>다 담았어요</button>
      )}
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
  // 주머니에 넣으면 화면이 꺼져 걸음을 못 센다. 세는 동안 화면을 켜 둔다
  const awake = useWakeLock(state === 'counting' && count < goal);
  // 주머니 속에서는 화면을 못 보니 소리로 알린다. 한 걸음마다 톡, 다 채우면 띵-동.
  // 내가 속으로 센 걸음과 휴대폰이 센 걸음이 어긋나는지도 이 소리로 안다
  const heardRef = useRef(0);
  useEffect(() => {
    if (count <= heardRef.current) return;
    const reached = count >= goal && heardRef.current < goal;
    heardRef.current = count;
    if (reached) playChime(); else if (count < goal) playTick();
  }, [count]);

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
    wakeSound();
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
        <div style={{ ...FRAME, minHeight: 120 }}>
          <p style={BIG}>{Math.min(count, goal)}<span style={{ fontSize: 16, color: '#8a9799' }}> / {goal}</span></p>
        </div>
      )}
      {state === 'counting' && count < goal && (
        <p style={NOTE}>{awake ? '화면은 켜 둘게요.' : '화면을 켠 채로 걸어 주세요.'}</p>
      )}
      {state === 'idle' && <button type="button" style={PRIMARY} onClick={start}>세기 시작</button>}
      {state === 'blocked' && (
        <p style={NOTE}>이 기기에서는 걸음을 셀 수 없어요. 다른 미션을 골라 주세요.</p>
      )}
      {/* 목표를 채워야 끝난다 */}
      {count >= goal && <button type="button" style={PRIMARY} onClick={() => onDone(null)}>다 걸었어요</button>}
    </Shell>
  );
}

// ── 창 고르기 ─────────────────────────────────────────────────
export function MissionVerify({ userId, kind, mission, onDone, onClose }) {
  if (!mission) return null;
  return <MissionBody key={`${kind}-${mission.id}`} userId={userId} kind={kind} mission={mission} onDone={onDone} onClose={onClose} />;
}

function MissionBody({ userId, kind, mission, onDone, onClose }) {
  // 준비 단계가 있는 미션은 그것부터 보인다. 이미 시작해 둔 시종 미션은 준비를 다시 묻지 않는다.
  // prep: null(준비 중) · 'walked'(끝까지 밟음) · 'skipped'(건너뜀) · 'none'(준비 단계 없음). 건너뛰었으면 위의 길을 그리지 않는다
  const steps = mission.prep?.length ?? 0;
  const [prep, setPrep] = useState(() => (!steps ? 'none'
    : mission.verify === 'bracket' && openBracketAt(userId, kind, mission) !== null ? 'walked' : null));
  const [autoStart, setAutoStart] = useState(false);
  const props = { userId, kind, mission, onDone, onClose };
  if (mission.verify === 'manual' && steps) return <PrepSteps {...props} onReady={() => onDone(null)} />;
  if (prep === null) return <PrepSteps {...props} onReady={(skipped) => { setAutoStart(true); setPrep(skipped ? 'skipped' : 'walked'); }} />;
  const prepSteps = prep === 'walked' ? steps : 0;
  switch (mission.verify) {
    case 'capture':
    case 'photoOrCapture': return <ShotMission {...props} prepSteps={prepSteps} />;
    case 'bracket': return <BracketMission {...props} autoStart={autoStart} prepSteps={prepSteps} />;
    case 'timer': return <TimerMission {...props} />;
    case 'guided': return <GuidedMission {...props} />;
    case 'note': return <NoteMission {...props} />;
    case 'record': return <RecordMission {...props} />;
    case 'steps': return <StepMission {...props} />;
    case 'photo':
    default: return <ShotMission {...props} prepSteps={prepSteps} />;
  }
}

export default MissionVerify;

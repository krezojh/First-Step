// =======================================================================
// 미션 안에서 앱이 내는 소리.
//   새소리  1분 명상이 끝날 때 한 번. 눈을 뜨는 순간 바깥이 들어온다(public/audio/effects/07-bird.wav)
//   톡      100보 걷기에서 한 걸음에 한 번. 주머니 속 휴대폰이 걸음을 셌다는 확인이다
//   띵-동   100보를 다 채웠을 때 한 번
// 끝을 알리는 소리(새소리, 띵-동)는 눈을 감았거나 휴대폰이 주머니에 있을 때의 유일한 신호라
// '나 → 소리 설정'의 효과음 설정과 상관없이 울린다. 걸음마다 나는 톡은 효과음 설정을 따른다.
// 브라우저는 사용자가 누른 순간에만 소리를 열어 주므로, 시작 버튼을 누를 때 wakeSound()를 부른다
// =======================================================================

const EFFECTS_KEY = 'first-step:effects-enabled';
const AUDIO_BASE = `${import.meta.env?.BASE_URL || '/'}audio/effects/`;
let context = null;
const buffers = {};

function effectsOn() {
  try {
    const raw = window.localStorage.getItem(EFFECTS_KEY);
    return raw === null ? true : JSON.parse(raw) === true;
  } catch { return true; }
}

// 시작 버튼을 누를 때 부른다. 소리를 낼 수 없는 기기면 null
export function wakeSound() {
  if (typeof window === 'undefined') return null;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    if (!context) context = new Context();
    if (context.state === 'suspended') context.resume().catch(() => {});
    return context;
  } catch { return null; }
}

// 녹음 파일을 미리 받아 둔다. 끝날 때 바로 울릴 수 있게 시작할 때 부른다
function prepare(name, file) {
  const ctx = wakeSound();
  if (!ctx || buffers[name]) return;
  buffers[name] = 'loading';
  fetch(`${AUDIO_BASE}${file}`)
    .then((response) => response.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => { buffers[name] = buffer; })
    .catch(() => { delete buffers[name]; });
}

function playBuffer(name, volume = 0.9) {
  const buffer = buffers[name];
  if (!context || !buffer || buffer === 'loading') return false;
  try {
    const source = context.createBufferSource();
    const amp = context.createGain();
    source.buffer = buffer;
    amp.gain.value = volume;
    source.connect(amp).connect(context.destination);
    source.start();
    return true;
  } catch { return false; }
}

// 하나의 음: 사인파를 짧게 울리고 사라지게 한다
function tone(hz, at, { length = 0.5, volume = 0.16 } = {}) {
  const ctx = context;
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = hz;
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(volume, at + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(amp).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

// 띵-동. 휴대폰 알림처럼 짧은 두 음, 1초 남짓
export function playChime() {
  try {
    if (!context) return;
    const now = context.currentTime;
    tone(880, now);
    tone(659.25, now + 0.22, { length: 0.8 });
  } catch { /* 소리를 못 내도 미션은 그대로 끝난다 */ }
}

// 명상 끝 새소리. 파일을 아직 못 받았으면 띵-동으로 대신한다
export const prepareBird = () => prepare('bird', '07-bird.wav');
export function playBird() {
  if (!playBuffer('bird')) playChime();
}

// 걸음 톡. 같은 높이의 짧고 작은 소리라 노래처럼 들리지 않는다
export function playTick() {
  try {
    if (!context || !effectsOn()) return;
    tone(740, context.currentTime, { length: 0.12, volume: 0.09 });
  } catch { /* 소리를 못 내도 걸음은 센다 */ }
}

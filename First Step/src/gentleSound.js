// =======================================================================
// 미션 안에서 앱이 같이 내는 소리. 음원 파일 없이 기기에서 바로 합성한다.
//   종소리   1분 명상이 끝날 때 한 번. 눈을 감고 있어도 같이 일어날 때를 안다
//   걸음 음  100보 걷기에서 한 걸음에 한 음. 걸음이 노래가 된다(shared/stepTune.js)
// 걸음 음은 '나 → 소리 설정'의 효과음 설정을 따른다. 명상 종은 끝을 알리는 일이라 설정과 상관없이 울린다
// (눈을 감고 있으니 종이 없으면 끝난 줄 모른다. 크기는 기기 음량을 따른다).
// 브라우저는 사용자가 누른 순간에만 소리를 열어 주므로, 시작 버튼을 누를 때 wakeSound()를 부른다
// =======================================================================

const EFFECTS_KEY = 'first-step:effects-enabled';
let context = null;

export function effectsOn() {
  try {
    const raw = window.localStorage.getItem(EFFECTS_KEY);
    return raw === null ? true : JSON.parse(raw) === true;
  } catch { return true; }
}

// 시작 버튼을 누를 때 부른다. 소리를 낼 수 없는 기기면 null. always면 효과음 설정과 상관없이 연다
export function wakeSound({ always = false } = {}) {
  if (typeof window === 'undefined' || (!always && !effectsOn())) return null;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    if (!context) context = new Context();
    if (context.state === 'suspended') context.resume().catch(() => {});
    return context;
  } catch { return null; }
}

// 하나의 음: 사인파 몇 겹을 겹쳐 짧게 울리고 사라지게 한다
function ring(partials, { attack = 0.005, length = 0.4, volume = 0.12, always = false } = {}) {
  const ctx = context;
  if (!ctx || (!always && !effectsOn())) return;
  try {
    const now = ctx.currentTime;
    for (const { hz, gain } of partials) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(volume * gain, now + attack);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + length);
      osc.connect(amp).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + length + 0.05);
    }
  } catch { /* 소리를 못 내도 미션은 그대로 끝난다 */ }
}

// 명상 종. 맑은 바탕음에 종 특유의 어긋난 배음을 얹어 4초쯤 길게 사라진다
export function playBell() {
  const base = 392;
  ring([
    { hz: base, gain: 1 },
    { hz: base * 2, gain: 0.35 },
    { hz: base * 2.76, gain: 0.25 },
    { hz: base * 5.4, gain: 0.1 },
  ], { attack: 0.01, length: 4.2, volume: 0.18, always: true });
}

// 걸음 음. 오르골처럼 짧고 맑게
export function playNote(hz) {
  ring([
    { hz, gain: 1 },
    { hz: hz * 2, gain: 0.2 },
  ], { attack: 0.005, length: 0.45, volume: 0.14 });
}

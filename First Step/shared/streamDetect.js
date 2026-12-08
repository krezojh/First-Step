// =======================================================================
// 카메라 스트림 판정. 화면을 그리지 않는 계산만 여기에 둔다(노드 테스트로 확인한다).
// 카메라는 1초에 8장쯤 작은 장면(96×72)을 넘겨주고, 여기서 자동 셔터를 판단한다:
// 화면이 멈추고 또렷해진 순간 한 장을 골라 AI 판정에 보낸다(사진 미션). 고른 한 장만 기기 밖으로 나간다.
// (기울기로 천장 보기를, 기기 안 물체 인식으로 세면대·칫솔 등을 알아보던 방식은 뺐다.
//  판정 기준이 AI 판정과 어긋나고 — 치약 없는 칫솔도 통과 — 모든 사진 미션을 같은 AI 판정으로 맞췄다)
// (밝기가 바뀌는 순간으로 조명·커튼을 알아보던 방식은 뺐다. 이미 켜진 조명, 밤에 연 커튼을 못 알아보고,
//  카메라를 손으로 가렸다 떼기만 해도 통과했다)
// =======================================================================

// RGBA → 회색조
export function toGray(rgba) {
  const gray = new Float32Array(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 1) {
    gray[j] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }
  return gray;
}

// 또렷함: 라플라시안의 분산. 흔들리거나 초점이 나간 장면일수록 작다
export function sharpness(gray, w, h) {
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += v; sq += v * v; n += 1;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sq / n - mean * mean;
}

// 두 장면의 차이: 픽셀 밝기 차의 평균(0~255). 휴대폰을 움직이면 커진다
export function frameDiff(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

// ── 자동 셔터 ──────────────────────────────────────────────
// 손에 든 휴대폰이 0.6초 동안 멈추고, 너무 흐리지 않으면 한 장을 쏜다.
// 멈췄는지는 휴대폰의 움직임 센서(still)로 먼저 본다. 화면 변화로 보면 어두운 방의 잡티나
// 화면 속에서 움직이는 것(사람, TV)까지 흔들림으로 잡힌다. 센서 값이 없을 때만 화면 차이로 본다
// (차이 10 이하. 손에 든 휴대폰의 잔떨림과 어두운 곳의 잡티는 넘긴다).
// 카메라가 막 켜졌을 때는 노출과 초점이 자리를 잡는 중이라 warmupMs 동안은 쏘지 않는다.
// 센서로 멈춘 게 확실한데도 흐리게만 나오면(어둡거나 무늬가 없는 장면) lowLightMs를 더 기다린 뒤 그대로 쏜다.
// 한 번 보낸 뒤에는 장면이 꽤 바뀌고(마지막으로 보낸 장면과 차이 18 이상) 3초가 지나야 다시 쏜다.
// 한 번 열 때 최대 maxShots장까지만 자동으로 보낸다(판정 비용과 의도치 않은 전송을 막는다)
export function createAutoShutter({
  stableMs = 600, diffMax = 10, sharpMin = 12, changeMin = 18, minGapMs = 3000, maxShots = 4,
  warmupMs = 0, lowLightMs = 1200,
} = {}) {
  let prev = null;
  let startedAt = null;
  let stableSince = null;
  let lastShot = null;
  let lastShotAt = -Infinity;
  let shots = 0;
  let lastDiff = 0;
  let lastT = 0;
  return {
    get shots() { return shots; },
    // 지금 얼마나 멈춰 있는지(0~1). 1이 되면 셔터가 눌릴 차례다. 화면의 진행 표시에 쓴다
    get steadiness() { return stableSince === null ? 0 : Math.min(1, (lastT - stableSince) / stableMs); },
    get lastDiff() { return lastDiff; },
    get exhausted() { return shots >= maxShots; },
    // still: 센서가 본 멈춤(true · false). 센서가 없으면 undefined
    push({ t, gray, sharp, still }) {
      const diff = frameDiff(prev, gray);
      lastDiff = diff;
      prev = gray;
      lastT = t;
      if (startedAt === null) startedAt = t;
      const sensed = typeof still === 'boolean';
      const steady = sensed ? still : diff <= diffMax;
      if (!steady) { stableSince = null; return 'moving'; }
      if (t - startedAt < warmupMs) { stableSince = null; return 'warming'; }
      if (stableSince === null) stableSince = t;
      if (shots >= maxShots) return 'exhausted';
      if (t - stableSince < stableMs) return 'steadying';
      if (sharp < sharpMin && !(sensed && t - stableSince >= stableMs + lowLightMs)) return 'blurry';
      if (t - lastShotAt < minGapMs) return 'waiting';
      if (lastShot && frameDiff(lastShot, gray) < changeMin) return 'same';
      lastShot = gray;
      lastShotAt = t;
      shots += 1;
      stableSince = null;
      return 'shoot';
    },
  };
}

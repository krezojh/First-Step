// =======================================================================
// 정원의 조약돌: 공급이 당장 꽃을 바꾸지 못할 때, 그 요소의 조약돌이 화단에 하나 놓인다.
//   햇빛 노란 돌 · 물 푸른 돌 · 공기 초록 돌 · 흙 회색 돌
// 언제 놓이는지는 shared/gardenRules.js의 earnsPebble이 정한다. 만개까지 15개다.
// 보석처럼 맑고 쨍한 돌이 아니라 길에서 주울 법한 돌이다. 채도를 낮추고, 겉은 무광으로,
// 위는 밝고 아래는 어둡게 깎고, 잔점과 가끔 흰 줄무늬를 넣는다.
// 그림(React)과 상관없는 계산만 여기에 둔다. n번째 돌의 자리와 모양은 늘 같다
// =======================================================================

// 정원 그림(gardenb, 1732×908) 좌표계
export const VIEW_W = 1732;
export const VIEW_H = 908;

// 돌이 놓일 수 있는 흙 화단(노란 테두리 안쪽)과, 비워 둬야 하는 꽃 구멍.
// 돌은 꽃보다 아래 층에 그려지므로 꽃을 덮지 않는다. 구멍 뒤쪽은 줄기와 잎에 가려지니 두지 않는다
const SOIL = { cx: 870, cy: 668, rx: 440, ry: 78 };
const HOLE = { cx: 877, cy: 630, rx: 150, ry: 54 };
// 휴대폰 세로 화면에서도 보이는 가운데 폭. 한 송이에 놓이는 돌은 모두 이 안에 들어간다
const NEAR = { left: 625, right: 1125 };
// 돌 반지름(그림 좌표 px). 화면이 꽉 찬 느낌이 들지 않도록 작게 두고, 돌 사이도 넉넉히 띄운다.
// 15개가 들어가도록 11개일 때(21~30)에서 큰 쪽만 조금 줄였다
// 처음 크기(21 · 8)의 90%
const PEBBLE_R = 18.9;
const PEBBLE_R_RANGE = 7.2;

export const KINDS = ['sun', 'water', 'air', 'soil'];
// 한 송이에 놓이는 돌은 15개. 그 뒤는 개발자 키로 몫보다 더 줄 때의 여분이라
// 화단 바깥쪽에 들어가는 만큼만 둔다. 여분 자리가 모자라면 그 돌은 놓이지 않는다
export const BLOOM_PEBBLES = 15;
export const SLOT_COUNT = 40;

// 같은 번호는 늘 같은 수를 낸다
const seeded = (n) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const inEllipse = (x, y, e, pad = 0) => ((x - e.cx) / (e.rx - pad)) ** 2 + ((y - e.cy) / (e.ry - pad * 0.35)) ** 2 <= 1;
// 원근 때문에 세로 거리는 눌려 보인다. 돌 사이를 잴 때 세로를 늘려 잰다
const apart = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.8) - (a.r + b.r);

// 먼저 화단을 돌 자리로 촘촘히 채우고(겹치지 않게), 그 자리들에 놓는 순서를 정한다.
// 순서는 이미 정한 자리들에서 가장 먼 자리를 하나씩 고르는 방식이라,
// 돌이 몇 개든 한쪽에 몰리지 않고 바닥 전체에 고르게 흩어져 있다.
// 화면 가운데 폭을 먼저 쓰고, 그래도 모자라면(개발자 키로 몫보다 더 줄 때) 바깥을 쓴다
function packSlots(withinNear, taken, seedBase) {
  const placed = [];
  for (let i = 0; i < 9000; i += 1) {
    const n = seedBase + i;
    const x = SOIL.cx - SOIL.rx + seeded(n * 3 + 1) * SOIL.rx * 2;
    const y = SOIL.cy - SOIL.ry + seeded(n * 3 + 2) * SOIL.ry * 2;
    const r = PEBBLE_R + seeded(n * 3 + 3) * PEBBLE_R_RANGE;
    if (!inEllipse(x, y, SOIL, r * 0.75)) continue;
    if (inEllipse(x, y, HOLE, -r * 0.8)) continue;
    if (y < HOLE.cy - 6 && Math.abs(x - HOLE.cx) < HOLE.rx + r) continue;
    const near = x - r >= NEAR.left && x + r <= NEAR.right;
    if (near !== withinNear) continue;
    const c = { x, y, r };
    if ([...taken, ...placed].every((other) => apart(other, c) >= 14)) placed.push(c);
  }
  return placed;
}

function spreadOrder(points, start) {
  const rest = [...points];
  const order = [];
  let from = start;
  while (rest.length) {
    let bestIndex = 0;
    let bestGap = -Infinity;
    rest.forEach((c, i) => {
      const gap = order.length
        ? Math.min(...order.map((o) => apart(o, c)))
        : -Math.hypot(c.x - from.x, (c.y - from.y) * 1.8);
      if (gap > bestGap) { bestGap = gap; bestIndex = i; }
    });
    from = rest[bestIndex];
    order.push(rest.splice(bestIndex, 1)[0]);
  }
  return order;
}

function buildSlots() {
  const near = packSlots(true, [], 1);
  const far = packSlots(false, near, 50000);
  // 첫 돌은 구멍 바로 앞에 놓인다
  return [...spreadOrder(near, { x: 876, y: 715 }), ...spreadOrder(far, { x: 876, y: 715 })]
    .slice(0, SLOT_COUNT)
    .map(({ x, y, r }) => ({ x, y, r }));
}
export const SLOTS = buildSlots();

// 요소마다 돌 빛깔 세 가지. 모두 흐리고 흙먼지가 낀 듯한 색이다
const PALETTE = {
  sun: ['#d8bb4e', '#cdaa45', '#e2c870'], // 누런 사암 — 빛의 노랑
  water: ['#86a3bf', '#7794b1', '#9cb4ca'], // 푸른 점판암 — 물의 파랑
  air: ['#7db66c', '#6ba65d', '#92c681'], // 초록 사문석 — 공기의 초록
  soil: ['#a9a59f', '#9a9691', '#b8b4ad'], // 화강암 — 흙의 회색
};

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (c, to, t) => {
  const a = hex(c);
  const b = hex(to);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(', ')})`;
};

// 둥글지만 반듯하지 않은 윤곽. 아홉 점을 조금씩 흔들고 부드럽게 잇는다
function outline(rx, ry, n) {
  const count = 9;
  const pts = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const k = 1 + (seeded(n * 31 + i) - 0.5) * 0.22;
    return [Math.cos(a) * rx * k, Math.sin(a) * ry * k];
  });
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d} Z`;
}

// 돌 하나의 모양과 빛깔. index는 SLOTS 번호
function pebbleAt(kind, index) {
  const slot = SLOTS[index];
  if (!slot) return null;
  const n = index + 7;
  const rx = slot.r;
  const ry = rx * (0.56 + seeded(n * 5) * 0.16);
  const base = PALETTE[kind][Math.floor(seeded(n * 7) * 3)];
  const speckles = Array.from({ length: 6 + Math.floor(seeded(n * 11) * 5) }, (_, i) => ({
    x: (seeded(n * 13 + i) - 0.5) * rx * 1.3,
    y: (seeded(n * 17 + i) - 0.5) * ry * 1.2,
    r: 1.1 + seeded(n * 19 + i) * 1.6,
    light: seeded(n * 23 + i) < 0.4,
  }));
  return {
    id: `${index}-${kind}`,
    x: slot.x,
    y: slot.y,
    rx,
    ry,
    rotate: (seeded(n * 3) - 0.5) * 24,
    d: outline(rx, ry, n),
    top: mix(base, '#ffffff', 0.28),
    body: base,
    bottom: mix(base, '#2b2219', 0.3),
    edge: mix(base, '#2b2219', 0.45),
    speckles,
    // 네 개 중 하나쯤은 흰 줄무늬(석영 띠)가 지나간다
    vein: seeded(n * 29) < 0.28 ? { y: (seeded(n * 37) - 0.5) * ry * 0.8, tilt: (seeded(n * 41) - 0.5) * ry * 0.9 } : null,
  };
}

// kinds: 놓인 차례대로의 요소 목록. n번째 돌은 n번째 자리에 놓인다.
// 자리는 이미 정한 자리들에서 가장 먼 순서라, 몇 개든 바닥에 고르게 흩어져 있다. 뒤(위)에 있는 돌부터 그린다
export function pebblesFrom(kinds) {
  return kinds
    .map((kind, i) => (KINDS.includes(kind) ? pebbleAt(kind, i) : null))
    .filter(Boolean)
    .sort((a, b) => a.y - b.y);
}

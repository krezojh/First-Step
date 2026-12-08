import test from 'node:test';
import assert from 'node:assert/strict';
import { toGray, sharpness, frameDiff, createAutoShutter } from '../shared/streamDetect.js';

const W = 96;
const H = 72;
// 회색 장면(RGBA). spot이 있으면 그 칸만 하얗게(전등처럼)
const scene = (level, spot = 0) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i += 1) {
    const v = i < spot ? 255 : level;
    data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
  }
  return data;
};
// 체크무늬(또렷한 장면). shift만큼 옆으로 밀면 다른 장면이 된다
const checker = (shift = 0, cell = 6) => {
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    g[y * W + x] = (Math.floor((x + shift) / cell) + Math.floor(y / cell)) % 2 ? 200 : 40;
  }
  return g;
};
const run = (det, frames) => frames.map((f) => det.push(f));

test('회색조로 바꾼다', () => {
  assert.equal(toGray(scene(80)).length, W * H);
  assert.equal(Math.round(toGray(scene(80))[0]), 80);
});

test('또렷함과 장면 차이를 잰다', () => {
  const flat = new Float32Array(W * H).fill(120);
  assert.ok(sharpness(checker(), W, H) > 1000);
  assert.ok(sharpness(flat, W, H) < 1);
  assert.equal(frameDiff(flat, flat), 0);
  assert.ok(frameDiff(checker(0), checker(3)) > 18);
});

test('자동 셔터: 멈춘 또렷한 장면에서 한 장, 같은 장면은 다시 보내지 않는다', () => {
  const shutter = createAutoShutter();
  const steady = (from, g) => Array.from({ length: 8 }, (_, i) => ({ t: from + i * 125, gray: g, sharp: sharpness(g, W, H) }));
  const first = run(shutter, steady(0, checker(0)));
  assert.equal(first.filter((r) => r === 'shoot').length, 1);
  // 3초 뒤에도 같은 장면이면 보내지 않는다
  assert.ok(!run(shutter, steady(4000, checker(0))).includes('shoot'));
  // 다른 장면으로 옮겨 멈추면 다시 보낸다
  shutter.push({ t: 5100, gray: checker(3), sharp: 2000 });
  assert.ok(run(shutter, steady(5200, checker(3))).includes('shoot'));
  assert.equal(shutter.shots, 2);
});

test('자동 셔터: 움직이거나 흐린 장면, 너무 잦은 전송, 정해진 수를 넘는 전송은 막는다', () => {
  const blurry = createAutoShutter();
  const flat = new Float32Array(W * H).fill(120);
  assert.ok(!run(blurry, Array.from({ length: 10 }, (_, i) => ({ t: i * 125, gray: flat, sharp: 0 }))).includes('shoot'));
  const moving = createAutoShutter();
  assert.ok(!run(moving, Array.from({ length: 10 }, (_, i) => ({ t: i * 125, gray: checker(i * 3), sharp: 2000 }))).includes('shoot'));
  const capped = createAutoShutter({ maxShots: 2, minGapMs: 0 });
  let t = 0;
  for (let k = 0; k < 4; k += 1) {
    const g = checker(k * 4);
    capped.push({ t, gray: g, sharp: 2000 }); t += 125;
    for (let i = 0; i < 8; i += 1) { capped.push({ t, gray: g, sharp: 2000 }); t += 125; }
  }
  assert.equal(capped.shots, 2);
  assert.equal(capped.exhausted, true);
});


test('자동 셔터: 센서가 있으면 화면 변화 대신 휴대폰의 멈춤으로 찍는다', () => {
  // 화면 속이 움직여도(사람, TV) 휴대폰이 멈췄으면 찍는다
  const scene = createAutoShutter();
  assert.ok(run(scene, Array.from({ length: 10 }, (_, i) => ({ t: i * 125, gray: checker(i * 3), sharp: 2000, still: true }))).includes('shoot'));
  // 화면이 그대로여도 휴대폰이 움직이는 중이면 찍지 않는다
  const hand = createAutoShutter();
  assert.ok(!run(hand, Array.from({ length: 10 }, (_, i) => ({ t: i * 125, gray: checker(), sharp: 2000, still: false }))).includes('shoot'));
});

test('자동 셔터: 카메라가 막 켜진 동안은 찍지 않는다', () => {
  const shutter = createAutoShutter({ stableMs: 450, warmupMs: 800 });
  const results = run(shutter, Array.from({ length: 14 }, (_, i) => ({ t: i * 125, gray: checker(), sharp: 2000, still: true })));
  const at = results.indexOf('shoot') * 125;
  assert.ok(at >= 800 + 450, `shot at ${at}ms`);
});

test('자동 셔터: 센서로 멈춘 게 확실하면 어두워 흐린 장면도 조금 더 기다린 뒤 찍는다', () => {
  const flat = new Float32Array(W * H).fill(30);
  const frames = (still) => Array.from({ length: 24 }, (_, i) => ({ t: i * 125, gray: flat, sharp: 0, still }));
  const dark = run(createAutoShutter({ stableMs: 450, lowLightMs: 1200 }), frames(true));
  assert.ok(dark.indexOf('shoot') * 125 >= 450 + 1200);
  // 센서가 없으면 흐린 장면은 그대로 막는다
  assert.ok(!run(createAutoShutter({ stableMs: 450 }), frames(undefined)).includes('shoot'));
});

test('자동 셔터: 멈춘 정도를 0에서 1로 알려 준다', () => {
  const shutter = createAutoShutter({ stableMs: 500 });
  shutter.push({ t: 0, gray: checker(), sharp: 2000, still: true });
  assert.equal(shutter.steadiness, 0);
  shutter.push({ t: 250, gray: checker(), sharp: 2000, still: true });
  assert.equal(shutter.steadiness, 0.5);
  shutter.push({ t: 375, gray: checker(), sharp: 2000, still: false });
  assert.equal(shutter.steadiness, 0);
});

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './App.css';
import MeditationMission from './MeditationMission.jsx';
import { MissionVerify } from './VerifyMissions.jsx';
import ResourceIcon from './ResourceIcon.jsx';
import { createMissionRecord } from '../shared/missionHistory.js';
import { RESOURCE_THEMES } from '../shared/resourceThemes.js';
import { emptyGarden, frameAt, GROWTH_HOURS, STAGE_FRAME } from '../shared/gardenState.js';
import gardenBackground from '../public/gardenb.png';

// 물뿌리개 그림(waterd.png)은 432x577 캔버스 안에서 x 18~393, y 148~433에만 그려져 있다.
// 빈 여백을 잘라 내고, 살수구(로즈, 원본 좌표 45,190)에서 물이 나오도록 비율을 미리 구해 둔다.
// 그림을 바꾸면 이 여섯 숫자만 다시 재면 된다
const CAN = { w: 432, h: 577, left: 18, top: 148, right: 393, bottom: 433, roseX: 45, roseY: 190 };
const CAN_W = CAN.right - CAN.left;
const CAN_H = CAN.bottom - CAN.top;
const pct = (value) => `${value * 100}%`;
// 흔들림 겹들은 모두 크기가 없는 기준점이어야 축이 밑동에 머문다
const SWAY_BOX = { position: 'absolute', left: 0, bottom: 0, width: 0, height: 0 };

// 정원의 공기는 뱃지 띠(위에서 86px, 높이 74px 남짓)가 끝나는 자리에서 시작한다.
// 반딧불이가 올라갈 수 있는 가장 높은 곳이 곧 띠의 아랫변이다
const GARDEN_AIR = {
  position: 'absolute',
  top: 'calc(162px + env(safe-area-inset-top, 0px))',
  left: 0, right: 0, bottom: 0,
  pointerEvents: 'none',
  zIndex: 6,
};

// 바람은 임의로 분다. 어디서 와서 어디로 가는지 알 수 없다는 것이 이 정원 공기의 규칙이라,
// 나비와 반딧불이의 자리·속도·경로는 고정값이 아니라 열 때마다 새로 뽑는다
const rand = (min, max) => min + Math.random() * (max - min);
const randSteps = (count, min, max) => Array.from({ length: count }, () => rand(min, max));
// 키프레임 간격까지 어긋나게 둔다. 고르게 놓으면 되풀이가 눈에 보인다
const randStops = (count) => Array.from({ length: count }, (_, i) => (
  i === 0 ? 0 : i === count - 1 ? 1 : i / (count - 1) + rand(-0.06, 0.06)
));

// 크레파스로 그린 나비. 뒤에서 비스듬히 본 구도라 몸통은 오른쪽 아래로 기울고
// 날개는 왼쪽 위로 솟는다. 앞날개는 짙은 바탕에 밝은 맥, 뒷날개는 밝은 바탕에 점.
// 정원 그림과 같은 결을 입도록 crayon-texture를 통과시킨다
// 다리는 그리지 않는다. 몸에서 뻗은 가는 선 여러 개가 벌레로 보이게 하는 가장 큰 이유다.
// 앞날개도 짙은 갈색이면 나방이 되므로 뒷날개와 같은 계열의 밝은 색으로 둔다
const BUTTERFLY_PALETTE = {
  butter: { fore: '#F0C95E', foreFar: '#D9AE43', hind: '#FAE7A8', hindFar: '#EDD68E', vein: '#C79B35', spot: '#D9A845', edge: '#A87C28', body: '#6B5324' },
  lilac: { fore: '#C9B2EC', foreFar: '#AE93DC', hind: '#EFE7FA', hindFar: '#DCCFF2', vein: '#9177C6', spot: '#AE92DC', edge: '#7D64AE', body: '#574571' },
};
const WING_FORE = 'M42,42 C40.5,27 37,11 30,3 C24.5,-2.8 13.5,-0.5 10.5,8 C7,18 21,34.5 37,41 Z';
const WING_HIND = 'M40,43 C31,46.5 15.5,45 8,37.5 C2,31.5 4.5,22 13,23.2 C23,24.6 34.5,35 39,41.5 Z';
const BUTTERFLY_BODY = 'M30,44.6 C33,41.4 42,40.6 46.4,42.2 C48.6,43 48.5,44.8 46.2,45.5 C41,47 33,47.2 30,44.6 Z';

const CrayonButterfly = ({ size, palette, flap, facingLeft }) => {
  const c = BUTTERFLY_PALETTE[palette] ?? BUTTERFLY_PALETTE.butter;
  return (
    // 뷰박스를 넉넉히 둬야 건너편 날개가 세워질 때 잘리지 않는다
    <svg viewBox="-6 -10 76 68" width={size} height={(size * 68) / 76} aria-hidden="true"
      style={{
        display: 'block',
        '--flap': `${flap}s`,
        transform: facingLeft ? 'scaleX(-1)' : 'none',
        filter: `url(#crayon-texture) drop-shadow(0 ${size * 0.035}px ${size * 0.055}px rgba(40, 34, 18, 0.26))`,
      }}>
      {/* 건너편 한 쌍. 늘 더 세워져 있고 덜 눕는다. 멀어서 조금 작고 색이 가라앉는다 */}
      <g className="bf-hind-far">
        <path d={WING_HIND} fill={c.hindFar} stroke={c.edge} strokeWidth="1" strokeLinejoin="round" />
      </g>
      <g className="bf-fore-far">
        <path d={WING_FORE} fill={c.foreFar} stroke={c.edge} strokeWidth="1" strokeLinejoin="round" />
        <g stroke={c.vein} strokeWidth="1.5" fill="none" opacity="0.4" strokeLinecap="round">
          <path d="M37,38 C34,27 31,16 28,7" />
        </g>
      </g>
      {/* 이쪽 한 쌍. 위에서 모였다가 바깥으로 벌어진다 */}
      <g className="bf-hind-near">
        <path d={WING_HIND} fill={c.hind} stroke={c.edge} strokeWidth="1.1" strokeLinejoin="round" />
        <g fill={c.spot} opacity="0.75">
          <circle cx="13.5" cy="33" r="2.4" />
          <circle cx="21" cy="37.5" r="2" />
          <circle cx="29" cy="41" r="1.5" />
        </g>
      </g>
      <g className="bf-fore-near">
        <path d={WING_FORE} fill={c.fore} stroke={c.edge} strokeWidth="1.1" strokeLinejoin="round" />
        <g stroke={c.vein} strokeWidth="1.6" fill="none" opacity="0.55" strokeLinecap="round">
          <path d="M37,38 C34,27 31,16 28,7" />
          <path d="M32,38 C27.5,29 23,20 19.5,12" />
        </g>
      </g>
      {/* 더듬이 둘만 남긴다 */}
      <g stroke={c.body} strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.85">
        <path d="M47,41 C52,37 56.5,34.4 59.5,33.2" />
        <path d="M47.5,42.6 C52.5,40.4 57,39.4 59.5,39.4" />
      </g>
      <circle cx="59.8" cy="33" r="1.2" fill={c.body} />
      <circle cx="59.8" cy="39.4" r="1.2" fill={c.body} />
      <path d={BUTTERFLY_BODY} fill={c.body} />
      <circle cx="46.8" cy="43.6" r="2.5" fill={c.body} />
    </svg>
  );
};

// 밤하늘의 별. 밤 가중치에 따라 드러나고 저마다 다른 박자로 깜빡인다
const NIGHT_STARS = [
  { id: 'st-1', left: 33.8, top: 7.7, size: 2.3, delay: 0.3, duration: 4.0 },
  { id: 'st-2', left: 37.6, top: 4.8, size: 2.1, delay: 0.1, duration: 3.7 },
  { id: 'st-3', left: 10.4, top: 5.8, size: 2.0, delay: 3.3, duration: 2.9 },
  { id: 'st-4', left: 24.5, top: 22.5, size: 2.7, delay: 2.3, duration: 3.6 },
  { id: 'st-5', left: 93.8, top: 4.4, size: 2.6, delay: 1.2, duration: 3.0 },
  { id: 'st-6', left: 14.8, top: 12.6, size: 2.5, delay: 0.7, duration: 4.1 },
  { id: 'st-7', left: 62.8, top: 14.5, size: 2.2, delay: 0.3, duration: 2.8 },
  { id: 'st-8', left: 22.9, top: 24.1, size: 2.0, delay: 1.3, duration: 4.1 },
  { id: 'st-9', left: 45.7, top: 12.3, size: 2.5, delay: 2.8, duration: 3.2 },
  { id: 'st-10', left: 56.8, top: 19.3, size: 2.6, delay: 2.9, duration: 3.3 },
  { id: 'st-11', left: 94.2, top: 6.7, size: 2.0, delay: 3.0, duration: 3.0 },
  { id: 'st-12', left: 49.0, top: 4.2, size: 2.3, delay: 3.1, duration: 4.1 },
  { id: 'st-13', left: 84.5, top: 12.7, size: 2.4, delay: 2.4, duration: 4.1 },
  { id: 'st-14', left: 46.0, top: 29.0, size: 2.7, delay: 1.9, duration: 4.3 },
  { id: 'st-15', left: 9.6, top: 24.7, size: 2.3, delay: 4.0, duration: 4.7 },
  { id: 'st-16', left: 30.2, top: 15.0, size: 2.3, delay: 0.1, duration: 3.8 },
  { id: 'st-17', left: 19.5, top: 6.6, size: 1.5, delay: 3.1, duration: 2.9 },
  { id: 'st-18', left: 26.8, top: 15.1, size: 2.6, delay: 0.3, duration: 3.8 },
];

// 흙 공급: 땅에 고인 양분이 무지갯빛 빛줄기가 되어 꽃으로 올라간다.
// 각 줄기는 흰 심에 색 번짐을 두른다. x는 밑동 중심에서의 좌우 거리(px)
const SOIL_RIBBONS = [
  // fx는 꽃 반폭에 대한 비율. 꽃이 클수록 빛도 넓게 퍼진다
  { id: 'sb-1', fx: -0.92, width: 20, hue: 42, delay: 0.00, duration: 1.75, sway: 14, reach: 0.60 },
  { id: 'sb-2', fx: -0.58, width: 26, hue: 96, delay: 0.34, duration: 1.95, sway: 10, reach: 0.82 },
  { id: 'sb-3', fx: -0.22, width: 30, hue: 152, delay: 0.14, duration: 2.05, sway: 6, reach: 0.98 },
  { id: 'sb-4', fx: 0.10, width: 34, hue: 198, delay: 0.52, duration: 2.15, sway: -4, reach: 1.00 },
  { id: 'sb-5', fx: 0.44, width: 27, hue: 258, delay: 0.26, duration: 1.90, sway: -9, reach: 0.86 },
  { id: 'sb-6', fx: 0.78, width: 21, hue: 300, delay: 0.66, duration: 1.70, sway: -13, reach: 0.68 },
  { id: 'sb-7', fx: -0.04, width: 38, hue: 338, delay: 0.80, duration: 2.25, sway: 2, reach: 0.92 },
];
// 빨려 올라가며 가운데로 모이는 알갱이
const SOIL_SPARKS = [
  // 올라가면서 꽃을 가로질러 반대편으로 감았다가 가운데로 모인다
  { id: 'sp-1', fx: -1.05, size: 7, hue: 40, delay: 0.00, duration: 1.70, reach: 0.78 },
  { id: 'sp-2', fx: -0.72, size: 5, hue: 86, delay: 0.42, duration: 1.95, reach: 0.95 },
  { id: 'sp-3', fx: -0.34, size: 6, hue: 150, delay: 0.76, duration: 1.80, reach: 0.88 },
  { id: 'sp-4', fx: 0.28, size: 5, hue: 196, delay: 0.20, duration: 2.00, reach: 0.98 },
  { id: 'sp-5', fx: 0.66, size: 7, hue: 262, delay: 0.58, duration: 1.75, reach: 0.82 },
  { id: 'sp-6', fx: 1.02, size: 4, hue: 320, delay: 0.90, duration: 1.90, reach: 0.92 },
  { id: 'sp-7', fx: -0.92, size: 5, hue: 348, delay: 1.12, duration: 1.85, reach: 0.72 },
  { id: 'sp-8', fx: 0.88, size: 6, hue: 18, delay: 0.34, duration: 2.05, reach: 0.86 },
];

const BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) ||
  (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL) ||
  '/';

const getRandom = (min, max) => Math.random() * (max - min) + min;

// 뱃지용 크레파스 팔레트 (꽃 그림의 손칠 톤에 맞춤)
const CRAYON_PAPER = '#fbf6ea';
const CRAYON_IDLE = '#a39c8c';

// 크레파스 빗금: 칠한 면 위에 비스듬한 결을 얹어 손으로 칠한 느낌을 낸다
const hatchCrayon = (ctx, shape, color, gap = 5, lineWidth = 1.3) => {
  ctx.save();
  ctx.clip(shape);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = -104; k < 104; k += gap) {
    ctx.moveTo(k, 104);
    ctx.lineTo(k + 104, 0);
  }
  ctx.stroke();
  ctx.restore();
};

// 크레파스 필터: 종이 결 사이로 흰 틈이 비치고, 윤곽이 손으로 그은 듯 살짝 흔들린다
const CrayonFilterDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
    <filter id="crayon-texture" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9 0.28" numOctaves="2" seed="7" result="grain" />
      <feColorMatrix in="grain" type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3 0 0 0 2.55" result="grainMask" />
      <feComposite in="SourceGraphic" in2="grainMask" operator="in" result="grained" />
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="3" result="warp" />
      <feDisplacementMap in="grained" in2="warp" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
);

// 뱃지 테두리: 크레파스로 두 번 겹쳐 그은 원
const CrayonRing = ({ color, strong }) => (
  <svg viewBox="0 0 104 104" aria-hidden="true"
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 3, filter: 'url(#crayon-texture)' }}>
    <circle cx="52" cy="52" r="49" fill="none" stroke={color} strokeWidth={strong ? 5 : 3.5} />
    <circle cx="52.8" cy="51.4" r="48.2" fill="none" stroke={color} strokeWidth={1.6} strokeOpacity="0.55" />
  </svg>
);

const crayonBadgeStyle = {
  position: 'relative',
  width: '104px',
  height: '104px',
  borderRadius: '50%',
  border: 'none',
  background: CRAYON_PAPER,
  cursor: 'pointer',
  padding: 0,
  overflow: 'hidden',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
};

const crayonLayerStyle = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  zIndex: 1,
  pointerEvents: 'none',
  filter: 'url(#crayon-texture)',
};

// =======================================================================
// 1. 파티클 정의
// =======================================================================
const UPDRAFT_STREAMS = Array.from({ length: 12 }, (_, i) => ({
  id: `updraft-${i}`,
  left: `${getRandom(25, 75)}%`,
  width: getRandom(1.5, 3.2),
  height: getRandom(120, 220),
  duration: getRandom(0.75, 1.1),
  delay: getRandom(0, 0.6),
}));

const RISING_SPORES = Array.from({ length: 18 }, (_, i) => ({
  id: `spore-${i}`,
  startX: getRandom(-80, 80),
  startY: getRandom(380, 480),
  endX: getRandom(-90, 90),
  endY: getRandom(50, 160),
  duration: getRandom(0.9, 1.4),
  delay: getRandom(0, 0.5),
  size: getRandom(3.5, 7),
}));

const EARTH_IMPACT_DUST = Array.from({ length: 24 }, (_, i) => ({
  id: `dust-${i}`,
  startX: getRandom(-110, 110),
  peakY: getRandom(-40, -110),
  endX: getRandom(-130, 130),
  duration: getRandom(0.45, 0.75),
  delay: getRandom(0, 0.4),
  size: getRandom(4, 9),
  color: ['#b45309', '#d97706', '#92400e', '#78350f', '#f59e0b', '#fef3c7'][i % 6],
}));

const HOLE_COUNT = 6;
const PARTICLES_PER_HOLE = 30;
const DURATION = 0.88;
const STEPS = 14;

// 물방울 파티클 크기 및 궤적 오프셋을 정확히 130% 스케일업
const WATER_PARTICLES = Array.from({ length: HOLE_COUNT * PARTICLES_PER_HOLE }, (_, index) => {
  const holeIndex = index % HOLE_COUNT;
  const stepIndex = Math.floor(index / HOLE_COUNT);
  const norm = (holeIndex / (HOLE_COUNT - 1)) * 2 - 1;

  const holeX = norm * 1.625 + getRandom(-0.78, 0.78);
  const holeY = norm * 8.45 + getRandom(-0.975, 0.975);
  const vx = (175 + Math.abs(norm) * 12 + getRandom(-12, 12)) * 0.65;
  const vy = (15 + norm * 18 + getRandom(-6, 6)) * 0.65;
  const gravity = (580 + getRandom(-25, 25)) * 0.65;

  const xFrames = [];
  const yFrames = [];
  for (let s = 0; s <= STEPS; s++) {
    const t = (s / STEPS) * DURATION;
    xFrames.push(holeX - vx * t);
    yFrames.push(holeY + vy * t + 0.5 * gravity * t * t);
  }

  const delay = (stepIndex / PARTICLES_PER_HOLE) * DURATION;

  return {
    id: index,
    holeX,
    holeY,
    xFrames,
    yFrames,
    delay,
    duration: DURATION,
    size: getRandom(1.69, 2.6), // 130% 확대 스케일 적용
  };
});

// 70% 수준으로 조정된 부드러운 물방울 궤적
const TRICKLE_DROPS = [
  { id: 'td-1', startX: 110, startY: 60, endY: 260, delay: 0.1, duration: 1.8 },
  { id: 'td-2', startX: 175, startY: 90, endY: 300, delay: 0.5, duration: 2.0 },
  { id: 'td-3', startX: 140, startY: 40, endY: 330, delay: 0.9, duration: 2.3 },
  { id: 'td-4', startX: 155, startY: 130, endY: 340, delay: 1.3, duration: 1.9 },
];

// 원소 뱃지 미션: 하나 완수할 때마다 뱃지가 (1 / 그릇 칸수)만큼 차오른다
// tier   1 누운 자리에서 · 2 일어나서 집 안에서 · 3 몸을 크게 쓰거나 집을 벗어나서
//        등장 확률만 조절한다. 어느 tier든 그릇을 똑같이 한 칸 채운다
// strand 같은 결에서 두 개를 동시에 추천하지 않기 위한 태그
// verify photo 사진 · capture 화면 캡처 · photoOrCapture 둘 중 하나
//        bracket 시종버튼 · timer 타이머 · note 메모 · record 녹음
//        steps 만보기 · beforeAfter 사진 두 장(전후)
// guide  인증 창에 뜨는 설명. 요구가 아니라 안내로 쓴다
// needs  그 환경이 없으면 목록에서 빠진다 (온보딩의 unavailableEnvironment)
// column: 뱃지 그리드에서의 칸 위치
const RESOURCE_MISSIONS = {
  water: {
    name: '물', column: 0, ...RESOURCE_THEMES.water,
    items: [
      { id: 'brush', label: '양치하기', tier: 1, strand: '씻기', verify: 'photo',
        guide: '칫솔모에 치약이나 거품이 보이게 찍어 주세요. 얼굴이나 입 안은 담지 않아도 돼요.' },
      { id: 'drink', label: '물 마시기', tier: 1, strand: '마시기', verify: 'photo',
        guide: '물이 담긴 컵이나 텀블러를 찍어 주세요. 조금만 남아 있어도 괜찮아요.' },
      { id: 'handwash', label: '손 씻기', tier: 1, strand: '씻기', verify: 'photo',
        guide: '비누든 젖은 손이든 세면대든, 씻은 흔적이 보이는 걸 한 장 담아 주세요.' },
      { id: 'rain', label: '비 오는 날', tier: 1, strand: '관찰', verify: 'capture',
        guide: '날씨 앱이나 뉴스에서 오늘 비 소식이 보이는 화면을 캡처해 올려 주세요.' },
      { id: 'droplet', label: '물방울 찾기', tier: 1, strand: '관찰', verify: 'photo',
        guide: '집 안 어디든 물방울이 맺힌 곳을 찾아 찍어 주세요. 컵 표면, 세면대, 창문 어디든 좋아요.' },
      { id: 'face', label: '세수하기', tier: 2, strand: '씻기', verify: 'bracket',
        guide: '시작을 누르고 세수한 뒤 돌아와 주세요. 찬물이든 따뜻한 물이든 괜찮아요.' },
      { id: 'laundry', label: '빨래하기', tier: 2, strand: '생활', verify: 'photo',
        guide: '돌리는 중인 세탁기나 손빨래한 모습을 한 장 담아 주세요. 한 가지만 빨아도 돼요.' },
      { id: 'wipe', label: '물티슈로 방 닦기', tier: 2, strand: '생활', verify: 'photo',
        guide: '닦은 자리나 쓴 물티슈를 찍어 주세요. 한 군데만 닦아도 충분해요.' },
      { id: 'dishes', label: '설거지하기', tier: 2, strand: '생활', verify: 'photo',
        guide: '씻어 둔 그릇이나 비워진 싱크대를 찍어 주세요. 하나만 씻어도 괜찮아요.' },
      { id: 'shower', label: '샤워하기', tier: 3, strand: '씻기', verify: 'bracket',
        guide: '시작을 누르고 폰은 두고 가세요. 끝나고 돌아와 눌러 주면 돼요.' },
      { id: 'hair', label: '머리 감기', tier: 3, strand: '씻기', verify: 'bracket',
        guide: '시작을 누르고 감은 뒤 돌아와 주세요. 말리지 않아도 괜찮아요.' },
    ],
  },
  sun: {
    name: '햇빛', column: 1, ...RESOURCE_THEMES.sun,
    items: [
      { id: 'curtain', label: '커튼 열기', tier: 1, strand: '아침', verify: 'photo', needs: 'window',
        guide: '커튼을 조금 열고 창문과 함께 찍어 주세요. 작은 틈이어도, 밤이어도 괜찮아요.' },
      { id: 'temperature', label: '기온 확인', tier: 1, strand: '아침', verify: 'capture',
        guide: '날씨 앱이나 뉴스에서 오늘 기온이 보이는 화면을 캡처해 올려 주세요.' },
      { id: 'lamp', label: '조명 켜기', tier: 1, strand: '조명', verify: 'photo',
        guide: '불을 켠 전등이나 스탠드를 찍어 주세요. 빛이 나오는 게 보이면 좋아요.' },
      { id: 'favorite', label: '마음에 드는 것', tier: 1, strand: '찾기', verify: 'photo',
        guide: '지금 눈에 들어오는 것 중 마음에 드는 걸 한 장 찍어 주세요. 무엇이든 괜찮아요.' },
      { id: 'windowview', label: '창밖 보기', tier: 2, strand: '창밖', verify: 'bracket', needs: 'window',
        guide: '시작을 누르고 창밖을 보다가 돌아와 주세요. 얼마나 보든 상관없어요.' },
      { id: 'game', label: '게임하기', tier: 2, strand: '즐기기', verify: 'photo',
        guide: '하고 있는 게임 화면을 한 장 담아 주세요. 쉬는 것도 돌봄이에요.' },
      { id: 'video', label: '영화·드라마·영상 보기', tier: 2, strand: '즐기기', verify: 'photoOrCapture',
        guide: '보고 있는 화면을 찍거나 캡처해 주세요. 끝까지 보지 않아도 돼요.' },
      { id: 'clothes', label: '옷 꺼내기', tier: 2, strand: '준비', verify: 'photo',
        guide: '입을 옷을 꺼내 두고 찍어 주세요. 갈아입지 않아도 괜찮아요.' },
      { id: 'diary', label: '오늘 기록', tier: 2, strand: '기록', verify: 'note',
        guide: '오늘 있었던 일이나 떠오르는 걸 한 줄만 적어도 돼요.' },
      { id: 'walk', label: '산책하기', tier: 3, strand: '외출', verify: 'photo',
        guide: '걷는 동안 눈에 들어온 걸 한 장 남겨 주세요. 멀리 가지 않아도 돼요.' },
    ],
  },
  air: {
    name: '공기', column: 2, ...RESOURCE_THEMES.air,
    items: [
      { id: 'openwindow', label: '창문 열기', tier: 1, strand: '환기', verify: 'photo', needs: 'window',
        guide: '열어 둔 창문을 한 장 찍어 주세요. 조금만 열어도 괜찮아요.' },
      { id: 'breathe', label: '심호흡 3번', tier: 1, strand: '숨', verify: 'timer', seconds: 30,
        guide: '천천히 세 번만 깊게 쉬어 보세요. 시간은 앱이 셀게요.' },
      { id: 'song', label: '노래 듣기', tier: 1, strand: '소리', verify: 'capture',
        guide: '음악 앱에서 노래를 재생하고, 재생 중인 화면을 캡처해 올려 주세요.' },
      { id: 'ceiling', label: '천장 보기', tier: 1, strand: '쉼', verify: 'photo',
        guide: '누운 자리에서 보이는 천장이나 벽을 그대로 찍어 주세요.' },
      { id: 'meditate', label: '1분 명상', tier: 2, strand: '숨', verify: 'timer', seconds: 60,
        guide: '눈을 감고 1분만 가만히 있어 보세요.' },
      { id: 'reading', label: '웹툰·만화·책 보기', tier: 2, strand: '즐기기', verify: 'photoOrCapture',
        guide: '보고 있는 쪽이나 화면을 한 장 담아 주세요. 한 편만 봐도 돼요.' },
      { id: 'sound', label: '소리 기록', tier: 2, strand: '소리', verify: 'record',
        guide: '지금 들리는 소리를 담아 보세요. 빗소리든 바깥 소리든 조용함이든 괜찮아요.' },
      { id: 'stretch', label: '스트레칭', tier: 2, strand: '움직임', verify: 'bracket',
        guide: '시작을 누르고 몸을 펴 보세요. 몇 분이든 괜찮아요.' },
      { id: 'steps', label: '100보 걷기', tier: 2, strand: '움직임', verify: 'steps', steps: 100,
        guide: '폰을 들고 걸으면 세어 볼게요. 집 안을 돌아도 돼요.' },
    ],
  },
  soil: {
    name: '흙', column: 3, ...RESOURCE_THEMES.soil,
    items: [
      { id: 'bed', label: '이불 정리', tier: 1, strand: '정리', verify: 'photo',
        guide: '정리한 자리를 한 장 찍어 주세요. 반듯하지 않아도 괜찮아요.' },
      { id: 'snack', label: '간식 먹기', tier: 1, strand: '먹기', verify: 'photo',
        guide: '먹을 것이나 먹은 자리를 한 장 담아 주세요. 뭐든 좋아요.' },
      { id: 'charge', label: '휴대폰 충전', tier: 1, strand: '생활', verify: 'capture',
        guide: '충전 중인 화면을 캡처해 올려 주세요.' },
      { id: 'tidy', label: '정리하기', tier: 2, strand: '정리', verify: 'beforeAfter',
        guide: '치우기 전과 치운 뒤를 한 장씩 담아 주세요. 한 군데만 해도 돼요.' },
      { id: 'meal', label: '밥 먹기', tier: 2, strand: '먹기', verify: 'photo',
        guide: '차린 밥상이나 먹고 있는 것을 한 장 찍어 주세요.' },
      { id: 'trash', label: '쓰레기 버리기', tier: 3, strand: '정리', verify: 'beforeAfter',
        guide: '버리기 전과 버린 뒤를 한 장씩 담아 주세요.' },
    ],
  },
};
// 받침 유무에 맞춰 조사를 붙인다 (물이/공기가, 햇빛을/공기를)
const withJosa = (word, withBatchim, withoutBatchim) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 !== 0 ? withBatchim : withoutBatchim);
};

const RESOURCE_KINDS = Object.keys(RESOURCE_MISSIONS);
const EMPTY_COUNTS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, 0]));
const EMPTY_FLAGS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, false]));
// ── 공급·그릇 표 ──────────────────────────────
// 상태는 6개(씨앗~만개), 요구는 5개다. 마지막 상태인 만개에는 요구가 없다
// 단계별 공급 합계: 2 · 5 · 5 · 8 · 8 = 28회
// 단계별 그릇 칸수: 1 · 2 · 2 · 2 · 3
// 단계별 미션 수  = 공급 × 그릇 = 2 + 10 + 10 + 16 + 24 = 62개
// 하루에 요소당 한 번만 공급하므로 주 요소의 11회가 만개까지의 최소 일수가 된다
const VESSEL = [1, 2, 2, 2, 3];
// 요소를 역할(주/보조/흙)로 두고, 꽃마다 어떤 요소가 그 역할을 맡는지만 바꾼다.
// 보조 둘은 요구량이 같고, 구분은 뱃지 배치 순서에만 쓴다.
// 흙은 역할 회전에 넣지 않는다. 어느 꽃에게나 같은 땅이다.
// 열 = 요구 번호(씨앗→새싹 … 반개→만개). 모든 열은 단조 비감소다.
const SUPPLY_SHAPE = {
  main: [1, 2, 2, 3, 3],   // 11회 · 24미션
  second: [0, 1, 1, 2, 2], //  6회 · 14미션
  third: [0, 1, 1, 2, 2],  //  6회 · 14미션
  soil: [1, 1, 1, 1, 1],   //  5회 · 10미션
};
const FLOWERS = {
  crocus: { name: '크로커스', art: 'crocus', main: 'water', second: 'air', third: 'sun' },
  daisy: { name: '데이지', art: 'bellis', main: 'sun', second: 'water', third: 'air' },
  anemone: { name: '아네모네', art: 'anemone', main: 'air', second: 'water', third: 'sun' },
};
const ROLES = ['main', 'second', 'third'];

// 단계가 오를수록 높은 tier가 섞여 나온다. 점수가 아니라 등장 확률이다
// 행 = 단계(씨앗~만개), 열 = tier 1·2·3. 0이면 그 단계에서는 아예 나오지 않는다
// 1단계만 → 2단계가 섞이고 → 봉오리에서 3단계가 처음 보인다
const TIER_WEIGHT = [
  [8, 0, 0], // 씨앗
  [6, 1, 0], // 새싹
  [3, 3, 0], // 줄기
  [2, 4, 1], // 봉오리
  [1, 3, 3], // 반개
  [1, 3, 3], // 만개
];

const STAGE_NAMES = ['🫘 씨앗 단계', '🌱 새싹 단계', '🌿 줄기 단계', '🌷 봉오리 단계', '🌸 반개 단계', '🌺 만개'];
const LAST_STAGE = STAGE_NAMES.length - 1;

// 꽃 성장 그림 1~13번 (public/{꽃}{n}.png). 꽃마다 13장씩 따로 있다
// 밑동(baseX)은 아래쪽 30% 구간의 알파 가중 가로 무게중심 = 뿌리목.
// 맨 아래 띠의 평균을 쓰면 잎이 한쪽으로 퍼진 그림에서 줄기가 구멍 밖으로 밀려난다.
// 모든 그림의 밑동을 같은 바닥점(PLANT_GROUND)에 맞추고 height(px)만큼 보이게 키운다
const PLANT_GROUND = 60;
const PLANT_ART = {
  crocus: {
    1: { size: [1254, 1254], baseX: 629, baseY: 1169, top: 895, height: 80 },
    2: { size: [1254, 1254], baseX: 644, baseY: 1112, top: 581, height: 110 },
    3: { size: [1254, 1254], baseX: 655, baseY: 1139, top: 517, height: 140 },
    4: { size: [1254, 1254], baseX: 683, baseY: 1130, top: 401, height: 170 },
    5: { size: [1254, 1254], baseX: 687, baseY: 1140, top: 321, height: 196 },
    6: { size: [1254, 1254], baseX: 688, baseY: 1142, top: 295, height: 216 },
    7: { size: [1254, 1254], baseX: 689, baseY: 1144, top: 292, height: 234 },
    8: { size: [1254, 1254], baseX: 695, baseY: 1149, top: 277, height: 250 },
    9: { size: [1254, 1254], baseX: 693, baseY: 1179, top: 237, height: 266 },
    10: { size: [1254, 1254], baseX: 698, baseY: 1185, top: 237, height: 282 },
    11: { size: [1254, 1254], baseX: 699, baseY: 1190, top: 228, height: 287.2 },
    12: { size: [1254, 1254], baseX: 699, baseY: 1188, top: 222, height: 293 },
    13: { size: [1254, 1254], baseX: 705, baseY: 1206, top: 156, height: 293 },
  },
  bellis: {
    1: { size: [1254, 1254], baseX: 662, baseY: 1176, top: 855, height: 42 },
    2: { size: [1254, 1254], baseX: 662, baseY: 1174, top: 815, height: 54 },
    3: { size: [1254, 1254], baseX: 662, baseY: 1177, top: 669, height: 76 },
    4: { size: [1254, 1254], baseX: 662, baseY: 1160, top: 599, height: 100 },
    5: { size: [1254, 1254], baseX: 662, baseY: 1165, top: 578, height: 112 },
    6: { size: [1254, 1254], baseX: 662, baseY: 1170, top: 499, height: 140 },
    7: { size: [1254, 1254], baseX: 662, baseY: 1177, top: 287, height: 165 },
    8: { size: [1254, 1254], baseX: 662, baseY: 1174, top: 190, height: 190 },
    9: { size: [1254, 1254], baseX: 662, baseY: 1175, top: 184, height: 218 },
    10: { size: [1254, 1254], baseX: 662, baseY: 1176, top: 169, height: 246 },
    11: { size: [1254, 1254], baseX: 662, baseY: 1175, top: 173, height: 248.3 },
    12: { size: [1254, 1254], baseX: 662, baseY: 1188, top: 156, height: 256.3 },
    13: { size: [1254, 1254], baseX: 662, baseY: 1184, top: 142, height: 258.8 },
  },
  anemone: {
    1: { size: [1254, 1254], baseX: 663, baseY: 1164, top: 927, height: 70 },
    2: { size: [1254, 1254], baseX: 663, baseY: 1172, top: 863, height: 95 },
    3: { size: [1254, 1254], baseX: 663, baseY: 1134, top: 603, height: 130 },
    4: { size: [1254, 1254], baseX: 663, baseY: 1160, top: 518, height: 165 },
    5: { size: [1254, 1254], baseX: 663, baseY: 1167, top: 84, height: 196 },
    6: { size: [1254, 1254], baseX: 663, baseY: 1170, top: 108, height: 216 },
    7: { size: [1254, 1254], baseX: 663, baseY: 1234, top: 93, height: 236 },
    8: { size: [1254, 1254], baseX: 663, baseY: 1190, top: 63, height: 254 },
    9: { size: [1254, 1254], baseX: 663, baseY: 1232, top: 51, height: 272 },
    10: { size: [1254, 1254], baseX: 663, baseY: 1234, top: 2, height: 288 },
    11: { size: [1254, 1254], baseX: 663, baseY: 1237, top: 8, height: 302 },
    12: { size: [1254, 1254], baseX: 663, baseY: 1253, top: 20, height: 312 },
    13: { size: [1024, 1024], baseX: 541, baseY: 981, top: 72, height: 320 },
  },
};
const getHourDistance = (h1, h2) => {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 24 - diff);
};

// 정원의 하루는 창밖의 하루와 같은 시각에 저물어야 한다. 해질녘을 18시 30분에
// 고정해 두면 일몰이 17시 33분인 11월 저녁 8시가 아직 노을로 보인다.
// 서울의 실제 일몰은 12월 17시 17분부터 6월 19시 56분까지 2시간 40분을 움직인다.
// NOAA 약식 태양 위치 계산. 위치 권한을 묻지 않도록 한국 좌표를 고정으로 둔다
const GARDEN_LAT = 37.5665;
const GARDEN_LON = 126.978;
const GARDEN_TZ = 9;
const sunTimes = (date) => {
  const yearStart = Date.UTC(date.getFullYear(), 0, 0);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOfYear = Math.round((today - yearStart) / 86400000);
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 0.5);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const lat = (GARDEN_LAT * Math.PI) / 180;
  const cosHour = Math.cos((90.833 * Math.PI) / 180) / (Math.cos(lat) * Math.cos(decl))
    - Math.tan(lat) * Math.tan(decl);
  // 백야·극야에서만 범위를 벗어난다. 그때는 6시·18시로 돌아간다
  const hourAngle = Math.abs(cosHour) > 1 ? 90 : (Math.acos(cosHour) * 180) / Math.PI;
  return {
    sunrise: (720 - 4 * (GARDEN_LON + hourAngle) - eqTime) / 60 + GARDEN_TZ,
    sunset: (720 - 4 * (GARDEN_LON - hourAngle) - eqTime) / 60 + GARDEN_TZ,
  };
};

const calculateWeight = (currentHour, centerHour, range) => {
  const dist = getHourDistance(currentHour, centerHour);
  if (dist >= range) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / range));
};

export default function App({ view = 'flower', flower = 'crocus', initialGarden, onGardenChange, children, onStageChange, currentHour, onOpenMissions, onMissionComplete, missionRequest, onMissionRequestHandled, unavailableEnvironment = [] }) {
  const [restored] = useState(() => initialGarden ?? emptyGarden());
  const resourceMissions = useMemo(() => {
    const blocked = new Set(unavailableEnvironment);
    return Object.fromEntries(Object.entries(RESOURCE_MISSIONS).map(([kind, config]) => [kind, {
      ...config,
      items: config.items.filter(item => !(item.needs && blocked.has(item.needs))),
    }]));
  }, [unavailableEnvironment]);
  const [stage, setStage] = useState(restored.stage);
  const [growthStartedAt, setGrowthStartedAt] = useState(restored.growthStartedAt);
  const [advanceAt, setAdvanceAt] = useState(restored.advanceAt);
  useEffect(() => { onStageChange?.(stage); }, [stage, onStageChange]);

  // [햇빛]
  const [sunExp, setSunExp] = useState(restored.resources.sun);
  const [isSunActive, setIsSunActive] = useState(false);
  const isChargingSunRef = useRef(false);
  const sunAmountRef = useRef(restored.resources.sun);
  const [sunCanvas, setSunCanvas] = useState(null);
  const sunFlareParticles = useRef([]);
  const [isSunFilling, setIsSunFilling] = useState(false);
  const pendingSunRef = useRef(0);

  // [물]
  const [waterExp, setWaterExp] = useState(restored.resources.water);
  const [isWaterActive, setIsWaterActive] = useState(false);
  const isChargingWaterRef = useRef(false);
  const [isWaterChargingState, setIsWaterChargingState] = useState(false);
  const [isMouseDown, setIsMouseDown] = useState(false);
  const [isEmittingWater, setIsEmittingWater] = useState(false);
  const [waterWaveStrength, setWaterWaveStrength] = useState(0);
  const [waterTime, setWaterTime] = useState(0);
  const [isWaterFilling, setIsWaterFilling] = useState(false);
  const pendingWaterRef = useRef(0);

  const isPouring = isWaterActive && isMouseDown;

  // [바람]
  const [lifeExp, setLifeExp] = useState(restored.resources.air);
  const [isWindActive, setIsWindActive] = useState(false);
  const isBlowingUpdraftRef = useRef(false);
  const airAmountRef = useRef(restored.resources.air);
  const [balloonCanvas, setBalloonCanvas] = useState(null);
  const balloonParticles = useRef([]);
  const [isAirFilling, setIsAirFilling] = useState(false);
  const pendingAirRef = useRef(0);

  // [흙]
  const [soilExp, setSoilExp] = useState(restored.resources.soil);
  const [isSoilActive, setIsSoilActive] = useState(false);
  const isChargingSoilRef = useRef(false);
  const soilCanvasRef = useRef(null);
  const soilTerrainCols = useRef(new Float32Array(104).fill(restored.resources.soil * 88 / 104));
  const soilParticles = useRef([]);
  // 꽃에게 건너가는 양분 알갱이와, 그 색을 차례로 돌리기 위한 색상값
  const soilMotes = useRef([]);
  const soilHue = useRef(0);
  const [isSoilFilling, setIsSoilFilling] = useState(false);
  const isSoilFillingRef = useRef(false);
  const pendingSoilRef = useRef(0);
  useEffect(() => { isSoilFillingRef.current = isSoilFilling; }, [isSoilFilling]);

  // [미션]
  const [openMission, setOpenMission] = useState(null);
  const [meditationOpen, setMeditationOpen] = useState(false);
  const [openVerify, setOpenVerify] = useState(null);
  const [doneMissions, setDoneMissions] = useState(restored.doneMissions);
  const [rewardedResource, setRewardedResource] = useState(null);
  useEffect(() => {
    if (!rewardedResource) return undefined;
    const timer = setTimeout(() => setRewardedResource(null), 850);
    return () => clearTimeout(timer);
  }, [rewardedResource]);
  useEffect(() => {
    if (!missionRequest) return;
    const kind = RESOURCE_KINDS.find((key) =>
      RESOURCE_MISSIONS[key].items.some((item) => item.id === missionRequest.missionId));
    if (kind) {
      const item = RESOURCE_MISSIONS[kind].items.find((entry) => entry.id === missionRequest.missionId);
      setOpenMission(kind);
      setOpenVerify({ kind, item });
    }
    onMissionRequestHandled?.(missionRequest.token);
  }, [missionRequest, onMissionRequestHandled]);
  const missionFill = {
    water: { pending: pendingWaterRef, setFilling: setIsWaterFilling, filling: isWaterFilling, exp: waterExp },
    sun: { pending: pendingSunRef, setFilling: setIsSunFilling, filling: isSunFilling, exp: sunExp },
    air: { pending: pendingAirRef, setFilling: setIsAirFilling, filling: isAirFilling, exp: lifeExp },
    soil: { pending: pendingSoilRef, setFilling: setIsSoilFilling, filling: isSoilFilling, exp: soilExp },
  };

  // 미션 완료 → 한 칸 몫을 채울 양으로 쌓아 두고, 각 뱃지 루프가 조금씩 흘려 넣는다
  const toggleMission = (kind, id, photo = null) => {
    if (doneMissions[kind].includes(id)) return;
    setDoneMissions((prev) => ({
      ...prev,
      [kind]: [...prev[kind], id],
    }));
    const { items } = resourceMissions[kind];
    onMissionComplete?.(createMissionRecord({
      missionId: id, kind, title: items.find(item => item.id === id).label, photo,
      method: items.find(item => item.id === id)?.verify ?? 'manual',
    }));
    const share = 100 / vesselSize;
    const { pending, exp } = missionFill[kind];
    if (doneMissions[kind].length + 1 >= vesselSize) {
      // 마지막 미션은 오차 없이 끝까지 가득 채운다
      pending.current = 101 - exp;
    } else {
      pending.current += share;
    }
    setRewardedResource(kind);
    missionFill[kind].setFilling(true);
  };

  // 가득 찬 원소를 쓰면 미션도 새로 시작
  const resetMissions = (kind) => {
    setOpenMission((open) => (open === kind ? null : open));
    setDoneMissions((prev) => ({ ...prev, [kind]: [] }));
    missionFill[kind].pending.current = 0;
    missionFill[kind].setFilling(false);
  };


  // 환경 및 시간
  const [mousePos, setMousePos] = useState({ x: -400, y: -400 });
  const [wetness, setWetness] = useState(0);
  const flowerRef = useRef(null);
  const sceneRef = useRef(null);
  const [flowerScale, setFlowerScale] = useState(1);
  const [flowerAnchor, setFlowerAnchor] = useState({ left: '50%', bottom: 0 });
  const [chargingResource, setChargingResource] = useState(null);
  const pourPointer = useRef(null);

  // 글로벌 마우스 좌표 추적 (물뿌리개 위치용)
  useEffect(() => {
    const handleMouseMove = (e) => {
      setMousePos({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const stopCharging = useCallback(() => {
    isChargingSunRef.current = false;
    isChargingWaterRef.current = false;
    isBlowingUpdraftRef.current = false;
    isChargingSoilRef.current = false;
    setIsWaterChargingState(false);
    setChargingResource(null);
  }, []);

  const stopPouring = useCallback(() => {
    setIsMouseDown(false);
    pourPointer.current = null;
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setFlowerScale(Math.min(1, (width - 32) / 300, (height - 40) / 420));
      // gardenb.png is centered with cover: its planting hole center is (875, 642).
      // Map that image point into the scene before anchoring every flower frame.
      const backgroundScale = Math.max(width / 1732, height / 908);
      setFlowerAnchor({
        left: width / 2 + (875 - 1732 / 2) * backgroundScale,
        bottom: height / 2 - (642 - 908 / 2) * backgroundScale,
      });
    });
    observer.observe(sceneRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const releaseInput = () => { stopCharging(); stopPouring(); };
    const onVisibility = () => { if (document.hidden) releaseInput(); };
    window.addEventListener('blur', releaseInput);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', releaseInput);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseInput();
    };
  }, [stopCharging, stopPouring]);

  // [꽃 그림] 지금 보이는 그림 번호 (0 = 없음)
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const growthRef = useRef(growthStartedAt);
  growthRef.current = growthStartedAt;

  const [plantFrame, setPlantFrame] = useState(() => frameAt(restored.stage, restored.growthStartedAt));

  // 단계를 바꾼다. 다음 그림까지 걸리는 시간은 GROWTH_HOURS가 정한다
  const goToStage = useCallback((nextStage) => {
    const prevStage = stageRef.current;
    setStage(nextStage);
    setAdvanceAt(null);
    const startedAt = Date.now();
    setGrowthStartedAt(nextStage === 0 ? null : startedAt);
    if (nextStage !== prevStage + 1 || (GROWTH_HOURS[prevStage] ?? 0) <= 0) {
      setPlantFrame(STAGE_FRAME[nextStage] ?? 0);
      return;
    }
    setPlantFrame(STAGE_FRAME[prevStage] ?? 0);
  }, []);

  // 1분마다, 그리고 화면이 다시 보일 때 경과 시간으로 그림을 다시 계산한다
  useEffect(() => {
    const tick = () => {
      setPlantFrame(frameAt(stage, growthStartedAt));
    };
    tick();
    const timer = setInterval(tick, 60000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stage, growthStartedAt]);

  // 그림이 바뀔 때 깜빡이지 않도록 고른 꽃의 그림을 미리 받아 둔다
  useEffect(() => {
    const art = FLOWERS[flower]?.art ?? FLOWERS.crocus.art;
    Object.keys(PLANT_ART[art]).forEach((frame) => { new Image().src = `${BASE_URL}${art}${frame}.png`; });
  }, [flower]);

  // [성장] 한 단계에서 네 원소를 각각 한 번씩 끝까지 주면 다음 단계로 자란다
  // supplying: 가득 채워 주기 시작한 원소 (도중에 멈춰도 이어서 줄 수 있음)
  // given: 이번 단계에 그 원소를 몇 번 주었는지
  const [supplying, setSupplying] = useState(restored.supplying);
  const [given, setGiven] = useState(restored.given);
  const flowerDef = FLOWERS[flower] ?? FLOWERS.crocus;
  // 요소 → 역할(main/second/third). 뱃지 순서와 공급 횟수가 여기서 나온다
  const roleOf = (kind) => (kind === 'soil'
    ? 'soil'
    : ROLES.find((role) => flowerDef[role] === kind) ?? 'third');
  // 뱃지 순서: 주 요소 → 보조 1 → 보조 2 → 흙
  const orderOf = (kind) => (kind === 'soil' ? ROLES.length : ROLES.indexOf(roleOf(kind)));
  const supplyNeeded = (kind) => SUPPLY_SHAPE[roleOf(kind)][stage] ?? 0;
  const supplyLocked = (kind) => supplyNeeded(kind) === 0;
  const supplyDone = (kind) => given[kind] >= supplyNeeded(kind);
  const vesselSize = VESSEL[stage] ?? 1;
  const givenCount = RESOURCE_KINDS.filter(supplyDone).length;

  const isFullyGrown = stage === LAST_STAGE;
  // 자라는 동안에는 공급을 열지 않는다. 미션은 할 수 있고 그릇에만 모인다
  const isGrowing = plantFrame < (STAGE_FRAME[stage] ?? 0);

  const resourceControl = {
    water: { active: isWaterActive, setActive: setIsWaterActive, exp: waterExp, onPause: stopPouring },
    sun: { active: isSunActive, setActive: setIsSunActive, exp: sunExp },
    air: { active: isWindActive, setActive: setIsWindActive, exp: lifeExp },
    soil: { active: isSoilActive, setActive: setIsSoilActive, exp: soilExp },
  };

  // 주던 원소가 바닥나면 '이번 단계에 줬음'으로 표시
  useEffect(() => {
    const status = {
      water: [waterExp, isWaterActive],
      sun: [sunExp, isSunActive],
      air: [lifeExp, isWindActive],
      soil: [soilExp, isSoilActive],
    };
    const finished = Object.keys(status).filter(
      (kind) => supplying[kind] && !status[kind][1] && status[kind][0] <= 0.5
    );
    if (!finished.length) return;
    setSupplying((prev) => ({ ...prev, ...Object.fromEntries(finished.map((kind) => [kind, false])) }));
    setGiven((prev) => ({ ...prev, ...Object.fromEntries(finished.map((kind) => [kind, (prev[kind] || 0) + 1])) }));
  }, [supplying, waterExp, isWaterActive, sunExp, isSunActive, lifeExp, isWindActive, soilExp, isSoilActive]);

  // 네 원소를 다 받으면 잠시 뒤 자동으로 성장 (마지막 단계에서는 그대로 머문다)
  useEffect(() => {
    if (givenCount < RESOURCE_KINDS.length || isFullyGrown) {
      if (advanceAt !== null) setAdvanceAt(null);
      return;
    }
    if (advanceAt === null) { setAdvanceAt(Date.now() + 700); return; }
    const timer = setTimeout(() => {
      goToStage(stageRef.current + 1);
      setGiven(EMPTY_COUNTS);
    }, Math.max(0, advanceAt - Date.now()));
    return () => clearTimeout(timer);
  }, [givenCount, isFullyGrown, goToStage, advanceAt]);

  // Persist logical balances, including rewards still moving through the visual
  // filling animation. A reload settles those rewards once instead of replaying
  // all of today's history (which could refill already consumed vessels).
  const latestGarden = useRef(null);
  const captureGarden = () => {
    const soilVolume = soilTerrainCols.current.reduce((sum, value) => sum + value, 0);
    const fallingSoil = soilParticles.current.reduce((sum, p) => sum + p.size * 0.95 * 2.72 / 88, 0);
    // Avoid Float32 soil rounding creating a fresh write on every restoration.
    const clamp = value => Math.round(Math.max(0, Math.min(100, value)) * 10000) / 10000;
    return { version: 1, stage, growthStartedAt, advanceAt, given, supplying, doneMissions,
      resources: { water: clamp(waterExp + pendingWaterRef.current),
        sun: clamp(sunAmountRef.current + pendingSunRef.current),
        air: clamp(airAmountRef.current + pendingAirRef.current),
        soil: clamp(soilVolume / 88 + fallingSoil + pendingSoilRef.current) } };
  };
  latestGarden.current = captureGarden;
  // Synchronous durable cache after each committed simulation update; remote writes
  // are coalesced by useGarden. Animation refs are sampled again before page exit.
  useEffect(() => { onGardenChange?.(captureGarden()); });
  useEffect(() => {
    const checkpoint = () => onGardenChange?.(latestGarden.current());
    const visible = () => { if (document.hidden) checkpoint(); };
    window.addEventListener('pagehide', checkpoint);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('pagehide', checkpoint);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [onGardenChange]);

  // 요소마다 지금 보여 줄 미션 3개.
  // 단계가 오를수록 높은 tier가 섞이고, 같은 결에서 두 개를 뽑지 않는다.
  // 날짜·단계·공급 횟수로 고정해서 한 그릇을 채우는 동안에는 같은 셋이 뜬다
  const missionSlate = useMemo(() => {
    const now = new Date();
    const day = now.getFullYear() * 372 + now.getMonth() * 31 + now.getDate();
    const weights = TIER_WEIGHT[stage] ?? TIER_WEIGHT[TIER_WEIGHT.length - 1];
    const weightOf = (item) => weights[item.tier - 1] ?? 0;
    return Object.fromEntries(RESOURCE_KINDS.map((kind) => {
      let seed = (day * 131 + stage * 17 + (given[kind] ?? 0) * 7 + kind.length * 101) % 233280;
      const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const pool = resourceMissions[kind].items;
      const picked = [];
      const usedStrands = new Set();
      while (picked.length < 3) {
        const fresh = pool.filter((item) => !picked.includes(item) && !usedStrands.has(item.strand));
        // 결이 모두 소진되면 결 제한을 풀어 빈 자리를 채운다
        const rest = fresh.length ? fresh : pool.filter((item) => !picked.includes(item));
        if (!rest.length) break;
        // 이 단계에서 확률이 0인 tier는 뽑지 않는다. 전부 0이면 가장 낮은 tier를 쓴다
        const open = rest.filter((item) => weightOf(item) > 0);
        const candidates = open.length ? open : [[...rest].sort((a, b) => a.tier - b.tier)[0]];
        const total = candidates.reduce((sum, item) => sum + Math.max(weightOf(item), 0.001), 0);
        let roll = random() * total;
        let chosen = candidates[candidates.length - 1];
        for (const item of candidates) {
          roll -= Math.max(weightOf(item), 0.001);
          if (roll <= 0) { chosen = item; break; }
        }
        picked.push(chosen);
        usedStrands.add(chosen.strand);
      }
      return [kind, picked];
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceMissions, stage, given]);

  // 요소를 고르지 않았을 때 보여 줄 추천 미션 3개.
  // 각 요소의 셋에서 아직 안 한 첫 미션을 하나씩 가져와, 주 요소부터 최대 3개를 보여 준다
  const recommendedMissions = useMemo(() => {
    const picked = [];
    [...RESOURCE_KINDS].sort((a, b) => orderOf(a) - orderOf(b)).forEach((kind) => {
      const need = SUPPLY_SHAPE[roleOf(kind)][stage] ?? 0;
      if (need > 0 && given[kind] >= need) return;
      if (doneMissions[kind].length >= (VESSEL[stage] ?? 1)) return;
      const next = (missionSlate[kind] ?? []).find((item) => !doneMissions[kind].includes(item.id));
      if (next) picked.push({ kind, ...next });
    });
    return picked.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionSlate, given, doneMissions, stage, flower]);

  // 지금은 줄 수 없는 뱃지를 눌렀을 때 잠깐 띄우는 안내.
  // 같은 문구를 다시 눌러도 뜨도록 누른 시각을 함께 담는다
  const [badgeNotice, setBadgeNotice] = useState(null);
  useEffect(() => {
    if (!badgeNotice) return undefined;
    const timer = setTimeout(() => setBadgeNotice(null), 2800);
    return () => clearTimeout(timer);
  }, [badgeNotice]);

  const supplyBlockedReason = (kind) => {
    const name = resourceMissions[kind].name;
    if (supplyLocked(kind)) return `지금은 꽃이 ${withJosa(name, '을', '를')} 받을 수 없어요. 그릇에 모아 두면 다음 단계에 줄 수 있어요`;
    if (isGrowing) return '꽃이 자라고 있어요. 다 자라면 다시 줄 수 있어요';
    if (supplyDone(kind)) return `이번 단계에는 ${withJosa(name, '을', '를')} 이미 줬어요. 다음 단계에 또 줄 수 있어요`;
    return null;
  };

  const handleBadgeClick = (kind) => {
    const { active, setActive, exp, onPause } = resourceControl[kind];
    const blocked = active ? null : supplyBlockedReason(kind);
    if (active) { setActive(false); onPause?.(); }
    // 줄 수 없는 이유를 말해 주고, 그 요소의 미션 목록을 함께 연다.
    // 미션은 언제든 할 수 있고 그릇에 모아 두었다가 다음 단계에 준다
    else if (blocked) {
      setBadgeNotice({ text: blocked, at: Date.now() });
      // 꽃 화면에서는 이유를 띄우고 미션 탭의 그 요소 목록으로 보낸다
      if (view === 'missions') setOpenMission((open) => (open === kind ? null : kind));
      else { setOpenMission(kind); onOpenMissions?.(); }
    }
    else if (supplying[kind] && exp > 0) setActive(true);
    else if (exp >= 99) {
      setActive(true);
      setSupplying((prev) => ({ ...prev, [kind]: true }));
      resetMissions(kind);
    }
    // 꽃 페이지에서 아직 못 주는 뱃지를 누르면 미션 탭의 그 요소 목록으로 간다
    else if (view !== 'missions') {
      setOpenMission(kind);
      onOpenMissions?.();
    }
    else setOpenMission((open) => (open === kind ? null : kind));
  };

  // 추천 카드와 미션 목록 체크박스가 같은 경로를 쓴다
  const startMissionItem = (kind, id) => {
    if (doneMissions[kind].includes(id)) return;
    const item = resourceMissions[kind].items.find((entry) => entry.id === id);
    if (!item) return;
    // 모든 미션이 같은 인증 창을 쓴다. AI 판정 여부는 창 안에서 갈린다
    if (kind === 'air' && id === 'meditate') setMeditationOpen(true);
    else setOpenVerify({ kind, item });
  };


  const badgeStatus = (kind) => {
    const { active, exp } = resourceControl[kind];
    if (active) return '사용 중, 눌러 중지';
    if (isGrowing) return `자라는 중, 눌러 ${resourceMissions[kind].name} 미션 보기`;
    if (supplyLocked(kind)) return `아직 줄 수 없어요, 눌러 ${resourceMissions[kind].name} 미션 보기`;
    if (supplyDone(kind)) return '이번 단계 완료';
    if (supplying[kind] && exp > 0) return '눌러 이어서 주기';
    if (exp >= 99) return '눌러 사용';
    return view === 'missions'
      ? `눌러 ${resourceMissions[kind].name} 미션 보기`
      : `${resourceMissions[kind].name} 모으는 중`;
  };

  const badgeAmount = (kind) => {
    const { active, exp } = resourceControl[kind];
    if (active) return '주는 중';
    if (supplyDone(kind) && !supplyLocked(kind)) return '완료';
    return `${Math.round(exp)}%`;
  };


  // 물 뱃지 유체 물리
  useEffect(() => {
    let animId;
    const loop = () => {
      setWaterTime((t) => t + 0.055);
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, []);

  useEffect(() => {
    let interval = null;
    let decayInterval = null;

    const isHoldCharging = isWaterChargingState && !isWaterActive;

    if (isHoldCharging || isWaterFilling) {
      setWaterWaveStrength(1);
      interval = setInterval(() => {
        if (isHoldCharging) {
          setWaterExp((prev) => Math.min(100, prev + 0.95));
          return;
        }
        const pending = pendingWaterRef.current;
        const step = Math.sign(pending) * Math.min(0.95, Math.abs(pending));
        pendingWaterRef.current = Math.abs(pending - step) < 0.001 ? 0 : pending - step;
        setWaterExp((prev) => Math.max(0, Math.min(100, prev + step)));
        if (pendingWaterRef.current === 0) setIsWaterFilling(false);
      }, 30);
    } else {
      decayInterval = setInterval(() => {
        setWaterWaveStrength((prev) => {
          if (prev <= 0.02) {
            clearInterval(decayInterval);
            return 0;
          }
          return prev * 0.92;
        });
      }, 40);
    }

    return () => {
      if (interval) clearInterval(interval);
      if (decayInterval) clearInterval(decayInterval);
    };
  }, [isWaterChargingState, isWaterActive, isWaterFilling]);

  useEffect(() => {
    let consumeInterval = null;
    if (isPouring) {
      setIsEmittingWater(true);
      setWaterWaveStrength(0.8);
      consumeInterval = setInterval(() => {
        setWaterExp((prev) => {
          const next = prev - 0.45;
          if (next <= 0) {
            setIsWaterActive(false);
            setIsEmittingWater(false);
            clearInterval(consumeInterval);
            return 0;
          }
          return next;
        });
      }, 40);
    } else {
      setIsEmittingWater(false);
    }

    return () => {
      if (consumeInterval) clearInterval(consumeInterval);
    };
  }, [isPouring]);

  // 햇빛 뱃지 캔버스
  useEffect(() => {
    const canvas = sunCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = 104;
    const height = 104;
    const centerX = 52;
    const centerY = 52;
    const orbRadius = 52;
    let frameCount = 0;
    let animId;

    const animateSun = () => {
      ctx.clearRect(0, 0, width, height);

      const isHoldCharging = isChargingSunRef.current && !isSunActive;
      const pending = pendingSunRef.current;

      if (isHoldCharging) {
        sunAmountRef.current = Math.min(100, sunAmountRef.current + 0.65);
      } else if (pending !== 0) {
        // 미션 보상: 쌓아 둔 몫을 충전과 같은 속도로 흘려 넣는다
        const step = Math.sign(pending) * Math.min(0.65, Math.abs(pending));
        pendingSunRef.current = Math.abs(pending - step) < 0.001 ? 0 : pending - step;
        sunAmountRef.current = Math.max(0, Math.min(100, sunAmountRef.current + step));
        if (pendingSunRef.current === 0) setIsSunFilling(false);
      }

      if (isHoldCharging || pending > 0) {
        if (Math.random() < 0.65) {
          const angle = Math.random() * Math.PI * 2;
          const speed = Math.random() * 1.8 + 1.0;
          sunFlareParticles.current.push({
            x: centerX + Math.cos(angle) * (6 + (sunAmountRef.current / 100) * 16),
            y: centerY + Math.sin(angle) * (6 + (sunAmountRef.current / 100) * 16),
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1.0,
            size: Math.random() * 1.4 + 0.8,
            color: Math.random() > 0.4 ? '#f6c73b' : '#e8892b',
          });
        }
      }


      const p = sunAmountRef.current / 100;

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, orbRadius, 0, Math.PI * 2);
      ctx.clip();

      if (p > 0.001) {
        const time = frameCount * 0.035;
        const coreRadius = 7 + Math.pow(p, 0.95) * 47;
        ctx.lineCap = 'round';

        // 바깥 광선: 주황 크레파스 획
        const rayCount1 = 16;
        const maxRayLen1 = 16 + p * 40;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(time * 0.6);
        ctx.strokeStyle = `rgba(232, 137, 43, ${0.9 * Math.min(1, p * 3)})`;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        for (let i = 0; i < rayCount1; i++) {
          const angle = (i / rayCount1) * Math.PI * 2;
          const wobble = Math.sin(time * 3 + i) * 3.0 * p;
          const len = maxRayLen1 + wobble;
          ctx.moveTo(Math.cos(angle) * coreRadius * 0.7, Math.sin(angle) * coreRadius * 0.7);
          ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
        }
        ctx.stroke();
        ctx.restore();

        // 안쪽 광선: 노랑 크레파스 획
        const rayCount2 = 12;
        const maxRayLen2 = 12 + p * 32;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(-time * 0.9);
        ctx.strokeStyle = `rgba(246, 199, 59, ${0.95 * Math.min(1, p * 3)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i < rayCount2; i++) {
          const angle = (i / rayCount2) * Math.PI * 2;
          const wobble = Math.cos(time * 4 + i) * 2.2 * p;
          const len = maxRayLen2 + wobble;
          ctx.moveTo(Math.cos(angle) * coreRadius * 0.7, Math.sin(angle) * coreRadius * 0.7);
          ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
        }
        ctx.stroke();
        ctx.restore();

        // 은은한 햇무리: 연노랑으로 한 번 문지른 면
        const auraRadius = 14 + p * 45;
        ctx.fillStyle = `rgba(250, 214, 110, ${0.4 * p})`;
        ctx.beginPath();
        ctx.arc(centerX, centerY, auraRadius, 0, Math.PI * 2);
        ctx.fill();

        // 해 본체: 노랑 바탕 + 주황 빗금 + 주황 테두리
        const core = new Path2D();
        core.arc(centerX, centerY, coreRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#f9c93c';
        ctx.fill(core);
        ctx.fillStyle = 'rgba(253, 232, 150, 0.85)';
        ctx.beginPath();
        ctx.arc(centerX - coreRadius * 0.25, centerY - coreRadius * 0.25, coreRadius * 0.5, 0, Math.PI * 2);
        ctx.fill();
        hatchCrayon(ctx, core, 'rgba(232, 137, 43, 0.4)', 5, 1.4);
        ctx.strokeStyle = '#e8892b';
        ctx.lineWidth = 3;
        ctx.stroke(core);
      }

      for (let i = sunFlareParticles.current.length - 1; i >= 0; i--) {
        const pt = sunFlareParticles.current[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.life -= 0.045;

        if (pt.life <= 0) {
          sunFlareParticles.current.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = pt.life * 0.85;
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }

      ctx.restore();

      if (frameCount % 3 === 0) {
        setSunExp(sunAmountRef.current);
      }
      frameCount++;

      animId = requestAnimationFrame(animateSun);
    };

    animId = requestAnimationFrame(animateSun);
    return () => cancelAnimationFrame(animId);
  }, [sunCanvas, isSunActive, view]);

  // 바람 뱃지 캔버스
  useEffect(() => {
    const canvas = balloonCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = 104;
    const height = 104;
    const centerX = 52;
    const centerY = 52;
    const containerRadius = 52;
    let frameCount = 0;
    let animId;

    const animateBalloon = () => {
      ctx.clearRect(0, 0, width, height);

      const isHoldCharging = isBlowingUpdraftRef.current && !isWindActive;
      const pending = pendingAirRef.current;

      if (isHoldCharging) {
        airAmountRef.current = Math.min(100, airAmountRef.current + 0.65);
      } else if (pending !== 0) {
        // 미션 보상: 쌓아 둔 몫을 충전과 같은 속도로 불어 넣는다
        const step = Math.sign(pending) * Math.min(0.65, Math.abs(pending));
        pendingAirRef.current = Math.abs(pending - step) < 0.001 ? 0 : pending - step;
        airAmountRef.current = Math.max(0, Math.min(100, airAmountRef.current + step));
        if (pendingAirRef.current === 0) setIsAirFilling(false);
      }

      if (isHoldCharging || pending > 0) {
        if (airAmountRef.current < 99 && Math.random() < 0.6) {
          balloonParticles.current.push({
            x: 3,
            y: centerY + (Math.random() - 0.5) * 3,
            vx: Math.random() * 1.5 + 1.0,
            vy: (Math.random() - 0.5) * 0.8,
            life: 1.0,
            size: Math.random() * 1.2 + 0.6,
          });
        }
      }


      const p = airAmountRef.current / 100;

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, containerRadius, 0, Math.PI * 2);
      ctx.clip();

      if (p > 0.0005) {
        const nozzleX = 0;
        const nozzleY = centerY;

        const wobble = isBlowingUpdraftRef.current && p < 0.98
          ? Math.sin(frameCount * 0.5) * 0.6 * (1 - p * 0.8)
          : 0;

        const balloonRadius = (3 + (containerRadius - 3) * Math.pow(p, 0.72)) + wobble;
        const sphereCenterX = nozzleX + balloonRadius * (0.88 + 0.12 * p);
        const sphereCenterY = centerY;
        const neckRadius = 1.5 + p * 6;

        const numPoints = 64;
        const points = [];

        for (let i = 0; i <= numPoints; i++) {
          const angle = (i / numPoints) * Math.PI * 2 - Math.PI;
          let px = sphereCenterX + balloonRadius * Math.cos(angle);
          let py = sphereCenterY + balloonRadius * Math.sin(angle);

          const angleDiff = Math.abs(angle);
          if (angleDiff > Math.PI * 0.55) {
            const factor = Math.pow((angleDiff - Math.PI * 0.55) / (Math.PI * 0.45), 2.2);
            px = px * (1 - factor) + nozzleX * factor;
            const targetY = angle < 0 ? nozzleY - neckRadius : nozzleY + neckRadius;
            py = py * (1 - factor) + targetY * factor;
          }

          points.push({ x: px, y: py });
        }

        const balloon = new Path2D();
        balloon.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          const xc = (points[i].x + points[i - 1].x) / 2;
          const yc = (points[i].y + points[i - 1].y) / 2;
          balloon.quadraticCurveTo(points[i - 1].x, points[i - 1].y, xc, yc);
        }
        balloon.lineTo(points[points.length - 1].x, points[points.length - 1].y);
        balloon.closePath();

        const lightOffsetX = sphereCenterX - balloonRadius * 0.25;
        const lightOffsetY = sphereCenterY - balloonRadius * 0.25;

        // 연두 크레파스 바탕 + 초록 빗금 + 진초록 테두리
        ctx.fillStyle = '#8fce8f';
        ctx.fill(balloon);
        hatchCrayon(ctx, balloon, 'rgba(63, 143, 90, 0.4)', 5, 1.4);
        ctx.strokeStyle = '#3f8f5a';
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.stroke(balloon);

        if (balloonRadius > 8) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(
            lightOffsetX,
            lightOffsetY,
            Math.max(1.5, balloonRadius * 0.32),
            Math.max(1.0, balloonRadius * 0.22),
            -Math.PI / 10,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = `rgba(251, 246, 234, ${Math.max(0.35, 0.8 - p * 0.3)})`;
          ctx.fill();
          ctx.restore();
        }

        if (p < 0.98) {
          ctx.beginPath();
          ctx.ellipse(1.5, centerY, 1.8, Math.min(10, 2 + p * 8), 0, 0, Math.PI * 2);
          ctx.fillStyle = '#3f8f5a';
          ctx.fill();
        }
      }

      for (let i = balloonParticles.current.length - 1; i >= 0; i--) {
        let pt = balloonParticles.current[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.life -= 0.04;

        if (pt.life <= 0) {
          balloonParticles.current.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(111, 160, 190, ${pt.life * 0.8})`;
        ctx.fill();
      }

      ctx.restore();

      if (frameCount % 3 === 0) {
        setLifeExp(airAmountRef.current);
      }
      frameCount++;

      animId = requestAnimationFrame(animateBalloon);
    };

    animId = requestAnimationFrame(animateBalloon);
    return () => cancelAnimationFrame(animId);
  }, [balloonCanvas, isWindActive, view]);

  // 흙 뱃지 캔버스
  useEffect(() => {
    const canvas = soilCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = 104;
    const height = 104;
    let frameCount = 0;
    let animId;

    const animateSoil = () => {
      ctx.clearRect(0, 0, width, height);

      const MAX_VOL = 8800;
      const soilLevel = () => {
        let vol = 0;
        for (let i = 0; i < width; i++) vol += soilTerrainCols.current[i];
        return (vol / MAX_VOL) * 100;
      };

      // 흙 한 알이 쌓이면 늘어나는 양(%) — 주변 칸까지 퍼지는 몫 포함, 가장자리 손실 보정
      const grainLevel = (size) => ((size * 0.95 * 2.72) / MAX_VOL) * 100;

      // budget(%)이 주어지면 그만큼만 뿌리고, 실제로 뿌린 양을 돌려준다
      const spawnSoil = (currentLevel, budget = Infinity) => {
        let shiftProgress = Math.max(0, (currentLevel - 70) / 30);
        let moveDistance = 45 * (4 / 3);
        let baseX = 7 + shiftProgress * moveDistance;
        let vxDir = 1 - shiftProgress * (4 / 3);
        let used = 0;

        // 채우는 속도는 한 번에 뿌리는 알갱이 수가 정한다. 주는 속도(0.35)는 그대로 둔다
        for (let i = 0; i < 16 && used < budget; i++) {
          const size = Math.random() * 0.45 + 0.65;
          soilParticles.current.push({
            x: Math.random() * 8 + (baseX - 4),
            y: -6,
            vx: (Math.random() * 1.0 + 1.2) * vxDir + (Math.random() - 0.5) * shiftProgress * 0.5,
            vy: Math.random() * 1.2 + 1.0,
            state: 'fall',
            size,
          });
          used += grainLevel(size);
        }
        return used;
      };

      if (isChargingSoilRef.current && !isSoilActive) {
        let currentVol = 0;
        for (let i = 0; i < width; i++) {
          currentVol += Math.min(height, soilTerrainCols.current[i]);
        }
        let currentLevel = Math.min(100, (currentVol / MAX_VOL) * 100);

        if (currentLevel < 100) spawnSoil(currentLevel);
      } else if (!isSoilActive && pendingSoilRef.current > 0) {
        // 미션 보상: 한 칸 몫만큼의 흙만 뿌린다 (뿌린 양을 몫에서 차감)
        const level = soilLevel();
        pendingSoilRef.current = level >= 100
          ? 0
          : Math.max(0, pendingSoilRef.current - spawnSoil(level, pendingSoilRef.current));
      } else if (!isSoilActive && pendingSoilRef.current === 0 && isSoilFillingRef.current
        && !soilParticles.current.some((p) => p.state === 'fall')) {
        // 뿌린 흙이 다 내려앉으면 채우기 끝
        setIsSoilFilling(false);
      } else if (!isSoilActive && pendingSoilRef.current < 0) {
        // 미션 해제: 한 칸 몫만큼 흙을 고르게 걷어낸다
        const before = soilLevel();
        for (let i = 0; i < width; i++) {
          soilTerrainCols.current[i] = Math.max(0, soilTerrainCols.current[i] - 0.35);
        }
        const removed = before - soilLevel();
        pendingSoilRef.current = removed > 0 ? Math.min(0, pendingSoilRef.current + removed) : 0;
        if (pendingSoilRef.current === 0) setIsSoilFilling(false);
      }

      if (isSoilActive) {
        for (let i = 0; i < width; i++) {
          soilTerrainCols.current[i] = Math.max(0, soilTerrainCols.current[i] - 0.35);
        }
        let currentVol = 0;
        for (let i = 0; i < width; i++) {
          currentVol += soilTerrainCols.current[i];
        }
        if (currentVol <= 50) {
          setIsSoilActive(false);
          soilTerrainCols.current.fill(0);
        }
        // 양분이 꽃에게 건너간다. 흙 표면에서 무지갯빛 알갱이가 하나씩 천천히 떠오른다.
        // 색을 무작위로 뿌리지 않고 차례로 돌려서, 어지럽지 않고 한 줄기 빛처럼 보이게 한다
        if (currentVol > 0 && soilMotes.current.length < 12 && Math.random() < 0.3) {
          const sx = 10 + Math.random() * Math.max(1, width - 20);
          soilHue.current = (soilHue.current + 47) % 360;
          soilMotes.current.push({
            baseX: sx,
            x: sx,
            y: height - (soilTerrainCols.current[Math.floor(sx)] || 0) - 1,
            r: Math.random() * 0.7 + 1.1,
            vy: -(Math.random() * 0.14 + 0.44),
            sway: Math.random() * 2.6 + 1.8,
            phase: Math.random() * Math.PI * 2,
            hue: soilHue.current,
            life: 120,
            born: 120,
          });
        }
      }

      for (let i = soilParticles.current.length - 1; i >= 0; i--) {
        let p = soilParticles.current[i];

        if (p.state === 'fall') {
          p.vy += 0.28;
          p.x += p.vx;
          p.y += p.vy;

          if (p.x < 0) { p.x = 0; p.vx *= -0.3; }
          if (p.x >= width) { p.x = width - 1; p.vx *= -0.3; }

          let ix = Math.floor(p.x);
          let groundY = height - (soilTerrainCols.current[ix] || 0);

          if (p.y >= groundY) {
            p.y = groundY;
            p.state = 'slide';
            p.vx = 0;
            p.vy = 0;
          }
        } else if (p.state === 'slide') {
          let ix = Math.floor(p.x);
          let h = soilTerrainCols.current[ix] || 0;
          let hL = ix > 0 ? soilTerrainCols.current[ix - 1] : h;
          let hR = ix < width - 1 ? soilTerrainCols.current[ix + 1] : h;

          let diffL = h - hL;
          let diffR = h - hR;
          const REPOSE_ANGLE = 0.03;

          if (Math.max(diffL, diffR) > REPOSE_ANGLE) {
            if (diffL > diffR && ix > 0) p.x -= 2.2;
            else if (diffR > diffL && ix < width - 1) p.x += 2.2;
            else p.x += (Math.random() > 0.5 && ix < width - 1 ? 2.2 : (ix > 0 ? -2.2 : 0));

            p.x = Math.max(0, Math.min(width - 1, p.x));
            p.y = height - (soilTerrainCols.current[Math.floor(p.x)] || 0);
          } else {
            let vol = p.size * 0.95;
            if (h < height + 25) {
              soilTerrainCols.current[ix] += vol;
              if (ix - 1 >= 0) soilTerrainCols.current[ix - 1] += vol * 0.6;
              if (ix + 1 < width) soilTerrainCols.current[ix + 1] += vol * 0.6;
              if (ix - 2 >= 0) soilTerrainCols.current[ix - 2] += vol * 0.3;
              if (ix + 2 < width) soilTerrainCols.current[ix + 2] += vol * 0.3;
            }
            soilParticles.current.splice(i, 1);
          }
        }
      }

      const drawSmoothedTerrain = (fillColor, scaleY, offsetHeight) => {
        const terrain = new Path2D();
        terrain.moveTo(0, height);

        for (let i = 0; i < width; i++) {
          let sum = 0;
          let count = 0;
          for (let j = -4; j <= 4; j++) {
            let idx = i + j;
            if (idx >= 0 && idx < width) sum += soilTerrainCols.current[idx];
            else if (idx < 0) sum += soilTerrainCols.current[0];
            else sum += soilTerrainCols.current[width - 1];
            count++;
          }
          let avgHeight = sum / count;
          terrain.lineTo(i, height - avgHeight * scaleY + offsetHeight);
        }
        terrain.lineTo(width, height);
        terrain.closePath();
        ctx.fillStyle = fillColor;
        ctx.fill(terrain);
        return terrain;
      };

      // 갈색 크레파스 세 겹 + 맨 위 겹에 빗금
      drawSmoothedTerrain('#4b2d1a', 1.05, -2);
      drawSmoothedTerrain('#6f4526', 1.0, 0);
      const topSoil = drawSmoothedTerrain('#95643a', 0.9, 3);
      hatchCrayon(ctx, topSoil, 'rgba(58, 34, 18, 0.28)', 5, 1.4);

      // 떨어지는 흙 알갱이는 한 가지 색으로 차분하게
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#7a4d2c';
      ctx.beginPath();
      for (let p of soilParticles.current) {
        ctx.moveTo(p.x, p.y);
        if (p.state === 'fall') ctx.lineTo(p.x - p.vx * 1.2, p.y - p.vy * 1.2);
        else ctx.lineTo(p.x + p.size, p.y);
      }
      ctx.stroke();

      // 떠오르는 양분 알갱이. 부드러운 빛무리를 깔고 그 위에 밝은 심을 둔다
      for (let i = soilMotes.current.length - 1; i >= 0; i--) {
        const mote = soilMotes.current[i];
        mote.life -= 1;
        if (mote.life <= 0) { soilMotes.current.splice(i, 1); continue; }
        mote.y += mote.vy;
        mote.phase += 0.055;
        mote.x = mote.baseX + Math.sin(mote.phase) * mote.sway;
        // 떠오르면서 서서히 피었다가 잦아든다
        const alpha = Math.sin((mote.life / mote.born) * Math.PI) * 0.92;
        const halo = mote.r * 3.4;
        const glow = ctx.createRadialGradient(mote.x, mote.y, 0, mote.x, mote.y, halo);
        glow.addColorStop(0, `hsla(${mote.hue}, 92%, 80%, ${alpha * 0.85})`);
        glow.addColorStop(0.42, `hsla(${mote.hue}, 88%, 64%, ${alpha * 0.34})`);
        glow.addColorStop(1, `hsla(${mote.hue}, 88%, 64%, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, halo, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${mote.hue}, 96%, 90%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (frameCount % 3 === 0) {
        let totalVol = 0;
        for (let i = 0; i < width; i++) totalVol += soilTerrainCols.current[i];
        setSoilExp(Math.min(100, (totalVol / 8800) * 100));
      }
      frameCount++;

      animId = requestAnimationFrame(animateSoil);
    };

    animId = requestAnimationFrame(animateSoil);
    return () => cancelAnimationFrame(animId);
  }, [isSoilActive, view]);

  // 키보드 리스너 (개발용 단축키)
  // W 물 · L 햇빛 · R 공기 · S 흙: 미션·공급 과정 없이 그 원소를 바로 '이번 단계에 줬음'으로 처리
  // G: 자라는 중의 기다림을 그림 한 장만큼 건너뛴다 (단계는 올리지 않는다)
  // H: 공급과 기다림을 건너뛰고 바로 다음 단계로 (그 단계 그림까지 다 자란 상태)
  // 2: 이번 단계의 공급 기록을 지워 다시 공급할 수 있게
  useEffect(() => {
    const SUPPLY_KEYS = { w: 'water', 'ㅈ': 'water', l: 'sun', 'ㅣ': 'sun',
      r: 'air', 'ㄱ': 'air', s: 'soil', 'ㄴ': 'soil' };

    const completeSupply = (kind) => {
      if (kind === 'water') {
        setIsWaterActive(false);
        setIsMouseDown(false);
        setWaterExp(0);
        pendingWaterRef.current = 0;
        setIsWaterFilling(false);
      } else if (kind === 'sun') {
        setIsSunActive(false);
        sunAmountRef.current = 0;
        setSunExp(0);
        pendingSunRef.current = 0;
        setIsSunFilling(false);
      } else if (kind === 'air') {
        setIsWindActive(false);
        airAmountRef.current = 0;
        setLifeExp(0);
        pendingAirRef.current = 0;
        setIsAirFilling(false);
      } else if (kind === 'soil') {
        setIsSoilActive(false);
        soilTerrainCols.current.fill(0);
        soilParticles.current = [];
        soilMotes.current = [];
        setSoilExp(0);
        pendingSoilRef.current = 0;
        setIsSoilFilling(false);
      }
      setOpenMission((open) => (open === kind ? null : open));
      setDoneMissions((prev) => ({ ...prev, [kind]: [] }));
      setSupplying((prev) => ({ ...prev, [kind]: false }));
      setGiven((prev) => ({ ...prev, [kind]: (prev[kind] || 0) + 1 }));
    };

    // 자라는 중의 기다림만 건너뛴다. 한 번에 그림 한 장.
    // 단계를 올리는 것은 네 요소를 다 공급했을 때뿐이고, 이 키는 거기에 관여하지 않는다
    const skipOneFrame = () => {
      const current = stageRef.current;
      const from = STAGE_FRAME[current - 1] ?? 0;
      const to = STAGE_FRAME[current] ?? from;
      const hours = GROWTH_HOURS[current - 1] ?? 0;
      if (hours <= 0 || to <= from) return;
      const shown = frameAt(current, growthRef.current);
      if (shown >= to) return;
      const perFrame = (hours * 3600000) / (to - from);
      const next = shown + 1;
      // 경과 시간은 이 단계가 시작된 그림(from)부터 센다.
      // 대표 그림에 닿을 때만 한 장 더 뒤로 보내 기다림을 완전히 비운다
      const steps = next >= to ? (to - from) + 1 : next - from;
      setGrowthStartedAt(Date.now() - perFrame * steps);
      setPlantFrame(next);
    };

    const handleKeyDown = (e) => {
      if (e.repeat || document.querySelector('dialog[open]') || e.target.closest?.('button, input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (SUPPLY_KEYS[key]) {
        e.preventDefault();
        completeSupply(SUPPLY_KEYS[key]);
      } else if (key === 'g' || key === 'ㅎ') {
        e.preventDefault();
        skipOneFrame();
      } else if (key === 'h' || key === 'ㅗ') {
        e.preventDefault();
        // 공급도 기다림도 건너뛰고 바로 다음 단계로. 그 단계의 그림까지 다 자란 상태로 둔다
        const next = (stageRef.current + 1) % STAGE_NAMES.length;
        goToStage(next);
        // 어떤 단계의 성장 시간보다도 충분히 오래전으로 보내 기다림을 비운다
        if (next > 0) setGrowthStartedAt(Date.now() - 24 * 3600000);
        setGiven(EMPTY_COUNTS);
        setSupplying(EMPTY_FLAGS);
      } else if (key === '2') {
        e.preventDefault();
        // 이번 단계의 공급 기록을 지워 네 요소를 모두 다시 줄 수 있게 한다
        setGiven(EMPTY_COUNTS);
        setSupplying(EMPTY_FLAGS);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // 햇빛·공기 공급 소진. 그리기 루프와 분리해서 어느 탭에 있든 같은 속도로 줄어든다
  useEffect(() => {
    if (!isSunActive && !isWindActive) return undefined;
    let animId;
    let frame = 0;
    const drain = () => {
      let emptied = false;
      if (isSunActive) {
        sunAmountRef.current = Math.max(0, sunAmountRef.current - 0.28);
        if (sunAmountRef.current <= 0) { setIsSunActive(false); setSunExp(0); emptied = true; }
      }
      if (isWindActive) {
        airAmountRef.current = Math.max(0, airAmountRef.current - 0.28);
        if (airAmountRef.current <= 0) { setIsWindActive(false); setLifeExp(0); emptied = true; }
      }
      if (!emptied && frame % 3 === 0) {
        if (isSunActive) setSunExp(sunAmountRef.current);
        if (isWindActive) setLifeExp(airAmountRef.current);
      }
      frame++;
      animId = requestAnimationFrame(drain);
    };
    animId = requestAnimationFrame(drain);
    return () => cancelAnimationFrame(animId);
  }, [isSunActive, isWindActive]);

  // 개발자 모드: 1을 누르면 열려 있는 미션 창(사진/명상) 또는 미션 목록의 다음 미션이 완료된다
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.key !== '1') return;
      if (e.target.closest?.('input, textarea, select')) return;
      if (meditationOpen) {
        e.preventDefault();
        if (!doneMissions.air.includes('meditate')) toggleMission('air', 'meditate');
        setMeditationOpen(false);
        return;
      }
      if (openVerify) {
        e.preventDefault();
        const { kind, item } = openVerify;
        if (!doneMissions[kind].includes(item.id)) toggleMission(kind, item.id);
        setOpenVerify(null);
        return;
      }
      if (!openMission) return;
      const next = (missionSlate[openMission] ?? [])
        .find((item) => !doneMissions[openMission].includes(item.id));
      if (!next) return;
      e.preventDefault();
      toggleMission(openMission, next.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMission, meditationOpen, openVerify, doneMissions, missionSlate, stage]);

  // 네 빛의 중심을 오늘의 일출·남중·일몰·자정에 맞춘다.
  // 낮과 밤의 길이도 계절을 따라가므로 여름 저녁은 길고 겨울 저녁은 짧다
  // 열 때마다 다시 뽑는다. 같은 정원이지만 같은 공기는 두 번 오지 않는다.
  // 두 마리가 같은 주기를 반 바퀴 어긋나게 돌아 한 화면에 함께 잡히는 일이 거의 없고,
  // 방향도 서로 반대라 늘 다른 쪽에서 들어온다
  const butterflies = useMemo(() => {
    const period = rand(48, 76);
    const firstLeftward = Math.random() < 0.5;
    const start = rand(1, 14);
    return [0, 1].map((i) => {
      const leftward = i === 0 ? firstLeftward : !firstLeftward;
      const duration = rand(14, 24);
      return {
        id: `bf-${i}`,
        palette: i === 0 ? 'butter' : 'lilac',
        leftward,
        from: leftward ? 114 : -22,
        to: leftward ? -22 : 114,
        top: rand(0, 40),
        size: rand(96, 126),
        flap: rand(0.42, 0.66),
        bob: [0, ...randSteps(4, -34, 28), 0],
        times: randStops(6),
        duration,
        delay: start + i * (period / 2) + rand(-5, 5),
        pause: period - duration,
      };
    });
  }, []);

  // 공기 구역의 0%가 화면으로는 위에서 20% 언저리, 62%가 화면 70% 자리다.
  // 화면 20~50%(구역 0~37%)가 가장 촘촘하고, 화면 70% 아래로는 내려가지 않는다.
  // 한자리에 머물지 않고 1~2분에 걸쳐 제 띠 안을 돌아다닌다
  const fireflies = useMemo(() => [
    ...Array.from({ length: 4 }, () => [0, 37]),
    ...Array.from({ length: 2 }, () => [37, 62]),
  ].map(([lo, hi], i) => {
    const lefts = randSteps(5, 4, 96).map((v) => `${v.toFixed(1)}%`);
    const tops = randSteps(5, lo, hi).map((v) => `${v.toFixed(1)}%`);
    return {
      id: `ff-${i}`,
      size: rand(6, 11),
      left: [...lefts, lefts[0]],
      top: [...tops, tops[0]],
      times: randStops(6),
      roam: rand(48, 96),
      blink: rand(1.9, 3.6),
      delay: rand(0, 8),
    };
  }), []);

  const sunToday = useMemo(() => sunTimes(new Date()), [currentHour]);

  const weights = useMemo(() => {
    const noon = (sunToday.sunrise + sunToday.sunset) / 2;
    const midnight = (noon + 12) % 24;
    const dayLength = sunToday.sunset - sunToday.sunrise;
    const dawn = calculateWeight(currentHour, sunToday.sunrise, 2.6);
    const day = calculateWeight(currentHour, noon, dayLength / 2);
    const sunset = calculateWeight(currentHour, sunToday.sunset, 2.6);
    const night = calculateWeight(currentHour, midnight, (24 - dayLength) / 2);
    const total = dawn + day + sunset + night || 1;
    return {
      dawn: dawn / total,
      day: day / total,
      sunset: sunset / total,
      night: night / total,
    };
  }, [currentHour, sunToday]);

  const basePhotoFilters = useMemo(() => {
    // 정원은 제대로 어두워져도 된다. 꽃은 이 보정 위에 따로 서 있다
    const brightness = weights.day * 1.02 + weights.dawn * 0.9 + weights.sunset * 0.94 + weights.night * 0.52;
    const contrast = weights.day * 1.0 + weights.dawn * 1.06 + weights.sunset * 1.12 + weights.night * 1.08;
    const saturate = weights.day * 1.05 + weights.dawn * 0.95 + weights.sunset * 1.3 + weights.night * 0.82;
    return `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;
  }, [weights]);

  const starsOpacity = useMemo(() => weights.night * 0.95 + weights.sunset * 0.25, [weights]);

  // 다 핀 꽃은 밤에 오므렸다가 아침에 다시 열린다.
  // 크로커스를 비롯한 많은 꽃이 빛과 온도에 따라 실제로 여닫는다
  const shownFrame = plantFrame >= (STAGE_FRAME[LAST_STAGE] ?? 0) && weights.night > 0.3
    ? (STAGE_FRAME[LAST_STAGE - 1] ?? plantFrame)
    : plantFrame;

  // 빛줄기는 지금 꽃 키만큼 올라간다
  const energyHeight = Math.max(
    96,
    Math.min(320, (PLANT_ART[flowerDef.art]?.[shownFrame]?.height ?? 110) + 48),
  );
  // 꽃이 차지하는 좌우 반폭. 빛이 몸체를 감싸도록 여기에 맞춰 퍼진다
  const energyWidth = Math.max(46, Math.min(130, energyHeight * 0.46));

  // 오늘의 해가 하늘을 건넌 정도. 일출에 0, 일몰에 1.
  // 해가 도는 대로 그림자도 돈다. 아침에는 길게 오른쪽, 정오에는 짧게 발밑,
  // 저녁에는 길게 왼쪽. 밤에는 가운데로 모이고 아주 옅어진다
  const sunProgress = Math.max(0, Math.min(1,
    (currentHour - sunToday.sunrise) / Math.max(1, sunToday.sunset - sunToday.sunrise)));

  // 밤에는 모든 단계에서 조금 숙이고 색이 가라앉는다. 다 핀 꽃만 그림까지 오므린다
  const nightDepth = Math.min(1, Math.max(0, (weights.night - 0.12) / 0.55));
  const nightPosture = `scaleY(${(1 - nightDepth * 0.04).toFixed(3)}) skewX(${(nightDepth * 0.9).toFixed(2)}deg)`;

  const plantShadow = useMemo(() => {
    const altitude = Math.sin(sunProgress * Math.PI);      // 0 지평선 · 1 정오
    const night = Math.min(1, weights.night);
    const daylight = weights.day + (weights.dawn + weights.sunset) * 0.6;
    const offsetX = (1 - night) * -(sunProgress * 2 - 1) * 26 * (1 - altitude * 0.55);
    const offsetY = 3 + (1 - altitude) * 6;
    const blur = 6 + (1 - altitude) * 10 + night * 6;
    const alpha = 0.1 + daylight * 0.24 + altitude * 0.08;
    // 꽃도 밤에는 가라앉는다. 다만 장면보다 덜 가라앉아 늘 보인다
    const dim = Math.min(1, weights.night);
    return `drop-shadow(${offsetX.toFixed(1)}px ${offsetY.toFixed(1)}px ${blur.toFixed(1)}px rgba(44, 32, 18, ${alpha.toFixed(3)}))`
      + ` saturate(${(1 - dim * 0.26).toFixed(3)}) brightness(${(1 - dim * 0.18).toFixed(3)})`;
  }, [sunProgress, weights]);

  // 안전장치: 어떤 이유로든 흙 공급이 끝나지 않으면 12초 뒤에 멈춘다
  useEffect(() => {
    if (!isSoilActive) return undefined;
    const timer = setTimeout(() => {
      setIsSoilActive(false);
      soilTerrainCols.current.fill(0);
      soilParticles.current = [];
      soilMotes.current = [];
      setSoilExp(0);
    }, 12000);
    return () => clearTimeout(timer);
  }, [isSoilActive]);

  // 양분을 받는 동안 꽃 자체가 안에서부터 빛난다
  const receivingGlow = isSoilActive
    ? ' drop-shadow(0 0 9px rgba(255, 255, 255, 0.8))'
      + ' drop-shadow(0 0 24px rgba(165, 255, 215, 0.5))'
      + ' drop-shadow(0 0 46px rgba(196, 150, 255, 0.34))'
      + ' brightness(1.09) saturate(1.12)'
    : '';

  // 물주기 판정 (130% 스케일에 맞춘 히트박스 보정)
  useEffect(() => {
    const interval = setInterval(() => {
      let isHit = false;
      if (flowerRef.current && isEmittingWater && isWaterActive) {
        const rect = flowerRef.current.getBoundingClientRect();
        const waterHitX = mousePos.x - 234;
        const waterHitY = mousePos.y + 39;
        if (
          waterHitX >= rect.left - 80 &&
          waterHitX <= rect.right + 80 &&
          waterHitY >= rect.top - 50 &&
          waterHitY <= rect.bottom + 80
        ) {
          isHit = true;
        }
      }

      if (isHit) {
        setWetness((prev) => Math.min(1, prev + 0.08));
      } else {
        setWetness((prev) => Math.max(0, prev - 0.015));
      }
    }, 100);

    return () => clearInterval(interval);
  }, [isEmittingWater, isWaterActive, mousePos]);


  const waterBadgePaths = useMemo(() => {
    const width = 104;
    const height = 104;
    const currentY = height - (waterExp / 100) * height;

    const amp1 = 1.6 + waterWaveStrength * 5.0;
    const amp2 = 1.2 + waterWaveStrength * 3.4;
    const amp3 = 0.8 + waterWaveStrength * 2.2;

    const p1_y0 = currentY + Math.cos(waterTime * 2.1) * amp1 * 0.7;
    const p1_c1x = 31;
    const p1_c1y = currentY + Math.sin(waterTime * 2.3 + 1.2) * amp1 * 1.1;
    const p1_c2x = 73;
    const p1_c2y = currentY - Math.cos(waterTime * 2.0) * amp1 * 1.1;
    const p1_endY = currentY - Math.cos(waterTime * 2.1) * amp1 * 0.7;

    const backPath = `
      M 0,${p1_y0}
      C ${p1_c1x},${p1_c1y} ${p1_c2x},${p1_c2y} ${width},${p1_endY}
      L ${width},${height}
      L 0,${height}
      Z
    `;

    const p2_y0 = currentY + Math.sin(waterTime * 2.6) * amp2;
    const p2_c1x = 36;
    const p2_c1y = currentY - Math.sin(waterTime * 2.8 + 0.6) * amp2 * 1.2;
    const p2_c2x = 68;
    const p2_c2y = currentY + Math.cos(waterTime * 2.4 + 1.4) * amp2 * 1.2;
    const p2_endY = currentY - Math.sin(waterTime * 2.6) * amp2;

    const midPath = `
      M 0,${p2_y0}
      C ${p2_c1x},${p2_c1y} ${p2_c2x},${p2_c2y} ${width},${p2_endY}
      L ${width},${height}
      L 0,${height}
      Z
    `;

    const p3_y0 = currentY - Math.sin(waterTime * 2.2) * amp3 * 0.9;
    const p3_c1x = 26;
    const p3_c1y = currentY + Math.cos(waterTime * 2.7) * amp3 * 1.3;
    const p3_c2x = 78;
    const p3_c2y = currentY - Math.sin(waterTime * 2.5 + 2) * amp3 * 1.3;
    const p3_endY = currentY + Math.sin(waterTime * 2.2) * amp3 * 0.9;

    const frontPath = `
      M 0,${p3_y0}
      C ${p3_c1x},${p3_c1y} ${p3_c2x},${p3_c2y} ${width},${p3_endY}
      L ${width},${height}
      L 0,${height}
      Z
    `;

    return { backPath, midPath, frontPath };
  }, [waterExp, waterWaveStrength, waterTime]);

  // 뱃지 그리드와 미션 패널은 꽃 탭(작게)과 미션 탭(크게)에서 같은 것을 쓴다
  const badgeGrid = (
    <>
      <CrayonFilterDefs />
      <div className="resource-grid">
        {/* 1. [물 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'water' || isWaterFilling} data-given={supplyDone('water') && !supplyLocked('water')} data-rewarded={rewardedResource === 'water'} data-rank={roleOf('water')} data-locked={supplyLocked('water')}
          style={{ order: orderOf('water'), '--reward-accent': RESOURCE_THEMES.water.accent }}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`물 ${Math.round(waterExp)}%, ${badgeStatus('water')}`}
          aria-disabled={supplyDone('water') && !supplyLocked('water')}
          aria-pressed={isWaterActive}
          aria-expanded={openMission === 'water'}
          aria-controls="resource-missions"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => { e.stopPropagation(); handleBadgeClick('water'); }}
          style={crayonBadgeStyle}
        >
          <svg viewBox="0 0 104 104" style={crayonLayerStyle}>
            {waterExp > 0 && (
              <>
                <path d={waterBadgePaths.backPath} fill="#2f6fb8" />
                <path d={waterBadgePaths.midPath} fill="#4a8fd8" fillOpacity="0.9" />
                <path d={waterBadgePaths.frontPath} fill="#8cc0ec" fillOpacity="0.75" />
              </>
            )}
          </svg>

          <CrayonRing
            color={isWaterActive ? '#2f6fb8' : waterExp >= 99 ? '#4a8fd8' : CRAYON_IDLE}
            strong={isWaterActive || waterExp >= 99}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={isWaterActive || waterExp >= 99 ? CRAYON_PAPER : CRAYON_IDLE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              filter: 'url(#crayon-texture)',
              transition: 'stroke 0.3s ease',
            }}
          >
            <path
              d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"
              fill={isWaterActive || waterExp >= 99 ? '#cfe4f7' : 'none'}
              fillOpacity={waterExp / 100}
            />
          </svg>
        </motion.button>
        <span className="resource-name">물</span>
        <span className="resource-amount">{badgeAmount('water')}</span>
        </div>

        {/* 2. [햇빛 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'sun' || isSunFilling} data-given={supplyDone('sun') && !supplyLocked('sun')} data-rewarded={rewardedResource === 'sun'} data-rank={roleOf('sun')} data-locked={supplyLocked('sun')}
          style={{ order: orderOf('sun'), '--reward-accent': RESOURCE_THEMES.sun.accent }}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`햇빛 ${Math.round(sunExp)}%, ${badgeStatus('sun')}`}
          aria-disabled={supplyDone('sun') && !supplyLocked('sun')}
          aria-pressed={isSunActive}
          aria-expanded={openMission === 'sun'}
          aria-controls="resource-missions"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => { e.stopPropagation(); handleBadgeClick('sun'); }}
          style={crayonBadgeStyle}
        >
          <canvas
            ref={setSunCanvas}
            width={104}
            height={104}
            style={crayonLayerStyle}
          />

          <CrayonRing
            color={isSunActive ? '#e8892b' : sunExp >= 99 ? '#f0a83a' : CRAYON_IDLE}
            strong={isSunActive || sunExp >= 99}
          />

          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke={sunExp > 20 ? '#c9661c' : CRAYON_IDLE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'absolute',
              top: '28px',
              left: '28px',
              zIndex: 4,
              opacity: Math.max(0, 1 - sunExp / 65),
              filter: 'url(#crayon-texture)',
              transition: 'stroke 0.2s ease, opacity 0.2s ease',
              pointerEvents: 'none',
            }}
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.41 1.41" />
            <path d="m17.66 17.66 1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m6.34 17.66-1.41 1.41" />
            <path d="m19.07 4.93-1.41 1.41" />
          </svg>
        </motion.button>
        <span className="resource-name">햇빛</span>
        <span className="resource-amount">{badgeAmount('sun')}</span>
        </div>

        {/* 3. [바람 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'air' || isAirFilling} data-given={supplyDone('air') && !supplyLocked('air')} data-rewarded={rewardedResource === 'air'} data-rank={roleOf('air')} data-locked={supplyLocked('air')}
          style={{ order: orderOf('air'), '--reward-accent': RESOURCE_THEMES.air.accent }}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`공기 ${Math.round(lifeExp)}%, ${badgeStatus('air')}`}
          aria-disabled={supplyDone('air') && !supplyLocked('air')}
          aria-pressed={isWindActive}
          aria-expanded={openMission === 'air'}
          aria-controls="resource-missions"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => { e.stopPropagation(); handleBadgeClick('air'); }}
          style={crayonBadgeStyle}
        >
          <canvas
            ref={setBalloonCanvas}
            width={104}
            height={104}
            style={crayonLayerStyle}
          />

          <CrayonRing
            color={isWindActive ? '#3f8f5a' : lifeExp >= 99 ? '#5fae6f' : CRAYON_IDLE}
            strong={isWindActive || lifeExp >= 99}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={lifeExp > 50 ? '#2f6b43' : CRAYON_IDLE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              opacity: Math.max(0.2, 1 - (lifeExp / 85)),
              filter: 'url(#crayon-texture)',
              transition: 'stroke 0.3s ease, opacity 0.3s ease',
            }}
          >
            <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
            <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
            <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
          </svg>
        </motion.button>
        <span className="resource-name">공기</span>
        <span className="resource-amount">{badgeAmount('air')}</span>
        </div>

        {/* 4. [흙 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'soil' || isSoilFilling} data-given={supplyDone('soil') && !supplyLocked('soil')} data-rewarded={rewardedResource === 'soil'} data-rank={roleOf('soil')} data-locked={supplyLocked('soil')}
          style={{ order: orderOf('soil'), '--reward-accent': RESOURCE_THEMES.soil.accent }}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`흙 ${Math.round(soilExp)}%, ${badgeStatus('soil')}`}
          aria-disabled={supplyDone('soil') && !supplyLocked('soil')}
          aria-pressed={isSoilActive}
          aria-expanded={openMission === 'soil'}
          aria-controls="resource-missions"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => { e.stopPropagation(); handleBadgeClick('soil'); }}
          style={crayonBadgeStyle}
        >
          <canvas
            ref={soilCanvasRef}
            width={104}
            height={104}
            style={crayonLayerStyle}
          />

          <CrayonRing
            color={isSoilActive ? '#7a4d2c' : soilExp >= 99 ? '#9c6a42' : CRAYON_IDLE}
            strong={isSoilActive || soilExp >= 99}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={isSoilActive || soilExp >= 99 ? CRAYON_PAPER : CRAYON_IDLE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              filter: 'url(#crayon-texture)',
              transition: 'stroke 0.3s ease',
            }}
          >
            <path d="M12 21v-8" />
            <path d="M12 13c0-3 2-5 5-5 0 3-2 5-5 5z" />
            <path d="M12 13c0-3-2-5-5-5 0 3 2 5 5 5z" />
          </svg>
        </motion.button>
        <span className="resource-name">흙</span>
        <span className="resource-amount">{badgeAmount('soil')}</span>
        </div>

      </div>
    </>
  );

  const missionPanel = (
    <>
      {/* 미션 패널: 뱃지가 가려지지 않도록 뱃지 아래로 펼친다 */}
      <AnimatePresence initial={false} mode="wait">
        {openMission ? (() => {
          const { name, accent, soft, line } = resourceMissions[openMission];
          const items = missionSlate[openMission] ?? [];
          const { filling, exp } = missionFill[openMission];
          const visibleIds = new Set(items.map(item => item.id));
          const done = doneMissions[openMission].filter(id => visibleIds.has(id));
          return (
            <motion.section
              key={openMission}
              id="resource-missions"
              className="mission-panel"
              aria-label={`${name} 미션`}
              style={{ '--accent': accent, '--soft': soft, '--line': line }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              onAnimationComplete={(def) => {
                if (def.opacity === 1) document.getElementById('resource-missions')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
              }}
            >
              <div className="mission-card">
                <div className="mission-head">
                  <h3>{name} 미션</h3>
                  <span className="mission-progress">{done.length}/{vesselSize}</span>
                  <button type="button" className="mission-close" aria-label={`${name} 미션 닫기`}
                    onClick={() => setOpenMission(null)}>×</button>
                </div>
                <ul className="mission-list">
                  {items.map(({ id, label }) => {
                    const isDone = done.includes(id);
                    return (
                      <li key={id}>
                        <label className="mission-item" data-done={isDone}>
                          <input type="checkbox" checked={isDone} disabled={isDone || done.length >= vesselSize}
                            onChange={() => startMissionItem(openMission, id)} />
                          <svg className="mission-check" viewBox="0 0 28 28" aria-hidden="true">
                            <rect x="3" y="3" width="22" height="22" rx="6"
                              fill={isDone ? soft : 'none'}
                              stroke={isDone ? accent : CRAYON_IDLE} strokeWidth="2.4" />
                            <motion.path d="M8 14.5l4 4 8-9" fill="none" stroke={accent}
                              strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
                              initial={false}
                              animate={{ pathLength: isDone ? 1 : 0, opacity: isDone ? 1 : 0 }}
                              transition={{ duration: 0.35, ease: 'easeOut' }} />
                          </svg>
                          <span className="mission-label">{label}</span>
                          <span className="mission-reward" role="img" aria-label={`${name} 1개 보상`}><ResourceIcon kind={openMission} /></span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <p className="mission-hint" role="status">
                  {supplyBlockedReason(openMission)
                    ? supplyBlockedReason(openMission)
                    : exp >= 99
                    ? `${withJosa(name, '이', '가')} 가득 찼어요! ${name} 뱃지를 눌러 꽃에게 ${withJosa(name, '을', '를')} 주세요`
                    : filling
                    ? `${withJosa(name, '이', '가')} 차오르고 있어요…`
                    : `미션을 하나 완수할 때마다 ${withJosa(name, '이', '가')} 한 칸씩 차올라요`}
                </p>
              </div>
            </motion.section>
          );
        })() : recommendedMissions.length ? (
          <motion.section
            key="recommended"
            className="mission-panel"
            aria-label="오늘 해볼 만한 것"
            style={{ '--accent': '#5f6a58', '--line': '#ddd6c2' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <div className="mission-card">
              <div className="mission-head">
                <h3>오늘 해볼 만한 것</h3>
              </div>
              <ul className="mission-list">
                {recommendedMissions.map(({ kind, id, label }) => {
                  const { name, accent, soft, line } = resourceMissions[kind];
                  return (
                    <li key={`${kind}-${id}`} style={{ '--accent': accent, '--soft': soft, '--line': line }}>
                      <label className="mission-item" data-done="false">
                        <input type="checkbox" checked={false}
                          onChange={() => startMissionItem(kind, id)} />
                        <svg className="mission-check" viewBox="0 0 28 28" aria-hidden="true">
                          <rect x="3" y="3" width="22" height="22" rx="6" fill="none"
                            stroke={CRAYON_IDLE} strokeWidth="2.4" />
                        </svg>
                        <span className="mission-label">{label}</span>
                        <span className="mission-reward" role="img" aria-label={`${name} 1개 보상`}>
                          <ResourceIcon kind={kind} />
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="mission-hint">뱃지를 누르면 그 요소의 미션을 볼 수 있어요</p>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </>
  );

  return (
    <main className="app-shell" data-view={view} aria-label={view === 'missions' ? '오늘의 돌봄' : '내 꽃'}
      onMouseDown={() => setIsMouseDown(true)}
      onMouseUp={() => setIsMouseDown(false)}
      style={{ cursor: isWaterActive ? 'none' : 'default' }}
    >
      <section ref={sceneRef} className="garden-scene" aria-label="꽃을 돌보는 정원"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* 환경 설정은 프로필 탭에 있다. 꽃 화면에는 꽃 말고 아무것도 두지 않는다 */}
        <div className="stage-label">{STAGE_NAMES[stage]}</div>
      <style>{`
        @keyframes breathingGlow {
          0% {
            filter: drop-shadow(0 0 10px rgba(255, 225, 110, 0.55)) drop-shadow(0 0 25px rgba(255, 140, 30, 0.35)) brightness(1.12) saturate(1.22);
          }
          50% {
            filter: drop-shadow(0 0 26px rgba(255, 240, 150, 0.85)) drop-shadow(0 0 55px rgba(255, 130, 20, 0.68)) brightness(1.32) saturate(1.45);
          }
          100% {
            filter: drop-shadow(0 0 10px rgba(255, 225, 110, 0.55)) drop-shadow(0 0 25px rgba(255, 140, 30, 0.35)) brightness(1.12) saturate(1.22);
          }
        }
        .flower-breathing {
          animation: breathingGlow 3.6s ease-in-out infinite;
        }
        @keyframes earthQuakeWave {
          0% { transform: scale(0.6); opacity: 1; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        .earth-shockwave {
          animation: earthQuakeWave 0.9s cubic-bezier(0.1, 0.8, 0.3, 1) infinite;
        }
        /* 회전이 아니라 기울임(skew)으로 흔든다. 회전은 뿌리 바로 위의 잎까지
           같은 각도로 돌려서 그림 전체가 흔들려 보이는데, 기울임은 밑동에서
           멀수록 많이 밀려서 줄기가 휘는 모양이 난다.
           주기가 서로 안 맞아떨어지는 세 겹을 겹쳐 되풀이를 감춘다.
           흔들리는 폭(--sway)은 꽃의 키에 맞춰 JS가 넣어 준다 */
        @keyframes plantBendWide {
          0%, 100% { transform: skewX(calc(var(--sway, 1deg) * -1)); }
          50% { transform: skewX(var(--sway, 1deg)); }
        }
        @keyframes plantBendFine {
          0%, 100% { transform: skewX(calc(var(--sway, 1deg) * 0.45)); }
          50% { transform: skewX(calc(var(--sway, 1deg) * -0.45)); }
        }
        /* 아주 느린 한 겹만 통째로 기울여, 바람에 밀린 듯한 쏠림을 준다 */
        @keyframes plantLean {
          0%, 100% { transform: rotate(calc(var(--sway, 1deg) * -0.18)); }
          50% { transform: rotate(calc(var(--sway, 1deg) * 0.18)); }
        }
        .plant-sway {
          transform-origin: 0 0;
          animation: plantBendWide 7.3s ease-in-out infinite;
        }
        .plant-sway-fine {
          transform-origin: 0 0;
          animation: plantBendFine 11.7s ease-in-out infinite;
        }
        .plant-lean {
          transform-origin: 0 0;
          animation: plantLean 19.1s ease-in-out infinite;
        }
        .plant-posture {
          transform-origin: 0 0;
          transition: transform 1.4s ease-in-out;
        }
        /* 날갯짓: 네 날개가 몸통에 붙은 자리를 축으로 돈다.
           위에서는 모이고 아래로는 바깥으로 벌어진다. 건너편 한 쌍은 늘 더 세워져 있어
           두 쌍이 겹쳐 보이지 않고, 뒷날개는 앞날개보다 덜 움직인다 */
        @keyframes bfForeNear {
          0%, 12% { transform: rotate(18deg) scaleY(1); }
          55% { transform: rotate(-34deg) scaleY(0.88); }
          95%, 100% { transform: rotate(18deg) scaleY(1); }
        }
        @keyframes bfForeFar {
          0%, 12% { transform: rotate(34deg) scale(0.88); }
          55% { transform: rotate(4deg) scale(0.88); }
          95%, 100% { transform: rotate(34deg) scale(0.88); }
        }
        @keyframes bfHindNear {
          0%, 12% { transform: rotate(17deg) scaleY(1); }
          55% { transform: rotate(-20deg) scaleY(0.88); }
          95%, 100% { transform: rotate(17deg) scaleY(1); }
        }
        @keyframes bfHindFar {
          0%, 12% { transform: rotate(28deg) scale(0.86); }
          55% { transform: rotate(7deg) scale(0.86); }
          95%, 100% { transform: rotate(28deg) scale(0.86); }
        }
        .bf-fore-near, .bf-fore-far, .bf-hind-near, .bf-hind-far {
          transform-box: fill-box;
          transform-origin: 100% 100%;
          animation-duration: var(--flap, 0.5s);
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
        .bf-fore-near { animation-name: bfForeNear; }
        .bf-fore-far { animation-name: bfForeFar; }
        .bf-hind-near { animation-name: bfHindNear; }
        .bf-hind-far { animation-name: bfHindFar; }
        @media (prefers-reduced-motion: reduce) {
          .plant-sway, .plant-sway-fine, .plant-lean,
          .bf-fore-near, .bf-fore-far, .bf-hind-near, .bf-hind-far { animation: none; }
        }
      `}</style>

      {/* 배경 레이어 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #050B14 0%, #0D1B2A 50%, #16243B 100%)', opacity: weights.night, pointerEvents: 'none', zIndex: 1 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #1B2B4A 0%, #B86B77 55%, #FFB07C 100%)', opacity: weights.dawn, pointerEvents: 'none', zIndex: 1 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #2E7FD9 0%, #68B4F2 50%, #C4E4F9 100%)', opacity: weights.day, pointerEvents: 'none', zIndex: 1 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #18233C 0%, #85374E 40%, #E36936 80%, #F4A261 100%)', opacity: weights.sunset, pointerEvents: 'none', zIndex: 1 }} />

      {/* 정원 배경 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${gardenBackground})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          filter: basePhotoFilters,
          pointerEvents: 'none',
          zIndex: 3,
        }}
      />

      {/* 상승풍 스트림 (바람 뱃지 활성화 상태) */}
      <AnimatePresence>
        {isWindActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 }}
          >
            {UPDRAFT_STREAMS.map((stream) => (
              <motion.div
                key={stream.id}
                initial={{ y: '105vh', opacity: 0, scaleY: 0.5 }}
                animate={{
                  y: ['520px', '-220px'],
                  opacity: [0, 0.55, 0.65, 0],
                  scaleY: [0.7, 1.2, 0.8],
                }}
                transition={{
                  duration: stream.duration,
                  delay: stream.delay,
                  repeat: Infinity,
                  ease: 'easeOut',
                }}
                style={{
                  position: 'absolute',
                  left: stream.left,
                  width: `${stream.width}px`,
                  height: `${stream.height}px`,
                  borderRadius: '10px',
                  background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.9) 0%, rgba(167, 243, 208, 0.55) 40%, rgba(255, 255, 255, 0) 100%)',
                  filter: 'blur(0.8px)',
                }}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 식물 컨테이너 */}
      <div
        style={{
          position: 'absolute',
          bottom: flowerAnchor.bottom - PLANT_GROUND * flowerScale,
          left: flowerAnchor.left,
          transform: `translateX(-50%) scale(${flowerScale})`,
          transformOrigin: 'bottom center',
          width: '300px',
          height: '420px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-end',
          pointerEvents: 'none',
          // 조명 틴트(z 6) 위에 선다. 장면은 밤만큼 어두워지고 꽃은 제 빛으로 남는다
          zIndex: isSunActive ? 9 : 8,
        }}
      >
        {/* [흙 전용] 땅에 고인 양분이 무지갯빛 빛줄기가 되어 꽃으로 올라간다 */}
        <AnimatePresence>
          {isSoilActive && (
            /* AnimatePresence가 확실히 거둬 가도록 키를 가진 motion 요소로 감싼다 */
            <motion.div
              key="soil-energy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              style={{ position: 'absolute', bottom: '10px', left: '50%', width: 0, height: 0, pointerEvents: 'none', zIndex: 1 }}
            >
              {/* 땅에 고이는 빛 */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.5, 0.95, 0.5], scaleX: [0.88, 1.12, 0.88], scaleY: [0.9, 1.08, 0.9] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut' }}
                style={{
                  position: 'absolute',
                  left: -energyWidth * 1.25,
                  bottom: -16,
                  width: energyWidth * 2.5,
                  height: 54,
                  borderRadius: '50%',
                  background: 'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.95) 0%, rgba(255,216,124,0.72) 20%, rgba(128,235,195,0.44) 46%, rgba(178,140,255,0.22) 70%, rgba(178,140,255,0) 100%)',
                  filter: 'blur(6px)',
                }}
              />

              {/* 빛줄기: 흰 심에 색 번짐을 두르고 위로 뻗는다 */}
              {SOIL_RIBBONS.map((ribbon) => (
                <motion.div
                  key={ribbon.id}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: [0, 0.85, 0.6, 0],
                    y: [0, -energyHeight * ribbon.reach],
                    x: [0, ribbon.sway * 0.55, ribbon.sway],
                    rotate: [0, ribbon.sway * 0.3],
                    scaleX: [0.85, 1, 0.5],
                    scaleY: [0.45, 1, 0.9],
                  }}
                  transition={{ duration: ribbon.duration, delay: ribbon.delay, repeat: Infinity, ease: 'easeOut' }}
                  style={{
                    position: 'absolute',
                    left: ribbon.fx * energyWidth - ribbon.width / 2,
                    bottom: -10,
                    width: ribbon.width,
                    height: energyHeight * 0.46,
                    // 타원형 번짐이라 좌우 끝도 흐려져서 막대가 아니라 빛으로 보인다
                    borderRadius: '50%',
                    transformOrigin: 'bottom center',
                    background: `radial-gradient(ellipse 54% 44% at 50% 66%, rgba(255,255,255,0.96) 0%, hsla(${ribbon.hue}, 97%, 78%, 0.76) 30%, hsla(${ribbon.hue}, 94%, 68%, 0.3) 58%, hsla(${ribbon.hue}, 94%, 68%, 0) 100%)`,
                    filter: 'blur(3.4px)',
                  }}
                />
              ))}

              {/* 알갱이: 올라가면서 가운데로 모여 꽃으로 빨려 든다 */}
              {SOIL_SPARKS.map((spark) => (
                <motion.div
                  key={spark.id}
                  initial={{ opacity: 0 }}
                  animate={{
                    x: [
                      spark.fx * energyWidth,
                      spark.fx * energyWidth * -0.42,
                      spark.fx * energyWidth * 0.16,
                    ],
                    y: [0, -energyHeight * spark.reach * 0.45, -energyHeight * spark.reach],
                    opacity: [0, 1, 0.9, 0],
                    scale: [0.45, 1.1, 0.6],
                  }}
                  transition={{ duration: spark.duration, delay: spark.delay, repeat: Infinity, ease: 'easeIn' }}
                  style={{
                    position: 'absolute',
                    left: -spark.size / 2,
                    bottom: 0,
                    width: spark.size,
                    height: spark.size,
                    borderRadius: '50%',
                    background: `radial-gradient(circle, #ffffff 0%, hsla(${spark.hue}, 100%, 78%, 0.95) 42%, hsla(${spark.hue}, 100%, 66%, 0) 100%)`,
                    boxShadow: `0 0 11px hsla(${spark.hue}, 100%, 72%, 0.92)`,
                  }}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 식물 본체 (물 흡수 시 70% 수준의 선명한 푸른빛 수분 아우라 적용, 흔들림 배제) */}
        <motion.div
          ref={flowerRef}
          className={isSunActive ? 'flower-breathing' : ''}
          animate={
            isSoilActive
              ? {
                  // 양분을 받을 때는 흔들지 않는다. 숨 쉬듯 아주 천천히 부풀었다 돌아온다
                  scaleY: [1.0, 1.022, 1.0],
                  scaleX: [1.0, 0.994, 1.0],
                  y: [0, 0, 0],
                  rotate: [0, 0, 0],
                }
              : isWindActive
              ? {
                  scaleY: [1.0, 1.09, 1.05, 1.10, 1.03],
                  scaleX: [1.0, 0.96, 0.98, 0.95, 0.98],
                  y: [0, -11, -5, -13, -6],
                  rotate: [0, -1.2, 1.2, -0.9, 0.8, 0],
                }
              : {
                  scaleY: 1,
                  scaleX: 1,
                  y: 0,
                  rotate: 0,
                }
          }
          transition={
            isSoilActive
              ? { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
              : isWindActive
              ? { duration: 0.85, repeat: Infinity, ease: 'easeInOut' }
              : { type: 'spring', stiffness: 240, damping: 13 }
          }
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '300px',
            height: '420px',
            justifyContent: 'flex-end',
            transformOrigin: 'bottom center',
            filter: !isSunActive
              ? `${basePhotoFilters} ${
                  isSoilActive
                    ? 'brightness(1.05) saturate(1.08)'
                    : isWindActive
                    ? 'brightness(1.10) saturate(1.18)'
                    : wetness > 0.05
                    ? `drop-shadow(0 0 ${wetness * 14}px rgba(56, 189, 248, ${wetness * 0.7})) brightness(${1 + wetness * 0.12}) saturate(${1 + wetness * 0.25})`
                    : ''
                }`
              : undefined,
            transition: 'filter 0.3s ease-out',
          }}
        >
          {/* 포자 파티클 (바람 활성화 시) */}
          <AnimatePresence>
            {isWindActive && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 12 }}>
                {RISING_SPORES.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{
                      x: p.startX,
                      y: p.startY,
                      opacity: 0,
                      scale: 0.2,
                    }}
                    animate={{
                      x: [p.startX, p.startX + getRandom(-18, 18), p.endX],
                      y: [p.startY, p.startY * 0.45, p.endY],
                      opacity: [0, 0.75, 0],
                      scale: [0.3, 1.1, 0.4],
                    }}
                    transition={{
                      duration: p.duration,
                      delay: p.delay,
                      repeat: Infinity,
                      ease: 'easeOut',
                    }}
                    style={{
                      position: 'absolute',
                      left: '50%',
                      width: `${p.size}px`,
                      height: `${p.size * 1.4}px`,
                      borderRadius: '50% 50% 30% 30%',
                      background: 'linear-gradient(to top, rgba(167, 243, 208, 0.9), rgba(255, 255, 255, 0.9))',
                      boxShadow: '0 0 6px rgba(167, 243, 208, 0.7)',
                    }}
                  />
                ))}
              </div>
            )}
          </AnimatePresence>

          {/* 꽃 그림: 밑동을 바닥점에 고정한 0×0 기준점 위에 얹고, 바뀔 때는 겹쳐서 부드럽게 교체만 한다 */}
          <AnimatePresence initial={false}>
            {shownFrame > 0 && (() => {
              const art = PLANT_ART[flowerDef.art]?.[shownFrame];
              if (!art) return null;
              const k = art.height / (art.baseY - art.top);
              // 키가 클수록 더 휜다. 갓 난 싹은 거의 안 움직인다
              const swayDeg = (0.35 + (art.height / 320) * 1.05).toFixed(2);
              return (
                <motion.div
                  key={`${flowerDef.art}-${shownFrame}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6, ease: 'easeInOut' }}
                  style={{
                    position: 'absolute',
                    bottom: PLANT_GROUND,
                    left: '50%',
                    width: 0,
                    height: 0,
                    zIndex: 3,
                  }}
                >
                  {/* 모든 겹이 0×0이라 휘는 축이 밑동 그 자리에 머문다.
                      바깥부터 밤 자세 → 느린 쏠림 → 휨 두 겹 */}
                  <div className="plant-posture" style={{ ...SWAY_BOX, transform: nightPosture }}>
                    <div className="plant-lean" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                    <div className="plant-sway" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                    <div className="plant-sway-fine" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                      <img
                        src={`${BASE_URL}${flowerDef.art}${shownFrame}.png`}
                        alt=""
                        draggable={false}
                        style={{
                          position: 'absolute',
                          left: -art.baseX * k,
                          bottom: -(art.size[1] - art.baseY) * k,
                          width: art.size[0] * k,
                          height: art.size[1] * k,
                          maxWidth: 'none',
                          display: 'block',
                          filter: plantShadow + receivingGlow,
                        }}
                      />
                    </div>
                    </div>
                    </div>
                  </div>
                </motion.div>
              );
            })()}
          </AnimatePresence>

          {/* 70% 수준으로 복원된 선명하고 은은한 흘러내림 물방울 */}
          {wetness > 0.12 && (
            <div style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none' }}>
              {TRICKLE_DROPS.map((drop) => (
                <motion.div
                  key={drop.id}
                  initial={{ y: drop.startY, opacity: 0, scale: 0.8 }}
                  animate={{
                    y: [drop.startY, drop.endY],
                    opacity: [0, wetness * 0.78, 0],
                    scale: [0.8, 1.15, 0.65],
                  }}
                  transition={{
                    duration: drop.duration,
                    delay: drop.delay,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  style={{
                    position: 'absolute',
                    left: drop.startX,
                    width: '3.8px',
                    height: '5.6px',
                    borderRadius: '50%',
                    background: 'linear-gradient(to bottom, #ffffff, rgba(140, 215, 255, 0.88))',
                    boxShadow: '0 0 4px rgba(255, 255, 255, 0.9)',
                  }}
                />
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* 조명 틴트 레이어 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(30, 54, 94, 0.58) 0%, rgba(22, 42, 70, 0.42) 65%, rgba(14, 28, 50, 0.56) 100%)', mixBlendMode: 'multiply', opacity: weights.night, pointerEvents: 'none', zIndex: 6, transition: 'opacity 1.5s linear' }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(120, 90, 160, 0.35) 0%, rgba(255, 150, 130, 0.3) 60%, rgba(255, 200, 150, 0.25) 100%)', mixBlendMode: 'soft-light', opacity: weights.dawn, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(50, 140, 240, 0.18) 0%, rgba(255, 255, 255, 0.05) 50%, rgba(80, 190, 100, 0.1) 100%)', mixBlendMode: 'soft-light', opacity: weights.day, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(90, 20, 60, 0.5) 0%, rgba(240, 80, 20, 0.55) 50%, rgba(255, 140, 30, 0.4) 100%)', mixBlendMode: 'color', opacity: weights.sunset, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 60%, rgba(255, 120, 20, 0.45) 0%, rgba(180, 40, 60, 0.25) 60%, rgba(0, 0, 0, 0) 100%)', mixBlendMode: 'soft-light', opacity: weights.sunset, pointerEvents: 'none', zIndex: 6 }} />

      {/* 밤하늘: 별이 돋고 달이 하늘을 건넌다. 시간이 흐르는 것이 눈에 보이는 유일한 자리 */}
      {starsOpacity > 0.02 && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 6, opacity: starsOpacity, transition: 'opacity 1.5s linear' }}>
          {NIGHT_STARS.map((star) => (
            <motion.div
              key={star.id}
              animate={{ opacity: [0.25, 1, 0.35], scale: [0.85, 1.15, 0.85] }}
              transition={{ duration: star.duration, delay: star.delay, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                position: 'absolute',
                left: `${star.left}%`,
                top: `${star.top}%`,
                width: star.size * 1.25,
                height: star.size * 1.25,
                borderRadius: '50%',
                background: '#fffdf2',
                boxShadow: '0 0 5px rgba(255, 253, 238, 0.9)',
              }}
            />
          ))}
        </div>
      )}
      {/* 나비: 낮의 공기에 실려 온다. 몇십 초에 한 번, 올 때마다 다른 높이로 */}
      {weights.night < 0.35 && (
        <div style={{ ...GARDEN_AIR, opacity: 1 - weights.night * 2.4, transition: 'opacity 1.5s linear' }}>
          {butterflies.map((bf) => (
            <motion.div
              key={bf.id}
              initial={{ opacity: 0 }}
              animate={{ left: [`${bf.from}%`, `${bf.to}%`], y: bf.bob, opacity: [0, 1, 1, 0] }}
              transition={{
                duration: bf.duration,
                delay: bf.delay,
                repeat: Infinity,
                repeatDelay: bf.pause,
                ease: 'linear',
                // 위아래 흔들림만 간격을 어긋나게 둔다. 값별 설정은 위를 물려받지 않으므로 다시 적는다
                y: {
                  duration: bf.duration,
                  delay: bf.delay,
                  repeat: Infinity,
                  repeatDelay: bf.pause,
                  times: bf.times,
                  ease: 'easeInOut',
                },
              }}
              style={{ position: 'absolute', top: `${bf.top}%`, width: bf.size, height: (bf.size * 68) / 76 }}
            >
              <CrayonButterfly size={bf.size} palette={bf.palette} flap={bf.flap} facingLeft={bf.leftward} />
            </motion.div>
          ))}
        </div>
      )}

      {/* 반딧불이: 밤을 알리는 것은 하늘이 아니라 정원 쪽이 자연스럽다 */}
      {starsOpacity > 0.08 && (
        <div style={{ ...GARDEN_AIR, opacity: Math.min(1, starsOpacity * 1.1), transition: 'opacity 1.5s linear' }}>
          {fireflies.map((fly) => (
            <motion.div
              key={fly.id}
              animate={{ left: fly.left, top: fly.top }}
              transition={{ duration: fly.roam, delay: fly.delay, times: fly.times, repeat: Infinity, ease: 'easeInOut' }}
              style={{ position: 'absolute', left: fly.left[0], top: fly.top[0], width: 0, height: 0 }}
            >
              <motion.div
                animate={{ opacity: [0.15, 1, 0.3, 0.85, 0.15], scale: [0.7, 1.2, 0.8, 1.1, 0.7] }}
                transition={{ duration: fly.blink, delay: fly.delay * 0.6, repeat: Infinity, ease: 'easeInOut' }}
                style={{
                  position: 'absolute',
                  left: -fly.size / 2,
                  top: -fly.size / 2,
                  width: fly.size,
                  height: fly.size,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle, #ffffff 0%, #fffbc8 35%, #f4ef96 60%, rgba(214, 238, 130, 0) 100%)',
                  boxShadow: '0 0 10px rgba(255, 250, 190, 1), 0 0 26px rgba(226, 240, 150, 0.8), 0 0 48px rgba(170, 220, 110, 0.45)',
                }}
              />
            </motion.div>
          ))}
        </div>
      )}

      {/* 130% 크기로 정밀 확대된 물뿌리개와 상대위치가 유지된 파티클 분사구 */}
      <AnimatePresence>
        {isWaterActive && (
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{
              opacity: 1,
              // 70% 크기. 기준점을 왼쪽 위로 두어 살수구와 물줄기가 함께 줄어든다
              scale: 0.7,
              x: mousePos.x - 148, // 살수구가 커서의 왼쪽 위에 오도록 맞춘 오프셋
              y: mousePos.y - 108,
            }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{
              type: 'spring',
              damping: 30,
              stiffness: 320,
              mass: 0.5,
            }}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '169px',
              transformOrigin: '0 0',
              pointerEvents: 'none',
              zIndex: 99,
            }}
          >
            <motion.div
              animate={{
                rotate: isPouring ? -42 : 0,
                x: isPouring ? -16.25 : 0, // 기울임 변위 130% 정밀 적용
                y: isPouring ? 13 : 0,
              }}
              transition={{
                type: 'spring',
                stiffness: 260,
                damping: 18,
              }}
              style={{
                position: 'relative',
                width: '100%',
                transformOrigin: '70% 60%',
              }}
            >
              {/* 그림의 빈 여백만큼 밀어 내서 물뿌리개가 상자를 가득 채우게 한다 */}
              <div style={{ position: 'relative', width: '100%', paddingTop: pct(CAN_H / CAN_W) }}>
                <img
                  src={`${BASE_URL}waterd.png`}
                  alt="Watering Can"
                  style={{
                    position: 'absolute',
                    left: pct(-CAN.left / CAN_W),
                    top: pct(-CAN.top / CAN_H),
                    width: pct(CAN.w / CAN_W),
                    height: 'auto',
                    display: 'block',
                    filter: 'drop-shadow(0 10px 18px rgba(0,0,0,0.3))',
                  }}
                />
              </div>

              <AnimatePresence>
                {isEmittingWater && (
                  <div
                    style={{
                      position: 'absolute',
                      top: pct((CAN.roseY - CAN.top) / CAN_H),
                      left: pct((CAN.roseX - CAN.left) / CAN_W),
                      width: 0,
                      height: 0,
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        transform: 'rotate(42deg)',
                        transformOrigin: '0 0',
                      }}
                    >
                      {WATER_PARTICLES.map((p) => (
                        <motion.div
                          key={p.id}
                          initial={{
                            x: p.holeX,
                            y: p.holeY,
                            scale: 0.1,
                            opacity: 0,
                          }}
                          animate={{
                            x: p.xFrames,
                            y: p.yFrames,
                            scale: [0.2, 1.05, 0.9, 0.5],
                            opacity: [0, 0.95, 0.95, 0],
                          }}
                          transition={{
                            duration: p.duration,
                            delay: p.delay,
                            repeat: Infinity,
                            ease: 'linear',
                            times: [0, 0.08, 0.85, 1],
                          }}
                          style={{
                            position: 'absolute',
                            width: `${p.size}px`,
                            height: `${p.size}px`,
                            borderRadius: '50%',
                            background:
                              'radial-gradient(circle, #ffffff 40%, rgba(165, 225, 255, 0.95) 75%, rgba(90, 180, 255, 0.8) 100%)',
                            boxShadow: '0 0 3px rgba(180, 230, 255, 0.85)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <p className="garden-message" role="status">
        {badgeNotice ? badgeNotice.text
          : isWaterActive ? `꽃 위를 누르거나 쓸어 물을 주세요 · ${Math.round(waterExp)}%`
          : isWindActive ? `꽃 사이로 바람이 지나가요 · ${Math.round(lifeExp)}%`
          : isSunActive ? `따뜻한 빛을 받고 있어요 · ${Math.round(sunExp)}%`
          : '작은 돌봄으로, 조금씩 자라요'}
      </p>
      </section>
      {/* 뱃지 층은 트리에서 늘 같은 자리에 있다. 탭이 바뀌어도 다시 마운트되지 않아
          햇빛·공기 캔버스 모션이 끊기지 않고 두 탭에서 똑같이 이어진다 */}
      {view === 'missions' && <header className="care-page-head"><h1>오늘의 돌봄</h1></header>}
      {view === 'missions' && (
        <section className="stage-quota" aria-label="이번 단계에 필요한 공급">
          <div className="stage-quota-row">
            <strong>{STAGE_NAMES[stage]}</strong>
            {isFullyGrown && givenCount === RESOURCE_KINDS.length && (
              <span className="growth-progress" role="status">꽃이 활짝 피었어요</span>
            )}
          </div>
          <ul className="stage-pips">
            {RESOURCE_KINDS.filter((kind) => supplyNeeded(kind) > 0).map((kind) => (
              <li key={kind} style={{ order: orderOf(kind) }}>
                {Array.from({ length: supplyNeeded(kind) }, (_, i) => (
                  <span key={i} className="stage-pip" data-given={i < given[kind]} role="img"
                    aria-label={`${resourceMissions[kind].name} ${i < given[kind] ? '공급 완료' : '공급 필요'}`}>
                    <ResourceIcon kind={kind} />
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="badge-layer" onPointerDown={(e) => e.stopPropagation()}>
        {badgeGrid}
      </div>
      {view === 'missions' && (
        <section id="care-panel" className="care-panel">
          {missionPanel}
        </section>
      )}
      {view === 'missions' && children}
      {meditationOpen && <MeditationMission
        onClose={() => setMeditationOpen(false)}
        onComplete={() => {
          if (!doneMissions.air.includes('meditate')) toggleMission('air', 'meditate');
          setMeditationOpen(false);
        }} />}
      {openVerify && <MissionVerify
        key={`${openVerify.kind}-${openVerify.item.id}`}
        kind={openVerify.kind}
        mission={openVerify.item}
        onClose={() => setOpenVerify(null)}
        onDone={(photo) => {
          const { kind, item } = openVerify;
          if (!doneMissions[kind].includes(item.id)) toggleMission(kind, item.id, photo ?? null);
          setOpenVerify(null);
        }} />}
    </main>
  );
}

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion, useAnimationControls } from 'framer-motion';
import './App.css';
import useResourceCanvases from './features/garden/useResourceCanvases.js';
import MissionSaveContext from './components/MissionSaveContext.js';
import { MissionVerify } from './VerifyMissions.jsx';
import ResourceIcon from './ResourceIcon.jsx';
import { drainResource, gardenReducer } from '../shared/gardenReducer.js';
import { createMissionRecord } from '../shared/missionHistory.js';
import { RESOURCE_THEMES } from '../shared/resourceThemes.js';
import { emptyGarden, frameAt, growthEndsAt } from '../shared/gardenState.js';
import { RESOURCE_MISSIONS } from '../shared/missions.js';
import { RESOURCE_KINDS, EMPTY_COUNTS, VESSEL, SUPPLY_SHAPE, FLOWERS, ROLES, TIER_WEIGHT, STAGES, STAGE_NAMES, LAST_STAGE, calculateWeight, sunTimes, STAGE_FRAME, SUPPLY_SECONDS, roleOfKind, supplyProgress, earnsPebble } from '../shared/gardenRules.js';
import { assetUrl } from '../shared/imageAssets.js';
import { PLANT_GROUND, PLANT_ART } from './features/garden/plantArt.js';
import { GardenPebbles } from './features/garden/GardenTraces.jsx';
import { deviceStorage, readContent, writeContent } from '../shared/localMissionContent.js';

const BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) ||
  (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL) ||
  '/';

const gardenBackground = assetUrl('gardenb', BASE_URL);

// 개발 빌드에서만 켜지는 단축키. 빌드하면 이 값이 false로 접혀 코드째 사라진다
const DEV_KEYS = Boolean(
  typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV,
);

const getRandom = (min, max) => Math.random() * (max - min) + min;
const pct = (value) => `${value * 100}%`;
// 흔들림 겹들은 모두 크기가 없는 기준점이어야 휘는 축이 밑동에 머문다
const SWAY_BOX = { position: 'absolute', left: 0, bottom: 0, width: 0, height: 0 };

// 흙 공급: 밑동 둘레 땅에 고인 양분이 무지갯빛 기운이 되어 꽃으로 올라간다.
// 흙은 한 색을 갖지 않고 그 모두를 품는다. 그래서 줄기마다 색상환을 고르게 한 바퀴 돌린다.
// 다만 빛의 색(노랑·주황, hue 35~65)은 햇빛 공급과 헷갈리니 빼고, 그 자리를 빨강(8)과 연두(80)로 채운다.
// 예전(11-30)의 선명한 무지개를 살리되 채도를 조금 낮추고, 바깥 번짐은 흙빛으로 가라앉힌다
const SOIL_RIBBONS = [
  // fx는 꽃 반폭에 대한 비율. 꽃이 클수록 빛도 넓게 퍼진다
  { id: 'sb-1', fx: -0.92, width: 20, hue: 8, delay: 0.00, duration: 1.75, sway: 14, reach: 0.60 },
  { id: 'sb-2', fx: -0.58, width: 26, hue: 80, delay: 0.34, duration: 1.95, sway: 10, reach: 0.82 },
  { id: 'sb-3', fx: -0.22, width: 30, hue: 150, delay: 0.14, duration: 2.05, sway: 6, reach: 0.98 },
  { id: 'sb-4', fx: 0.10, width: 34, hue: 200, delay: 0.52, duration: 2.15, sway: -4, reach: 1.00 },
  { id: 'sb-5', fx: 0.44, width: 27, hue: 262, delay: 0.26, duration: 1.90, sway: -9, reach: 0.86 },
  { id: 'sb-6', fx: 0.78, width: 21, hue: 300, delay: 0.66, duration: 1.70, sway: -13, reach: 0.68 },
  { id: 'sb-7', fx: -0.04, width: 38, hue: 340, delay: 0.80, duration: 2.25, sway: 2, reach: 0.92 },
];
// 빨려 올라가며 가운데로 모이는 알갱이
const SOIL_SPARKS = [
  // 올라가면서 꽃을 가로질러 반대편으로 감았다가 가운데로 모인다
  { id: 'sp-1', fx: -1.05, size: 7, hue: 8, delay: 0.00, duration: 1.70, reach: 0.78 },
  { id: 'sp-2', fx: -0.72, size: 5, hue: 80, delay: 0.42, duration: 1.95, reach: 0.95 },
  { id: 'sp-3', fx: -0.34, size: 6, hue: 150, delay: 0.76, duration: 1.80, reach: 0.88 },
  { id: 'sp-4', fx: 0.28, size: 5, hue: 200, delay: 0.20, duration: 2.00, reach: 0.98 },
  { id: 'sp-5', fx: 0.66, size: 7, hue: 262, delay: 0.58, duration: 1.75, reach: 0.82 },
  { id: 'sp-6', fx: 1.02, size: 4, hue: 300, delay: 0.90, duration: 1.90, reach: 0.92 },
  { id: 'sp-7', fx: -0.92, size: 5, hue: 340, delay: 1.12, duration: 1.85, reach: 0.72 },
  { id: 'sp-8', fx: 0.88, size: 6, hue: 176, delay: 0.34, duration: 2.05, reach: 0.86 },
];


// 물뿌리개 그림(waterd)은 432x577 캔버스 안에서 x 18~393, y 148~433에만 그려져 있다.
// 여백을 덜어 내야 살수구가 커서에 붙고, 크기를 줄여도 물줄기가 따라 줄어든다
const CAN = { w: 432, h: 577, left: 18, top: 148, right: 393, bottom: 433, roseX: 45, roseY: 190 };
const CAN_W = CAN.right - CAN.left;
const CAN_H = CAN.bottom - CAN.top;

// 정원의 공기는 뱃지 띠(위에서 86px, 높이 74px 남짓)가 끝나는 자리에서 시작한다.
// 반딧불이가 올라갈 수 있는 가장 높은 곳이 곧 띠의 아랫변이다
const GARDEN_AIR = {
  position: 'absolute',
  top: 'calc(162px + env(safe-area-inset-top, 0px))',
  left: 0, right: 0, bottom: 0,
  pointerEvents: 'none',
  // 꽃(z 8·9)보다 위. 나비와 반딧불이가 꽃 앞을 지나간다
  zIndex: 10,
};

// 바람은 임의로 분다. 어디서 와서 어디로 가는지 알 수 없다는 것이 이 정원 공기의 규칙이라,
// 나비와 반딧불이의 자리·속도·경로는 고정값이 아니라 열 때마다 새로 뽑는다
const rand = (min, max) => min + Math.random() * (max - min);
const randSteps = (count, min, max) => Array.from({ length: count }, () => rand(min, max));
// 키프레임 간격까지 어긋나게 둔다. 고르게 놓으면 되풀이가 눈에 보인다
const randStops = (count) => Array.from({ length: count }, (_, i) => (
  i === 0 ? 0 : i === count - 1 ? 1 : i / (count - 1) + rand(-0.06, 0.06)
));

// 나비는 한 줄 위를 가지 않는다. 주기가 서로 안 맞아떨어지는 사인 몇 개를 겹치면
// 매끄러우면서 되풀이가 없는 곡선이 되고, 그 위를 촘촘히 찍어 건너간다.
// 점을 많이 찍을수록 꺾인 선이 아니라 곡선으로 보인다
const BUTTERFLY_SAMPLES = 120;
const butterflyPath = (fromX, toX, topLo, topHi) => {
  const wave = (aMin, aMax) => ({ a: rand(aMin, aMax), f: rand(0.7, 2.4), p: rand(0, Math.PI * 2) });
  const xw = [wave(0.5, 1), wave(0.3, 0.7), wave(0.15, 0.4)];
  const yw = [wave(0.6, 1), wave(0.35, 0.8), wave(0.2, 0.5)];
  // 사인들이 서로 어긋나 합이 잘 안 커지므로, 키워 놓고 -1~1로 잘라 폭을 다 쓴다
  const at = (ws, u) => {
    const raw = ws.reduce((sum, w) => sum + w.a * Math.sin(w.f * Math.PI * 2 * u + w.p), 0)
      / ws.reduce((sum, w) => sum + w.a, 0);
    return Math.max(-1, Math.min(1, raw * 2.1)) * 0.75;
  };
  const lefts = [];
  const tops = [];
  const mid = (topLo + topHi) / 2;
  const amp = (topHi - topLo) / 2;
  const span = toX - fromX;
  for (let i = 0; i < BUTTERFLY_SAMPLES; i += 1) {
    const u = i / (BUTTERFLY_SAMPLES - 1);
    // 양 끝은 화면 밖이라 흔들림을 줄여, 들어오고 나가는 길만 곧게 둔다
    const edge = Math.sin(u * Math.PI);
    lefts.push(`${(fromX + span * u + span * 0.22 * at(xw, u) * edge).toFixed(1)}%`);
    tops.push(`${Math.max(0, mid + amp * at(yw, u)).toFixed(1)}%`);
  }
  return { lefts, tops };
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
  { id: 'st-16', left: 70.0, top: 8.0, size: 2.2, delay: 1.1, duration: 3.5 },
  { id: 'st-17', left: 78.0, top: 21.0, size: 2.1, delay: 3.6, duration: 3.9 },
  { id: 'st-18', left: 60.0, top: 26.0, size: 2.4, delay: 0.9, duration: 4.4 },
];

// 다리는 그리지 않는다. 몸에서 뻗은 가는 선 여러 개가 벌레로 보이게 하는 가장 큰 이유다.
// 앞날개도 짙은 갈색이면 나방이 되므로 뒷날개와 같은 계열의 밝은 색으로 둔다
const BUTTERFLY_PALETTE = {
  butter: { fore: '#F0C95E', foreFar: '#D9AE43', hind: '#FAE7A8', hindFar: '#EDD68E', vein: '#C79B35', spot: '#D9A845', edge: '#A87C28', body: '#6B5324' },
  lilac: { fore: '#C9B2EC', foreFar: '#AE93DC', hind: '#EFE7FA', hindFar: '#DCCFF2', vein: '#9177C6', spot: '#AE92DC', edge: '#7D64AE', body: '#574571' },
};
const WING_FORE = 'M42,42 C40.5,27 37,11 30,3 C24.5,-2.8 13.5,-0.5 10.5,8 C7,18 21,34.5 37,41 Z';
const WING_HIND = 'M40,43 C31,46.5 15.5,45 8,37.5 C2,31.5 4.5,22 13,23.2 C23,24.6 34.5,35 39,41.5 Z';
const BUTTERFLY_BODY = 'M30,44.6 C33,41.4 42,40.6 46.4,42.2 C48.6,43 48.5,44.8 46.2,45.5 C41,47 33,47.2 30,44.6 Z';

// 크레파스로 그린 나비를 뒤에서 비스듬히 본 구도. 몸통은 오른쪽 아래로 기울고
// 날개는 왼쪽 위로 솟는다. 정원 그림과 같은 결을 입도록 crayon-texture를 통과시킨다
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

// 뱃지용 크레파스 팔레트 (꽃 그림의 손칠 톤에 맞춤)
const CRAYON_PAPER = '#fbf6ea';
const CRAYON_IDLE = '#a39c8c';

// 크레파스 빗금: 칠한 면 위에 비스듬한 결을 얹어 손으로 칠한 느낌을 낸다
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
// 공기 공급은 아래서 불어오는 바람이 아니라 숨이다.
// 사람이 숨 쉴 때 가슴이 오르내리듯, 들이쉬면 꽃이 천천히 부풀어 오르고 내쉬면 가라앉는다.
// 한 번 공급에 두 번 숨 쉰다. 네 요소의 공급 길이(SUPPLY_SECONDS, 9초)에 맞춘 수다.
// 한 번 숨 쉬는 데 4.5초: 들숨 1.8초 → 잠깐 멈춤 0.27초 → 날숨 2.43초. 날숨을 길게 둔다
const BREATHS_PER_SUPPLY = 2;
const BREATH_SECONDS = SUPPLY_SECONDS / BREATHS_PER_SUPPLY;
const BREATH_TIMES = [0, 0.4, 0.46, 1];
const BREATH_EASE = ['easeInOut', 'linear', 'easeInOut'];
// 공기는 마지막 날숨이 끝나는 순간 바닥난다
const AIR_DRAIN_PER_SECOND = 100 / SUPPLY_SECONDS;
const BREATH_INHALE_MS = BREATH_TIMES[2] * BREATH_SECONDS * 1000;
// 숨 곁에 산들바람이 아래에서 올라온다. 예전의 센 상승풍(12줄, 1초 안팎, 빛 0.65)과
// 지금의 옅은 바람(6줄, 3초 남짓, 빛 0.34) 사이로 둔다. 흔들리며 올라가 사라진다
const BREEZE_STREAKS = Array.from({ length: 8 }, (_, i) => ({
  id: `breeze-${i}`,
  left: `${28 + i * 6 + rand(-3, 3)}%`,
  width: rand(1.4, 2.6),
  height: rand(90, 160),
  drift: rand(-14, 14),
  duration: rand(2.0, 2.8),
  delay: (i / 8) * 2.4 + rand(0, 0.4),
}));
// 바람에 실려 밑동 둘레에서 꽃 위로 흩날려 오르는 포자. 예전(11-30) 포자를 되살리되
// 수는 18개에서 12개로, 속도는 조금 느리게 해 숨결과 박자가 부딪히지 않게 한다.
// 좌표는 식물 컨테이너 기준이고 위아래는 꽃 키에 맞춰 그릴 때 정한다
const RISING_SPORES = Array.from({ length: 12 }, (_, i) => ({
  id: `spore-${i}`,
  startX: rand(-70, 70),
  endX: rand(-90, 90),
  wobble: rand(-18, 18),
  rise: rand(0.7, 1.08),
  duration: rand(1.3, 1.9),
  delay: (i / 12) * 1.6 + rand(0, 0.3),
  size: rand(3.5, 6.5),
}));


// [공기] 입김 바람결: 날숨마다 꽃 밑동 곁에서 바람결 몇 가닥이 일어 꽃을 쓰다듬듯 타고 올라간다.
// 경로는 꽃 크기(밑동~꼭대기)를 0~100으로 본 좌표다. 잎 바깥으로 살짝 부풀었다가 꼭대기 쪽으로 모인다
const BREATH_STRANDS = [
  { id: 'strand-l', d: 'M46 100 C 30 78, 22 58, 32 38 S 46 12, 40 0', lag: 0, width: 2.2 },
  { id: 'strand-r', d: 'M54 100 C 70 80, 80 60, 70 40 S 54 14, 62 0', lag: 0.04, width: 2.2 },
  { id: 'strand-wl', d: 'M47 100 C 38 74, 16 62, 12 40 S 18 16, 26 4', lag: 0.09, width: 1.6 },
  { id: 'strand-wr', d: 'M53 100 C 62 74, 84 62, 88 42 S 82 16, 74 4', lag: 0.12, width: 1.6 },
  { id: 'strand-c', d: 'M50 100 C 46 76, 56 52, 50 30 S 44 10, 50 0', lag: 0.07, width: 1.4 },
];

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
// 받침 유무에 맞춰 조사를 붙인다 (물이/공기가, 햇빛을/공기를)
const withJosa = (word, withBatchim, withoutBatchim) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 !== 0 ? withBatchim : withoutBatchim);
};

// 단계 몫을 다 채우고 기다리는 동안 쓰는 말. 시각 뒤에 붙어 한 줄이 된다("저녁 7시쯤 새싹이 올라와요")
const STAGE_STORY = [
  null,
  { wait: '새싹이 올라와요' },
  { wait: '줄기가 올라와요' },
  { wait: '봉오리가 올라와요' },
  { wait: '꽃잎이 올라와요' },
  { wait: '꽃이 올라와요' },
];

// "저녁 7시쯤", "내일 새벽 1시 반쯤". 몇 시간 뒤보다 시각이 기다릴 대상을 선명하게 한다
const formatEta = (at, now = Date.now()) => {
  const d = new Date(at);
  const h = d.getHours();
  const part = h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '저녁';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const time = `${part} ${h12}시${d.getMinutes() >= 30 ? ' 반' : ''}쯤`;
  return new Date(now).toDateString() === d.toDateString() ? time : `내일 ${time}`;
};

// 꽃 성장 그림 1~13번 (public/{꽃}{n}.png). 꽃마다 13장씩 따로 있다
// 밑동(baseX)은 아래쪽 30% 구간의 알파 가중 가로 무게중심 = 뿌리목.
// 맨 아래 띠의 평균을 쓰면 잎이 한쪽으로 퍼진 그림에서 줄기가 구멍 밖으로 밀려난다.
// 모든 그림의 밑동을 같은 바닥점(PLANT_GROUND)에 맞추고 height(px)만큼 보이게 키운다
export default function App({ userId, view = 'flower', flower = 'crocus', initialGarden, onGardenChange, onCommitMission, children, onStageChange, currentHour, onOpenMissions, onMissionComplete, missionRequest, onMissionRequestHandled, unavailableEnvironment = [], onPlaySound, stickerOverlay }) {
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
  // 움직임 줄이기를 켠 사람에게는 부풀고 모이는 움직임 대신 문구만 숨을 따라간다
  const reduceMotion = useReducedMotion();
  const [breathPhase, setBreathPhase] = useState('in');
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
  const [isSoilFilling, setIsSoilFilling] = useState(false);
  const isSoilFillingRef = useRef(false);
  const pendingSoilRef = useRef(0);
  useEffect(() => { isSoilFillingRef.current = isSoilFilling; }, [isSoilFilling]);

  // [미션]
  const [openMission, setOpenMission] = useState(null);
  const [openVerify, setOpenVerify] = useState(null);
  // 개발자 모드: M으로 모든 미션 목록을 열어 아무 미션이나 인증 창을 시험한다.
  // 단계·난이도·환경과 상관없이 다 보이고, 끝내도 꽃에 주지 않는다(기록도 남기지 않는다)
  const [devMissions, setDevMissions] = useState(false);
  const [devVerify, setDevVerify] = useState(null);
  const [doneMissions, setDoneMissions] = useState(restored.doneMissions);
  const [rewardedResource, setRewardedResource] = useState(null);
  const [completionError, setCompletionError] = useState('');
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
    const { items } = resourceMissions[kind];
    const item = items.find(entry => entry.id === id);
    if (!item) return false;
    const record = createMissionRecord({ missionId: id, kind, title: item.label, photo, method: item.verify ?? 'manual' });
    const next = gardenReducer(captureGarden(), { type: 'completeMission', kind, missionId: id });
    try { onCommitMission?.(next, record); }
    catch (error) { setCompletionError(error.message); return false; }
    setCompletionError('');
    setDoneMissions(next.doneMissions);
    onMissionComplete?.({ ...record, gardenManaged: Boolean(onCommitMission) });
    const share = 100 / vesselSize;
    const { pending, exp } = missionFill[kind];
    if (doneMissions[kind].length + 1 >= vesselSize) {
      // 마지막 미션은 오차 없이 끝까지 가득 채운다
      pending.current = 101 - exp;
    } else {
      pending.current += share;
    }
    setRewardedResource(kind);
    onPlaySound?.(kind);
    missionFill[kind].setFilling(true);
    return true;
  };

  // 꽃 밑동의 위치(정원 장면 기준 px). 꽃 몸체 상자의 아래 가운데에서 땅 높이만큼 올라간 곳이다
  const flowerBasePoint = () => {
    const scene = sceneRef.current;
    const body = flowerRef.current;
    if (!scene || !body) return null;
    const s = scene.getBoundingClientRect();
    const f = body.getBoundingClientRect();
    if (!s.width || !f.width) return null;
    return { x: f.left + f.width / 2 - s.left, y: f.bottom - PLANT_GROUND * flowerScale - s.top, scene: s };
  };

  // 누른 자리가 꽃 위인가. 밑동 위로 꽃 키만큼, 좌우로 키의 절반 남짓을 꽃으로 본다
  const flowerHit = (event) => {
    if (isWaterActive || reduceMotion || plantFrame === 0) return null;
    const base = flowerBasePoint();
    if (!base) return null;
    const x = event.clientX - base.scene.left;
    const y = event.clientY - base.scene.top;
    const h = (PLANT_ART[flowerDef.art]?.[plantFrame]?.height ?? 110) * flowerScale;
    if (y > base.y + 16 || y < base.y - h - 24 || Math.abs(x - base.x) > Math.max(40, h * 0.55)) return null;
    return { base, x };
  };

  // 꽃을 누르면 누른 반대쪽으로 살짝 밀리고, 누른 채 쓸면 쓰는 쪽으로 따라 밀린다.
  // 손을 떼면 천천히 제자리로 돌아온다. 되튕기지 않도록 지나치지 않고 멈추는 곡선만 쓴다.
  // 기울임(skewX)이라 밑동은 그 자리에 있고 위로 갈수록 많이 밀린다
  const PUSH_TAP_DEG = 3;
  const PUSH_MAX_DEG = 9;
  const PUSH_DEG_PER_PX = 0.09;
  const pushFlower = (event) => {
    const hit = flowerHit(event);
    if (!hit) return;
    // 오른쪽을 누르면 왼쪽으로 밀린다 (skewX가 양수면 위쪽이 왼쪽으로 간다)
    const dir = hit.x >= hit.base.x ? 1 : -1;
    pushRef.current = { id: event.pointerId, startX: event.clientX, lean: dir * PUSH_TAP_DEG };
    flowerControls.start({ skewX: dir * PUSH_TAP_DEG, transition: { duration: 0.35, ease: 'easeOut' } });
  };
  const dragFlower = (event) => {
    const push = pushRef.current;
    if (!push || push.id !== event.pointerId) return;
    const dx = event.clientX - push.startX;
    const deg = Math.max(-PUSH_MAX_DEG, Math.min(PUSH_MAX_DEG, push.lean - dx * PUSH_DEG_PER_PX));
    flowerControls.start({ skewX: deg, transition: { duration: 0.12, ease: 'linear' } });
  };
  const releaseFlower = (event) => {
    const push = pushRef.current;
    if (!push || push.id !== event.pointerId) return;
    pushRef.current = null;
    flowerControls.start({ skewX: 0, transition: { duration: 1.6, ease: [0.22, 1, 0.36, 1] } });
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

  // [만지기] 꽃을 누르거나 쓸었을 때 밀리는 층. 흔들림 층 바깥에 있어서 두 움직임이 서로 덮지 않는다
  const flowerControls = useAnimationControls();
  const pushRef = useRef(null);
  const [flowerAnchor, setFlowerAnchor] = useState({ left: '50%', bottom: 0 });
  // 꽃 화면에서 아직 줄 수 없는 뱃지를 눌렀을 때 아래에 잠깐 뜨는 문구
  const [badgeNotice, setBadgeNotice] = useState(null);
  // 단계가 올라가는 순간 화면 가운데에 잠깐 떠 있는 안내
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
      // gardenb는 cover로 가운데 맞춰 깔린다. 심는 구멍의 중심이 (875, 642)이다.
      // gardenc와 비교해 구멍이 가로로 8px밖에 차이 나지 않아 값을 그대로 쓴다.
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

  const [plantFrame, setPlantFrame] = useState(() => frameAt(restored.stage, restored.growthStartedAt, Date.now(),
    supplyProgress(restored.stage, restored.given, flower)));

  // 단계를 바꾼다. 새 단계는 아직 아무것도 받지 않았고,
  // 기다림이 있는 단계면 대표 그림 바로 앞 장에서 기다린다(GROWTH_HOURS)
  const goToStage = useCallback((nextStage) => {
    setStage(nextStage);
    setAdvanceAt(null);
    const startedAt = nextStage === 0 ? null : Date.now();
    setGrowthStartedAt(startedAt);
    setPlantFrame(frameAt(nextStage, startedAt, Date.now(), 0));
  }, []);

  // 그림이 바뀔 때 깜빡이지 않도록 고른 꽃의 그림을 미리 받아 둔다
  useEffect(() => {
    const art = FLOWERS[flower]?.art ?? FLOWERS.crocus.art;
    [Math.max(1, plantFrame), Math.min(13, plantFrame + 1)].forEach(frame => { new Image().src = assetUrl(`${art}${frame}`, BASE_URL); });
  }, [flower, plantFrame]);

  // [성장] 한 단계에서 네 원소를 각각 한 번씩 끝까지 주면 다음 단계로 자란다
  // supplying: 가득 채워 주기 시작한 원소 (도중에 멈춰도 이어서 줄 수 있음)
  // given: 이번 단계에 그 원소를 몇 번 주었는지
  const [supplying, setSupplying] = useState(restored.supplying);
  // 개발자 키로 준 공급. 하루 한 번 제한에 세지 않는다
  const devSupplyRef = useRef(new Set());
  // 요소마다 마지막으로 다 준 시각. 같은 날에는 다시 주지 않는다
  const [lastSupplyAt, setLastSupplyAt] = useState(() => ({
    ...Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, null])),
    // 이 칸이 없던 때 저장된 정원이면 아무것도 덮이지 않는다
    ...restored.lastSupplyAt,
  }));
  const [given, setGiven] = useState(restored.given);
  const flowerDef = FLOWERS[flower] ?? FLOWERS.crocus;
  // 요소 → 역할(main/second/third). 뱃지 순서와 공급 횟수가 여기서 나온다
  const roleOf = (kind) => roleOfKind(flower, kind);
  // 뱃지 순서: 주 요소 → 보조 1 → 보조 2 → 흙
  const orderOf = (kind) => (kind === 'soil' ? ROLES.length : ROLES.indexOf(roleOf(kind)));
  const supplyNeeded = (kind) => SUPPLY_SHAPE[roleOf(kind)][stage] ?? 0;
  const supplyLocked = (kind) => supplyNeeded(kind) === 0;
  // [조약돌] 공급했는데 꽃이 당장 아무 반응이 없을 때만, 방금 준 요소의 돌이 화단에 놓인다(규칙: earnsPebble).
  // 돌은 실제로 준 공급의 기록이다. 놓인 차례와 색을 기기에 적어 두고, 덧붙이기만 한다.
  // 정원 상태에서 거꾸로 짐작해 채우거나 덜어 내지 않는다. 그렇게 하면 색이 준 요소와 어긋나거나,
  // 몫보다 더 준 돌(개발자 키)이 단계를 넘을 때 사라졌다.
  // 꽃을 바꿔도 정원은 그대로이므로 돌도 그대로다. 정원이 처음(씨앗, 아무것도 안 줌)으로 돌아가면 비운다
  const pebbleKey = `first-step-pebbles-v2:${userId ?? 'local'}`;
  const [pebbleKinds, setPebbleKinds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(pebbleKey));
      return Array.isArray(saved) ? saved.filter((kind) => RESOURCE_KINDS.includes(kind)) : [];
    } catch { return []; }
  });
  // 첫 조약돌이 놓일 때 한 번만, 왜 돌이 생기는지 한 줄로 알린다. 그 뒤로는 말하지 않는다
  const pebbleToldKey = `first-step-pebble-told:${userId ?? 'local'}`;
  const [pebbleNoticeAt, setPebbleNoticeAt] = useState(0);
  const tellFirstPebble = () => {
    let told = false;
    try { told = localStorage.getItem(pebbleToldKey) === '1'; localStorage.setItem(pebbleToldKey, '1'); } catch { /* 못 적으면 이번만 알린다 */ }
    if (!told) setPebbleNoticeAt(Date.now());
  };
  useEffect(() => {
    if (!pebbleNoticeAt) return undefined;
    const timer = setTimeout(() => setPebbleNoticeAt(0), 7600);
    return () => clearTimeout(timer);
  }, [pebbleNoticeAt]);
  // 돌이 은은하게 빛나는 순간. 단계를 넘는 순간과, 기다린 끝에 새 모습이 나타나는 순간 두 번이다
  const [pebbleGlowAt, setPebbleGlowAt] = useState(0);
  useEffect(() => {
    if (!pebbleGlowAt) return undefined;
    const timer = setTimeout(() => setPebbleGlowAt(0), 4000);
    return () => clearTimeout(timer);
  }, [pebbleGlowAt]);
  const isFreshGarden = stage === 0 && RESOURCE_KINDS.every((kind) => !given[kind]);
  useEffect(() => {
    if (isFreshGarden) setPebbleKinds((prev) => (prev.length ? [] : prev));
  }, [isFreshGarden]);
  const pebbleKindsRef = useRef(pebbleKinds);
  pebbleKindsRef.current = pebbleKinds;
  useEffect(() => {
    try { localStorage.setItem(pebbleKey, JSON.stringify(pebbleKinds)); } catch { /* 못 적으면 다음에 기본 순서로 채운다 */ }
  }, [pebbleKey, pebbleKinds]);
  // 하루에 요소당 한 번. 3주라는 기간은 이 페이스에서 나온 숫자다.
  // 미션은 계속 할 수 있고 그릇에는 계속 모인다. 막는 것은 '주는 동작'뿐이다
  const sameDay = (a, b) => a && new Date(a).toDateString() === new Date(b).toDateString();
  const suppliedToday = (kind) => !supplying[kind] && sameDay(lastSupplyAt?.[kind], Date.now());
  const supplyDone = (kind) => given[kind] >= supplyNeeded(kind);
  const vesselSize = VESSEL[stage] ?? 1;
  const givenCount = RESOURCE_KINDS.filter(supplyDone).length;

  const isFullyGrown = stage === LAST_STAGE;
  // 자라는 동안에는 공급을 열지 않는다. 미션은 할 수 있고 그릇에만 모인다
  const isGrowing = plantFrame < (STAGE_FRAME[stage] ?? 0);

  // 이번 단계에 줄 몫 중 얼마나 줬나(0~1). 단계 안의 그림이 이만큼 다음 모습 쪽으로 나아간다
  const stageProgress = supplyProgress(stage, given, flower);
  // 단계를 넘고 대표 그림을 기다리는 중이면 그 끝나는 시각
  const growthEnd = isGrowing ? growthEndsAt(stage, growthStartedAt) : null;
  const waitingText = growthEnd ? `${formatEta(growthEnd)} ${STAGE_STORY[stage]?.wait ?? '올라와요'}` : '';

  // 그림 번호를 다시 계산한다. 공급할 때(진척), 1분마다, 화면이 다시 보일 때,
  // 그리고 기다림이 끝나는 바로 그 시각에
  useEffect(() => {
    const tick = () => setPlantFrame(frameAt(stage, growthStartedAt, Date.now(), stageProgress));
    tick();
    const timer = setInterval(tick, 60000);
    const endsAt = growthEndsAt(stage, growthStartedAt);
    const left = endsAt === null ? -1 : endsAt - Date.now();
    const exact = left > 0 && left < 86400000 ? setTimeout(tick, left + 50) : null;
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      if (exact) clearTimeout(exact);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stage, growthStartedAt, stageProgress]);

  // [맞이] 새 단계의 대표 그림이 나타나는 순간. 화단의 돌들이 차례로 은은하게 빛나고, 빛이 모였다 퍼지며 꽃이 한 번 부푼다.
  // 글은 띄우지 않는다.
  // 어느 단계까지 맞이했는지 기기에 적어 두어, 자리를 비운 사이에 자랐으면 돌아오는 순간 맞이한다
  const [ceremonyAt, setCeremonyAt] = useState(0);
  useEffect(() => {
    // 지금 모습까지 다 자라난 단계. 기다리는 중이면 아직 그 전 단계다
    const arrived = isGrowing ? stage - 1 : stage;
    const key = `first-step-stage-welcomed:${userId ?? 'local'}`;
    let welcomed = null;
    try { welcomed = localStorage.getItem(key); } catch { /* 저장소를 못 쓰면 맞이하지 않고 넘어간다 */ }
    try { localStorage.setItem(key, String(arrived)); } catch { /* 위와 같다 */ }
    // 처음 적는 때(이 기능이 생기기 전부터 쓰던 사람)는 지금 모습을 이미 맞이한 것으로 본다.
    // 처음부터 다시 시작한 때(단계가 내려간 때)도 맞이할 것이 없다
    if (welcomed === null || arrived <= 0 || arrived <= Number(welcomed)) return;
    const now = Date.now();
    setCeremonyAt(now);
    setPebbleGlowAt(now);
    // 기록 탭에 정원에서 일어난 일로 남긴다(이 기기에만). 같은 단계를 두 번 적지 않는다
    try {
      const events = readContent(deviceStorage(), userId, 'garden-events', []);
      if (!events.some((event) => event.stage === arrived && event.flower === flower && event.at > now - 86400000)) {
        writeContent(deviceStorage(), userId, 'garden-events', [...events, { at: now, stage: arrived, flower }].slice(-500));
        window.dispatchEvent(new CustomEvent('first-step:garden-event'));
      }
    } catch { /* 못 적으면 기록에만 빠진다 */ }
    onPlaySound?.('growth');
    if (!reduceMotion) {
      // 새 그림이 겹쳐 나타나는 동안 한 번 부풀었다 자리를 잡는다(1 → 1.06 → 1)
      flowerControls.start({ scale: [0.97, 1.06, 1], transition: { duration: 1.6, ease: [0.22, 1, 0.36, 1] } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGrowing, stage, userId, flower]);
  useEffect(() => {
    if (!ceremonyAt) return undefined;
    const timer = setTimeout(() => setCeremonyAt(0), 3200);
    return () => clearTimeout(timer);
  }, [ceremonyAt]);
  // [기다림] 단계 몫을 다 채워 자랄 때를 기다리기 시작할 때, 그리고 기다리는 중에 정원을 열 때
  // 언제 자라는지를 위쪽에 잠깐 띄운다. 그 뒤로는 아래 안내 줄에만 남는다
  const [waitNoticeAt, setWaitNoticeAt] = useState(0);
  useEffect(() => {
    setWaitNoticeAt(isGrowing ? Date.now() : 0);
  }, [isGrowing, stage]);
  useEffect(() => {
    if (!waitNoticeAt) return undefined;
    const timer = setTimeout(() => setWaitNoticeAt(0), 6000);
    return () => clearTimeout(timer);
  }, [waitNoticeAt]);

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
    // 이번 공급에 꽃이 반응하지 않으면 그 요소의 돌이 놓인다. 놓일지는 주기 전 횟수로 정해진다
    let running = { ...given };
    const quiet = [];
    finished.forEach((kind) => {
      if (earnsPebble(stage, running, kind, flower)) quiet.push(kind);
      running = { ...running, [kind]: (running[kind] || 0) + 1 };
    });
    if (quiet.length) { setPebbleKinds((prev) => [...prev, ...quiet]); tellFirstPebble(); }
    setGiven((prev) => ({ ...prev, ...Object.fromEntries(finished.map((kind) => [kind, (prev[kind] || 0) + 1])) }));
    // 다 준 순간을 적어 둔다. 오늘은 이 요소를 더 줄 수 없다(개발자 키로 준 것은 세지 않는다)
    const now = Date.now();
    const counted = finished.filter((kind) => !devSupplyRef.current.has(kind));
    finished.forEach((kind) => devSupplyRef.current.delete(kind));
    if (counted.length) setLastSupplyAt((prev) => ({ ...prev, ...Object.fromEntries(counted.map((kind) => [kind, now])) }));
  }, [supplying, waterExp, isWaterActive, sunExp, isSunActive, lifeExp, isWindActive, soilExp, isSoilActive]);

  // 네 원소를 다 받으면 잠시 뒤 자동으로 성장 (마지막 단계에서는 그대로 머문다)
  useEffect(() => {
    if (givenCount < RESOURCE_KINDS.length || isFullyGrown) {
      if (advanceAt !== null) setAdvanceAt(null);
      return;
    }
    if (advanceAt === null) { setAdvanceAt(Date.now() + 700); return; }
    const timer = setTimeout(() => {
      const next = stageRef.current + 1;
      goToStage(next);
      setGiven(EMPTY_COUNTS);
      // 그동안 쌓인 돌들이 단계를 넘는 순간 함께 빛난다
      if (pebbleKindsRef.current.length) setPebbleGlowAt(Date.now());
      // 기다림이 있으면 언제 자라는지는 아래 안내 줄(waitingText)이 알려 준다. 따로 카드를 띄우지 않는다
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
    return { version: 1, stage, growthStartedAt, advanceAt, given, supplying, doneMissions, lastSupplyAt,
      resources: { water: clamp(waterExp + pendingWaterRef.current),
        sun: clamp(sunAmountRef.current + pendingSunRef.current),
        air: clamp(airAmountRef.current + pendingAirRef.current),
        soil: clamp(soilVolume / 88 + fallingSoil + pendingSoilRef.current) } };
  };
  latestGarden.current = captureGarden;
  // Synchronous durable cache after each committed simulation update; remote writes
  // are coalesced by useGarden. Animation refs are sampled again before page exit.
  useEffect(() => { onGardenChange?.(captureGarden()); }, [stage, growthStartedAt, advanceAt, given, supplying, doneMissions, lastSupplyAt, waterExp, sunExp, lifeExp, soilExp, onGardenChange]);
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
  const missionDay = new Date().toDateString();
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
  }, [resourceMissions, stage, given, missionDay]);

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

  // 지금 줄 수 없는 이유. 말없이 막히면 고장으로 읽힌다
  const supplyBlockedReason = (kind) => {
    const name = resourceMissions[kind].name;
    if (supplyLocked(kind)) return `지금 꽃에게는 ${withJosa(name, '이', '가')} 필요하지 않아요. 모아 두면 다음 단계에 줄 수 있어요`;
    if (isGrowing) return `${waitingText}. 그때부터 다시 줄 수 있어요`;
    if (supplyDone(kind)) return `이번 단계에는 ${withJosa(name, '을', '를')} 이미 줬어요. 다음 단계에 또 줄 수 있어요`;
    if (suppliedToday(kind)) return `오늘은 ${withJosa(name, '을', '를')} 이미 줬어요. 내일 다시 줄 수 있어요`;
    return null;
  };

  // 막힌 뱃지를 누르면 이유를 알려 주고, 그 요소의 미션 목록으로 데려간다
  const openMissionList = (kind) => {
    if (view === 'missions') setOpenMission((open) => (open === kind ? null : kind));
    else { setOpenMission(kind); onOpenMissions?.(); }
  };

  const handleBadgeClick = (kind) => {
    const { active, setActive, exp, onPause } = resourceControl[kind];
    const blocked = active ? null : supplyBlockedReason(kind);
    if (active || (!blocked && (supplying[kind] && exp > 0 || exp >= 99))) onPlaySound?.(kind);
    if (active) { setActive(false); onPause?.(); }
    else if (blocked) {
      setBadgeNotice({ text: blocked, at: Date.now() });
      // 이미 가득 찼으면 미션 탭에 보낼 이유가 없다. 이유만 알려 주고 그대로 둔다
      if (exp < 99) openMissionList(kind);
    }
    else if (supplying[kind] && exp > 0) setActive(true);
    else if (exp >= 99) {
      setActive(true);
      setSupplying((prev) => ({ ...prev, [kind]: true }));
      resetMissions(kind);
    }
    // 아직 덜 모였다. 모으러 갈 수 있게 미션 목록을 연다
    else openMissionList(kind);
  };

  // 추천 카드와 미션 목록 체크박스가 같은 경로를 쓴다
  const startMissionItem = (kind, id) => {
    if (doneMissions[kind].includes(id)) return;
    const item = resourceMissions[kind].items.find((entry) => entry.id === id);
    if (!item) return;
    // 모든 미션이 같은 인증 창을 쓴다(1분 명상도 같은 타이머 창). AI 판정 여부는 창 안에서 갈린다
    setOpenVerify({ kind, item });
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
          // 40ms마다 줄인다. 누르고 있는 시간을 합쳐 SUPPLY_SECONDS면 다 붓는다
          const next = prev - 100 / (SUPPLY_SECONDS * 1000 / 40);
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

  useResourceCanvases({ sunCanvas, isChargingSunRef, isSunActive, pendingSunRef, sunAmountRef, setIsSunFilling, sunFlareParticles, setSunExp, view, balloonCanvas, isBlowingUpdraftRef, isWindActive, pendingAirRef, airAmountRef, setIsAirFilling, balloonParticles, setLifeExp, soilCanvasRef, isChargingSoilRef, isSoilActive, pendingSoilRef, soilTerrainCols, soilParticles, isSoilFillingRef, setIsSoilFilling, setSoilExp, setIsSoilActive });

  // 개발자 모드. 빌드하면 DEV_KEYS가 false로 접혀 이 코드째 사라지므로
  // 참가자 기기에서는 눌릴 수 없다.
  //   w·l·r·s : 물·햇빛·공기·흙을 그릇을 채워 바로 준다. 진짜 공급 연출이 그대로 돌고(물은 꽃 위를 눌러 붓는다)
  //             정원의 흔적과 단계 진척에 그대로 들어가지만, 하루 한 번·성장 대기·단계 몫 제한은 받지 않는다
  //   Shift+w·l·r·s : 연출 없이 지금 주던 공급을 바로 끝낸다(그릇을 비우고 1회로 센다). 브라우저 테스트도 이 키를 쓴다
  //   g       : 다음 단계로. 성장 대기까지 건너뛰어 맞이 연출을 바로 본다
  useEffect(() => {
    if (!DEV_KEYS) return undefined;
    const SUPPLY_KEYS = {
      w: 'water', 'ㅈ': 'water', l: 'sun', 'ㅣ': 'sun',
      r: 'air', 'ㄱ': 'air', s: 'soil', 'ㄴ': 'soil',
    };

    const startSupply = (kind) => {
      devSupplyRef.current.add(kind);
      if (kind === 'water') {
        pendingWaterRef.current = 0;
        setIsWaterFilling(false);
        setWaterExp(100);
        setIsWaterActive(true);
      } else if (kind === 'sun') {
        pendingSunRef.current = 0;
        setIsSunFilling(false);
        sunAmountRef.current = 100;
        setSunExp(100);
        setIsSunActive(true);
      } else if (kind === 'air') {
        pendingAirRef.current = 0;
        setIsAirFilling(false);
        airAmountRef.current = 100;
        setLifeExp(100);
        setIsWindActive(true);
      } else {
        pendingSoilRef.current = 0;
        setIsSoilFilling(false);
        soilTerrainCols.current.fill(8800 / soilTerrainCols.current.length);
        setSoilExp(100);
        setIsSoilActive(true);
      }
      setOpenMission((open) => (open === kind ? null : open));
      setDoneMissions((prev) => ({ ...prev, [kind]: [] }));
      setSupplying((prev) => ({ ...prev, [kind]: true }));
      onPlaySound?.(kind);
    };

    // 그릇을 비우고 연출을 멈춘 채 '주는 중'으로 두면, 공급 마침 처리(위의 effect)가 1회로 센다
    const finishSupply = (kind) => {
      devSupplyRef.current.add(kind);
      if (kind === 'water') {
        pendingWaterRef.current = 0;
        setIsWaterFilling(false);
        setIsWaterActive(false);
        setWaterExp(0);
      } else if (kind === 'sun') {
        pendingSunRef.current = 0;
        setIsSunFilling(false);
        sunAmountRef.current = 0;
        setIsSunActive(false);
        setSunExp(0);
      } else if (kind === 'air') {
        pendingAirRef.current = 0;
        setIsAirFilling(false);
        airAmountRef.current = 0;
        setIsWindActive(false);
        setLifeExp(0);
      } else {
        pendingSoilRef.current = 0;
        setIsSoilFilling(false);
        soilTerrainCols.current.fill(0);
        setIsSoilActive(false);
        setSoilExp(0);
      }
      setOpenMission((open) => (open === kind ? null : open));
      setDoneMissions((prev) => ({ ...prev, [kind]: [] }));
      setSupplying((prev) => ({ ...prev, [kind]: true }));
    };

    const handleKeyDown = (e) => {
      if (e.repeat) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.target.closest?.('button, input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (SUPPLY_KEYS[key]) {
        e.preventDefault();
        if (e.shiftKey) finishSupply(SUPPLY_KEYS[key]);
        else startSupply(SUPPLY_KEYS[key]);
        return;
      }
      if (key !== 'g' && key !== 'ㅎ') return;
      e.preventDefault();
      const next = (stageRef.current + 1) % STAGE_NAMES.length;
      goToStage(next);
      // 개발용이니 기다림은 건너뛴다. 시작 시각을 하루 전으로 돌리면 대표 그림이 바로 나타난다
      if (next > 0) {
        const startedAt = Date.now() - 24 * 3600000;
        setGrowthStartedAt(startedAt);
        setPlantFrame(frameAt(next, startedAt, Date.now(), 0));
      }
      setGiven(EMPTY_COUNTS);
      setSupplying(Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, false])));
      setLastSupplyAt(Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, null])));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goToStage]);

  // 공기를 주는 동안 지금이 들숨인지 날숨인지. 꽃의 움직임과 같은 시각에 시작한다
  useEffect(() => {
    if (!isWindActive) return undefined;
    const start = performance.now();
    let timer;
    const tick = () => {
      const t = (performance.now() - start) % (BREATH_SECONDS * 1000);
      setBreathPhase(t < BREATH_INHALE_MS ? 'in' : 'out');
      timer = setTimeout(tick, 100);
    };
    tick();
    return () => clearTimeout(timer);
  }, [isWindActive]);

  // 햇빛·공기 공급 소진. 그리기 루프와 분리해서 어느 탭에 있든 같은 속도로 줄어든다
  useEffect(() => {
    if (!isSunActive && !isWindActive) return undefined;
    let animId;
    let frame = 0;
    let previousTime = performance.now();
    const drain = time => {
      const elapsed = time - previousTime; previousTime = time;
      let emptied = false;
      if (isSunActive) {
        sunAmountRef.current = drainResource(sunAmountRef.current, elapsed, 100 / SUPPLY_SECONDS);
        if (sunAmountRef.current <= 0) { setIsSunActive(false); setSunExp(0); emptied = true; }
      }
      if (isWindActive) {
        airAmountRef.current = drainResource(airAmountRef.current, elapsed, AIR_DRAIN_PER_SECOND);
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

  useEffect(() => {
    if (!DEV_KEYS) return undefined;
    const onKey = (e) => {
      if (e.repeat || (e.key !== 'm' && e.key !== 'M') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select')) return;
      e.preventDefault();
      setDevMissions((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 개발자 모드: 1을 누르면 열려 있는 미션 창 또는 미션 목록의 다음 미션이 완료된다
  useEffect(() => {
    if (!DEV_KEYS) return undefined;
    const onKey = (e) => {
      if (e.repeat || e.key !== '1') return;
      if (e.target.closest?.('input, textarea, select')) return;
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
  }, [openMission, openVerify, doneMissions, missionSlate, stage]);

  useEffect(() => {
    if (!badgeNotice) return undefined;
    const timer = setTimeout(() => setBadgeNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [badgeNotice]);


  const sunToday = useMemo(() => sunTimes(new Date()), [currentHour]);

  // 네 빛의 중심을 오늘의 일출·남중·일몰·자정에 맞춘다.
  // 낮과 밤의 길이도 계절을 따라가므로 여름 저녁은 길고 겨울 저녁은 짧다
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

  const starsOpacity = useMemo(() => weights.night * 0.95 + weights.sunset * 0.25, [weights]);

  // 지금 그림의 키(밑동에서 꽃 끝까지, px). 꽃 둘레에 붙는 연출은 모두 이 키에 맞춰 놓인다
  const plantHeight = PLANT_ART[flowerDef.art]?.[plantFrame]?.height ?? 110;
  // 흙의 기운은 밑동에서 출발해 꽃 끝 언저리까지 올라간다. 갓 난 싹에도 보일 만큼은 올라간다
  const energyHeight = Math.max(72, Math.min(300, plantHeight));
  // 꽃이 차지하는 좌우 반폭. 빛이 몸체를 감싸도록 여기에 맞춰 퍼진다
  const energyWidth = Math.max(40, Math.min(130, energyHeight * 0.5));
  // 맞이 빛의 반지름. 작은 싹은 작게, 큰 꽃은 크게 감싼다
  const ceremonyRadius = Math.max(110, Math.min(200, plantHeight * 0.62));

  // 안전장치: 어떤 이유로든 흙 공급이 끝나지 않으면 공급 길이보다 3초 뒤에 멈춘다
  useEffect(() => {
    if (!isSoilActive) return undefined;
    const timer = setTimeout(() => {
      setIsSoilActive(false);
      soilTerrainCols.current.fill(0);
      soilParticles.current = [];
      setSoilExp(0);
    }, (SUPPLY_SECONDS + 3) * 1000);
    return () => clearTimeout(timer);
  }, [isSoilActive]);

  // 양분을 받는 동안 꽃 자체가 안에서부터 빛난다. 미색 심에 장밋빛 흙, 자두빛 그늘
  const receivingGlow = isSoilActive
    ? ' drop-shadow(0 0 9px rgba(252, 242, 230, 0.8))'
      + ' drop-shadow(0 0 24px rgba(196, 136, 128, 0.42))'
      + ' drop-shadow(0 0 46px rgba(130, 96, 140, 0.26))'
      + ' brightness(1.06) saturate(1.1)'
    : '';

  // 꽃은 장면의 보정을 같이 받지 않는다. 밤에도 꽃만은 제 빛으로 남아야 한다
  const plantNightDim = useMemo(() => {
    const dim = Math.min(1, weights.night);
    return `saturate(${(1 - dim * 0.26).toFixed(3)}) brightness(${(1 - dim * 0.18).toFixed(3)})`;
  }, [weights]);

  // 열 때마다 다시 뽑는다. 같은 정원이지만 같은 나비는 두 번 오지 않는다.
  // 낮이면 늘 정원을 오간다(밤의 반딧불이와 짝). 화면 밖에서 들어와 멈추지 않고 지나가며,
  // 둘은 방향이 반대라 서로 다른 쪽에서 들어오고, 반 바퀴씩 어긋나 한 마리씩 번갈아 보인다
  const butterflies = useMemo(() => {
    const firstLeftward = Math.random() < 0.5;
    const start = rand(1, 10);
    return [0, 1].map((i) => {
      const leftward = i === 0 ? firstLeftward : !firstLeftward;
      // 길이 화면 밖까지 이어진 만큼 오래 걸린다
      const duration = rand(34, 50);
      // 높이 구간도 매번 다르다. 한 마리는 하늘 쪽, 한 마리는 들판 쪽을 누빈다
      const path = butterflyPath(
        leftward ? 146 : -46,
        leftward ? -46 : 146,
        rand(1, 16),
        rand(38, 68),
      );
      return {
        id: `bf-${i}`,
        palette: i === 0 ? 'butter' : 'lilac',
        leftward,
        lefts: path.lefts,
        tops: path.tops,
        size: rand(96, 126),
        flap: rand(0.42, 0.66),
        duration,
        delay: start + (duration / 2) * i,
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

  const basePhotoFilters = useMemo(() => {
    // 정원은 제대로 어두워져도 된다. 꽃은 이 보정 위에 따로 서 있다
    const brightness = weights.day * 1.02 + weights.dawn * 0.9 + weights.sunset * 0.94 + weights.night * 0.52;
    const contrast = weights.day * 1.0 + weights.dawn * 1.06 + weights.sunset * 1.12 + weights.night * 1.08;
    const saturate = weights.day * 1.05 + weights.dawn * 0.95 + weights.sunset * 1.3 + weights.night * 0.82;
    return `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;
  }, [weights]);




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
        <div className="resource-vessel">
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
        </div>
        <span className="resource-name">물</span>
        <span className="resource-amount">{badgeAmount('water')}</span>
        </div>

        {/* 2. [햇빛 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'sun' || isSunFilling} data-given={supplyDone('sun') && !supplyLocked('sun')} data-rewarded={rewardedResource === 'sun'} data-rank={roleOf('sun')} data-locked={supplyLocked('sun')}
          style={{ order: orderOf('sun'), '--reward-accent': RESOURCE_THEMES.sun.accent }}>
        <div className="resource-vessel">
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
        </div>
        <span className="resource-name">햇빛</span>
        <span className="resource-amount">{badgeAmount('sun')}</span>
        </div>

        {/* 3. [바람 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'air' || isAirFilling} data-given={supplyDone('air') && !supplyLocked('air')} data-rewarded={rewardedResource === 'air'} data-rank={roleOf('air')} data-locked={supplyLocked('air')}
          style={{ order: orderOf('air'), '--reward-accent': RESOURCE_THEMES.air.accent }}>
        <div className="resource-vessel">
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
        </div>
        <span className="resource-name">공기</span>
        <span className="resource-amount">{badgeAmount('air')}</span>
        </div>

        {/* 4. [흙 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'soil' || isSoilFilling} data-given={supplyDone('soil') && !supplyLocked('soil')} data-rewarded={rewardedResource === 'soil'} data-rank={roleOf('soil')} data-locked={supplyLocked('soil')}
          style={{ order: orderOf('soil'), '--reward-accent': RESOURCE_THEMES.soil.accent }}>
        <div className="resource-vessel">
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
        </div>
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
                  {supplyLocked(openMission)
                    ? `지금 꽃에게는 ${withJosa(name, '이', '가')} 필요하지 않아요. 모아 두면 다음 단계에 줄 수 있어요`
                    : exp >= 99
                    ? `${withJosa(name, '이', '가')} 가득 찼어요. 위의 ${withJosa(name, '을', '를')} 눌러 꽃에게 주세요`
                    : filling
                    ? `${withJosa(name, '이', '가')} 차오르고 있어요…`
                    : `미션을 하나 마칠 때마다 ${withJosa(name, '이', '가')} 한 칸씩 차올라요`}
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
              <p className="mission-hint">위의 물·햇빛·공기·흙을 누르면 미션을 더 볼 수 있어요</p>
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
      <section ref={sceneRef} className="garden-scene" aria-label={`꽃을 돌보는 정원 · ${STAGES[stage]}`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={pushFlower}
        onPointerMove={dragFlower}
        onPointerUp={releaseFlower}
        onPointerCancel={releaseFlower}
        onPointerLeave={releaseFlower}
      >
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
        /* 꽃의 흔들림. 통째로 돌리면 뿌리까지 같은 각도로 돌아 그림 전체가 흔들려
           보이는데, 기울임(skewX)은 밑동에서 멀수록 많이 밀려서 줄기가 휘는 모양이 난다.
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
        .plant-sway { transform-origin: 0 0; animation: plantBendWide 7.3s ease-in-out infinite; }
        .plant-sway-fine { transform-origin: 0 0; animation: plantBendFine 11.7s ease-in-out infinite; }
        .plant-lean { transform-origin: 0 0; animation: plantLean 19.1s ease-in-out infinite; }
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

      {/* 정원의 흔적: 꽃이 반응하지 않은 공급마다 화단에 조약돌이 놓인다. 빛 노랑 · 물 파랑 · 공기 초록 · 흙 회색 */}
      <GardenPebbles kinds={pebbleKinds} sceneFilter={basePhotoFilters} reduceMotion={reduceMotion} glowAt={pebbleGlowAt} />

      {/* [공기 전용] 산들바람: 아래에서 옅은 바람결 몇 줄이 천천히 흔들리며 올라간다 */}
      <AnimatePresence>
        {isWindActive && !reduceMotion && (
          <motion.div key="air-breeze" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 1 }}
            style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 4 }}>
            {BREEZE_STREAKS.map((streak) => (
              <motion.div
                key={streak.id}
                initial={{ y: '100vh', opacity: 0 }}
                animate={{
                  y: ['78vh', '38vh', '4vh'],
                  x: [0, streak.drift, streak.drift * -0.4],
                  opacity: [0, 0.48, 0],
                  scaleY: [0.75, 1.15, 0.85],
                }}
                transition={{ duration: streak.duration, delay: streak.delay, repeat: Infinity, ease: 'easeInOut' }}
                style={{
                  position: 'absolute', top: 0, left: streak.left, width: streak.width, height: streak.height,
                  borderRadius: 10,
                  background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.85) 0%, rgba(167, 243, 208, 0.45) 45%, rgba(255, 255, 255, 0) 100%)',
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
        {/* 기다리는 동안: 꽃 둘레의 빛이 천천히 밝아졌다 가라앉는다. 무언가 오고 있다는 표시 */}
        <AnimatePresence>
          {isGrowing && (
            <motion.div
              key="growth-wait"
              initial={{ opacity: 0 }}
              animate={reduceMotion ? { opacity: 0.3 } : { opacity: [0.14, 0.42, 0.14] }}
              exit={{ opacity: 0, transition: { duration: 1.2 } }}
              transition={reduceMotion ? { duration: 1 } : { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                // 꽃 키의 가운데에 놓고, 꽃보다 조금 크게 감싼다
                position: 'absolute', left: '50%',
                bottom: PLANT_GROUND + plantHeight * 0.5 - Math.max(110, plantHeight * 0.75),
                width: Math.max(220, plantHeight * 1.5), height: Math.max(220, plantHeight * 1.5),
                marginLeft: -Math.max(110, plantHeight * 0.75),
                borderRadius: '50%', pointerEvents: 'none', zIndex: 1,
                background: 'radial-gradient(circle, rgba(255, 246, 214, 0.9) 0%, rgba(255, 232, 170, 0.35) 40%, rgba(255, 232, 170, 0) 70%)',
              }}
            />
          )}
        </AnimatePresence>

        {/* 맞이: 대표 그림이 나타나는 순간 꽃 둘레에 빛이 모였다가 흩어진다 */}
        <AnimatePresence>
          {ceremonyAt > 0 && !reduceMotion && (
            <motion.div key={`ceremony-${ceremonyAt}`} exit={{ opacity: 0 }}
              style={{ position: 'absolute', left: '50%', bottom: PLANT_GROUND + plantHeight * 0.55, width: 0, height: 0, pointerEvents: 'none', zIndex: 1 }}>
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: [0.4, 1.25, 1.6], opacity: [0, 0.85, 0] }}
                transition={{ duration: 2.6, times: [0, 0.45, 1], ease: 'easeOut' }}
                style={{ position: 'absolute', left: -ceremonyRadius, top: -ceremonyRadius, width: ceremonyRadius * 2, height: ceremonyRadius * 2, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(255, 250, 230, 0.95) 0%, rgba(255, 228, 160, 0.5) 38%, rgba(255, 228, 160, 0) 70%)' }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* [공기 전용] 숨결. 꽃이 숨 쉬듯 부풀고 가라앉는 동안, 꽃 뒤의 옅은 빛도 같은 박자로 커졌다 작아진다 */}
        <AnimatePresence>
          {isWindActive && (() => {
            const centerY = PLANT_GROUND + plantHeight * 0.55;
            const radius = Math.max(70, plantHeight * 0.6);
            const loop = { duration: BREATH_SECONDS, times: BREATH_TIMES, ease: BREATH_EASE, repeat: Infinity };
            return (
              <motion.div
                key="air-breath"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.8 }}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}
              >
                <motion.div
                  animate={reduceMotion ? { scale: 1, opacity: 0.35 } : { scale: [0.78, 1.18, 1.18, 0.78], opacity: [0.2, 0.6, 0.6, 0.2] }}
                  transition={reduceMotion ? { duration: 0.8 } : loop}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    bottom: centerY - radius * 1.1,
                    width: radius * 2.2,
                    height: radius * 2.2,
                    marginLeft: -radius * 1.1,
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(214, 250, 230, 0.75) 0%, rgba(167, 243, 208, 0.35) 45%, rgba(167, 243, 208, 0) 72%)',
                    filter: 'blur(2px)',
                  }}
                />
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* [공기 전용] 입김 바람결: 날숨에 맞춰 밑동 곁에서 일어 꽃을 쓰다듬으며 올라간다. 꽃 앞을 지난다 */}
        <AnimatePresence>
          {isWindActive && !reduceMotion && (() => {
            const w = Math.max(120, plantHeight * 0.95);
            const h = plantHeight * 1.08;
            return (
              <motion.svg key="air-strands" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}
                style={{ position: 'absolute', left: '50%', bottom: PLANT_GROUND - 4, width: w, height: h, marginLeft: -w / 2,
                  overflow: 'visible', pointerEvents: 'none', zIndex: 5, filter: 'blur(0.4px)' }}>
                {BREATH_STRANDS.map((strand) => {
                  const s0 = BREATH_TIMES[2] + strand.lag;
                  return (
                    <motion.path key={strand.id} d={strand.d} fill="none" vectorEffect="non-scaling-stroke"
                      stroke="rgba(255, 255, 255, 0.92)" strokeWidth={strand.width} strokeLinecap="round"
                      initial={{ pathLength: 0, pathOffset: 0, opacity: 0 }}
                      animate={{ pathLength: [0, 0, 0.38, 0.18], pathOffset: [0, 0, 0.25, 0.82], opacity: [0, 0, 0.8, 0] }}
                      transition={{ duration: BREATH_SECONDS, times: [0, s0, Math.min(0.9, s0 + 0.22), 1], ease: ['linear', 'easeOut', 'easeInOut'], repeat: Infinity }} />
                  );
                })}
              </motion.svg>
            );
          })()}
        </AnimatePresence>

        {/* [공기 전용] 포자: 밑동 둘레에서 바람에 실려 꽃 위로 흩날려 오른다 */}
        <AnimatePresence>
          {isWindActive && !reduceMotion && (
            <motion.div key="air-spores" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              style={{ position: 'absolute', left: '50%', bottom: PLANT_GROUND, width: 0, height: 0, pointerEvents: 'none', zIndex: 6 }}>
              {RISING_SPORES.map((spore) => (
                <motion.div
                  key={spore.id}
                  initial={{ x: spore.startX, y: 10, opacity: 0, scale: 0.2 }}
                  animate={{
                    x: [spore.startX, spore.startX + spore.wobble, spore.endX],
                    y: [10, -plantHeight * spore.rise * 0.5, -plantHeight * spore.rise],
                    opacity: [0, 0.72, 0],
                    scale: [0.3, 1.1, 0.4],
                  }}
                  transition={{ duration: spore.duration, delay: spore.delay, repeat: Infinity, ease: 'easeOut' }}
                  style={{
                    position: 'absolute',
                    left: -spore.size / 2,
                    bottom: 0,
                    width: spore.size,
                    height: spore.size * 1.4,
                    borderRadius: '50% 50% 30% 30%',
                    background: 'linear-gradient(to top, rgba(167, 243, 208, 0.9), rgba(255, 255, 255, 0.9))',
                    boxShadow: '0 0 6px rgba(167, 243, 208, 0.7)',
                  }}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* [흙 전용] 밑동 둘레에 고인 양분이 무지갯빛 기운이 되어 꽃으로 올라간다 */}
        <AnimatePresence>
          {isSoilActive && (
            /* AnimatePresence가 확실히 거둬 가도록 키를 가진 motion 요소로 감싼다 */
            <motion.div
              key="soil-energy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              style={{ position: 'absolute', bottom: PLANT_GROUND, left: '50%', width: 0, height: 0, pointerEvents: 'none', zIndex: 1 }}
            >
              {/* 밑동 둘레 땅에 고이는 빛. 밑동을 가운데에 두고 납작하게 깔린다 */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.5, 0.95, 0.5], scaleX: [0.88, 1.12, 0.88], scaleY: [0.9, 1.08, 0.9] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut' }}
                style={{
                  position: 'absolute',
                  left: -energyWidth * 1.25,
                  bottom: -20,
                  width: energyWidth * 2.5,
                  height: 46,
                  borderRadius: '50%',
                  // 예전의 흰빛 → 노랑 → 민트 → 보라 겹침에서 노랑을 장밋빛으로 바꾸고, 끝은 흙빛으로 가라앉힌다
                  background: 'radial-gradient(ellipse at 50% 50%, rgba(255,250,244,0.95) 0%, rgba(236,168,150,0.7) 20%, rgba(128,220,190,0.42) 46%, rgba(170,140,230,0.24) 68%, rgba(120,84,64,0) 100%)',
                  filter: 'blur(6px)',
                }}
              />

              {/* 빛줄기: 흰 심에 제 빛깔을 두르고, 바깥은 흙빛으로 가라앉으며 위로 뻗는다 */}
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
                    bottom: -6,
                    width: ribbon.width,
                    height: energyHeight * 0.46,
                    // 타원형 번짐이라 좌우 끝도 흐려져서 막대가 아니라 빛으로 보인다
                    borderRadius: '50%',
                    transformOrigin: 'bottom center',
                    // 흰 심 → 선명한 제 빛깔(예전 97% → 78%) → 흙빛 쪽으로 기우는 번짐
                    background: `radial-gradient(ellipse 54% 44% at 50% 66%, rgba(255,255,255,0.95) 0%, hsla(${ribbon.hue}, 78%, 74%, 0.78) 30%, hsla(${(ribbon.hue + 20) % 360}, 52%, 58%, 0.32) 58%, rgba(130,92,70,0) 100%)`,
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
                    background: `radial-gradient(circle, #ffffff 0%, hsla(${spark.hue}, 85%, 74%, 0.95) 42%, hsla(${spark.hue}, 70%, 60%, 0) 100%)`,
                    boxShadow: `0 0 11px hsla(${spark.hue}, 85%, 70%, 0.9)`,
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
              : isWindActive && !reduceMotion
              ? {
                  // 들이쉬면 가슴이 오르듯 위로 살짝 부풀고, 내쉬면 제자리로 내려앉는다
                  scaleY: [1.0, 1.065, 1.065, 1.0],
                  scaleX: [1.0, 1.025, 1.025, 1.0],
                  y: [0, -2, -2, 0],
                  rotate: 0,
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
              : isWindActive && !reduceMotion
              ? { duration: BREATH_SECONDS, times: BREATH_TIMES, ease: BREATH_EASE, repeat: Infinity }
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
            // 밑동(바닥에서 PLANT_GROUND 위)을 축으로 둔다. 숨 쉬거나 양분을 받아 부풀 때 밑동은 땅에 붙어 있다
            transformOrigin: `50% calc(100% - ${PLANT_GROUND}px)`,
            filter: !isSunActive
              ? `${plantNightDim}${receivingGlow} ${
                  isSoilActive
                    ? ''
                    : isWindActive
                    ? 'brightness(1.05) saturate(1.08)'
                    : wetness > 0.05
                    ? `drop-shadow(0 0 ${wetness * 14}px rgba(56, 189, 248, ${wetness * 0.7})) brightness(${1 + wetness * 0.12}) saturate(${1 + wetness * 0.25})`
                    : ''
                }`
              : undefined,
            transition: 'filter 0.3s ease-out',
          }}
        >
          {/* 꽃 그림: 밑동을 바닥점에 고정한 0×0 기준점 위에 얹고, 바뀔 때는 겹쳐서 부드럽게 교체만 한다 */}
          <AnimatePresence initial={false}>
            {plantFrame > 0 && (() => {
              const art = PLANT_ART[flowerDef.art]?.[plantFrame];
              if (!art) return null;
              const k = art.height / (art.baseY - art.top);
              // 키가 클수록 더 휜다. 갓 난 싹은 거의 안 움직인다
              const swayDeg = ((0.35 + (art.height / 320) * 1.05) * 1.2).toFixed(2);
              return (
                <motion.div
                  key={`${flowerDef.art}-${plantFrame}`}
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
                      바깥부터 느린 쏠림 → 휨 두 겹 */}
                  <motion.div animate={flowerControls} style={{ ...SWAY_BOX, transformOrigin: '0 0' }}>
                  <div className="plant-lean" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                  <div className="plant-sway" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                  <div className="plant-sway-fine" style={{ ...SWAY_BOX, '--sway': `${swayDeg}deg` }}>
                    <img
                      src={assetUrl(`${flowerDef.art}${plantFrame}`, BASE_URL)}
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
                      }}
                    />
                  </div>
                  </div>
                  </div>
                  </motion.div>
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

      {/* 밤하늘: 별이 돋는다. 시간이 흐르는 것이 눈에 보이는 자리 */}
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

      {/* 나비: 낮이면 늘 정원을 오간다. 해가 지면 옅어지고 밤에는 반딧불이에게 자리를 넘긴다 */}
      {weights.night < 0.35 && (
        <div style={{ ...GARDEN_AIR, opacity: 1 - weights.night * 2.4, transition: 'opacity 1.5s linear' }}>
          {butterflies.map((bf) => (
            <motion.div
              key={bf.id}
              initial={{ opacity: 0 }}
              animate={{ left: bf.lefts, top: bf.tops, opacity: 1 }}
              transition={{
                duration: bf.duration,
                delay: bf.delay,
                repeat: Infinity,
                ease: 'linear',
                opacity: { duration: 1.6, delay: bf.delay },
              }}
              style={{ position: 'absolute', left: bf.lefts[0], top: bf.tops[0], width: bf.size, height: (bf.size * 68) / 76 }}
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
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{
              opacity: 1,
              // 70% 크기. 기준점을 왼쪽 위로 두어 살수구와 물줄기가 함께 줄어든다
              scale: 0.7,
              x: mousePos.x - 148, // 살수구가 커서의 왼쪽 위에 오도록 맞춘 오프셋
              y: mousePos.y - 108,
            }}
            exit={{ opacity: 0, scale: 0.7 }}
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
                  src={assetUrl('waterd', BASE_URL)}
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

      {/* 첫 조약돌 안내: 돌이 내려앉은 뒤 위쪽에 한 줄로 잠깐 띄운다. 처음 한 번뿐이다 */}
      <AnimatePresence>
        {view === 'flower' && pebbleNoticeAt > 0 && !waitNoticeAt && (
          <motion.div
            key={`pebble-${pebbleNoticeAt}`}
            className="growth-notice growth-notice-quiet growth-notice-line"
            aria-live="polite"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.5 } }}
            transition={{ duration: 0.6, delay: 1.6, ease: 'easeOut' }}
          >
            <strong>꽃이 바로 자라지 않아도, 준 것은 화단에 쌓여요</strong>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 기다림 안내: 단계 몫을 다 채웠을 때 언제 자라는지를 위쪽에 한 줄로 잠깐 띄운다 */}
      <AnimatePresence>
        {view === 'flower' && waitNoticeAt > 0 && growthEnd && (
          <motion.div
            key={`wait-${waitNoticeAt}`}
            className="growth-notice growth-notice-quiet"
            aria-live="polite"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          >
            <strong>{`${formatEta(growthEnd)} ${STAGE_STORY[stage]?.wait ?? '올라와요'}`}</strong>
          </motion.div>
        )}
      </AnimatePresence>

      {view === 'flower' && stickerOverlay}
      <p className="garden-message" role="status">
        {badgeNotice ? badgeNotice.text
          : isWaterActive ? `꽃 위를 누르거나 쓸어 물을 주세요 · ${Math.round(waterExp)}%`
          : isWindActive ? `꽃이 숨을 쉬어요 · ${breathPhase === 'in' ? '들이쉬고' : '내쉬고'} · ${Math.round(lifeExp)}%`
          : isSunActive ? `따뜻한 빛을 받고 있어요 · ${Math.round(sunExp)}%`
          : isSoilActive ? `땅의 기운이 꽃으로 올라가요 · ${Math.round(soilExp)}%`
          : isGrowing ? waitingText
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
      <MissionSaveContext.Provider value={completionError}>
      {openVerify && <MissionVerify
        key={`${openVerify.kind}-${openVerify.item.id}`}
        userId={userId}
        kind={openVerify.kind}
        mission={openVerify.item}
        onClose={() => setOpenVerify(null)}
        onDone={(photo) => {
          const { kind, item } = openVerify;
          if (doneMissions[kind].includes(item.id) || toggleMission(kind, item.id, photo ?? null)) setOpenVerify(null);
        }} />}
      </MissionSaveContext.Provider>
      {/* 휴대폰에서도 열 수 있게 왼쪽 아래에 작은 개발용 버튼을 둔다. 출시 빌드에서는 사라진다 */}
      {DEV_KEYS && !devMissions && !devVerify && (
        <button type="button" onClick={() => setDevMissions(true)} onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'fixed', left: 8, bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))', zIndex: 59,
            border: 0, borderRadius: 999, padding: '5px 10px', fontSize: 11, color: '#fff', background: 'rgba(16, 28, 30, 0.55)' }}>
          개발 · 미션
        </button>
      )}
      {DEV_KEYS && devMissions && !devVerify && (
        <div role="dialog" aria-label="모든 미션 (개발용)"
          onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'fixed', inset: 0, zIndex: 60, overflowY: 'auto', padding: '18px 14px 40px',
            background: 'rgba(16, 28, 30, 0.86)', color: '#fff', fontSize: 13 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 16 }}>모든 미션 (개발용 · M)</strong>
            <button type="button" onClick={() => setDevMissions(false)}
              style={{ border: 0, borderRadius: 10, padding: '6px 12px', background: '#ffffff26', color: '#fff' }}>닫기</button>
          </div>
          <p style={{ margin: '0 0 12px', opacity: 0.75 }}>눌러서 인증 창을 시험해요. 끝내도 꽃에 주지 않고 기록도 남지 않아요.</p>
          {Object.entries(RESOURCE_MISSIONS).map(([kind, group]) => (
            <section key={kind} style={{ marginBottom: 14 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 14 }}>{group.name}</h3>
              <div style={{ display: 'grid', gap: 6 }}>
                {group.items.map((item) => (
                  <button key={item.id} type="button" onClick={() => setDevVerify({ kind, item })}
                    style={{ display: 'flex', justifyContent: 'space-between', gap: 8, textAlign: 'left', border: 0, borderRadius: 10,
                      padding: '9px 12px', background: '#ffffff1f', color: '#fff', fontSize: 13 }}>
                    <span>{item.label}<small style={{ opacity: 0.6 }}> · {item.id} · 난이도 {item.tier}{item.needs ? ` · ${item.needs} 필요` : ''}</small></span>
                    <small style={{ opacity: 0.75, whiteSpace: 'nowrap' }}>{item.verify}{item.stream ? ` · ${item.stream}` : ''}</small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {DEV_KEYS && devVerify && <MissionVerify
        key={`dev-${devVerify.kind}-${devVerify.item.id}`}
        userId={userId}
        kind={devVerify.kind}
        mission={devVerify.item}
        onClose={() => setDevVerify(null)}
        onDone={(photo) => {
          setBadgeNotice({ text: `테스트 완료 · ${devVerify.item.label}${photo ? ' · 사진 있음' : ''}`, at: Date.now() });
          setDevVerify(null);
        }} />}
    </main>
  );
}

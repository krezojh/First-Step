import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './App.css';
import MeditationMission from './MeditationMission.jsx';
import { MissionVerify } from './VerifyMissions.jsx';
import ResourceIcon from './ResourceIcon.jsx';
import { createMissionRecord } from '../shared/missionHistory.js';
import { RESOURCE_THEMES } from '../shared/resourceThemes.js';
import gardenBackground from '../public/gardenc.png';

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
const EMPTY_MISSIONS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, []]));
const EMPTY_FLAGS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, false]));
const EMPTY_COUNTS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, 0]));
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
    1: { size: [1254, 1254], baseX: 653, baseY: 1176, top: 855, height: 42 },
    2: { size: [1254, 1254], baseX: 660, baseY: 1174, top: 815, height: 54 },
    3: { size: [1254, 1254], baseX: 721, baseY: 1177, top: 669, height: 76 },
    4: { size: [1254, 1254], baseX: 809, baseY: 1160, top: 599, height: 100 },
    5: { size: [1254, 1254], baseX: 763, baseY: 1165, top: 578, height: 112 },
    6: { size: [1254, 1254], baseX: 751, baseY: 1170, top: 499, height: 140 },
    7: { size: [1254, 1254], baseX: 719, baseY: 1177, top: 287, height: 165 },
    8: { size: [1254, 1254], baseX: 702, baseY: 1174, top: 190, height: 190 },
    9: { size: [1254, 1254], baseX: 702, baseY: 1175, top: 184, height: 218 },
    10: { size: [1254, 1254], baseX: 701, baseY: 1176, top: 169, height: 246 },
    11: { size: [1254, 1254], baseX: 702, baseY: 1175, top: 173, height: 248.3 },
    12: { size: [1254, 1254], baseX: 702, baseY: 1188, top: 156, height: 256.3 },
    13: { size: [1254, 1254], baseX: 696, baseY: 1184, top: 142, height: 258.8 },
  },
  anemone: {
    1: { size: [1254, 1254], baseX: 622, baseY: 1164, top: 927, height: 70 },
    2: { size: [1254, 1254], baseX: 627, baseY: 1172, top: 863, height: 95 },
    3: { size: [1254, 1254], baseX: 793, baseY: 1134, top: 603, height: 130 },
    4: { size: [1254, 1254], baseX: 840, baseY: 1160, top: 518, height: 165 },
    5: { size: [1254, 1254], baseX: 745, baseY: 1167, top: 84, height: 196 },
    6: { size: [1254, 1254], baseX: 755, baseY: 1170, top: 108, height: 216 },
    7: { size: [1254, 1254], baseX: 742, baseY: 1234, top: 93, height: 236 },
    8: { size: [1254, 1254], baseX: 740, baseY: 1190, top: 63, height: 254 },
    9: { size: [1254, 1254], baseX: 754, baseY: 1232, top: 51, height: 272 },
    10: { size: [1254, 1254], baseX: 740, baseY: 1234, top: 2, height: 288 },
    11: { size: [1254, 1254], baseX: 740, baseY: 1237, top: 8, height: 302 },
    12: { size: [1254, 1254], baseX: 690, baseY: 1253, top: 20, height: 312 },
    13: { size: [1024, 1024], baseX: 555, baseY: 981, top: 72, height: 320 },
  },
};
// 각 상태의 대표 그림 (씨앗은 그림 없음). 성장할 때는 사이 그림을 차례로 보여 준다
// 새싹 2 · 줄기 5 · 봉오리 8 · 반개 11 · 만개 13
const STAGE_FRAME = [0, 2, 5, 8, 11, 13];
// 요구를 다 채운 뒤 다음 그림이 완성되기까지 걸리는 실제 시간(시간 단위).
// 인덱스는 요구 번호. 첫 싹만 즉시 트고, 만개는 자고 일어나면 피어 있도록 길게 둔다
const GROWTH_HOURS = [0, 3, 3, 3, 12];

// 성장은 실제 시계로 진행된다. 앱을 닫아도 자라고, 다시 열면 자란 만큼 보인다
const GROWTH_KEY = 'first-step:growth';

const readGrowth = (key = GROWTH_KEY) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return typeof value?.stage === 'number' && typeof value?.startedAt === 'number' ? value : null;
  } catch { return null; }
};

const writeGrowth = (value, key = GROWTH_KEY) => {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch { /* 저장이 막힌 환경에서는 성장이 바로 끝난 것처럼 보인다 */ }
};

// nextStage로 올라가는 성장의 현재 그림 번호
const frameAt = (nextStage, startedAt, now = Date.now()) => {
  const from = STAGE_FRAME[nextStage - 1] ?? 0;
  const to = STAGE_FRAME[nextStage] ?? from;
  const span = to - from;
  const hours = GROWTH_HOURS[nextStage - 1] ?? 0;
  if (span <= 0 || hours <= 0) return to;
  const perFrame = (hours * 3600000) / span;
  const grown = Math.floor((now - startedAt) / perFrame);
  return Math.min(to, from + Math.max(0, grown));
};

const getHourDistance = (h1, h2) => {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 24 - diff);
};

const calculateWeight = (currentHour, centerHour, range) => {
  const dist = getHourDistance(currentHour, centerHour);
  if (dist >= range) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / range));
};

export default function App({ view = 'flower', flower = 'crocus', growthKey = GROWTH_KEY, children, onStageChange, currentHour, onOpenSettings, onMissionComplete, missionRecords = [], missionHistoryLoading = false, missionRequest, onMissionRequestHandled, unavailableEnvironment = [] }) {
  const resourceMissions = useMemo(() => {
    const blocked = new Set(unavailableEnvironment);
    return Object.fromEntries(Object.entries(RESOURCE_MISSIONS).map(([kind, config]) => [kind, {
      ...config,
      items: config.items.filter(item => !(item.needs && blocked.has(item.needs))),
    }]));
  }, [unavailableEnvironment]);
  const [stage, setStage] = useState(0);
  useEffect(() => { onStageChange?.(stage); }, [stage, onStageChange]);

  // [햇빛]
  const [sunExp, setSunExp] = useState(0);
  const [isSunActive, setIsSunActive] = useState(false);
  const isChargingSunRef = useRef(false);
  const sunAmountRef = useRef(0);
  const [sunCanvas, setSunCanvas] = useState(null);
  const sunFlareParticles = useRef([]);
  const [isSunFilling, setIsSunFilling] = useState(false);
  const pendingSunRef = useRef(0);

  // [물]
  const [waterExp, setWaterExp] = useState(0);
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
  const [lifeExp, setLifeExp] = useState(0);
  const [isWindActive, setIsWindActive] = useState(false);
  const isBlowingUpdraftRef = useRef(false);
  const airAmountRef = useRef(0);
  const [balloonCanvas, setBalloonCanvas] = useState(null);
  const balloonParticles = useRef([]);
  const [isAirFilling, setIsAirFilling] = useState(false);
  const pendingAirRef = useRef(0);

  // [흙]
  const [soilExp, setSoilExp] = useState(0);
  const [isSoilActive, setIsSoilActive] = useState(false);
  const isChargingSoilRef = useRef(false);
  const soilCanvasRef = useRef(null);
  const soilTerrainCols = useRef(new Float32Array(104));
  const soilParticles = useRef([]);
  const [isSoilFilling, setIsSoilFilling] = useState(false);
  const isSoilFillingRef = useRef(false);
  const pendingSoilRef = useRef(0);
  useEffect(() => { isSoilFillingRef.current = isSoilFilling; }, [isSoilFilling]);

  // [미션]
  const [openMission, setOpenMission] = useState(null);
  const [meditationOpen, setMeditationOpen] = useState(false);
  const [openVerify, setOpenVerify] = useState(null);
  const [doneMissions, setDoneMissions] = useState(EMPTY_MISSIONS);
  const historyHydratedRef = useRef(false);
  const [rewardedResource, setRewardedResource] = useState(null);
  useEffect(() => {
    if (missionHistoryLoading || historyHydratedRef.current) return;
    const now = new Date();
    const isToday = value => {
      const date = new Date(value);
      return date.getFullYear() === now.getFullYear()
        && date.getMonth() === now.getMonth()
        && date.getDate() === now.getDate();
    };
    const restored = Object.fromEntries(Object.entries(resourceMissions).map(([kind, config]) => {
      const validIds = new Set(config.items.map(item => item.id));
      return [kind, [...new Set(missionRecords
        .filter(record => record.kind === kind && isToday(record.completedAt) && validIds.has(record.missionId))
        .map(record => record.missionId))]];
    }));
    setDoneMissions(restored);
    const levels = Object.fromEntries(Object.entries(resourceMissions).map(([kind, config]) => [
      kind,
      Math.min(100, (restored[kind].length / (VESSEL[stageRef.current] ?? config.items.length)) * 100),
    ]));
    setWaterExp(levels.water);
    setSoilExp(levels.soil);
    sunAmountRef.current = levels.sun;
    setSunExp(levels.sun);
    airAmountRef.current = levels.air;
    setLifeExp(levels.air);
    historyHydratedRef.current = true;
  }, [missionHistoryLoading, missionRecords, resourceMissions]);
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
      method: photo ? 'photo' : (items.find(item => item.id === id)?.verify ?? 'manual'),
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
      // gardenc.png is centered with cover: its planting hole center is (875, 642).
      // Map that image point into the scene before anchoring every flower frame.
      const backgroundScale = Math.max(width / 1731, height / 908);
      setFlowerAnchor({
        left: width / 2 + (875 - 1731 / 2) * backgroundScale,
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

  const [plantFrame, setPlantFrame] = useState(() => {
    const saved = readGrowth(growthKey);
    return saved ? frameAt(saved.stage, saved.startedAt) : (STAGE_FRAME[0] ?? 0);
  });

  // 단계를 바꾼다. 다음 그림까지 걸리는 시간은 GROWTH_HOURS가 정한다
  const goToStage = useCallback((nextStage) => {
    const prevStage = stageRef.current;
    setStage(nextStage);
    if (nextStage !== prevStage + 1 || (GROWTH_HOURS[prevStage] ?? 0) <= 0) {
      writeGrowth(null, growthKey);
      setPlantFrame(STAGE_FRAME[nextStage] ?? 0);
      return;
    }
    writeGrowth({ stage: nextStage, startedAt: Date.now() }, growthKey);
    setPlantFrame(STAGE_FRAME[prevStage] ?? 0);
  }, [growthKey]);

  // 1분마다, 그리고 화면이 다시 보일 때 경과 시간으로 그림을 다시 계산한다
  useEffect(() => {
    const saved = readGrowth(growthKey);
    if (!saved || saved.stage !== stage) {
      if (saved) writeGrowth(null, growthKey);
      setPlantFrame(STAGE_FRAME[stage] ?? 0);
      return undefined;
    }
    const tick = () => {
      const frame = frameAt(saved.stage, saved.startedAt);
      setPlantFrame(frame);
      if (frame >= (STAGE_FRAME[saved.stage] ?? 0)) writeGrowth(null, growthKey);
    };
    tick();
    const timer = setInterval(tick, 60000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stage, growthKey]);

  // 그림이 바뀔 때 깜빡이지 않도록 고른 꽃의 그림을 미리 받아 둔다
  useEffect(() => {
    const art = FLOWERS[flower]?.art ?? FLOWERS.crocus.art;
    Object.keys(PLANT_ART[art]).forEach((frame) => { new Image().src = `${BASE_URL}${art}${frame}.png`; });
  }, [flower]);

  // [성장] 한 단계에서 네 원소를 각각 한 번씩 끝까지 주면 다음 단계로 자란다
  // supplying: 가득 채워 주기 시작한 원소 (도중에 멈춰도 이어서 줄 수 있음)
  // given: 이번 단계에 그 원소를 몇 번 주었는지
  const [supplying, setSupplying] = useState(EMPTY_FLAGS);
  const [given, setGiven] = useState(EMPTY_COUNTS);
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
    if (givenCount < RESOURCE_KINDS.length || isFullyGrown) return;
    const timer = setTimeout(() => {
      goToStage(stageRef.current + 1);
      setGiven(EMPTY_COUNTS);
    }, 700);
    return () => clearTimeout(timer);
  }, [givenCount, isFullyGrown, goToStage]);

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

  const handleBadgeClick = (kind) => {
    const { active, setActive, exp, onPause } = resourceControl[kind];
    if (active) { setActive(false); onPause?.(); }
    // 이번 단계에 아직 필요 없는 요소도 미션은 열린다. 그릇에 모아 두었다가 다음 단계에 준다
    else if (supplyLocked(kind)) setOpenMission((open) => (open === kind ? null : kind));
    // 자라는 동안에는 공급하지 않는다. 미션은 계속 할 수 있고 그릇에만 모인다
    else if (isGrowing) setOpenMission((open) => (open === kind ? null : kind));
    else if (supplyDone(kind)) return;
    else if (supplying[kind] && exp > 0) setActive(true);
    else if (exp >= 99) {
      setActive(true);
      setSupplying((prev) => ({ ...prev, [kind]: true }));
      resetMissions(kind);
    }
    // 꽃 페이지의 뱃지는 '주기' 전용. 미션 목록은 미션 탭에서만 연다
    else if (view !== 'missions') return;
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

        for (let i = 0; i < 12 && used < budget; i++) {
          const size = Math.random() * 0.5 + 0.6;
          soilParticles.current.push({
            x: Math.random() * 8 + (baseX - 4),
            y: -6,
            vx: (Math.random() * 1.0 + 1.2) * vxDir + (Math.random() - 0.5) * shiftProgress * 0.5,
            vy: Math.random() * 1.0 + 0.6,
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
      drawSmoothedTerrain('#5e3b22', 1.05, -2);
      drawSmoothedTerrain('#7a4d2c', 1.0, 0);
      const topSoil = drawSmoothedTerrain('#9a6638', 0.9, 3);
      hatchCrayon(ctx, topSoil, 'rgba(70, 42, 22, 0.35)', 5, 1.4);

      ctx.strokeStyle = '#7a4d2c';
      ctx.beginPath();
      for (let p of soilParticles.current) {
        ctx.moveTo(p.x, p.y);
        if (p.state === 'fall') {
          ctx.lineTo(p.x - p.vx * 1.2, p.y - p.vy * 1.2);
        } else {
          ctx.lineTo(p.x + p.size, p.y);
        }
      }
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.stroke();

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
  // G: 다음 단계로
  useEffect(() => {
    const SUPPLY_KEYS = { w: 'water', 'ㅈ': 'water', l: 'sun', 'ㅣ': 'sun', r: 'air', 'ㄱ': 'air' };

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
        setSoilExp(0);
        pendingSoilRef.current = 0;
        setIsSoilFilling(false);
      }
      setOpenMission((open) => (open === kind ? null : open));
      setDoneMissions((prev) => ({ ...prev, [kind]: [] }));
      setSupplying((prev) => ({ ...prev, [kind]: false }));
      setGiven((prev) => ({ ...prev, [kind]: (prev[kind] || 0) + 1 }));
    };

    const handleKeyDown = (e) => {
      if (e.repeat || document.querySelector('dialog[open]') || e.target.closest?.('button, input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (SUPPLY_KEYS[key]) {
        e.preventDefault();
        completeSupply(SUPPLY_KEYS[key]);
      } else if (key === 'g' || key === 'ㅎ') {
        e.preventDefault();
        goToStage((stageRef.current + 1) % STAGE_NAMES.length);
        setGiven(EMPTY_COUNTS);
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

  const weights = useMemo(() => {
    const dawn = calculateWeight(currentHour, 6, 4.5);
    const day = calculateWeight(currentHour, 12.5, 5.5);
    const sunset = calculateWeight(currentHour, 18.5, 4.0);
    const night = calculateWeight(currentHour, 0, 6.0);
    const total = dawn + day + sunset + night || 1;
    return {
      dawn: dawn / total,
      day: day / total,
      sunset: sunset / total,
      night: night / total,
    };
  }, [currentHour]);

  const basePhotoFilters = useMemo(() => {
    const brightness = weights.day * 1.02 + weights.dawn * 0.88 + weights.sunset * 0.92 + weights.night * 0.45;
    const contrast = weights.day * 1.0 + weights.dawn * 1.08 + weights.sunset * 1.15 + weights.night * 1.25;
    const saturate = weights.day * 1.05 + weights.dawn * 0.95 + weights.sunset * 1.35 + weights.night * 0.7;
    return `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;
  }, [weights]);

  const sunOpacity = useMemo(() => Math.max(0, Math.min(1, weights.day * 1.2 + weights.dawn * 0.8 + weights.sunset * 0.4)), [weights]);
  const moonOpacity = useMemo(() => Math.max(0, Math.min(1, weights.night * 1.2 + weights.sunset * 0.3)), [weights]);
  const starsOpacity = useMemo(() => weights.night * 0.95 + weights.sunset * 0.25, [weights]);

  const sunProgress = Math.max(0, Math.min(1, (currentHour - 5) / 14));
  const sunX = `${sunProgress * 80 + 10}%`;
  const sunY = `${Math.sin(sunProgress * Math.PI) * -38 + 58}%`;

  const moonProgress = currentHour >= 18 ? (currentHour - 18) / 12 : (currentHour + 6) / 12;
  const moonX = `${moonProgress * 70 + 15}%`;
  const moonY = `${Math.sin(moonProgress * Math.PI) * -35 + 52}%`;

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
                  {supplyLocked(openMission)
                    ? `지금은 꽃이 ${withJosa(name, '을', '를')} 받을 수 없어요. 그릇에 모아 두면 다음 단계에 줄 수 있어요`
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
        <button className="settings-toggle" type="button" aria-label="환경 설정"
          onPointerDown={(e) => e.stopPropagation()} onClick={onOpenSettings}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9.5 3-.6 2.2-1.8 1.1-2.2-.6-2.4 4.1L4.1 11v2L2.5 14.2l2.4 4.1 2.2-.6 1.8 1.1.6 2.2h5l.6-2.2 1.8-1.1 2.2.6 2.4-4.1-1.6-1.2v-2l1.6-1.2-2.4-4.1-2.2.6-1.8-1.1L14.5 3Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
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
          zIndex: isSunActive ? 7 : 5,
        }}
      >
        {/* [흙 전용 특수 효과] 대지 충격파 및 흙먼지 */}
        <AnimatePresence>
          {isSoilActive && (
            <div style={{ position: 'absolute', bottom: '10px', width: '220px', height: '60px', pointerEvents: 'none', zIndex: 1 }}>
              <div
                className="earth-shockwave"
                style={{
                  position: 'absolute',
                  bottom: '0px',
                  left: '10px',
                  width: '200px',
                  height: '35px',
                  borderRadius: '50%',
                  border: '3px solid rgba(217, 119, 6, 0.75)',
                  boxShadow: '0 0 25px rgba(245, 158, 11, 0.8), inset 0 0 15px rgba(217, 119, 6, 0.5)',
                }}
              />

              {EARTH_IMPACT_DUST.map((d) => (
                <motion.div
                  key={d.id}
                  initial={{ x: d.startX, y: 0, opacity: 0, scale: 0.3 }}
                  animate={{
                    x: [d.startX, d.endX],
                    y: [0, d.peakY, d.peakY + 25],
                    opacity: [0, 0.9, 0],
                    scale: [0.4, 1.2, 0.6],
                  }}
                  transition={{
                    duration: d.duration,
                    delay: d.delay,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  style={{
                    position: 'absolute',
                    bottom: '10px',
                    left: '50%',
                    width: `${d.size}px`,
                    height: `${d.size}px`,
                    borderRadius: '50%',
                    backgroundColor: d.color,
                    boxShadow: `0 0 6px ${d.color}`,
                  }}
                />
              ))}
            </div>
          )}
        </AnimatePresence>

        {/* 식물 본체 (물 흡수 시 70% 수준의 선명한 푸른빛 수분 아우라 적용, 흔들림 배제) */}
        <motion.div
          ref={flowerRef}
          className={isSunActive ? 'flower-breathing' : ''}
          animate={
            isSoilActive
              ? {
                  scaleY: [1.0, 0.92, 1.04, 0.95, 1.0],
                  scaleX: [1.0, 1.08, 0.96, 1.05, 1.0],
                  y: [0, 14, -4, 8, 0],
                  rotate: [0, -2.5, 2.5, -1.2, 0],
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
              ? { duration: 0.55, repeat: Infinity, ease: 'easeInOut' }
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
                    ? 'drop-shadow(0 0 16px rgba(217, 119, 6, 0.85)) saturate(1.35) contrast(1.15)'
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
            {plantFrame > 0 && (() => {
              const art = PLANT_ART[flowerDef.art]?.[plantFrame];
              if (!art) return null;
              const k = art.height / (art.baseY - art.top);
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
                  <img
                    src={`${BASE_URL}${flowerDef.art}${plantFrame}.png`}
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
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(8, 22, 48, 0.75) 0%, rgba(5, 14, 28, 0.6) 65%, rgba(2, 6, 12, 0.75) 100%)', mixBlendMode: 'multiply', opacity: weights.night, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(120, 90, 160, 0.35) 0%, rgba(255, 150, 130, 0.3) 60%, rgba(255, 200, 150, 0.25) 100%)', mixBlendMode: 'soft-light', opacity: weights.dawn, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(50, 140, 240, 0.18) 0%, rgba(255, 255, 255, 0.05) 50%, rgba(80, 190, 100, 0.1) 100%)', mixBlendMode: 'soft-light', opacity: weights.day, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(90, 20, 60, 0.5) 0%, rgba(240, 80, 20, 0.55) 50%, rgba(255, 140, 30, 0.4) 100%)', mixBlendMode: 'color', opacity: weights.sunset, pointerEvents: 'none', zIndex: 6 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 60%, rgba(255, 120, 20, 0.45) 0%, rgba(180, 40, 60, 0.25) 60%, rgba(0, 0, 0, 0) 100%)', mixBlendMode: 'soft-light', opacity: weights.sunset, pointerEvents: 'none', zIndex: 6 }} />

      {/* 130% 크기로 정밀 확대된 물뿌리개와 상대위치가 유지된 파티클 분사구 */}
      <AnimatePresence>
        {isWaterActive && (
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{
              opacity: 1,
              scale: 1,
              x: mousePos.x - 169, // 130% 확대에 맞춘 마우스 피벗 오프셋
              y: mousePos.y - 117,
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
              width: '169px', // 130px 대비 130% 확대 (169px)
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
              <img
                src={`${BASE_URL}waterr.png`}
                alt="Watering Can"
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                  filter: 'drop-shadow(0 10px 18px rgba(0,0,0,0.3))',
                }}
              />

              <AnimatePresence>
                {isEmittingWater && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '27.5%',
                      left: '15.5%',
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
        {isWaterActive ? `꽃 위를 누르거나 쓸어 물을 주세요 · ${Math.round(waterExp)}%`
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

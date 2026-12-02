import { useState } from 'react';
import { motion } from 'framer-motion';
import { VIEW_W, VIEW_H, pebblesFrom } from './pebbles.js';

// =======================================================================
// 정원의 흔적: 공급했는데 꽃이 당장 반응하지 않을 때, 그 요소의 조약돌이 화단에 하나 놓인다.
//   햇빛 노란 돌 · 물 푸른 돌 · 공기 초록 돌 · 흙 회색 돌
// 언제 놓이는지는 shared/gardenRules.js의 earnsPebble, 자리와 모양은 pebbles.js가 정한다.
// 돌은 화단 바닥 전체에 고르게 흩어지고, 꽃보다 아래 층이라 꽃을 가리지 않는다
// =======================================================================

// 돌 하나. 아래에 그림자를 깔고, 위는 밝고 아래는 어둡게, 겉은 무광으로 잔점과 줄무늬를 넣는다
function Pebble({ p }) {
  return (
    <g transform={`rotate(${p.rotate.toFixed(1)})`}>
      <defs>
        <linearGradient id={`fs-pebble-${p.id}`} x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={p.top} />
          <stop offset="0.5" stopColor={p.body} />
          <stop offset="1" stopColor={p.bottom} />
        </linearGradient>
        <clipPath id={`fs-pebble-clip-${p.id}`}><path d={p.d} /></clipPath>
      </defs>
      <path d={p.d} fill={`url(#fs-pebble-${p.id})`} stroke={p.edge} strokeOpacity="0.5" strokeWidth="1.4" />
      <g clipPath={`url(#fs-pebble-clip-${p.id})`}>
        {p.vein && (
          <path d={`M${-p.rx * 1.2} ${p.vein.y - p.vein.tilt} Q0 ${p.vein.y} ${p.rx * 1.2} ${p.vein.y + p.vein.tilt}`}
            stroke="#f4efe4" strokeOpacity="0.5" strokeWidth={Math.max(1.6, p.ry * 0.14)} fill="none" />
        )}
        {p.speckles.map((s) => (
          <circle key={`${s.x.toFixed(2)}-${s.y.toFixed(2)}`} cx={s.x} cy={s.y} r={s.r} fill={s.light ? '#f6f1e6' : '#3a2f25'} opacity={s.light ? 0.35 : 0.28} />
        ))}
        {/* 무광 돌의 옅은 윗빛. 반짝이는 점이 아니라 넓게 번진다 */}
        <ellipse cx={-p.rx * 0.28} cy={-p.ry * 0.42} rx={p.rx * 0.5} ry={p.ry * 0.28} fill="#ffffff" opacity="0.26" filter="url(#fs-pebble-soft)" />
      </g>
    </g>
  );
}

// 새 돌이 떨어지기 시작하는 때(공급 이펙트가 끝난 뒤), 떨어지는 높이(돌 너비의 1.5~2배), 떨어지는 시간
const DROP_DELAY = 0.5;
const DROP_SECONDS = 1.1;
// p.id는 "번호-요소" 글자라 번호만 꺼내 쓴다
const dropHeight = (p) => p.rx * 2 * (1.5 + (Number.parseInt(p.id, 10) % 3) * 0.25);

// 단계를 넘는 순간과 새 모습이 나타나는 순간 돌들이 놓인 차례대로 제 빛깔로 은은하게 한 번 숨 쉬듯 밝아졌다 가라앉는다.
// 꽃이 그대로였던 날들의 흔적이 모여 꽃이 자랐다는 것을 말 없이 보여 준다
const GLOW = { sun: '#ffd75e', water: '#86c8ff', air: '#97e486', soil: '#f3eee4' };
const GLOW_STEP = 0.04;
const GLOW_SECONDS = 3;
const kindOf = (p) => p.id.split('-')[1];
const orderOf = (p) => Number.parseInt(p.id, 10);

// kinds: 놓인 차례대로의 요소 목록. glowAt: 단계가 오른 순간(없으면 0)
export function GardenPebbles({ kinds, sceneFilter, reduceMotion, glowAt = 0 }) {
  const pebbles = pebblesFrom(kinds);
  // 처음 열 때 이미 있던 돌은 제자리에 있고, 이번에 새로 생긴 돌만 내려앉는다
  const [known] = useState(() => new Set(pebbles.map((p) => p.id)));
  if (pebbles.length === 0) return null;
  return (
    <>
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 3,
        filter: `url(#crayon-texture) ${sceneFilter}` }}>
      <defs>
        <filter id="fs-pebble-soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      {pebbles.map((p) => {
        const isNew = !reduceMotion && !known.has(p.id);
        return (
          <g key={p.id} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
            {/* 땅에 닿은 그림자. 떨어지는 동안 작고 옅다가, 닿으면 제 크기로 짙어진다 */}
            <motion.ellipse cx={p.rx * 0.08} cy={p.ry * 0.72} rx={p.rx * 1.02} ry={p.ry * 0.5}
              fill="#24130a" filter="url(#fs-pebble-soft)"
              initial={isNew ? { opacity: 0, scale: 0.4 } : false} animate={{ opacity: 0.5, scale: 1 }}
              transition={{ duration: DROP_SECONDS * 0.7, delay: DROP_DELAY, ease: 'easeIn' }} />
            {/* 닿는 순간 흙먼지가 양옆으로 살짝 일었다 가라앉는다 */}
            {isNew && [-1, 1].map((side) => (
              <motion.ellipse key={side} cy={p.ry * 0.6} rx={p.rx * 0.5} ry={p.ry * 0.28} fill="#8a6a4c" filter="url(#fs-pebble-soft)"
                initial={{ opacity: 0, x: 0, scale: 0.4 }}
                animate={{ opacity: [0, 0.55, 0], x: [0, side * p.rx * 0.9, side * p.rx * 1.4], scale: [0.4, 1, 1.3] }}
                transition={{ duration: 0.7, delay: DROP_DELAY + DROP_SECONDS * 0.7, ease: 'easeOut' }} />
            ))}
            {/* 새 돌은 제 너비의 두 배 가까이 위에서 떨어져, 살짝 튀었다가 자리를 잡는다 */}
            <motion.g
              initial={isNew ? { y: -dropHeight(p), opacity: 0 } : false}
              animate={isNew ? { y: [-dropHeight(p), 0, -p.ry * 0.45, 0], opacity: 1 } : { y: 0, opacity: 1 }}
              transition={isNew
                ? { y: { duration: DROP_SECONDS, delay: DROP_DELAY, times: [0, 0.7, 0.85, 1], ease: ['easeIn', 'easeOut', 'easeIn'] }, opacity: { duration: 0.25, delay: DROP_DELAY } }
                : { duration: 0 }}>
              <Pebble p={p} />
            </motion.g>
          </g>
        );
      })}
    </svg>
    {/* 빛은 크레용 질감과 시간대 보정을 받지 않는 따로의 층에 그린다. 밤에도 또렷하게 빛난다 */}
    {glowAt > 0 && !reduceMotion && (
      <svg key={glowAt} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 3 }}>
        <defs>
          {Object.entries(GLOW).map(([kind, color]) => (
            <radialGradient key={kind} id={`fs-pebble-glow-${kind}`}>
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="0.35" stopColor={color} stopOpacity="0.5" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>
        {pebbles.map((p) => (
          <motion.ellipse key={p.id} cx={p.x} cy={p.y} rx={p.rx * 2.1} ry={p.ry * 2.3}
            fill={`url(#fs-pebble-glow-${kindOf(p)})`}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: [0, 0.7, 0], scale: [0.85, 1.05, 0.95] }}
            transition={{ duration: GLOW_SECONDS, delay: orderOf(p) * GLOW_STEP, times: [0, 0.45, 1], ease: 'easeInOut' }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        ))}
      </svg>
    )}
    </>
  );
}

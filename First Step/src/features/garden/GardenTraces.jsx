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

// kinds: 놓인 차례대로의 요소 목록
export function GardenPebbles({ kinds, sceneFilter, reduceMotion }) {
  const pebbles = pebblesFrom(kinds);
  // 처음 열 때 이미 있던 돌은 제자리에 있고, 이번에 새로 생긴 돌만 내려앉는다
  const [known] = useState(() => new Set(pebbles.map((p) => p.id)));
  if (pebbles.length === 0) return null;
  return (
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
            {/* 땅에 닿은 그림자. 돌이 내려앉으면서 짙어진다 */}
            <motion.ellipse cx={p.rx * 0.08} cy={p.ry * 0.72} rx={p.rx * 1.02} ry={p.ry * 0.5}
              fill="#24130a" filter="url(#fs-pebble-soft)"
              initial={isNew ? { opacity: 0 } : false} animate={{ opacity: 0.5 }}
              transition={{ duration: 1.1, delay: 0.5, ease: 'easeOut' }} />
            {/* 새 돌은 조금 위에서 천천히 내려와 자리를 잡는다. 튕기지 않는다 */}
            <motion.g
              initial={isNew ? { y: -34, opacity: 0 } : false}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 1.1, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}>
              <Pebble p={p} />
            </motion.g>
          </g>
        );
      })}
    </svg>
  );
}

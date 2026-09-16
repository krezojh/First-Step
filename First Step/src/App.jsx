import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './App.css';

const BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) ||
  (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL) ||
  '/';

const getRandom = (min, max) => Math.random() * (max - min) + min;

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

const STAGE_NAMES = ['🌱 새싹 단계', '🌿 봉오리 단계', '🌸 만개한 꽃 단계'];

const getHourDistance = (h1, h2) => {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 24 - diff);
};

const calculateWeight = (currentHour, centerHour, range) => {
  const dist = getHourDistance(currentHour, centerHour);
  if (dist >= range) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / range));
};

export default function App({ onStageChange, currentHour, onOpenSettings }) {
  const [stage, setStage] = useState(0);
  useEffect(() => { onStageChange?.(stage); }, [stage, onStageChange]);
  const [idleStep, setIdleStep] = useState(0);

  // [햇빛]
  const [sunExp, setSunExp] = useState(0);
  const [isSunActive, setIsSunActive] = useState(false);
  const isChargingSunRef = useRef(false);
  const sunAmountRef = useRef(0);
  const sunCanvasRef = useRef(null);
  const sunFlareParticles = useRef([]);

  // [물]
  const [waterExp, setWaterExp] = useState(0);
  const [isWaterActive, setIsWaterActive] = useState(false);
  const isChargingWaterRef = useRef(false);
  const [isWaterChargingState, setIsWaterChargingState] = useState(false);
  const [isMouseDown, setIsMouseDown] = useState(false);
  const [isEmittingWater, setIsEmittingWater] = useState(false);
  const [waterWaveStrength, setWaterWaveStrength] = useState(0);
  const [waterTime, setWaterTime] = useState(0);

  const isPouring = isWaterActive && isMouseDown;

  // [바람]
  const [lifeExp, setLifeExp] = useState(0);
  const [isWindActive, setIsWindActive] = useState(false);
  const isBlowingUpdraftRef = useRef(false);
  const airAmountRef = useRef(0);
  const balloonCanvasRef = useRef(null);
  const balloonParticles = useRef([]);

  // [흙]
  const [soilExp, setSoilExp] = useState(0);
  const [isSoilActive, setIsSoilActive] = useState(false);
  const isChargingSoilRef = useRef(false);
  const soilCanvasRef = useRef(null);
  const soilTerrainCols = useRef(new Float32Array(104));
  const soilParticles = useRef([]);

  const [isLevelingUp, setIsLevelingUp] = useState(false);

  // 환경 및 시간
  const [mousePos, setMousePos] = useState({ x: -400, y: -400 });
  const [wetness, setWetness] = useState(0);
  const flowerRef = useRef(null);
  const sceneRef = useRef(null);
  const [flowerScale, setFlowerScale] = useState(1);
  const [chargingResource, setChargingResource] = useState(null);
  const chargePointer = useRef(null);
  const pourPointer = useRef(null);
  const suppressBadgeClick = useRef(false);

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
    chargePointer.current = null;
  }, []);

  const setCharging = (kind) => {
    stopCharging();
    setChargingResource(kind);
    if (kind === 'water') setIsWaterChargingState(true);
    if (kind === 'sun') isChargingSunRef.current = true;
    if (kind === 'air') isBlowingUpdraftRef.current = true;
    if (kind === 'soil') isChargingSoilRef.current = true;
  };

  const badgeEvents = (kind, amount, active) => ({
    onPointerDown: (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.stopPropagation();
      suppressBadgeClick.current = !active && amount < 99;
      if (suppressBadgeClick.current) {
        setCharging(kind);
        chargePointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    onPointerUp: (e) => {
      if (chargePointer.current === e.pointerId) stopCharging();
    },
    onPointerCancel: (e) => { if (chargePointer.current === e.pointerId) stopCharging(); },
    onLostPointerCapture: (e) => { if (chargePointer.current === e.pointerId) stopCharging(); },
    onContextMenu: (e) => e.preventDefault(),
    onKeyDown: (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) {
        suppressBadgeClick.current = !active && amount < 99;
        if (suppressBadgeClick.current) setCharging(kind);
      }
    },
    onKeyUp: (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      stopCharging();
      if (!suppressBadgeClick.current) e.currentTarget.click();
    },
    onBlur: stopCharging,
  });

  const stopPouring = useCallback(() => {
    setIsMouseDown(false);
    pourPointer.current = null;
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setFlowerScale(Math.min(1, (width - 32) / 300, (height - 40) / 420));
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

  const triggerLevelUp = useCallback(() => {
    setIsLevelingUp(true);
    setStage((s) => (s + 1) % 3);
    setTimeout(() => setIsLevelingUp(false), 900);
  }, []);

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

    if (isWaterChargingState && !isWaterActive) {
      setWaterWaveStrength(1);
      interval = setInterval(() => {
        setWaterExp((prev) => Math.min(100, prev + 0.95));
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
  }, [isWaterChargingState, isWaterActive]);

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
    const canvas = sunCanvasRef.current;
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

      if (isChargingSunRef.current && !isSunActive) {
        sunAmountRef.current = Math.min(100, sunAmountRef.current + 0.65);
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
            color: Math.random() > 0.4 ? '#fef08a' : '#fb923c',
          });
        }
      }

      if (isSunActive) {
        sunAmountRef.current = Math.max(0, sunAmountRef.current - 0.28);
        if (sunAmountRef.current <= 0) {
          setIsSunActive(false);
        }
      }

      const p = sunAmountRef.current / 100;

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, orbRadius, 0, Math.PI * 2);
      ctx.clip();

      const bgGrad = ctx.createRadialGradient(centerX, centerY, 4, centerX, centerY, orbRadius);
      bgGrad.addColorStop(0, '#1c1917');
      bgGrad.addColorStop(0.6, '#0f172a');
      bgGrad.addColorStop(1, '#020617');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      if (p > 0.001) {
        const time = frameCount * 0.035;

        const rayCount1 = 16;
        const maxRayLen1 = 16 + p * 40;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(time * 0.6);

        for (let i = 0; i < rayCount1; i++) {
          const angle = (i / rayCount1) * Math.PI * 2;
          const wobble = Math.sin(time * 3 + i) * 3.0 * p;
          const len = maxRayLen1 + wobble;

          const rayGrad = ctx.createLinearGradient(0, 0, Math.cos(angle) * len, Math.sin(angle) * len);
          rayGrad.addColorStop(0, `rgba(254, 240, 138, ${0.85 * p})`);
          rayGrad.addColorStop(0.5, `rgba(245, 158, 11, ${0.45 * p})`);
          rayGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(angle - 0.12) * len * 0.5, Math.sin(angle - 0.12) * len * 0.5);
          ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
          ctx.lineTo(Math.cos(angle + 0.12) * len * 0.5, Math.sin(angle + 0.12) * len * 0.5);
          ctx.closePath();
          ctx.fillStyle = rayGrad;
          ctx.fill();
        }
        ctx.restore();

        const rayCount2 = 12;
        const maxRayLen2 = 12 + p * 32;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(-time * 0.9);

        for (let i = 0; i < rayCount2; i++) {
          const angle = (i / rayCount2) * Math.PI * 2;
          const wobble = Math.cos(time * 4 + i) * 2.2 * p;
          const len = maxRayLen2 + wobble;

          const rayGrad2 = ctx.createLinearGradient(0, 0, Math.cos(angle) * len, Math.sin(angle) * len);
          rayGrad2.addColorStop(0, `rgba(255, 255, 255, ${0.9 * p})`);
          rayGrad2.addColorStop(0.4, `rgba(253, 224, 71, ${0.6 * p})`);
          rayGrad2.addColorStop(1, 'rgba(249, 115, 22, 0)');

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(angle - 0.15) * len * 0.45, Math.sin(angle - 0.15) * len * 0.45);
          ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
          ctx.lineTo(Math.cos(angle + 0.15) * len * 0.45, Math.sin(angle + 0.15) * len * 0.45);
          ctx.closePath();
          ctx.fillStyle = rayGrad2;
          ctx.fill();
        }
        ctx.restore();

        const auraRadius = 14 + p * 45;
        const auraGrad = ctx.createRadialGradient(centerX, centerY, 4, centerX, centerY, auraRadius);
        auraGrad.addColorStop(0, `rgba(254, 240, 138, ${0.85 * p})`);
        auraGrad.addColorStop(0.4, `rgba(245, 158, 11, ${0.55 * p})`);
        auraGrad.addColorStop(0.8, `rgba(239, 68, 68, ${0.25 * p})`);
        auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(centerX, centerY, auraRadius, 0, Math.PI * 2);
        ctx.fill();

        const coreRadius = 7 + Math.pow(p, 0.95) * 47;
        const coreGrad = ctx.createRadialGradient(
          centerX,
          centerY,
          0,
          centerX,
          centerY,
          coreRadius
        );
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.25, '#fef08a');
        coreGrad.addColorStop(0.55, '#f59e0b');
        coreGrad.addColorStop(0.85, '#ea580c');
        coreGrad.addColorStop(1, '#c2410c');

        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(centerX, centerY, coreRadius, 0, Math.PI * 2);
        ctx.fill();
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
    return () => cancelAnimationFrame(animateSun);
  }, [isSunActive]);

  // 바람 뱃지 캔버스
  useEffect(() => {
    const canvas = balloonCanvasRef.current;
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

      if (isBlowingUpdraftRef.current && !isWindActive) {
        airAmountRef.current = Math.min(100, airAmountRef.current + 0.65);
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

      if (isWindActive) {
        airAmountRef.current = Math.max(0, airAmountRef.current - 0.28);
        if (airAmountRef.current <= 0) {
          setIsWindActive(false);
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

        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          const xc = (points[i].x + points[i - 1].x) / 2;
          const yc = (points[i].y + points[i - 1].y) / 2;
          ctx.quadraticCurveTo(points[i - 1].x, points[i - 1].y, xc, yc);
        }
        ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
        ctx.closePath();

        const lightOffsetX = sphereCenterX - balloonRadius * 0.25;
        const lightOffsetY = sphereCenterY - balloonRadius * 0.25;
        const balloonGrad = ctx.createRadialGradient(
          lightOffsetX, lightOffsetY, Math.max(1.5, balloonRadius * 0.08),
          sphereCenterX, sphereCenterY, Math.max(6, balloonRadius * 1.15)
        );
        balloonGrad.addColorStop(0, '#f7fee7');
        balloonGrad.addColorStop(0.25, '#d1fae5');
        balloonGrad.addColorStop(0.6, '#6ee7b7');
        balloonGrad.addColorStop(0.88, '#34d399');
        balloonGrad.addColorStop(1, '#059669');

        ctx.fillStyle = balloonGrad;
        ctx.fill();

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
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0.12, 0.52 - p * 0.25)})`;
          ctx.fill();
          ctx.restore();
        }

        if (p < 0.98) {
          ctx.beginPath();
          ctx.ellipse(1.5, centerY, 1.8, Math.min(10, 2 + p * 8), 0, 0, Math.PI * 2);
          ctx.fillStyle = '#10b981';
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
        ctx.fillStyle = `rgba(240, 253, 250, ${pt.life * 0.8})`;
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
    return () => cancelAnimationFrame(animateBalloon);
  }, [isWindActive]);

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

      if (isChargingSoilRef.current && !isSoilActive) {
        let currentVol = 0;
        for (let i = 0; i < width; i++) {
          currentVol += Math.min(height, soilTerrainCols.current[i]);
        }
        const MAX_VOL = 8800;
        let currentLevel = Math.min(100, (currentVol / MAX_VOL) * 100);

        if (currentLevel < 100) {
          let shiftProgress = Math.max(0, (currentLevel - 70) / 30);
          let moveDistance = 45 * (4 / 3);
          let baseX = 7 + shiftProgress * moveDistance;
          let vxDir = 1 - shiftProgress * (4 / 3);

          for (let i = 0; i < 12; i++) {
            soilParticles.current.push({
              x: Math.random() * 8 + (baseX - 4),
              y: -6,
              vx: (Math.random() * 1.0 + 1.2) * vxDir + (Math.random() - 0.5) * shiftProgress * 0.5,
              vy: Math.random() * 1.0 + 0.6,
              state: 'fall',
              size: Math.random() * 0.5 + 0.6,
            });
          }
        }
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
          triggerLevelUp();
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
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(0, height);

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
          ctx.lineTo(i, height - avgHeight * scaleY + offsetHeight);
        }
        ctx.lineTo(width, height);
        ctx.fill();
      };

      drawSmoothedTerrain('#78350f', 1.05, -2);
      drawSmoothedTerrain('#92400e', 1.0, 0);
      drawSmoothedTerrain('#b45309', 0.9, 3);

      ctx.strokeStyle = '#b45309';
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
    return () => cancelAnimationFrame(animateSoil);
  }, [isSoilActive, triggerLevelUp]);

  // 키보드 리스너
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.repeat || e.target.closest('button, input, textarea, select')) return;
      if (e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') {
        e.preventDefault();
        isBlowingUpdraftRef.current = true;
      } else if (e.key === 'w' || e.key === 'W' || e.key === 'ㅈ') {
        e.preventDefault();
        isChargingWaterRef.current = true;
        setIsWaterChargingState(true);
      } else if (e.key === 'l' || e.key === 'L' || e.key === 'ㅣ') {
        e.preventDefault();
        isChargingSunRef.current = true;
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ㄴ') {
        e.preventDefault();
        isChargingSoilRef.current = true;
      } else if (e.key === 'g' || e.key === 'G' || e.key === 'ㅎ') {
        e.preventDefault();
        setStage((prev) => (prev + 1) % 3);
      }
    };

    const handleKeyUp = (e) => {
      if (e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') {
        e.preventDefault();
        isBlowingUpdraftRef.current = false;
      } else if (e.key === 'w' || e.key === 'W' || e.key === 'ㅈ') {
        e.preventDefault();
        isChargingWaterRef.current = false;
        setIsWaterChargingState(false);
      } else if (e.key === 'l' || e.key === 'L' || e.key === 'ㅣ') {
        e.preventDefault();
        isChargingSunRef.current = false;
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ㄴ') {
        e.preventDefault();
        isChargingSoilRef.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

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

  const randomWind = useMemo(() => {
    const wetDrag = 1 - wetness * 0.25;
    const stemAngle = getRandom(-3.5, 3.5) * wetDrag;
    return {
      stemRotate: stemAngle,
      headRotate: stemAngle * getRandom(1.5, 2.0),
      headY: wetness * 4 + getRandom(-2, 2),
      duration: getRandom(2.4, 3.6) + wetness * 0.4,
    };
  }, [idleStep, wetness]);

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

  return (
    <main className="app-shell" aria-label="내 꽃"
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

      {/* 별빛 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: starsOpacity,
          backgroundImage:
            'radial-gradient(1.5px 1.5px at 30px 40px, #ffffff, rgba(0,0,0,0)), radial-gradient(1px 1px at 180px 90px, #ffffff, rgba(0,0,0,0)), radial-gradient(2px 2px at 320px 140px, #ffffff, rgba(0,0,0,0))',
          backgroundSize: '400px 400px',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />

      {/* 태양 & 달 */}
      <div
        style={{
          position: 'absolute',
          left: sunX,
          top: sunY,
          opacity: sunOpacity,
          width: '72px',
          height: '72px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, #FFF9E6 25%, #FFA834 75%, rgba(255, 168, 52, 0) 100%)',
          boxShadow: '0 0 50px rgba(255, 180, 50, 0.9)',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: moonX,
          top: moonY,
          opacity: moonOpacity,
          width: '52px',
          height: '52px',
          borderRadius: '50%',
          boxShadow: '9px 9px 0 0 #F4F6F0',
          transform: 'rotate(-25deg)',
          filter: 'drop-shadow(0 0 16px rgba(244, 246, 240, 0.75))',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />

      {/* 정원 배경 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${BASE_URL}gardenr2.png)`,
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
          bottom: '8%',
          left: '50%',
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
          {/* 레벨업 충격파 링 */}
          <AnimatePresence>
            {isLevelingUp && (
              <motion.div
                initial={{ scale: 0.3, opacity: 1 }}
                animate={{ scale: 2.2, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.85, ease: 'easeOut' }}
                style={{
                  position: 'absolute',
                  bottom: '80px',
                  width: '180px',
                  height: '180px',
                  borderRadius: '50%',
                  border: '4px solid #a7f3d0',
                  boxShadow: '0 0 35px #6ee7b7, inset 0 0 35px #a7f3d0',
                  pointerEvents: 'none',
                  zIndex: 10,
                }}
              />
            )}
          </AnimatePresence>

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

          {/* ========================================================
              [단계 0] 🌱 새싹 (baby.png)
             ======================================================== */}
          <motion.div
            animate={
              stage === 0
                ? {
                    scale: isLevelingUp ? 1.25 : isSoilActive ? 1.08 : isWindActive ? 1.06 : 1,
                    opacity: 1,
                    y: isSoilActive ? 6 : isWindActive ? -4 : 0,
                    rotate: isSoilActive ? 0 : isWindActive ? randomWind.stemRotate * 0.4 : randomWind.stemRotate * 0.7,
                  }
                : { scale: 0.2, opacity: 0, y: 20 }
            }
            transition={{ type: 'spring', stiffness: 180, damping: 14 }}
            style={{
              position: 'absolute',
              bottom: '10px',
              width: '130px',
              transformOrigin: 'bottom center',
              zIndex: 3,
            }}
          >
            <img
              src={`${BASE_URL}baby.png`}
              alt="Sprout"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </motion.div>

          {/* ========================================================
              [단계 1] 🌿 봉오리 (bloom.png - 흙 구덩이 높이 안착)
             ======================================================== */}
          <motion.div
            animate={
              stage === 1
                ? {
                    scale: isLevelingUp ? 1.25 : isSoilActive ? 1.06 : isWindActive ? 1.06 : 1,
                    opacity: 1,
                    y: isSoilActive ? 6 : isWindActive ? -6 : 0,
                    rotate: isSoilActive ? 0 : isWindActive ? randomWind.headRotate * 0.4 : randomWind.headRotate * 0.7,
                  }
                : { scale: 0.2, opacity: 0, y: 30 }
            }
            transition={{
              type: 'spring',
              stiffness: 160,
              damping: 14,
              opacity: { duration: 0.25 },
            }}
            style={{
              position: 'absolute',
              bottom: '45px',
              width: '215px',
              transformOrigin: 'bottom center',
              zIndex: 3,
            }}
          >
            <img
              src={`${BASE_URL}bloom.png`}
              alt="Bud"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </motion.div>

          {/* ========================================================
              [단계 2] 🌸 만개 줄기 (stemd.png - 3단계 전용)
             ======================================================== */}
          <motion.div
            animate={
              stage === 2
                ? {
                    scaleY: isLevelingUp ? 1.15 : isSoilActive ? 0.95 : isWindActive ? 1.08 : 1,
                    opacity: 1,
                    rotate: isSoilActive ? 0 : isWindActive ? randomWind.stemRotate * 0.4 : randomWind.stemRotate,
                  }
                : { scaleY: 0, opacity: 0 }
            }
            transition={
              stage === 2
                ? {
                    scaleY: { type: 'spring', stiffness: 140, damping: 12 },
                    rotate: { duration: isSoilActive ? 0.2 : isWindActive ? 0.3 : randomWind.duration, ease: 'easeInOut' },
                  }
                : { duration: 0.3 }
            }
            onAnimationComplete={() => {
              setIdleStep((prev) => prev + 1);
            }}
            style={{
              position: 'absolute',
              bottom: 0,
              width: '100%',
              transformOrigin: 'bottom center',
              zIndex: 1,
            }}
          >
            <img
              src={`${BASE_URL}stemd.png`}
              alt="Stem"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </motion.div>

          {/* ========================================================
              [단계 2] 🌸 만개 꽃 머리 (headd.png - 3단계 전용)
             ======================================================== */}
          <motion.div
            animate={
              stage === 2
                ? {
                    scale: isLevelingUp ? 1.25 : isSoilActive ? 1.1 : isWindActive ? 1.07 : 1,
                    opacity: 1,
                    rotate: isSoilActive ? 0 : isWindActive ? randomWind.headRotate * 0.35 : randomWind.headRotate,
                    y: isSoilActive ? 12 : isWindActive ? -11 : randomWind.headY,
                  }
                : { scale: 0, opacity: 0, rotate: -35 }
            }
            transition={{
              scale: { type: 'spring', stiffness: 120, damping: 12 },
              rotate: { duration: isSoilActive ? 0.2 : isWindActive ? 0.3 : randomWind.duration * 0.95, ease: 'easeInOut' },
            }}
            style={{
              position: 'absolute',
              top: '-10%',
              width: '80%',
              transformOrigin: 'bottom center',
              zIndex: 3,
            }}
          >
            <img
              src={`${BASE_URL}headd.png`}
              alt="Flower Head"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </motion.div>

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
        {isWaterActive ? '꽃 위를 누르거나 쓸어 물을 주세요' : isSoilActive ? '흙의 영양을 받아들이고 있어요' : isWindActive ? '꽃 사이로 바람이 지나가요' : isSunActive ? '따뜻한 빛을 받고 있어요' : '작은 돌봄으로, 조금씩 자라요'}
      </p>
      </section>
      <footer className="care-panel">
        <div className="care-heading"><h2>꽃 돌보기</h2><span>길게 눌러 채우고 · 톡 눌러 사용</span></div>
      {/* ========================================================
          4대 원소 뱃지 패널
         ======================================================== */}
      <div className="resource-grid">
        {/* 1. [물 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'water'}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`물 ${Math.round(waterExp)}%, ${isWaterActive ? '사용 중, 눌러 중지' : waterExp >= 99 ? '눌러 사용' : '길게 눌러 채우기'}`}
          aria-pressed={isWaterActive}
          {...badgeEvents('water', waterExp, isWaterActive)}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressBadgeClick.current) return;
            if (isWaterActive) { setIsWaterActive(false); stopPouring(); }
            else if (waterExp >= 99) setIsWaterActive(true);
          }}
          style={{
            position: 'relative',
            width: '104px',
            height: '104px',
            borderRadius: '50%',
            border: isWaterActive ? '3px solid #38bdf8' : waterExp >= 99 ? '3px solid rgba(56, 189, 248, 0.6)' : '3px solid rgba(255, 255, 255, 0.25)',
            background: 'radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.8), rgba(3, 7, 18, 0.98))',
            boxShadow: isWaterActive
              ? '0 0 35px rgba(56, 189, 248, 0.9), inset 0 0 16px rgba(56, 189, 248, 0.4)'
              : waterExp >= 99
              ? '0 0 20px rgba(56, 189, 248, 0.5)'
              : '0 8px 24px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(12px)',
            cursor: 'pointer',
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
          title="물: 길게 눌러 채우기 · 가득 차면 눌러 사용"
        >
          <svg
            viewBox="0 0 104 104"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          >
            <defs>
              <linearGradient id="badgeBackWaterGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0369a1" stopOpacity="0.75" />
                <stop offset="50%" stopColor="#075985" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#082f49" stopOpacity="1" />
              </linearGradient>

              <linearGradient id="badgeMidWaterGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.85" />
                <stop offset="35%" stopColor="#0284c7" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#0369a1" stopOpacity="0.98" />
              </linearGradient>

              <linearGradient id="badgeFrontWaterGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.7" />
                <stop offset="30%" stopColor="#0284c7" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#0369a1" stopOpacity="0.8" />
              </linearGradient>
            </defs>

            {waterExp > 0 && (
              <>
                <path d={waterBadgePaths.backPath} fill="url(#badgeBackWaterGrad)" />
                <path d={waterBadgePaths.midPath} fill="url(#badgeMidWaterGrad)" />
                <path d={waterBadgePaths.frontPath} fill="url(#badgeFrontWaterGrad)" />
              </>
            )}
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 50% 12%, rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0.05) 38%, rgba(0, 0, 0, 0.55) 100%)',
              boxShadow: 'inset 0 2px 5px rgba(255, 255, 255, 0.65), inset 0 -3px 10px rgba(0, 0, 0, 0.75)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={isWaterActive || waterExp >= 99 ? '#ffffff' : '#94a3b8'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              filter: isWaterActive || waterExp >= 99
                ? 'drop-shadow(0 0 10px rgba(56, 189, 248, 0.9))'
                : 'none',
              transition: 'all 0.3s ease',
            }}
          >
            <path
              d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"
              fill={isWaterActive || waterExp >= 99 ? '#38bdf8' : 'none'}
              fillOpacity={waterExp / 100}
            />
          </svg>
        </motion.button>
        <span className="resource-name">물</span>
        <span className="resource-amount">{isWaterActive ? '사용 중' : `${Math.round(waterExp)}%`}</span>
        </div>

        {/* 2. [햇빛 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'sun'}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`햇빛 ${Math.round(sunExp)}%, ${isSunActive ? '사용 중, 눌러 중지' : sunExp >= 99 ? '눌러 사용' : '길게 눌러 채우기'}`}
          aria-pressed={isSunActive}
          {...badgeEvents('sun', sunExp, isSunActive)}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressBadgeClick.current) return;
            if (isSunActive) { setIsSunActive(false); }
            else if (sunExp >= 99) setIsSunActive(true);
          }}
          style={{
            position: 'relative',
            width: '104px',
            height: '104px',
            borderRadius: '50%',
            border: isSunActive ? '3px solid #facc15' : sunExp >= 99 ? '3px solid rgba(250, 204, 21, 0.6)' : '3px solid rgba(255, 255, 255, 0.25)',
            background: 'radial-gradient(circle at 52px 52px, rgba(15, 23, 42, 0.9), rgba(2, 6, 23, 0.98))',
            boxShadow: isSunActive
              ? '0 0 35px rgba(250, 204, 21, 0.9), inset 0 0 18px rgba(250, 204, 21, 0.5)'
              : sunExp >= 99
              ? '0 0 20px rgba(250, 204, 21, 0.5)'
              : '0 8px 24px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(12px)',
            cursor: 'pointer',
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
          title="햇빛: 길게 눌러 채우기 · 가득 차면 눌러 사용"
        >
          <canvas
            ref={sunCanvasRef}
            width={104}
            height={104}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '104px',
              height: '104px',
              zIndex: 1,
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 52px 52px, rgba(255, 255, 255, 0.15) 0%, rgba(255, 255, 255, 0.02) 50%, rgba(0, 0, 0, 0.35) 100%)',
              boxShadow: 'inset 0 2px 5px rgba(255, 255, 255, 0.65), inset 0 -3px 10px rgba(0, 0, 0, 0.75)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />

          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke={sunExp > 20 ? '#fef08a' : '#94a3b8'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'absolute',
              top: '28px',
              left: '28px',
              zIndex: 4,
              opacity: Math.max(0, 1 - sunExp / 65),
              filter: sunExp > 15 ? 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.85))' : 'none',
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
        <span className="resource-amount">{isSunActive ? '사용 중' : `${Math.round(sunExp)}%`}</span>
        </div>

        {/* 3. [바람 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'air'}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`공기 ${Math.round(lifeExp)}%, ${isWindActive ? '사용 중, 눌러 중지' : lifeExp >= 99 ? '눌러 사용' : '길게 눌러 채우기'}`}
          aria-pressed={isWindActive}
          {...badgeEvents('air', lifeExp, isWindActive)}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressBadgeClick.current) return;
            if (isWindActive) { setIsWindActive(false); }
            else if (lifeExp >= 99) setIsWindActive(true);
          }}
          style={{
            position: 'relative',
            width: '104px',
            height: '104px',
            borderRadius: '50%',
            border: isWindActive ? '3px solid #34d399' : lifeExp >= 99 ? '3px solid rgba(52, 211, 153, 0.6)' : '3px solid rgba(255, 255, 255, 0.25)',
            background: 'radial-gradient(circle at 50% 30%, rgba(20, 24, 23, 0.85), rgba(6, 12, 10, 0.98))',
            boxShadow: isWindActive
              ? '0 0 35px rgba(52, 211, 153, 0.9), inset 0 0 18px rgba(255, 255, 255, 0.4)'
              : lifeExp >= 99
              ? '0 0 20px rgba(52, 211, 153, 0.5)'
              : '0 8px 24px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(12px)',
            cursor: 'pointer',
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
          title="공기: 길게 눌러 채우기 · 가득 차면 눌러 사용"
        >
          <canvas
            ref={balloonCanvasRef}
            width={104}
            height={104}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 1,
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 45% 15%, rgba(255, 255, 255, 0.35) 0%, rgba(255, 255, 255, 0.04) 40%, rgba(0, 0, 0, 0.5) 100%)',
              boxShadow: 'inset 0 2px 5px rgba(255, 255, 255, 0.65), inset 0 -3px 10px rgba(0, 0, 0, 0.75)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={lifeExp > 15 ? '#ffffff' : '#94a3b8'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              opacity: Math.max(0.2, 1 - (lifeExp / 85)),
              filter: isWindActive || lifeExp > 15 ? 'drop-shadow(0 0 10px rgba(52, 211, 153, 0.9))' : 'none',
              transition: 'stroke 0.3s ease, opacity 0.3s ease',
            }}
          >
            <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
            <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
            <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
          </svg>
        </motion.button>
        <span className="resource-name">공기</span>
        <span className="resource-amount">{isWindActive ? '사용 중' : `${Math.round(lifeExp)}%`}</span>
        </div>

        {/* 4. [흙 뱃지] */}
        <div className="resource-cell" data-charging={chargingResource === 'soil'}>
        <motion.button
          className="resource-badge" type="button"
          aria-label={`흙 ${Math.round(soilExp)}%, ${isSoilActive ? '사용 중, 눌러 중지' : soilExp >= 99 ? '눌러 사용' : '길게 눌러 채우기'}`}
          aria-pressed={isSoilActive}
          {...badgeEvents('soil', soilExp, isSoilActive)}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressBadgeClick.current) return;
            if (isSoilActive) { setIsSoilActive(false); }
            else if (soilExp >= 99) setIsSoilActive(true);
          }}
          style={{
            position: 'relative',
            width: '104px',
            height: '104px',
            borderRadius: '50%',
            border: isSoilActive ? '3px solid #d97706' : soilExp >= 99 ? '3px solid rgba(217, 119, 6, 0.6)' : '3px solid rgba(255, 255, 255, 0.25)',
            background: 'radial-gradient(circle at 50% 25%, rgba(28, 25, 23, 0.85), rgba(12, 10, 9, 0.98))',
            boxShadow: isSoilActive
              ? '0 0 35px rgba(217, 119, 6, 0.9), inset 0 0 18px rgba(217, 119, 6, 0.5)'
              : soilExp >= 99
              ? '0 0 20px rgba(217, 119, 6, 0.5)'
              : '0 8px 24px rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(12px)',
            cursor: 'pointer',
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
          title="흙: 길게 눌러 채우기 · 가득 차면 눌러 사용"
        >
          <canvas
            ref={soilCanvasRef}
            width={104}
            height={104}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 1,
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 50% 12%, rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0.05) 38%, rgba(0, 0, 0, 0.55) 100%)',
              boxShadow: 'inset 0 2px 5px rgba(255, 255, 255, 0.65), inset 0 -3px 10px rgba(0, 0, 0, 0.75)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />

          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke={soilExp > 15 ? '#ffffff' : '#e2e8f0'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              position: 'relative',
              zIndex: 4,
              filter: soilExp > 15 ? 'drop-shadow(0 0 10px rgba(245, 158, 11, 0.85))' : 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.4))',
              transition: 'all 0.3s ease',
            }}
          >
            <path
              d="M12 10a6 6 0 0 0-6-6H3v3a6 6 0 0 0 6 6h3"
              fill={soilExp > 15 ? '#fef3c7' : 'none'}
              fillOpacity={Math.max(0, (soilExp - 15) / 220)}
            />
            <path
              d="M12 14a6 6 0 0 1 6-6h3v3a6 6 0 0 1-6 6h-3"
              fill={soilExp > 15 ? '#fef3c7' : 'none'}
              fillOpacity={Math.max(0, (soilExp - 15) / 220)}
            />
            <path d="M12 22V10" />
          </svg>
        </motion.button>
        <span className="resource-name">흙</span>
        <span className="resource-amount">{isSoilActive ? '사용 중' : `${Math.round(soilExp)}%`}</span>
        </div>
      </div>

      <p className="care-note">오늘은 꽃과 천천히 가까워져 볼까요?</p>
      </footer>
    </main>
  );
}

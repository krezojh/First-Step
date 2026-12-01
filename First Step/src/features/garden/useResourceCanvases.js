import { useEffect } from 'react';
import { SUPPLY_SECONDS } from '../../../shared/gardenRules.js';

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

export default function useResourceCanvases({ sunCanvas, isChargingSunRef, isSunActive, pendingSunRef, sunAmountRef, setIsSunFilling, sunFlareParticles, setSunExp, view, balloonCanvas, isBlowingUpdraftRef, isWindActive, pendingAirRef, airAmountRef, setIsAirFilling, balloonParticles, setLifeExp, soilCanvasRef, isChargingSoilRef, isSoilActive, pendingSoilRef, soilTerrainCols, soilParticles, isSoilFillingRef, setIsSoilFilling, setSoilExp, setIsSoilActive }) {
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
    let lastTime = performance.now();

    const animateSoil = (now = performance.now()) => {
      // 화면 주사율(60Hz·120Hz)과 상관없이 같은 시간에 비워지도록 경과 시간으로 줄인다
      const dt = Math.min(100, Math.max(0, now - lastTime));
      lastTime = now;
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
        // 가득 찬 흙(칸마다 MAX_VOL / width)이 SUPPLY_SECONDS 만에 다 꽃으로 올라간다
        const step = (MAX_VOL / width) * dt / (SUPPLY_SECONDS * 1000);
        for (let i = 0; i < width; i++) {
          soilTerrainCols.current[i] = Math.max(0, soilTerrainCols.current[i] - step);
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
}

import { useCallback, useEffect, useRef, useState } from 'react';

// =======================================================================
// 인증 창 안의 카메라. 뒷면 카메라를 켜고, 작은 장면을 일정 간격으로 꺼내 준다.
// 영상은 기기 밖으로 나가지 않는다. 밖으로 나가는 것은 capture()로 고른 한 장뿐이다.
// APK(Capacitor)에서도 같은 코드가 돈다. 안드로이드 앱에 CAMERA 권한만 있으면 된다
// =======================================================================

export const SAMPLE_W = 96;
export const SAMPLE_H = 72;
const SAMPLE_MS = 125;

export const cameraSupported = () =>
  typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

// active: 켤지 말지. onSample(imageData, t): 장면을 받을 함수.
// 돌려주는 state: idle · starting · live · denied · unsupported
export function useCamera({ active, onSample }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const sampleRef = useRef(onSample);
  const canvasRef = useRef(null);
  const [state, setState] = useState('idle');
  useEffect(() => { sampleRef.current = onSample; }, [onSample]);

  useEffect(() => {
    if (!active) return undefined;
    if (!cameraSupported()) { setState('unsupported'); return undefined; }
    let alive = true;
    let timer = null;
    setState('starting');
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    }).then(async (stream) => {
      if (!alive) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try { await video.play(); } catch { /* 자동 재생이 막혀도 장면은 읽힌다 */ }
      }
      setState('live');
      const canvas = canvasRef.current ?? (canvasRef.current = document.createElement('canvas'));
      canvas.width = SAMPLE_W;
      canvas.height = SAMPLE_H;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      timer = setInterval(() => {
        const v = videoRef.current;
        if (!v || v.readyState < 2 || !ctx) return;
        ctx.drawImage(v, 0, 0, SAMPLE_W, SAMPLE_H);
        sampleRef.current?.(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H), performance.now());
      }, SAMPLE_MS);
    }).catch(() => { if (alive) setState('denied'); });
    return () => {
      alive = false;
      clearInterval(timer);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setState('idle');
    };
  }, [active]);

  // 지금 장면 한 장을 사진으로. 긴 변 1280px JPEG, 메타데이터 없음(업로드 사진과 같다)
  const capture = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  }, []);

  return { videoRef, state, capture };
}

// ── 휴대폰이 멈췄는지 ──
// 자동 셔터의 흔들림을 화면 대신 움직임 센서로 잰다. 어두운 방에서도, 화면 속에 움직이는 게 있어도 흔들리지 않는다.
// 돌려주는 함수는 true(멈춤) · false(움직이는 중) · undefined(센서 값이 없음. 그때 자동 셔터는 화면 변화로 본다)
const STILL_ROTATION = 8; // 도/초. 손에 든 잔떨림은 넘기고, 겨누며 돌리는 움직임은 잡는다
const STILL_ACCEL = 0.4; // m/s², 중력을 뺀 흔들림
const STILL_HOLD_MS = 150; // 마지막 움직임 뒤 이만큼 조용해야 멈춘 것으로 본다

export function useStillness(active) {
  const lastMoveRef = useRef(0);
  const seenRef = useRef(false);
  useEffect(() => {
    if (!active || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return undefined;
    const onMotion = (event) => {
      const r = event.rotationRate;
      const a = event.acceleration;
      const hasR = Boolean(r) && [r.alpha, r.beta, r.gamma].some((v) => typeof v === 'number');
      const hasA = Boolean(a) && [a.x, a.y, a.z].some((v) => typeof v === 'number');
      if (!hasR && !hasA) return;
      seenRef.current = true;
      const turn = hasR ? Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0) : 0;
      const shake = hasA ? Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) : 0;
      if (turn > STILL_ROTATION || shake > STILL_ACCEL) lastMoveRef.current = performance.now();
    };
    window.addEventListener('devicemotion', onMotion);
    return () => { window.removeEventListener('devicemotion', onMotion); seenRef.current = false; };
  }, [active]);
  return useCallback((now = performance.now()) => (seenRef.current ? now - lastMoveRef.current > STILL_HOLD_MS : undefined), []);
}

// 아이폰은 움직임 센서를 쓰려면 사용자가 누른 순간에 한 번 물어야 한다. 거절해도 화면 변화로 찍힌다
export function requestMotionPermission() {
  try {
    const api = typeof window !== 'undefined' ? window.DeviceMotionEvent : null;
    if (typeof api?.requestPermission === 'function') api.requestPermission().catch(() => {});
  } catch { /* 묻지 못해도 화면 변화로 찍힌다 */ }
}

// 충전 중인지. 알 수 없으면 null(아이폰 사파리 등). 안드로이드 크롬과 앱(WebView)은 알 수 있다
export function useCharging(active) {
  const [charging, setCharging] = useState(null);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || typeof navigator.getBattery !== 'function') return undefined;
    let battery = null;
    let alive = true;
    const update = () => { if (alive && battery) setCharging(Boolean(battery.charging)); };
    navigator.getBattery().then((b) => {
      battery = b;
      update();
      b.addEventListener('chargingchange', update);
    }).catch(() => {});
    return () => { alive = false; battery?.removeEventListener('chargingchange', update); };
  }, [active]);
  return charging;
}

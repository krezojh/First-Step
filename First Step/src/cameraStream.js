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

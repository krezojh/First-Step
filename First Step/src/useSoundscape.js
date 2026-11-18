import { useCallback, useEffect, useRef, useState } from 'react';

// Audio preferences are device settings, not garden progress or account data.
const MUSIC_KEY = 'first-step:music-enabled';
const EFFECTS_KEY = 'first-step:effects-enabled';
const AUDIO_BASE = `${import.meta.env.BASE_URL || '/'}audio/`;
const TRACK_URL = `${AUDIO_BASE}the-tree-of-life-fantasy-rpg.mp3`;
const FALLBACK_TRACK_URL = `${AUDIO_BASE}forest-whisper-theme.ogg`;

function savedBoolean(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw) === true;
  } catch {
    return fallback;
  }
}

function tone(context, when, frequency, duration, volume, type = 'sine', endFrequency = frequency) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, when);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), when + duration);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), when + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(when);
  oscillator.stop(when + duration + 0.02);
}

function breath(context, when, duration, volume, cutoff) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = (Math.random() * 2 - 1) * 0.45;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(volume, when + duration * 0.38);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  source.start(when);
}

function sound(context, kind) {
  const now = context.currentTime + 0.01;
  switch (kind) {
    case 'water':
      // A rounded descending droplet, instead of a sharp notification ping.
      tone(context, now, 940, 0.26, 0.065, 'sine', 470);
      tone(context, now + 0.08, 760, 0.21, 0.023, 'sine', 510);
      break;
    case 'air':
      breath(context, now, 0.55, 0.035, 720);
      tone(context, now + 0.08, 392, 0.37, 0.015, 'sine', 510);
      break;
    case 'soil':
      breath(context, now, 0.23, 0.065, 330);
      tone(context, now, 175, 0.19, 0.037, 'triangle', 105);
      break;
    case 'sun':
      tone(context, now, 784, 0.65, 0.05);
      tone(context, now + 0.09, 1175, 0.72, 0.035);
      tone(context, now + 0.17, 1568, 0.86, 0.025);
      break;
    case 'growth':
      [523, 659, 784, 1047].forEach((frequency, i) => {
        tone(context, now + i * 0.12, frequency, 0.62, 0.045);
      });
      break;
    default:
      // Two soft pitched plucks evoke a harp/piano UI instead of a click beep.
      tone(context, now, 659, 0.19, 0.032, 'triangle');
      tone(context, now + 0.047, 988, 0.32, 0.024);
  }
}

export default function useSoundscape() {
  // Music is opt-in so the app never surprises someone with autoplay.
  const [musicEnabled, setMusicEnabled] = useState(() => savedBoolean(MUSIC_KEY, false));
  const [effectsEnabled, setEffectsEnabled] = useState(() => savedBoolean(EFFECTS_KEY, true));
  const musicRef = useRef(null);
  const contextRef = useRef(null);
  const enabledRef = useRef(musicEnabled);
  enabledRef.current = musicEnabled;

  useEffect(() => {
    try { window.localStorage.setItem(MUSIC_KEY, JSON.stringify(musicEnabled)); }
    catch { /* Private browsing may block storage. */ }
  }, [musicEnabled]);

  useEffect(() => {
    try { window.localStorage.setItem(EFFECTS_KEY, JSON.stringify(effectsEnabled)); }
    catch { /* Private browsing may block storage. */ }
  }, [effectsEnabled]);

  useEffect(() => {
    const music = new Audio(TRACK_URL);
    music.loop = true;
    music.preload = 'none';
    music.volume = 0.2;
    musicRef.current = music;
    const playIfAllowed = () => {
      if (enabledRef.current && !document.hidden && music.paused) {
        void music.play().catch(() => { /* Wait for a user gesture or file install. */ });
      }
    };
    let usingFallback = false;
    const onMusicError = () => {
      if (usingFallback) return;
      usingFallback = true;
      music.src = FALLBACK_TRACK_URL;
      playIfAllowed();
    };
    music.addEventListener('error', onMusicError);
    const onVisibility = () => {
      if (document.hidden) music.pause();
      else playIfAllowed();
    };
    document.addEventListener('visibilitychange', onVisibility);
    // The browser may have blocked restoring a previous session's music.
    window.addEventListener('pointerdown', playIfAllowed, true);
    window.addEventListener('keydown', playIfAllowed, true);
    playIfAllowed();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', playIfAllowed, true);
      window.removeEventListener('keydown', playIfAllowed, true);
      music.removeEventListener('error', onMusicError);
      music.pause();
      music.removeAttribute('src');
      music.load();
      musicRef.current = null;
      if (contextRef.current) void contextRef.current.close().catch(() => {});
      contextRef.current = null;
    };
  }, []);

  const changeMusic = useCallback(checked => {
    const next = Boolean(checked);
    enabledRef.current = next;
    setMusicEnabled(next);
    const music = musicRef.current;
    if (!music) return;
    if (next && !document.hidden) void music.play().catch(() => {});
    else music.pause();
  }, []);

  const playEffect = useCallback(kind => {
    if (!effectsEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!contextRef.current || contextRef.current.state === 'closed') {
        contextRef.current = new AudioContextClass();
      }
      const context = contextRef.current;
      if (context.state === 'suspended') void context.resume().catch(() => {});
      sound(context, kind);
    } catch {
      // Audio isn't supported or the operating system denied playback.
    }
  }, [effectsEnabled]);

  useEffect(() => {
    const onClick = event => {
      const button = event.target.closest?.('button');
      if (button && !button.disabled && button.closest('.fs-shell')) playEffect('click');
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [playEffect]);

  return { musicEnabled, effectsEnabled, changeMusic, setEffectsEnabled, playEffect };
}

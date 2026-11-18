import { useCallback, useEffect, useRef, useState } from 'react';

// Audio preferences are device settings, not garden progress or account data.
const MUSIC_KEY = 'first-step:music-enabled';
const EFFECTS_KEY = 'first-step:effects-enabled';
const AUDIO_BASE = `${import.meta.env.BASE_URL || '/'}audio/`;
const TRACK_URL = `${AUDIO_BASE}geoffharvey-the-tree-of-life-fantasy-rpg-392751.mp3`;
const FALLBACK_TRACK_URL = `${AUDIO_BASE}forest-whisper-theme.ogg`;
const EFFECT_FILES = {
  click: '01-click.wav',
  water: '02-water.wav',
  air: '03-air.wav',
  soil: '04-soil.wav',
  sun: '05-sun.wav',
  growth: '06-growth.wav',
};

function savedBoolean(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw) === true;
  } catch {
    return fallback;
  }
}

export default function useSoundscape() {
  // Music is opt-in so the app never surprises someone with autoplay.
  const [musicEnabled, setMusicEnabled] = useState(() => savedBoolean(MUSIC_KEY, false));
  const [effectsEnabled, setEffectsEnabled] = useState(() => savedBoolean(EFFECTS_KEY, true));
  const musicRef = useRef(null);
  const effectsRef = useRef({});
  const activeEffectsRef = useRef(new Map());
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
    const effects = Object.fromEntries(Object.entries(EFFECT_FILES).map(([kind, file]) => {
      const audio = new Audio(`${AUDIO_BASE}effects/${file}`);
      audio.preload = 'auto';
      return [kind, audio];
    }));
    effectsRef.current = effects;
    const active = activeEffectsRef.current;
    return () => {
      effectsRef.current = {};
      for (const release of active.values()) release();
      for (const audio of Object.values(effects)) {
        audio.removeAttribute('src');
        audio.load();
      }
    };
  }, []);

  useEffect(() => {
    if (!effectsEnabled) {
      for (const release of activeEffectsRef.current.values()) release();
    }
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
      const template = effectsRef.current[kind] || effectsRef.current.click;
      if (!template) return;
      // Each trigger gets a voice so a click never cuts off a reward or its tail.
      const audio = template.cloneNode();
      const active = activeEffectsRef.current;
      const release = () => {
        if (!active.delete(audio)) return;
        audio.removeEventListener('ended', release);
        audio.removeEventListener('error', release);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      };
      active.set(audio, release);
      audio.addEventListener('ended', release);
      audio.addEventListener('error', release);
      // The WAVs already contain their intended gain and short fade-outs.
      void audio.play().catch(release);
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

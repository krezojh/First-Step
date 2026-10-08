export function createMeditationTimer(now = () => performance.now()) {
  let phase = 'idle';
  let remainingMs = 60000;
  let deadline = null;
  const snapshot = () => {
    if (phase === 'running') {
      remainingMs = Math.max(0, deadline - now());
      if (remainingMs === 0) phase = 'complete';
    }
    return { phase, remainingMs };
  };
  return {
    snapshot,
    finish() {
      remainingMs = 0;
      deadline = null;
      phase = 'complete';
      return snapshot();
    },
    start() {
      if (phase === 'idle' || phase === 'paused') {
        deadline = now() + remainingMs;
        phase = 'running';
      }
      return snapshot();
    },
    pause() {
      snapshot();
      if (phase === 'running') phase = 'paused';
      return snapshot();
    },
  };
}

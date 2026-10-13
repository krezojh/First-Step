export const SOIL_MAX_VOLUME = 8800;

export function nextMissionPercent(current, share, willCheck, completesSet = false) {
  if (willCheck && completesSet) return 100;
  return Math.min(100, Math.max(0, current + (willCheck ? share : -share)));
}

export function readSoilPercent(columns) {
  let volume = 0;
  for (const height of columns) volume += height;
  return Math.min(100, Math.max(0, (volume / SOIL_MAX_VOLUME) * 100));
}

// Mission rewards must not depend on requestAnimationFrame. Mobile browsers can
// throttle canvas animation, so update the terrain model synchronously and let
// the next available frame only handle drawing it.
export function setSoilPercent(columns, percent) {
  const target = Math.min(100, Math.max(0, percent));
  const height = (SOIL_MAX_VOLUME * target) / 100 / columns.length;
  columns.fill(height);
  return target;
}

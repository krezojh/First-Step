export const COLOR_FLOWERS = Object.freeze({
  red: { id: 'anemone', name: '아네모네', label: '빨강', rangeLabel: '빨강·주황·분홍' },
  green: { id: 'daisy', name: '데이지', label: '초록', rangeLabel: '초록·노랑·연두' },
  blue: { id: 'crocus', name: '크로커스', label: '파랑', rangeLabel: '파랑·하늘·보라' },
});

export const COLOR_RULES = Object.freeze({
  centerFraction: 0.6, // Central 60% of each dimension (36% of the full image area).
  minSaturation: 0.3,
  minValue: 0.18,
  minVisiblePixels: 64,
  minChromaticFraction: 0.2,
  minDominance: 0.6,
  minMargin: 0.25,
});

export function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta) {
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  return { h: (h + 360) % 360, s: max === 0 ? 0 : delta / max, v: max / 255 };
}

// Cover the full hue circle with three broad families. Boundary ties go to
// green (yellow, 60°), blue (cyan, 180°), and red (magenta, 300°).
export function hueColor(h) {
  if (h < 60 || h >= 300) return 'red';
  if (h < 180) return 'green';
  return 'blue';
}

export function centerRect(width, height) {
  const w = Math.max(1, Math.floor(width * COLOR_RULES.centerFraction));
  const h = Math.max(1, Math.floor(height * COLOR_RULES.centerFraction));
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
}

// Input is RGBA. Pass region='full' only when Canvas already cropped the center.
export function classifyFlowerColor({ data, width, height }, region = 'center') {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data?.length !== width * height * 4) {
    throw new Error('Invalid RGBA image');
  }
  const roi = region === 'full' ? { x: 0, y: 0, width, height } : centerRect(width, height);
  const counts = { red: 0, green: 0, blue: 0 };
  let visible = 0;
  let chromatic = 0;
  for (let y = roi.y; y < roi.y + roi.height; y++) {
    for (let x = roi.x; x < roi.x + roi.width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 250) continue;
      visible++;
      const { h, s, v } = rgbToHsv(data[i], data[i + 1], data[i + 2]);
      if (s < COLOR_RULES.minSaturation || v < COLOR_RULES.minValue) continue;
      chromatic++;
      counts[hueColor(h)]++;
    }
  }
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [winner, amount] = ranked[0];
  const coverage = visible / (roi.width * roi.height);
  const chromaticFraction = visible ? chromatic / visible : 0;
  const dominance = chromatic ? amount / chromatic : 0;
  const margin = chromatic ? (amount - ranked[1][1]) / chromatic : 0;
  let reason = null;
  if (visible < COLOR_RULES.minVisiblePixels || coverage < 0.5 || chromaticFraction < COLOR_RULES.minChromaticFraction) reason = 'too-little-color';
  else if (dominance < COLOR_RULES.minDominance || margin < COLOR_RULES.minMargin) reason = 'mixed-colors';
  return {
    verdict: reason ? 'retry' : 'accepted', reason,
    color: reason ? null : winner,
    flowerId: reason ? null : COLOR_FLOWERS[winner].id,
    // A conservative quality score, not a calibrated statistical probability.
    confidence: Math.min(dominance, margin, chromaticFraction, coverage),
    dominance, margin, chromaticFraction, counts,
  };
}

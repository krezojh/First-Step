import test from 'node:test';
import assert from 'node:assert/strict';
import { centerRect, classifyFlowerColor, hueColor, rgbToHsv } from '../shared/flowerColor.js';

function image(pixel, width = 100, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
  return { data, width, height };
}
const red = [220, 30, 40, 255], green = [40, 180, 65, 255], blue = [40, 65, 210, 255];

test('HSV primary colors map to the existing flower asset IDs; both ends of red wrap work', () => {
  for (const [rgb, color, flowerId] of [[red, 'red', 'anemone'], [green, 'green', 'daisy'], [blue, 'blue', 'crocus'], [[220, 40, 30, 255], 'red', 'anemone']]) {
    const result = classifyFlowerColor(image(() => rgb));
    assert.equal(result.verdict, 'accepted');
    assert.equal(result.color, color);
    assert.equal(result.flowerId, flowerId);
    assert.equal(result.confidence, 1);
  }
  assert.deepEqual(rgbToHsv(255, 0, 0), { h: 0, s: 1, v: 1 });
  assert.equal(hueColor(359), 'red');
  assert.equal(hueColor(1), 'red');
});

test('central 60% of each dimension contributes, including non-square photos', () => {
  assert.deepEqual(centerRect(100, 100), { x: 20, y: 20, width: 60, height: 60 });
  for (const [w, h] of [[100, 100], [180, 80], [81, 181]]) {
    const roi = centerRect(w, h);
    const result = classifyFlowerColor(image((x, y) => x >= roi.x && x < roi.x + roi.width && y >= roi.y && y < roi.y + roi.height ? blue : red, w, h));
    assert.equal(result.color, 'blue');
    assert.equal(result.dominance, 1);
  }
});

test('colors in the newly included central band influence the result', () => {
  // The previous 40% crop was 70% red; the larger crop is about 69% blue.
  const result = classifyFlowerColor(image((x, y) => x >= 36 && x < 64 && y >= 30 && y < 70 ? red : blue));
  assert.equal(result.color, 'blue');
  assert.equal(result.flowerId, 'crocus');
});

test('gray, white, black, low saturation, darkness, transparent, and tiny samples ask for a retry', () => {
  for (const rgb of [[255, 255, 255, 255], [120, 120, 120, 255], [0, 0, 0, 255], [160, 140, 140, 255], [30, 0, 0, 255], [255, 0, 0, 0]]) {
    const result = classifyFlowerColor(image(() => rgb));
    assert.equal(result.reason, 'too-little-color');
    assert.equal(result.flowerId, null);
  }
  assert.equal(classifyFlowerColor(image(() => red, 10, 10)).verdict, 'retry');
  assert.equal(classifyFlowerColor(image(x => x < 30 ? red : [230, 230, 230, 255])).reason, 'too-little-color');
  assert.equal(classifyFlowerColor(image(x => x < 50 ? red : [230, 230, 230, 255])).color, 'red');
});

test('extended hues use the existing three flower families without gaps', () => {
  for (const [rgb, color, flowerId] of [
    [[255, 255, 0, 255], 'green', 'daisy'], [[128, 255, 0, 255], 'green', 'daisy'],
    [[255, 140, 0, 255], 'red', 'anemone'], [[255, 105, 180, 255], 'red', 'anemone'],
    [[220, 0, 220, 255], 'red', 'anemone'], [[128, 0, 255, 255], 'blue', 'crocus'],
    [[0, 255, 255, 255], 'blue', 'crocus'],
  ]) {
    const result = classifyFlowerColor(image(() => rgb));
    assert.equal(result.verdict, 'accepted');
    assert.equal(result.color, color);
    assert.equal(result.flowerId, flowerId);
  }
  for (let hue = 0; hue < 360; hue += 0.5) assert.ok(['red', 'green', 'blue'].includes(hueColor(hue)));
  for (const [hue, color] of [[59.999, 'red'], [60, 'green'], [179.999, 'green'],
    [180, 'blue'], [299.999, 'blue'], [300, 'red'], [360, 'red']]) assert.equal(hueColor(hue), color);
});

test('distribution rejects equal RGB mixtures and a close runner-up; accepts a strong majority', () => {
  assert.equal(classifyFlowerColor(image(x => x < 50 ? red : green)).reason, 'mixed-colors');
  // In the ROI, 60% red / 40% green: dominance alone passes, confidence margin does not.
  assert.equal(classifyFlowerColor(image(x => x < 56 ? red : green)).reason, 'mixed-colors');
  assert.equal(classifyFlowerColor(image(x => x < 62 ? red : green)).color, 'red');
  assert.equal(classifyFlowerColor(image(x => x < 45 ? red : [255, 255, 0, 255])).reason, 'mixed-colors');
  assert.equal(classifyFlowerColor(image(x => x < 50 ? red : [255, 255, 0, 255])).reason, 'mixed-colors');
  // Different hues inside the same family should reinforce that family's result.
  assert.equal(classifyFlowerColor(image(x => x < 50 ? red : [255, 140, 0, 255])).color, 'red');
});

test('malformed image buffers are rejected', () => {
  assert.throws(() => classifyFlowerColor({ data: [], width: 0, height: 0 }));
  assert.throws(() => classifyFlowerColor({ data: [0], width: 20, height: 20 }));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP_TUNE, midiToHz } from '../shared/stepTune.js';

test('걸음 노래는 100걸음에 한 곡이고, 5음계 안에서 낮은 도로 끝난다', () => {
  assert.equal(STEP_TUNE.length, 100);
  // 도 레 미 솔 라만 쓴다
  assert.ok(STEP_TUNE.every((note) => [0, 2, 4, 7, 9].includes(note % 12)));
  assert.equal(STEP_TUNE.at(-1), 60);
  assert.equal(Math.round(midiToHz(69)), 440);
});

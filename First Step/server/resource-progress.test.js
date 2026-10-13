import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMissionPercent, readSoilPercent, setSoilPercent } from '../shared/resourceProgress.js';

test('all mission rewards update independently of animation frames', () => {
  const share = 100 / 3;
  let progress = 0;
  progress = nextMissionPercent(progress, share, true, false);
  assert.ok(Math.abs(progress - share) < 0.001);
  progress = nextMissionPercent(progress, share, true, false);
  assert.ok(Math.abs(progress - share * 2) < 0.001);
  progress = nextMissionPercent(progress, share, true, true);
  assert.equal(progress, 100);
  assert.ok(Math.abs(nextMissionPercent(progress, share, false) - share * 2) < 0.001);
});

test('soil terrain receives the same immediate mission progress', () => {
  const columns = new Float32Array(104);
  const first = nextMissionPercent(readSoilPercent(columns), 100 / 3, true);
  setSoilPercent(columns, first);
  assert.ok(Math.abs(readSoilPercent(columns) - 100 / 3) < 0.001);
  setSoilPercent(columns, 100);
  assert.ok(Math.abs(readSoilPercent(columns) - 100) < 0.001);
  assert.equal(setSoilPercent(columns, -10), 0);
  assert.equal(setSoilPercent(columns, 120), 100);
});

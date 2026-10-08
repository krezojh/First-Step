import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeditationTimer } from '../shared/meditationTimer.js';

test('requires 60 running seconds; paused time and repeated starts do not advance it', () => {
  let time = 0;
  const timer = createMeditationTimer(() => time);
  time = 100000;
  assert.equal(timer.snapshot().remainingMs, 60000);
  timer.start();
  time += 20000;
  assert.equal(timer.pause().remainingMs, 40000);
  time += 300000;
  assert.equal(timer.snapshot().remainingMs, 40000);
  timer.start();
  time += 10000;
  assert.equal(timer.start().remainingMs, 30000);
  time += 29999;
  assert.equal(timer.snapshot().phase, 'running');
  time += 1;
  assert.deepEqual(timer.snapshot(), { phase: 'complete', remainingMs: 0 });
  assert.equal(timer.start().phase, 'complete');
});

test('delayed/background ticks finish on elapsed time without negative countdown or extra time', () => {
  let time = 0;
  const timer = createMeditationTimer(() => time);
  timer.start();
  time = 90000;
  assert.deepEqual(timer.pause(), { phase: 'complete', remainingMs: 0 });
});


test('developer finish completes idle, running and paused timers without restarting', () => {
  for (const phase of ['idle', 'running', 'paused']) {
    const timer = createMeditationTimer(() => 0);
    if (phase !== 'idle') timer.start();
    if (phase === 'paused') timer.pause();
    assert.deepEqual(timer.finish(), { phase: 'complete', remainingMs: 0 });
    assert.deepEqual(timer.start(), { phase: 'complete', remainingMs: 0 });
    assert.deepEqual(timer.pause(), { phase: 'complete', remainingMs: 0 });
  }
});

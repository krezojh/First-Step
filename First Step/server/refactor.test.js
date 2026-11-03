import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptTerms, createOnboardingState, normalizeOnboardingState, setTerms } from '../shared/onboardingState.js';
import { CONSENT_VERSION, consentPayloads, hasCurrentConsents } from '../shared/consents.js';
import { createGardenSync, emptyGarden, gardenStorageKey } from '../shared/gardenState.js';
import { gardenReducer, drainResource } from '../shared/gardenReducer.js';
import { createPhotoLimiter } from './photoAuth.js';
import { readContent, writeContent } from '../shared/localMissionContent.js';

const memory = () => { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }; };
const record = { id: 'completion-1', missionId: 'drink', kind: 'water', title: '물 마시기', method: 'photo', completedAt: '2026-11-03T00:00:00Z', photo: 'private-photo' };

test('old acceptance cannot silently become acceptance of a new document version', () => {
  const accepted = acceptTerms(setTerms(createOnboardingState(), { service: true, privacy: true, ai: true }));
  assert.ok(hasCurrentConsents(accepted));
  assert.ok(consentPayloads('alice', accepted).every(row => row.document_version === CONSENT_VERSION));
  for (const consentVersions of [{}, { ...accepted.consentVersions, privacy: 'old' }]) {
    const stale = { ...accepted, consentVersions };
    assert.equal(normalizeOnboardingState(stale).step, 'terms');
    assert.throws(() => consentPayloads('alice', stale));
  }
});

test('reward and record survive offline reload together; no photo enters the durable garden queue', async () => {
  const storage = memory(); let offline = false; let remote; const batches = [];
  const repository = { load: async () => remote || null, save: async (userId, pending) => {
    if (offline) throw Error('offline');
    batches.push(structuredClone(pending));
    remote = { user_id: userId, revision: pending.revision + 1, mutation_id: pending.id, state: pending.state }; return remote;
  } };
  const first = createGardenSync({ userId: 'alice', storage, repository }); await first.start(); offline = true;
  const state = gardenReducer(emptyGarden(), { type: 'completeMission', kind: 'water', missionId: 'drink' });
  first.complete(state, record); await first.flush(); first.close();
  const durable = storage.getItem(gardenStorageKey('alice'));
  assert.ok(!durable.includes('private-photo')); assert.ok(durable.includes('completion-1'));
  const second = createGardenSync({ userId: 'alice', storage, repository }); await second.start();
  assert.equal(second.inspect().state.resources.water, 100); assert.equal(second.inspect().completions[0].id, record.id);
  offline = false; await second.flush();
  assert.equal(batches.at(-1).state.resources.water, 100); assert.equal(batches.at(-1).completions[0].id, record.id);
  assert.deepEqual(second.inspect().completions, []);
});

test('a completion cannot award resources when its durable save fails', async () => {
  const storage = memory(); let block = false; const write = storage.setItem;
  storage.setItem = (key, value) => { if (block) throw Error('quota'); write(key, value); };
  const sync = createGardenSync({ userId: 'alice', storage, repository: { load: async () => null, save: async (_id, p) => ({ revision: 1, mutation_id: p.id, state: p.state }) } });
  await sync.start(); block = true;
  const next = gardenReducer(emptyGarden(), { type: 'completeMission', kind: 'water', missionId: 'drink' });
  assert.throws(() => sync.complete(next, record), /저장하지 못/);
  assert.equal(sync.inspect().state.resources.water, 0);
  assert.ok(!storage.getItem(gardenStorageKey('alice')).includes(record.id));
});

test('supply speed is equal at 60 and 120 Hz; duplicate missions do not award twice', () => {
  const consume = hz => Array.from({ length: hz }).reduce(amount => drainResource(amount, 1000 / hz), 100);
  assert.ok(Math.abs(consume(60) - consume(120)) < 0.0001);
  const state = gardenReducer(emptyGarden(), { type: 'completeMission', kind: 'water', missionId: 'drink' });
  assert.equal(gardenReducer(state, { type: 'completeMission', kind: 'water', missionId: 'drink' }), state);
});

test('notes and started missions remain separate across accounts and never adopt unowned legacy content', () => {
  const storage = memory(); storage.setItem('first-step:notes', JSON.stringify(['legacy-private']));
  writeContent(storage, 'alice', 'notes', ['alice-note']);
  assert.deepEqual(readContent(storage, 'bob', 'notes', []), []);
  assert.deepEqual(readContent(storage, 'alice', 'notes', []), ['alice-note']);
  assert.throws(() => writeContent(storage, null, 'notes', []));
});

test('photo limits are per account, cap concurrency and retain daily limits across minute resets', () => {
  let time = 0; const limiter = createPhotoLimiter({ now: () => time, perMinute: 1, perDay: 2, maxConcurrent: 2 });
  assert.equal(limiter.enter('alice'), true); assert.equal(limiter.enter('alice'), false);
  assert.equal(limiter.enter('bob'), true); assert.equal(limiter.enter('carol'), false);
  limiter.leave('alice'); assert.equal(limiter.enter('carol'), true);
  assert.equal(limiter.consume('alice'), true); assert.equal(limiter.consume('alice'), false);
  assert.equal(limiter.consume('bob'), true); time += 60000;
  assert.equal(limiter.consume('alice'), true); time += 60000; assert.equal(limiter.consume('alice'), false);
  time += 86400000; assert.equal(limiter.consume('alice'), true);
});

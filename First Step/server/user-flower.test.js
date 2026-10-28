import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheUserFlower, createFlowerRepository, flowerStorageKey, normalizeUserFlower, prepareLegacyFlowerMigration, readLegacyFlower, readUserFlower } from '../shared/userFlower.js';

const seed = { user_id: 'alice', flower_id: 'anemone', initial_flower_id: 'anemone', initial_stage: 0, acquired_color: 'red', acquisition_method: 'photo', acquired_at: '2026-10-28T05:00:00Z' };
const storage = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }; };

test('seed cache round-trips for its owner only, validates metadata, and tolerates blocked storage', () => {
  const local = storage();
  cacheUserFlower(local, 'alice', seed);
  assert.deepEqual(readUserFlower(local, 'alice'), seed);
  assert.equal(readUserFlower(local, 'bob'), null);
  local.setItem(flowerStorageKey('bob'), JSON.stringify(seed));
  assert.equal(readUserFlower(local, 'bob'), null);
  assert.equal(normalizeUserFlower({ ...seed, initial_stage: 2 }, 'alice'), null);
  assert.equal(normalizeUserFlower({ ...seed, acquired_color: 'blue' }, 'alice'), null);
  assert.equal(normalizeUserFlower({ ...seed, acquired_at: 'bad' }, 'alice'), null);
  assert.equal(normalizeUserFlower(null, undefined), null);
  assert.deepEqual(cacheUserFlower({ setItem() { throw Error('QuotaExceeded'); } }, 'alice', seed), seed);
  assert.equal(readUserFlower({ getItem() { throw Error('blocked'); } }, 'alice'), null);
});

test('legacy choice is bound before auth changes, never assigned to a new account, and leaves originals untouched', () => {
  const local = storage();
  local.setItem('first-step:onboarding:v1', JSON.stringify({ account: { userId: 'alice' } }));
  local.setItem('first-step:flower', JSON.stringify('daisy'));
  local.setItem('first-step:started-at', JSON.stringify(seed.acquired_at));
  local.setItem('first-step:growth', JSON.stringify({ stage: 2, startedAt: 1000 }));
  prepareLegacyFlowerMigration(local);
  local.setItem('first-step:onboarding:v1', JSON.stringify({ account: { userId: 'bob' } }));
  prepareLegacyFlowerMigration(local);
  assert.equal(readLegacyFlower(local, 'bob'), null);
  assert.equal(readLegacyFlower(local, 'alice').flowerId, 'daisy');
  assert.deepEqual(readLegacyFlower(local, 'alice').growth, { stage: 2, startedAt: 1000 });
  assert.equal(local.getItem('first-step:flower'), '"daisy"');
  const unowned = storage();
  unowned.setItem('first-step:flower', '"crocus"');
  prepareLegacyFlowerMigration(unowned);
  unowned.setItem('first-step:onboarding:v1', JSON.stringify({ account: { userId: 'bob' } }));
  prepareLegacyFlowerMigration(unowned);
  assert.equal(readLegacyFlower(unowned, 'bob'), null);
});

test('claim sends only color and optional legacy metadata, rejects invalid colors, returns server winner, and propagates errors', async () => {
  const calls = [];
  const repo = createFlowerRepository({ rpc: async (name, args) => { calls.push({ name, args }); return { data: [seed] }; } });
  assert.deepEqual(await repo.claim('alice', 'red'), seed);
  // A concurrent earlier claim wins; never replace it with this request's color.
  assert.deepEqual(await repo.claim('alice', 'blue'), seed);
  assert.deepEqual(calls[0], { name: 'claim_first_flower', args: { p_color: 'red', p_legacy_flower_id: null, p_legacy_acquired_at: null } });
  await assert.rejects(repo.claim('alice', 'yellow'));
  await assert.rejects(repo.claim('alice', 'toString'));
  await assert.rejects(repo.claim('alice', 'red', 'daisy'));
  assert.equal(calls.length, 2);
  await assert.rejects(repo.claim('bob', 'red'));
  await assert.rejects(createFlowerRepository({ rpc: async () => ({ error: Error('network') }) }).claim('alice', 'red'), /network/);
  await assert.rejects(createFlowerRepository({ rpc: async () => ({ data: [] }) }).claim('alice', 'red'));
});

test('load is scoped to the user and changing species preserves initial seed data', async () => {
  const calls = [];
  const client = { from(table) {
    assert.equal(table, 'user_flowers');
    return {
      select() { return this; }, eq(key, value) { calls.push([key, value]); return this; },
      maybeSingle: async () => ({ data: seed }),
      update(value) { calls.push(value); return this; },
      single: async () => ({ data: { ...seed, flower_id: 'daisy' } }),
    };
  } };
  const repo = createFlowerRepository(client);
  assert.deepEqual(await repo.load('alice'), seed);
  const changed = await repo.change('alice', 'daisy');
  assert.equal(changed.initial_flower_id, 'anemone');
  assert.equal(changed.acquired_at, seed.acquired_at);
  assert.deepEqual(calls, [['user_id', 'alice'], { flower_id: 'daisy' }, ['user_id', 'alice']]);
  await assert.rejects(repo.change('alice', 'unknown'));
});

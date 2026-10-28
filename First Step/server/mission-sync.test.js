import test from 'node:test';
import assert from 'node:assert/strict';
import { createMissionRecord } from '../shared/missionHistory.js';
import { createMissionRepository, MISSION_METHODS, missionPayload, reconcileMissionRecords } from '../shared/missionSync.js';

const record = method => createMissionRecord({ missionId: 'sample', title: 'Test', kind: 'sun', method, photo: 'device-only' });

test('all verification methods preserve their meaning while payload excludes private content', async () => {
  const calls = [];
  const repo = createMissionRepository({ from: table => ({ upsert: async payload => { calls.push({ table, payload }); return {}; } }) });
  for (const method of MISSION_METHODS) {
    const row = { ...record(method), note: 'private', audio: 'private', before: 'private' };
    await repo.save('alice', row);
    assert.equal(calls.at(-1).payload.method, method);
    assert.deepEqual(Object.keys(calls.at(-1).payload), ['id', 'user_id', 'mission_id', 'kind', 'title', 'method', 'completed_at']);
  }
  assert.throws(() => missionPayload('alice', record('unknown')));
  await assert.rejects(createMissionRepository({ from: () => ({ upsert: async () => ({ error: Error('constraint') }) }) }).save('alice', record('note')), /constraint/);
});

test('reload retries locally saved records missing on server and preserves photos without duplicates', async () => {
  const local = [record('bracket'), record('note'), record('steps')];
  const remote = [{ ...local[0], photo: null }];
  const uploaded = [];
  const first = await reconcileMissionRecords({ userId: 'alice', local, remote, save: async (user, row) => {
    assert.equal(user, 'alice');
    if (row.method === 'steps') throw Error('offline');
    uploaded.push(row);
  } });
  assert.deepEqual(first.pending, [local[2]]);
  assert.equal(first.records.length, 3);
  assert.ok(first.records.every(row => row.photo === 'device-only'));
  const second = await reconcileMissionRecords({ userId: 'alice', local, remote: [...remote, ...uploaded], save: async (_, row) => uploaded.push(row) });
  assert.deepEqual(second.pending, []);
  assert.deepEqual(uploaded.map(row => row.method), ['note', 'steps']);
});

test('server reads are owner-scoped and paginate beyond the default row limit', async () => {
  const calls = [];
  const repo = createMissionRepository({ from(table) {
    assert.equal(table, 'mission_completions');
    return { select() { return this; }, eq(key, value) { calls.push([key, value]); return this; }, order() { return this; },
      async range(from, to) {
        calls.push([from, to]);
        const length = from === 0 ? 500 : 1;
        return { data: Array.from({ length }, (_, i) => ({ id: `${from + i}`, mission_id: 'm', kind: 'sun', title: 'T', method: 'note', completed_at: '2026-10-28T00:00:00Z' })) };
      },
    };
  } });
  const records = await repo.load('alice');
  assert.equal(records.length, 501);
  assert.deepEqual(calls, [['user_id', 'alice'], [0, 499], ['user_id', 'alice'], [500, 999]]);
  assert.equal(records[500].photo, null);
});

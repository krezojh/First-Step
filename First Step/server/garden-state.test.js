import test from 'node:test';
import assert from 'node:assert/strict';
import { createGardenRepository, createGardenSync, emptyGarden, frameAt, growthEndsAt, gardenStorageKey, legacyGarden, validGarden } from '../shared/gardenState.js';
import { supplyProgress } from '../shared/gardenRules.js';

const storage = () => {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
};
const server = () => {
  const rows = new Map();
  const calls = [];
  return { rows, calls,
    async load(id) { return structuredClone(rows.get(id) ?? null); },
    async save(id, pending) {
      calls.push(structuredClone({ id, pending }));
      const old = rows.get(id);
      if (old?.mutation_id === pending.id) return structuredClone(old);
      if ((old?.revision ?? 0) !== pending.revision) throw Object.assign(Error('conflict'), { code: 'GARDEN_CONFLICT' });
      const row = { user_id: id, state: structuredClone(pending.state), revision: pending.revision + 1, mutation_id: pending.id };
      rows.set(id, row);
      return structuredClone(row);
    },
  };
};
const progressed = () => ({ ...emptyGarden(), stage: 3, growthStartedAt: 1793100000000,
  given: { water: 2, sun: 0, air: 1, soil: 1 }, supplying: { water: true, sun: false, air: false, soil: false },
  resources: { water: 37.125, sun: 0, air: 100, soil: 25 },
  doneMissions: { water: [], sun: [], air: ['breathe', 'song'], soil: ['bed'] } });

test('full garden survives refresh, a different device, and species changes without replaying spent missions', async () => {
  const repository = server();
  const aliceStorage = storage();
  const first = createGardenSync({ userId: 'alice', repository, storage: aliceStorage });
  await first.start();
  first.update(progressed());
  await first.flush();
  first.close();
  for (const device of [aliceStorage, storage()]) {
    const next = createGardenSync({ userId: 'alice', repository, storage: device });
    await next.start();
    assert.deepEqual(next.inspect().state, progressed());
    // No timer deletion after animation completion, no history-based refill.
    assert.equal(next.inspect().state.resources.sun, 0);
    next.close();
  }
  const bob = createGardenSync({ userId: 'bob', repository, storage: aliceStorage });
  await bob.start();
  assert.deepEqual(bob.inspect().state, emptyGarden());
  assert.deepEqual(JSON.parse(aliceStorage.getItem(gardenStorageKey('alice'))).state, progressed());
});

test('validation rejects corrupt, foreign, nonfinite and private state; only an owned legacy timer is adopted', async () => {
  assert.ok(validGarden(progressed()));
  for (const invalid of [null, { ...emptyGarden(), stage: 6 }, { ...progressed(), growthStartedAt: null },
    { ...emptyGarden(), photo: 'private' }, { ...emptyGarden(), resources: { ...emptyGarden().resources, sun: NaN } },
    { ...emptyGarden(), given: { ...emptyGarden().given, soil: -1 } }, { ...emptyGarden(), advanceAt: 'bad' }]) {
    assert.equal(validGarden(invalid), false);
  }
  const local = storage();
  local.setItem('first-step:growth', JSON.stringify({ stage: 5, startedAt: 1000 }));
  assert.deepEqual(legacyGarden(local, 'alice'), emptyGarden());
  local.setItem('first-step:growth:alice', JSON.stringify({ stage: 2, startedAt: 1000 }));
  assert.equal(legacyGarden(local, 'alice').stage, 2);
  local.setItem(gardenStorageKey('bob'), JSON.stringify({ userId: 'alice', state: progressed(), revision: 1 }));
  const sync = createGardenSync({ userId: 'bob', storage: local,
    repository: { load: async () => { throw Error('offline'); } } });
  await sync.start();
  assert.equal(sync.inspect(), null);
});

test('offline edits and an uncertain commit survive reload; retries use the same mutation exactly once', async () => {
  const repository = server();
  const local = storage();
  let fail = false;
  const unreliable = { load: repository.load, async save(id, pending) {
    const result = await repository.save(id, pending);
    if (fail) throw Error('response lost');
    return result;
  } };
  const first = createGardenSync({ userId: 'alice', repository: unreliable, storage: local });
  await first.start();
  fail = true;
  first.update(progressed());
  await first.flush();
  const pendingId = first.inspect().pending.id;
  const later = progressed(); later.resources.water = 12;
  first.update(later);
  first.close();
  fail = false;
  const next = createGardenSync({ userId: 'alice', repository: unreliable, storage: local });
  await next.start();
  assert.equal(next.inspect().pending, null);
  assert.equal(repository.rows.get('alice').revision, 3);
  assert.equal(repository.rows.get('alice').state.resources.water, 12);
  assert.equal(repository.calls.filter(call => call.pending.id === pendingId).length, 1);
});

test('a save in flight queues newer consumption; concurrent flushes cannot reorder snapshots', async () => {
  const repository = server();
  let release;
  let delayed = false;
  const sync = createGardenSync({ userId: 'alice', storage: storage(), repository: {
    load: repository.load, async save(id, pending) {
      if (delayed) { delayed = false; await new Promise(resolve => { release = resolve; }); }
      return repository.save(id, pending);
    },
  } });
  await sync.start();
  delayed = true;
  sync.update(progressed());
  const flight = sync.flush();
  const latest = progressed(); latest.resources.water = 1;
  sync.update(latest);
  const second = sync.flush();
  release();
  await Promise.all([flight, second]);
  assert.equal(repository.rows.get('alice').state.resources.water, 1);
  assert.deepEqual(repository.calls.map(call => call.pending.revision), [0, 1, 2]);
});

test('stale device cannot overwrite server winner; explicit recovery keeps its unsent copy', async () => {
  const repository = server();
  const one = createGardenSync({ userId: 'alice', repository, storage: storage() });
  const local = storage();
  let status;
  const two = createGardenSync({ userId: 'alice', repository, storage: local, onChange: value => { status = value; } });
  await one.start(); await two.start();
  one.update(progressed()); await one.flush();
  const stale = emptyGarden(); stale.resources.sun = 100;
  two.update(stale); await two.flush();
  assert.equal(status.conflict, true);
  assert.deepEqual(repository.rows.get('alice').state, progressed());
  two.update(emptyGarden());
  assert.deepEqual(two.inspect().state, stale);
  await two.refresh({ acceptRemote: true });
  assert.equal(status.conflict, false);
  assert.deepEqual(two.inspect().state, progressed());
  assert.deepEqual(JSON.parse(local.getItem(`${gardenStorageKey('alice')}:conflict`)).state, stale);
});

test('failed first load never initializes a seed; focus with unchanged server does not remount or lose active UI', async () => {
  let saves = 0; let status;
  const missing = createGardenSync({ userId: 'alice', storage: storage(), onChange: value => { status = value; },
    repository: { load: async () => { throw Error('offline'); }, save: async () => { saves++; } } });
  await missing.start();
  assert.equal(status.ready, false); assert.equal(saves, 0);
  const repository = server(); const events = [];
  const sync = createGardenSync({ userId: 'alice', repository, storage: storage(), onChange: value => events.push(value) });
  await sync.start();
  await sync.refresh();
  assert.equal(events.at(-1).restore, false);
});

test('input while a remote read is in flight is preserved and checked by CAS', async () => {
  const repository = server(); let release; let delayed = false;
  const sync = createGardenSync({ userId: 'alice', storage: storage(), repository: {
    save: repository.save, async load(id) {
      const row = await repository.load(id);
      if (delayed) await new Promise(resolve => { release = resolve; });
      return row;
    },
  } });
  await sync.start(); delayed = true;
  const refresh = sync.refresh();
  await new Promise(resolve => setImmediate(resolve));
  sync.update(progressed()); release(); await refresh;
  assert.deepEqual(repository.rows.get('alice').state, progressed());
});

test('frames step with supply inside a stage and the milestone waits for GROWTH_HOURS', () => {
  // STAGE_FRAME [0, 2, 5, 8, 11, 13] · GROWTH_HOURS [0, 3, 6, 6, 4]
  const start = 1793100000000;
  const hours = n => start + n * 3600000;
  // 씨앗: 몫의 절반을 주면 1번 그림, 다 줘도 대표 그림(2번)은 아껴 둔다
  assert.equal(frameAt(0, null, start), 0);
  assert.equal(frameAt(0, null, start, 0.5), 1);
  assert.equal(frameAt(0, null, start, 1), 1);
  // 첫 싹은 기다리지 않는다. 새싹 안에서는 2 → 3 → 4
  assert.equal(frameAt(1, start, start), 2);
  assert.equal(frameAt(1, start, start, 0.4), 3);
  assert.equal(frameAt(1, start, start, 1), 4);
  // 줄기로 넘어간 뒤 세 시간은 줄기 바로 앞 장(4번)에 머물다가 대표 그림이 나타난다
  assert.equal(frameAt(2, start, start), 4);
  assert.equal(frameAt(2, start, hours(2.9)), 4);
  assert.equal(frameAt(2, start, hours(3)), 5);
  // 기다리는 동안에는 준 것이 있어도 앞서가지 않는다
  assert.equal(frameAt(3, start, hours(2), 0.9), 7);
  assert.equal(frameAt(3, start, hours(6)), 8);
  assert.equal(frameAt(3, start, hours(6), 0.5), 9);
  // 만개는 마지막 장에서 멈춘다
  assert.equal(frameAt(5, start, hours(2)), 12);
  assert.equal(frameAt(5, start, hours(30), 1), 13);
  // 기기 시계가 거꾸로 가도 기다리는 장 아래로는 내려가지 않는다
  assert.equal(frameAt(3, start, start - 3600000), 7);
  assert.equal(growthEndsAt(1, start), null);
  assert.equal(growthEndsAt(3, start), hours(6));
  // 크로커스 반개: 주 요소(물) 3, 보조 2·2, 흙 1. 넘치게 준 물이 모자란 흙을 대신하지 않는다
  assert.equal(supplyProgress(4, { water: 3, air: 2, sun: 2, soil: 0 }, 'crocus'), 7 / 8);
  assert.equal(supplyProgress(4, { water: 9, air: 0, sun: 0, soil: 0 }, 'crocus'), 3 / 8);
});

test('concurrent startup is serialized and JSON key order does not create phantom writes', async () => {
  const repository = server(); let reads = 0;
  const sync = createGardenSync({ userId: 'alice', storage: storage(), repository: {
    save: repository.save, async load(id) { reads++; return repository.load(id); },
  } });
  await Promise.all([sync.start(), sync.start(), sync.start()]);
  assert.equal(reads, 1);
  const state = emptyGarden();
  const reordered = Object.fromEntries(Object.entries(state).reverse());
  sync.update(reordered); await sync.flush();
  assert.equal(repository.calls.length, 1);
});

test('late read responses never roll back a newer remote revision', async () => {
  const repository = server(); let release; let delay = false;
  const sync = createGardenSync({ userId: 'alice', storage: storage(), repository: {
    save: repository.save, async load(id) {
      const row = await repository.load(id);
      if (delay) { delay = false; await new Promise(resolve => { release = resolve; }); }
      return row;
    },
  } });
  await sync.start(); delay = true;
  const oldRead = sync.refresh();
  await new Promise(resolve => setImmediate(resolve));
  repository.rows.set('alice', { user_id: 'alice', revision: 2, mutation_id: 'newer', state: progressed() });
  await sync.refresh(); release(); await oldRead;
  assert.equal(sync.inspect().revision, 2);
  assert.deepEqual(sync.inspect().state, progressed());
});

test('closing during a save leaves its durable outbox intact for the next login', async () => {
  const repository = server(); const local = storage(); let release; let delay = false; const events = [];
  const sync = createGardenSync({ userId: 'alice', storage: local, onChange: value => events.push(value), repository: {
    load: repository.load, async save(id, pending) {
      if (delay) await new Promise(resolve => { release = resolve; });
      return repository.save(id, pending);
    },
  } });
  await sync.start(); delay = true;
  sync.update(progressed()); const saving = sync.flush();
  const before = local.getItem(gardenStorageKey('alice')); const count = events.length;
  sync.close(); release(); await saving;
  assert.equal(local.getItem(gardenStorageKey('alice')), before);
  assert.equal(events.length, count);
  const next = createGardenSync({ userId: 'alice', storage: local, repository });
  await next.start();
  assert.equal(next.inspect().pending, null);
  assert.deepEqual(next.inspect().state, progressed());
});

test('storage failure is reported while server persistence still succeeds', async () => {
  const repository = server(); let status;
  const sync = createGardenSync({ userId: 'alice', repository, onChange: value => { status = value; },
    storage: { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } } });
  await sync.start(); sync.update(progressed()); await sync.flush();
  assert.ok(status.error);
  assert.deepEqual(repository.rows.get('alice').state, progressed());
});

test('repository filters by owner and binds RPC to the expected login; server still derives the actual owner', async () => {
  const calls = [];
  const row = { user_id: 'alice', revision: 1, state: progressed() };
  const repo = createGardenRepository({ from(table) {
    calls.push(table);
    return { select() { return this; }, eq(key, id) { calls.push([key, id]); return this; }, maybeSingle: async () => ({ data: row }) };
  }, rpc: async (name, args) => { calls.push({ name, args }); return { data: [row] }; } });
  await repo.load('alice');
  await repo.save('alice', { id: 'retry-id', revision: 0, state: progressed() });
  assert.deepEqual(calls[1], ['user_id', 'alice']);
  assert.deepEqual(Object.keys(calls[2].args).sort(), ['p_completions', 'p_expected_revision', 'p_mutation_id', 'p_state', 'p_user_id']);
  assert.equal(calls[2].args.p_user_id, 'alice');
  await assert.rejects(repo.load('bob'), /Invalid account/);
  const denied = createGardenRepository({ rpc: async () => ({ error: { code: '40001' } }) });
  await assert.rejects(denied.save('alice', { id: 'x', revision: 1, state: emptyGarden() }), { code: 'GARDEN_CONFLICT' });
});

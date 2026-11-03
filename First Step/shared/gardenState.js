import { createMissionRecordId } from './missionHistory.js';
import { growthStorageKey } from './userFlower.js';

export const GARDEN_KINDS = ['water', 'sun', 'air', 'soil'];
// Representative images and elapsed-time schedules. Every image takes two hours at
// every stage, including the first sprout and the final bloom. Two hours is long
// enough that growth is discovered between visits rather than watched, and short
// enough that no stage locks supply into the following day. Sleep schedules are not
// assumed, so nothing is timed to a clock hour.
export const STAGE_FRAME = [0, 2, 5, 8, 11, 13];
export const GROWTH_HOURS = [4, 6, 6, 6, 4];
const mapKinds = fn => Object.fromEntries(GARDEN_KINDS.map(kind => [kind, fn(kind)]));
export const gardenStorageKey = userId => `first-step:garden:v1:${userId}`;
export const emptyGarden = () => ({
  version: 1, stage: 0, growthStartedAt: null, advanceAt: null,
  given: mapKinds(() => 0), supplying: mapKinds(() => false),
  resources: mapKinds(() => 0), doneMissions: mapKinds(() => []),
});
const timestamp = value => value === null || (Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000);
export function validGarden(value) {
  const keys = ['version', 'stage', 'growthStartedAt', 'advanceAt', 'given', 'supplying', 'resources', 'doneMissions'];
  return value?.version === 1 && Number.isInteger(value.stage) && value.stage >= 0 && value.stage <= 5
    && Object.keys(value).every(key => keys.includes(key))
    && ['given', 'supplying', 'resources', 'doneMissions'].every(field => value[field] && Object.keys(value[field]).every(key => GARDEN_KINDS.includes(key)))
    && timestamp(value.growthStartedAt) && timestamp(value.advanceAt)
    && (value.stage < 2 || value.growthStartedAt !== null)
    && GARDEN_KINDS.every(kind => Number.isInteger(value.given?.[kind]) && value.given[kind] >= 0 && value.given[kind] <= 1000
      && typeof value.supplying?.[kind] === 'boolean'
      && Number.isFinite(value.resources?.[kind]) && value.resources[kind] >= 0 && value.resources[kind] <= 100
      && Array.isArray(value.doneMissions?.[kind]) && value.doneMissions[kind].length <= 64
      && value.doneMissions[kind].every(id => typeof id === 'string' && id.length > 0 && id.length <= 64));
}
export function frameAt(stage, startedAt, now = Date.now()) {
  const from = STAGE_FRAME[stage - 1] ?? 0;
  const to = STAGE_FRAME[stage] ?? from;
  const hours = GROWTH_HOURS[stage - 1] ?? 0;
  if (hours <= 0 || startedAt === null) return to;
  return Math.min(to, from + Math.max(0, Math.floor((now - startedAt) / (hours * 3600000 / (to - from)))));
}
// Older versions only saved an animation timer. Other lost values cannot be inferred
// from all-time mission history, since those rewards may already have been consumed.
export function legacyGarden(storage, userId) {
  const state = emptyGarden();
  try {
    const old = JSON.parse(storage?.getItem(growthStorageKey(userId)));
    if (Number.isInteger(old?.stage) && old.stage >= 1 && old.stage <= 5 && timestamp(old.startedAt) && old.startedAt !== null) {
      state.stage = old.stage;
      state.growthStartedAt = old.startedAt;
    }
  } catch { /* An unowned global timer is never adopted. */ }
  return state;
}
// jsonb returns keys in a different order than JS objects. Equality must not turn
// every unchanged remote restore into a new write (or close an active mission).
const fingerprint = state => JSON.stringify([state.version, state.stage, state.growthStartedAt, state.advanceAt,
  ...GARDEN_KINDS.map(kind => [state.given[kind], state.supplying[kind], state.resources[kind], state.doneMissions[kind]])]);
const same = (a, b) => fingerprint(a) === fingerprint(b);
const conflict = () => Object.assign(new Error('Garden revision conflict'), { code: 'GARDEN_CONFLICT' });
export function createGardenRepository(client) {
  const check = (row, userId) => {
    if (!row || row.user_id !== userId || !Number.isSafeInteger(row.revision) || row.revision < 1 || !validGarden(row.state)) {
      throw new Error('Invalid account garden');
    }
    return row;
  };
  return {
    async load(userId) {
      const { data, error } = await client.from('user_gardens').select('*').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return data ? check(data, userId) : null;
    },
    async save(userId, pending) {
      if (!userId || !validGarden(pending.state)) throw new Error('Invalid garden save');
      const { data, error } = await client.rpc('save_user_garden', {
        p_user_id: userId, p_expected_revision: pending.revision, p_mutation_id: pending.id, p_state: pending.state,
      });
      if (error?.code === '40001') throw conflict();
      if (error) throw error;
      return check(data?.[0], userId);
    },
  };
}

// One owner-bound durable outbox, one request in flight. An ambiguous network failure
// retries the SAME mutation; later frames wait behind it. CAS never merges balances
// with max()/addition, which would recreate resources already spent on another device.
export function createGardenSync({ userId, repository, storage, onChange = () => {} }) {
  let cache = null;
  let inFlight = null;
  let starting = null;
  let blocked = false;
  let closed = false;
  let ready = false;
  let error = null;
  const emit = (restore = false) => { if (!closed) onChange({ state: cache?.state, ready, error, conflict: blocked, restore }); };
  const persist = () => {
    try { storage?.setItem(gardenStorageKey(userId), JSON.stringify(cache)); }
    catch { error = new Error('Device storage unavailable'); }
  };
  const pendingFor = state => ({ id: createMissionRecordId(), revision: cache.revision, state: structuredClone(state) });
  function readCache() {
    try {
      const value = JSON.parse(storage?.getItem(gardenStorageKey(userId)));
      const p = value?.pending;
      return value?.userId === userId && Number.isSafeInteger(value.revision) && value.revision >= 0 && validGarden(value.state)
        && (!p || (typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 128 && p.revision === value.revision && validGarden(p.state))) ? value : null;
    } catch { return null; }
  }
  async function flush() {
    if (closed || blocked || !ready || !cache?.pending) return;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      while (!closed && cache.pending && !blocked) {
        const sending = cache.pending;
        try {
          const saved = await repository.save(userId, sending);
          if (closed) return;
          cache.revision = saved.revision;
          cache.pending = same(cache.state, sending.state) ? null : pendingFor(cache.state);
          error = null;
          persist();
          emit();
        } catch (failure) {
          error = failure;
          blocked = failure.code === 'GARDEN_CONFLICT';
          emit();
          break;
        }
      }
    })().finally(() => { inFlight = null; });
    return inFlight;
  }
  return {
    start() {
      if (starting) return starting;
      starting = (async () => {
        cache = readCache();
        try {
          const remote = await repository.load(userId);
          if (closed) return;
          if (cache?.pending) {
            // A response may have been lost just before reload.
            if (remote?.mutation_id === cache.pending.id) {
              const sent = cache.pending.state;
              cache.revision = remote.revision;
              cache.pending = same(cache.state, sent) ? null : pendingFor(cache.state);
            } else if ((remote?.revision ?? 0) !== cache.revision) {
              blocked = true;
              error = conflict();
            }
          } else if (remote) cache = { userId, revision: remote.revision, state: remote.state, pending: null };
          else {
            // A confirmed missing row starts only from the owner's legacy timer.
            cache = { userId, revision: 0, state: legacyGarden(storage, userId), pending: null };
            cache.pending = pendingFor(cache.state);
          }
        } catch (failure) { error = failure; }
        if (closed) return;
        ready = Boolean(cache);
        if (cache) persist();
        emit(true);
        await flush();
      })().finally(() => { starting = null; });
      return starting;
    },
    update(state) {
      if (closed || blocked || !ready || !validGarden(state) || same(cache.state, state)) return;
      cache.state = structuredClone(state);
      // An unsent snapshot may be replaced; a request with an uncertain response may not.
      if (!cache.pending) cache.pending = pendingFor(cache.state);
      persist();
    },
    flush,
    async refresh({ acceptRemote = false } = {}) {
      if (inFlight) await inFlight;
      if (closed) return;
      if (acceptRemote && blocked) {
        try {
          const remote = await repository.load(userId);
          if (!remote || closed) throw new Error('Garden unavailable');
          // Keep a recovery copy before the user explicitly accepts the server winner.
          storage?.setItem(`${gardenStorageKey(userId)}:conflict`, JSON.stringify(cache));
          cache = { userId, revision: remote.revision, state: remote.state, pending: null };
          blocked = false; error = null; ready = true; persist(); emit(true);
        } catch (failure) { error = failure; emit(); }
      } else if (!ready) await this.start();
      else if (cache?.pending) await flush();
      else {
        try {
          const remote = await repository.load(userId);
          if (closed) return;
          // Input may have changed while the read was in flight. Its CAS write
          // must resolve the race, never replace it with the older read response.
          if (cache.pending) { await flush(); return; }
          if (remote && remote.revision > cache.revision) {
            cache = { userId, revision: remote.revision, state: remote.state, pending: null };
            error = null; persist(); emit(true);
          } else { error = null; emit(); }
        } catch (failure) { if (!closed) { error = failure; emit(); } }
      }
    },
    close() { closed = true; },
    inspect: () => structuredClone(cache),
  };
}

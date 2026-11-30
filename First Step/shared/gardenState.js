import { missionPayload } from './missionSync.js';
import { createMissionRecordId } from './missionHistory.js';
import { growthStorageKey } from './userFlower.js';

export const GARDEN_KINDS = ['water', 'sun', 'air', 'soil'];
// 대표 그림과 기다리는 시간표. 첫 싹은 즉시 트고, 그 뒤 단계들은
// 몇 시간을 기다려야 대표 그림이 나타난다.
import { STAGE_FRAME, GROWTH_HOURS } from './gardenRules.js';
export { STAGE_FRAME, GROWTH_HOURS } from './gardenRules.js';
const mapKinds = fn => Object.fromEntries(GARDEN_KINDS.map(kind => [kind, fn(kind)]));
export const gardenStorageKey = userId => `first-step:garden:v1:${userId}`;
export const emptyGarden = () => ({
  version: 1, stage: 0, growthStartedAt: null, advanceAt: null,
  given: mapKinds(() => 0), supplying: mapKinds(() => false),
  resources: mapKinds(() => 0), doneMissions: mapKinds(() => []),
  // 그 요소를 마지막으로 다 준 시각. 하루에 한 번만 주도록 여기서 날을 센다
  lastSupplyAt: mapKinds(() => null),
});
const timestamp = value => value === null || (Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000);
export function validGarden(value) {
  const keys = ['version', 'stage', 'growthStartedAt', 'advanceAt', 'given', 'supplying', 'resources', 'doneMissions', 'lastSupplyAt'];
  return value?.version === 1 && Number.isInteger(value.stage) && value.stage >= 0 && value.stage <= 5
    && Object.keys(value).every(key => keys.includes(key))
    && ['given', 'supplying', 'resources', 'doneMissions'].every(field => value[field] && Object.keys(value[field]).every(key => GARDEN_KINDS.includes(key)))
    && timestamp(value.growthStartedAt) && timestamp(value.advanceAt)
    && (value.stage < 2 || value.growthStartedAt !== null)
    && GARDEN_KINDS.every(kind => Number.isInteger(value.given?.[kind]) && value.given[kind] >= 0 && value.given[kind] <= 1000
      && typeof value.supplying?.[kind] === 'boolean'
      && Number.isFinite(value.resources?.[kind]) && value.resources[kind] >= 0 && value.resources[kind] <= 100
      && Array.isArray(value.doneMissions?.[kind]) && value.doneMissions[kind].length <= 64
      && value.doneMissions[kind].every(id => typeof id === 'string' && id.length > 0 && id.length <= 64)
      // 이 칸이 없던 때 저장된 정원도 그대로 받아들인다
      && (value.lastSupplyAt === undefined || timestamp(value.lastSupplyAt?.[kind] ?? null)));
}
// 단계를 넘은 뒤 기다림이 끝나는 시각. 기다림이 없는 단계면 null
export function growthEndsAt(stage, startedAt) {
  const hours = GROWTH_HOURS[stage - 1] ?? 0;
  if (stage <= 0 || hours <= 0 || startedAt === null) return null;
  return startedAt + hours * 3600000;
}
// 지금 보일 그림 번호.
//  - 단계를 넘고 기다리는 동안에는 새 대표 그림 바로 앞 장에 머문다. 대표 그림은 기다림이 끝나야 보인다.
//    기기 시계가 거꾸로 가도 같은 장에 머물 뿐 더 내려가지 않는다
//  - 다 자란 뒤에는 이번 단계에 준 만큼(progress 0~1) 다음 대표 그림 쪽으로 한 장씩 나아간다.
//    다음 대표 그림은 그 단계를 넘은 뒤를 위해 아껴 둔다
export function frameAt(stage, startedAt, now = Date.now(), progress = 0) {
  const here = STAGE_FRAME[stage] ?? 0;
  const endsAt = growthEndsAt(stage, startedAt);
  if (endsAt !== null && now < endsAt) return Math.max(STAGE_FRAME[stage - 1] ?? 0, here - 1);
  const next = STAGE_FRAME[stage + 1];
  if (next === undefined) return here;
  const step = Math.floor(Math.max(0, Math.min(1, progress)) * (next - here));
  return Math.min(next - 1, here + step);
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
  ...GARDEN_KINDS.map(kind => [state.given[kind], state.supplying[kind], state.resources[kind],
    state.doneMissions[kind], state.lastSupplyAt?.[kind] ?? null])]);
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
        p_completions: (pending.completions || []).map(record => missionPayload(userId, record)),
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
  const emit = (restore = false) => { if (!closed) onChange({ state: cache?.state, ready, error, conflict: blocked, restore, completions: cache?.completions || [] }); };
  const persist = () => {
    try {
      if (!storage) throw new Error('Device storage unavailable');
      storage.setItem(gardenStorageKey(userId), JSON.stringify(cache)); return true;
    } catch { error = new Error('Device storage unavailable'); return false; }
  };
  const pendingFor = state => ({ id: createMissionRecordId(), revision: cache.revision, state: structuredClone(state), completions: structuredClone(cache.completions || []) });
  function readCache() {
    try {
      const value = JSON.parse(storage?.getItem(gardenStorageKey(userId)));
      const p = value?.pending;
      const validRecords = records => !records || (Array.isArray(records) && records.length <= 128 && records.every(record => {
        try { missionPayload(userId, record); return typeof record.id === 'string' && typeof record.completedAt === 'string' && !record.photo && !record.note && !record.audio; } catch { return false; }
      }));
      return validRecords(value?.completions) && validRecords(p?.completions) && value?.userId === userId && Number.isSafeInteger(value.revision) && value.revision >= 0 && validGarden(value.state)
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
          const sentIds = new Set((sending.completions || []).map(record => record.id));
          cache.completions = (cache.completions || []).filter(record => !sentIds.has(record.id));
          cache.pending = same(cache.state, sending.state) && !cache.completions.length ? null : pendingFor(cache.state);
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
              const sentIds = new Set((cache.pending.completions || []).map(record => record.id));
              cache.completions = (cache.completions || []).filter(record => !sentIds.has(record.id));
              cache.pending = same(cache.state, sent) && !cache.completions.length ? null : pendingFor(cache.state);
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
    complete(state, record) {
      if (closed || blocked || !ready || !validGarden(state)) throw new Error('정원 저장을 먼저 확인해 주세요.');
      const payload = missionPayload(userId, record);
      const metadata = { id: payload.id, missionId: payload.mission_id, kind: payload.kind, title: payload.title,
        method: payload.method, completedAt: payload.completed_at, gardenManaged: true };
      if ((cache.completions || []).some(row => row.id === record.id)) return;
      if ((cache.completions || []).length >= 128) throw new Error('저장할 미션이 많아요. 연결한 뒤 다시 시도해 주세요.');
      const previous = structuredClone(cache);
      cache.state = structuredClone(state);
      cache.completions = [...(cache.completions || []), metadata];
      if (!cache.pending) cache.pending = pendingFor(state);
      // One storage write contains BOTH the reward and its completion record.
      if (!persist()) { cache = previous; emit(); throw new Error('기기에 저장하지 못했어요. 저장공간을 확인한 뒤 다시 눌러 주세요.'); }
      emit();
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

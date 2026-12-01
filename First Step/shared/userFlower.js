import { COLOR_FLOWERS } from './flowerColor.js';

export const FLOWER_IDS = Object.values(COLOR_FLOWERS).map(item => item.id);
export const flowerStorageKey = userId => `first-step:user-flower:v1:${userId}`;
export const growthStorageKey = userId => `first-step:growth:${userId}`;
const LEGACY_KEY = 'first-step:legacy-flower:v1';
const readJson = (storage, key) => {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
};

export function normalizeUserFlower(value, userId) {
  if (!value || !userId) return null;
  return value?.user_id === userId && FLOWER_IDS.includes(value.flower_id)
    && FLOWER_IDS.includes(value.initial_flower_id) && value.initial_stage === 0
    && Number.isFinite(Date.parse(value.acquired_at))
    && (value.acquisition_method === 'legacy' || (value.acquisition_method === 'photo'
      && COLOR_FLOWERS[value.acquired_color]?.id === value.initial_flower_id)) ? value : null;
}

// Snapshot the old device-wide choice BEFORE authentication can replace its owner.
// Never adopt an unowned global choice for whichever account logs in next.
export function prepareLegacyFlowerMigration(storage) {
  try {
    if (storage.getItem(LEGACY_KEY) !== null) return;
    const owner = readJson(storage, 'first-step:onboarding:v1')?.account?.userId;
    const flower = readJson(storage, 'first-step:flower');
    const startedAt = readJson(storage, 'first-step:started-at');
    const growth = readJson(storage, 'first-step:growth');
    storage.setItem(LEGACY_KEY, JSON.stringify(owner && FLOWER_IDS.includes(flower)
      ? { userId: owner, flowerId: flower, startedAt, growth } : {}));
  } catch { /* Missing or unavailable legacy storage must not block signup. */ }
}

export function readLegacyFlower(storage, userId) {
  try {
    const value = JSON.parse(storage.getItem(LEGACY_KEY));
    return value?.userId === userId && FLOWER_IDS.includes(value.flowerId) ? value : null;
  } catch { return null; }
}

export function cacheUserFlower(storage, userId, value) {
  if (!normalizeUserFlower(value, userId)) throw new Error('꽃 정보를 확인하지 못했어요. 다시 시도해 주세요.');
  try { storage.setItem(flowerStorageKey(userId), JSON.stringify(value)); }
  catch { /* The account database is authoritative if device storage is full. */ }
  return value;
}

export function readUserFlower(storage, userId) {
  try { return normalizeUserFlower(JSON.parse(storage.getItem(flowerStorageKey(userId))), userId); }
  catch { return null; }
}

export function createFlowerRepository(client) {
  return {
    async load(userId) {
      const { data, error } = await client.from('user_flowers').select('*').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      if (data && !normalizeUserFlower(data, userId)) throw new Error('저장된 꽃 정보를 확인하지 못했어요.');
      return data;
    },
    async claim(userId, color, legacyFlowerId = null, legacyAcquiredAt = null) {
      if (legacyFlowerId !== null
        ? !FLOWER_IDS.includes(legacyFlowerId) || color !== null
        : !Object.hasOwn(COLOR_FLOWERS, color)) throw new Error('꽃의 색을 다시 확인해 주세요.');
      const { data, error } = await client.rpc('claim_first_flower', {
        p_color: color, p_legacy_flower_id: legacyFlowerId,
        p_legacy_acquired_at: legacyFlowerId && Number.isFinite(Date.parse(legacyAcquiredAt)) ? legacyAcquiredAt : null,
      });
      if (error) throw error;
      const record = data?.[0];
      if (!normalizeUserFlower(record, userId)) throw new Error('씨앗 저장을 확인하지 못했어요. 다시 시도해 주세요.');
      return record;
    },
    async change(userId, flowerId) {
      if (!FLOWER_IDS.includes(flowerId)) throw new Error('꽃을 다시 골라 주세요.');
      const { data, error } = await client.from('user_flowers').update({ flower_id: flowerId })
        .eq('user_id', userId).select('*').single();
      if (error) throw error;
      if (!normalizeUserFlower(data, userId)) throw new Error('꽃 변경을 확인하지 못했어요.');
      return data;
    },
  };
}

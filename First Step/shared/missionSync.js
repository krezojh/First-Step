import { mergeMissionRecords } from './missionHistory.js';

export const MISSION_METHODS = ['photo', 'timer', 'manual', 'capture', 'photoOrCapture', 'beforeAfter', 'bracket', 'note', 'record', 'steps', 'guided'];
export function missionPayload(userId, record) {
  if (!userId || !MISSION_METHODS.includes(record.method)) throw new Error('Unknown mission verification method');
  // Verification content (photos, notes, recordings) stays on this device.
  return { id: record.id, user_id: userId, mission_id: record.missionId,
    kind: record.kind, title: record.title, method: record.method, completed_at: record.completedAt };
}
export function createMissionRepository(client) {
  return {
    async load(userId) {
      const records = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.from('mission_completions')
          .select('id, mission_id, kind, title, method, completed_at').eq('user_id', userId)
          .order('completed_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 499);
        if (error) throw error;
        records.push(...(data || []).map(row => ({ id: row.id, missionId: row.mission_id,
          kind: row.kind, title: row.title, method: row.method, completedAt: row.completed_at, photo: null })));
        if (!data || data.length < 500) return records;
      }
    },
    async save(userId, record) {
      const { error } = await client.from('mission_completions').upsert(missionPayload(userId, record));
      if (error) throw error;
    },
  };
}
// Account IndexedDB is the durable retry queue, including after a page reload.
export async function reconcileMissionRecords({ userId, local, remote, save }) {
  const known = new Set(remote.map(record => record.id));
  const missing = local.filter(record => !record.gardenManaged && !known.has(record.id));
  const results = await Promise.allSettled(missing.map(record => save(userId, record)));
  return { records: mergeMissionRecords(remote, local),
    pending: missing.filter((_, index) => results[index].status === 'rejected') };
}

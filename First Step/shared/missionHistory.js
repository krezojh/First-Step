const DB_NAME = 'first-step-mission-history';
const STORE = 'completions';

export function createMissionRecordId(cryptoImpl = globalThis.crypto) {
  if (typeof cryptoImpl?.randomUUID === 'function') return cryptoImpl.randomUUID();
  if (typeof cryptoImpl?.getRandomValues === 'function') {
    const bytes = cryptoImpl.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
  }
  return `mission-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createMissionRecord({ missionId, kind, title, photo = null, method = 'manual' }, now = new Date()) {
  return { id: createMissionRecordId(), missionId, kind, title, photo, method, completedAt: now.toISOString() };
}

export function mergeMissionRecords(...groups) {
  return [...new Map(groups.flat().map(record => [record.id, record])).values()]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || b.id.localeCompare(a.id));
}

function historyDatabaseName(userId) {
  return userId ? `${DB_NAME}:${userId}` : DB_NAME;
}

function openHistory(userId) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(historyDatabaseName(userId), 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('History storage is blocked'));
  });
}

// Commit the complete record and image together; never report a request as saved
// before the transaction has committed (quota errors can occur after put succeeds).
async function transact(userId, mode, operation) {
  const db = await openHistory(userId);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || new Error('History transaction aborted'));
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export const readMissionRecords = userId => transact(userId, 'readonly', store => store.getAll());
export const saveMissionRecord = (record, userId) => transact(userId, 'readwrite', store => store.put(record));
export const clearMissionRecords = userId => transact(userId, 'readwrite', store => store.clear());

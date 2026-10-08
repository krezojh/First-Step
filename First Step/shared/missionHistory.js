const DB_NAME = 'first-step-mission-history';
const STORE = 'completions';

export function createMissionRecord({ missionId, kind, title, photo = null, method = 'manual' }, now = new Date()) {
  return { id: crypto.randomUUID(), missionId, kind, title, photo, method, completedAt: now.toISOString() };
}

export function mergeMissionRecords(...groups) {
  return [...new Map(groups.flat().map(record => [record.id, record])).values()]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || b.id.localeCompare(a.id));
}

function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('History storage is blocked'));
  });
}

// Commit the complete record and image together; never report a request as saved
// before the transaction has committed (quota errors can occur after put succeeds).
async function transact(mode, operation) {
  const db = await openHistory();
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

export const readMissionRecords = () => transact('readonly', store => store.getAll());
export const saveMissionRecord = record => transact('readwrite', store => store.put(record));

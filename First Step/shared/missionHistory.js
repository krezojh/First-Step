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
  const records = new Map();
  for (const record of groups.flat()) {
    const previous = records.get(record.id);
    const next = { ...previous, ...record };
    // A metadata-only garden/server row cannot hide a locally stored photo.
    // An explicit deletion (hasPhoto:false) does remove the reference.
    if (record.hasPhoto === false) next.photo = null;
    else if (!record.photo && record.hasPhoto === undefined && previous) {
      next.photo = previous.photo ?? null;
      if (previous.hasPhoto !== undefined) next.hasPhoto = previous.hasPhoto;
    }
    records.set(record.id, next);
  }
  return [...records.values()]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || b.id.localeCompare(a.id));
}

function historyDatabaseName(userId) {
  return userId ? `${DB_NAME}:${userId}` : DB_NAME;
}

function openHistory(userId) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(historyDatabaseName(userId), 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      const records = db.objectStoreNames.contains(STORE) ? request.transaction.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: 'id' });
      records.createIndex('completed', ['completedAt', 'id']);
      const photos = db.createObjectStore('photos');
      const cursorRequest = records.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        const row = cursor.value;
        if (row.photo) {
          try { photos.put(photoBlob(row.photo), row.id); cursor.update(metadata(row)); }
          catch { request.transaction.abort(); return; }
        }
        cursor.continue();
      };
    };
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('History storage is blocked'));
  });
}

// Commit the complete record and image together; never report a request as saved
// before the transaction has committed (quota errors can occur after put succeeds).
function photoBlob(photo) {
  if (photo instanceof Blob) return photo;
  const [header, data] = photo.split(',');
  const binary = atob(data || '');
  return new Blob([Uint8Array.from(binary, char => char.charCodeAt(0))], { type: header.match(/data:([^;]+)/)?.[1] || 'image/jpeg' });
}
function metadata(record) {
  const { photo, ...rest } = record;
  return { ...rest, photo: null, hasPhoto: Boolean(photo || record.hasPhoto) };
}

async function transact(userId, stores, mode, operation) {
  const db = await openHistory(userId);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, mode);
      let result;
      try { result = operation(transaction); } catch (error) { transaction.abort(); reject(error); return; }
      transaction.oncomplete = () => resolve(typeof result === 'function' ? result() : result?.result);
      transaction.onabort = () => reject(transaction.error || new Error('History transaction aborted'));
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export const readMissionRecords = userId => transact(userId, [STORE], 'readonly', tx => tx.objectStore(STORE).getAll());
export const saveMissionRecord = (record, userId) => transact(userId, [STORE, 'photos'], 'readwrite', tx => {
  const result = tx.objectStore(STORE).put(metadata(record));
  if (record.photo) tx.objectStore('photos').put(photoBlob(record.photo), record.id);
  return result;
});
export const readMissionPhoto = (userId, id) => transact(userId, ['photos'], 'readonly', tx => tx.objectStore('photos').get(id));
export const deleteMissionPhoto = (userId, id) => transact(userId, [STORE, 'photos'], 'readwrite', tx => {
  tx.objectStore('photos').delete(id);
  const request = tx.objectStore(STORE).get(id);
  request.onsuccess = () => { if (request.result) tx.objectStore(STORE).put({ ...request.result, hasPhoto: false }); };
});
export const clearDevicePhotos = userId => transact(userId, [STORE, 'photos'], 'readwrite', tx => {
  tx.objectStore('photos').clear();
  const request = tx.objectStore(STORE).openCursor();
  request.onsuccess = () => { const cursor = request.result; if (cursor) { cursor.update({ ...cursor.value, photo: null, hasPhoto: false }); cursor.continue(); } };
});
export const clearMissionRecords = userId => transact(userId, [STORE, 'photos'], 'readwrite', tx => { tx.objectStore(STORE).clear(); return tx.objectStore('photos').clear(); });
export const readMissionPage = (userId, { before = null, limit = 40 } = {}) => transact(userId, [STORE], 'readonly', tx => {
  const rows = [];
  const range = before ? IDBKeyRange.upperBound([before.completedAt, before.id], true) : null;
  const request = tx.objectStore(STORE).index('completed').openCursor(range, 'prev');
  request.onsuccess = () => { const cursor = request.result; if (cursor && rows.length < limit) { rows.push(cursor.value); cursor.continue(); } };
  return () => rows;
});

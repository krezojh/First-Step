import { indexedDB, IDBKeyRange } from 'fake-indexeddb';
globalThis.indexedDB = indexedDB; globalThis.IDBKeyRange = IDBKeyRange;
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMissionRecord, createMissionRecordId, mergeMissionRecords, readMissionRecords, saveMissionRecord, readMissionPhoto, readMissionPage, deleteMissionPhoto, clearDevicePhotos } from '../shared/missionHistory.js';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const photo = 'data:image/jpeg;base64,test-photo';

test('record IDs work on mobile HTTP origins without crypto.randomUUID', () => {
  const cryptoWithoutRandomUUID = {
    getRandomValues(bytes) {
      bytes.forEach((_, index) => { bytes[index] = index + 1; });
      return bytes;
    },
  };
  const id = createMissionRecordId(cryptoWithoutRandomUUID);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('garden metadata does not hide a local Blob photo flag, while explicit deletion wins', () => {
  const row = { id: 'same', completedAt: '2026-11-03T00:00:00Z', photo: null, hasPhoto: true };
  const garden = { id: row.id, completedAt: row.completedAt, gardenManaged: true };
  assert.equal(mergeMissionRecords([row], [garden])[0].hasPhoto, true);
  assert.equal(mergeMissionRecords([row], [{ ...row, hasPhoto: false }])[0].hasPhoto, false);
});

test('completion records preserve image and completion time; repeated missions are separate memories', () => {
  const first = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' }, new Date('2026-10-07T09:00:00Z'));
  const second = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' }, new Date('2026-10-07T10:00:00Z'));
  assert.equal(first.photo, photo);
  assert.equal(first.completedAt, '2026-10-07T09:00:00.000Z');
  assert.notEqual(first.id, second.id);
  assert.deepEqual(mergeMissionRecords([first], [second, first]).map(row => row.id), [second.id, first.id]);
  assert.equal(createMissionRecord({ missionId: 'meditate', kind: 'air', title: '1분 명상', method: 'timer' }).photo, null);
});

test('real IndexedDB commits metadata and Blob photos together, separates owners and pages without duplication', async () => {
  const record = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo: 'data:image/jpeg;base64,YWJjZA==', method: 'photo' });
  await saveMissionRecord(record, 'storage-alice'); await saveMissionRecord(record, 'storage-alice');
  const records = await readMissionRecords('storage-alice');
  assert.equal(records.length, 1); assert.equal(records[0].photo, null); assert.equal(records[0].hasPhoto, true);
  assert.equal(await (await readMissionPhoto('storage-alice', record.id)).text(), 'abcd');
  assert.deepEqual(await readMissionRecords('storage-bob'), []);
  for (let i = 0; i < 45; i++) await saveMissionRecord({ ...record, id: 'page-' + i, photo: null }, 'storage-alice');
  const first = await readMissionPage('storage-alice'); const second = await readMissionPage('storage-alice', { before: first.at(-1) });
  assert.equal(first.length, 40); assert.equal(second.length, 6); assert.equal(new Set([...first, ...second].map(row => row.id)).size, 46);
  await deleteMissionPhoto('storage-alice', record.id); assert.equal(await readMissionPhoto('storage-alice', record.id), undefined);
  assert.equal((await readMissionRecords('storage-alice')).find(row => row.id === record.id).hasPhoto, false);
  await saveMissionRecord(record, 'storage-alice'); await clearDevicePhotos('storage-alice');
  assert.equal(await readMissionPhoto('storage-alice', record.id), undefined); assert.equal((await readMissionRecords('storage-alice')).length, 46);
});

test('version 1 photo rows migrate atomically into separate Blob storage', async () => {
  const request = indexedDB.open('first-step-mission-history:legacy-photo', 1);
  const db = await new Promise((resolve, reject) => { request.onupgradeneeded = () => request.result.createObjectStore('completions', { keyPath: 'id' }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const row = createMissionRecord({ missionId: 'drink', kind: 'water', title: 'legacy', photo: 'data:image/jpeg;base64,YWJjZA==', method: 'photo' });
  await new Promise((resolve, reject) => { const tx = db.transaction('completions', 'readwrite'); tx.objectStore('completions').put(row); tx.oncomplete = resolve; tx.onabort = reject; }); db.close();
  const rows = await readMissionRecords('legacy-photo'); assert.equal(rows[0].photo, null); assert.equal(rows[0].hasPhoto, true);
  assert.equal(await (await readMissionPhoto('legacy-photo', row.id)).text(), 'abcd');
});

test('journal groups records by day, shows minute-only times, and keeps repeated missions separate', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: MissionHistory } = await server.ssrLoadModule('/src/MissionHistory.jsx');
    const records = [
      createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' }, new Date(2026, 9, 13, 15, 10, 20)),
      createMissionRecord({ missionId: 'fold', kind: 'soil', title: '이불 개기', method: 'manual' }, new Date(2026, 9, 13, 14, 5, 40)),
      createMissionRecord({ missionId: 'fold', kind: 'soil', title: '이불 개기', method: 'manual' }, new Date(2026, 9, 12, 21, 3, 12)),
    ];
    const html = renderToStaticMarkup(React.createElement(MissionHistory, { records, loading: false, now: new Date(2026, 9, 13, 18) }));
    assert.ok(html.includes('오늘'));
    assert.ok(html.includes('어제'));
    assert.ok(html.includes('오후 3:10'));
    assert.ok(!html.includes('오후 3:10:20'));
    assert.ok(!html.includes('미션 완료'));
    assert.equal((html.match(/class="fs-history-card"/g) || []).length, 3);
    assert.ok(html.includes(photo));
    assert.equal((html.match(/class="fs-history-thumbnail"/g) || []).length, 1);
    const errorHtml = renderToStaticMarkup(React.createElement(MissionHistory, { records: [], error: true }));
    assert.ok(errorHtml.includes('role="alert"'));
    assert.ok(errorHtml.includes('다시 시도하기'));
  } finally { await server.close(); }
});

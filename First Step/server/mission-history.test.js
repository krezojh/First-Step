import test from 'node:test';
import assert from 'node:assert/strict';
import { createMissionRecord, createMissionRecordId, mergeMissionRecords, readMissionRecords, saveMissionRecord } from '../shared/missionHistory.js';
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

test('completion records preserve image and completion time; repeated missions are separate memories', () => {
  const first = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' }, new Date('2026-10-07T09:00:00Z'));
  const second = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' }, new Date('2026-10-07T10:00:00Z'));
  assert.equal(first.photo, photo);
  assert.equal(first.completedAt, '2026-10-07T09:00:00.000Z');
  assert.notEqual(first.id, second.id);
  assert.deepEqual(mergeMissionRecords([first], [second, first]).map(row => row.id), [second.id, first.id]);
  assert.equal(createMissionRecord({ missionId: 'meditate', kind: 'air', title: '1분 명상', method: 'timer' }).photo, null);
});

test('storage is account-scoped, commits record and photo together, deduplicates retries, and reports a transaction abort', async () => {
  const rows = new Map();
  const openedDatabases = [];
  let abort = false;
  let closed = 0;
  const previous = globalThis.indexedDB;
  globalThis.indexedDB = { open(name) {
    openedDatabases.push(name);
    const request = {};
    const db = { close() { closed++; }, transaction() {
      const transaction = { objectStore() { return {
        put(record) {
          const result = { result: record.id };
          queueMicrotask(() => {
            // A put request can succeed even if the whole transaction fails later.
            result.onsuccess?.();
            if (abort) { transaction.error = new Error('Quota exceeded'); transaction.onabort(); }
            else { rows.set(record.id, structuredClone(record)); transaction.oncomplete(); }
          });
          return result;
        },
        getAll() {
          const result = { result: [...rows.values()] };
          queueMicrotask(() => transaction.oncomplete());
          return result;
        },
      }; } };
      return transaction;
    } };
    queueMicrotask(() => { request.result = db; request.onsuccess(); });
    return request;
  } };
  try {
    const record = createMissionRecord({ missionId: 'drink', kind: 'water', title: '물 마시기', photo, method: 'photo' });
    await saveMissionRecord(record, 'user-1');
    await saveMissionRecord(record, 'user-1');
    assert.deepEqual(await readMissionRecords('user-1'), [record]);
    abort = true;
    await assert.rejects(saveMissionRecord({ ...record, id: 'failed' }, 'user-1'), /Quota exceeded/);
    assert.equal(rows.size, 1);
    assert.equal(closed, 4);
    assert.deepEqual([...new Set(openedDatabases)], ['first-step-mission-history:user-1']);
  } finally { globalThis.indexedDB = previous; }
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

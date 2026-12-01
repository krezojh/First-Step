import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeReminderPlugin, REMINDER_SLOTS, reminderNotifications, saveCareReminders, clearCareReminders } from '../src/careReminders.js';

const allIds = REMINDER_SLOTS.map(slot => slot.id);
function fake(permission = 'granted') {
  const pending = new Map([[99, { id: 99 }]]);
  let requests = 0;
  return {
    pending,
    get requests() { return requests; },
    checkPermissions: async () => ({ display: permission }),
    requestPermissions: async () => { requests++; return { display: 'granted' }; },
    getPending: async () => ({ notifications: [...pending.values()] }),
    cancel: async ({ notifications }) => { for (const { id } of notifications) pending.delete(id); },
    schedule: async ({ notifications }) => { for (const item of notifications) pending.set(item.id, item); },
  };
}

test('only Android with a native notification plugin is supported', () => {
  assert.equal(nativeReminderPlugin({ getPlatform: () => 'web' }), null);
  assert.equal(nativeReminderPlugin({ getPlatform: () => 'android', Plugins: {} }), null);
  const plugin = fake();
  assert.equal(nativeReminderPlugin({ getPlatform: () => 'android', Plugins: { LocalNotifications: plugin } }), plugin);
});

test('one switch schedules all three daily slots or none', () => {
  const result = reminderNotifications(true);
  assert.deepEqual(result.map(item => item.schedule.on), [{ hour: 14, minute: 30 }, { hour: 22, minute: 0 }, { hour: 23, minute: 30 }]);
  assert.equal(new Set(result.map(item => item.id)).size, 3);
  assert.deepEqual(reminderNotifications(false), []);
});

test('request permission only when enabling; replacing and disabling preserve unrelated notifications', async () => {
  const plugin = fake('prompt');
  assert.deepEqual(await saveCareReminders(plugin, false), []);
  assert.equal(plugin.requests, 0);
  assert.deepEqual(await saveCareReminders(plugin, true), allIds);
  assert.equal(plugin.requests, 1);
  assert.deepEqual(await saveCareReminders(plugin, true), allIds);
  assert.deepEqual(await saveCareReminders(plugin, false), []);
  assert.deepEqual([...plugin.pending.keys()], [99]);
  await saveCareReminders(plugin, true);
  await clearCareReminders(plugin);
  assert.deepEqual([...plugin.pending.keys()], [99]);
});

test('permission denial and partial scheduling do not report success', async () => {
  const denied = fake('denied');
  await assert.rejects(saveCareReminders(denied, true), /허용/);
  assert.equal(denied.requests, 0);
  const partial = fake();
  partial.schedule = async ({ notifications }) => { partial.pending.set(notifications[0].id, notifications[0]); throw new Error('native error'); };
  await assert.rejects(saveCareReminders(partial, true), /native error/);
  assert.deepEqual([...partial.pending.keys()], [99]);
});

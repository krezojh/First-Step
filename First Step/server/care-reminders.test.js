import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeReminderPlugin, REMINDER_SLOTS, reminderNotifications, saveCareReminders, clearCareReminders } from '../src/careReminders.js';

const afternoon = REMINDER_SLOTS[0].id;
const night = REMINDER_SLOTS[1].id;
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

test('only the two chosen daily slots are scheduled', () => {
  const result = reminderNotifications([night, afternoon, afternoon, 999]);
  assert.deepEqual(result.map(item => item.schedule.on), [{ hour: 14, minute: 30 }, { hour: 22, minute: 0 }]);
  assert.deepEqual(reminderNotifications([]), []);
});

test('request permission only when enabling; replacing and disabling preserve unrelated notifications', async () => {
  const plugin = fake('prompt');
  assert.deepEqual(await saveCareReminders(plugin, []), []);
  assert.equal(plugin.requests, 0);
  assert.deepEqual(await saveCareReminders(plugin, [afternoon, night]), [afternoon, night]);
  assert.equal(plugin.requests, 1);
  assert.deepEqual(await saveCareReminders(plugin, [night]), [night]);
  await clearCareReminders(plugin);
  assert.deepEqual([...plugin.pending.keys()], [99]);
});

test('permission denial and partial scheduling do not report success', async () => {
  const denied = fake('denied');
  await assert.rejects(saveCareReminders(denied, [night]), /허용/);
  assert.equal(denied.requests, 0);
  const partial = fake();
  partial.schedule = async ({ notifications }) => { partial.pending.set(notifications[0].id, notifications[0]); throw new Error('native error'); };
  await assert.rejects(saveCareReminders(partial, [afternoon, night]), /native error/);
  assert.deepEqual([...partial.pending.keys()], [99]);
});

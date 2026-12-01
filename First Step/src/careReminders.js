// Native local notifications; a normal browser must never pretend to schedule
// background reminders. The Android wrapper supplies the Capacitor plugin.
export const REMINDER_SLOTS = [
  { id: 143001, label: '오후 2시 30분', hour: 14, minute: 30, body: '잠깐 창가를 바라볼까요? 괜찮을 때 꽃을 만나러 와요.' },
  { id: 220001, label: '밤 10시', hour: 22, minute: 0, body: '하루가 저물었어요. 잠깐 꽃을 보며 쉬어 가도 좋아요.' },
  { id: 233001, label: '밤 11시 30분', hour: 23, minute: 30, body: '오늘도 수고했어요. 꽃은 내일도 여기 있을게요.' },
];
const ids = new Set(REMINDER_SLOTS.map(slot => slot.id));

export function nativeReminderPlugin(cap = globalThis.Capacitor) {
  if (!cap || (cap.getPlatform?.() ?? cap.platform) !== 'android') return null;
  const plugin = cap.Plugins?.LocalNotifications;
  if (plugin && typeof plugin.schedule === 'function' && typeof plugin.getPending === 'function') return plugin;
  if (cap.isPluginAvailable?.('LocalNotifications') && cap.registerPlugin) {
    return cap.registerPlugin('LocalNotifications');
  }
  return null;
}

export function reminderNotifications(enabled) {
  if (!enabled) return [];
  return REMINDER_SLOTS.map(slot => ({
    id: slot.id,
    title: 'First Step',
    body: slot.body,
    schedule: { on: { hour: slot.hour, minute: slot.minute }, allowWhileIdle: true },
    autoCancel: true,
  }));
}

export async function pendingReminderIds(plugin) {
  const result = await plugin.getPending();
  return (result.notifications ?? []).map(item => item.id).filter(id => ids.has(id));
}

let queue = Promise.resolve();
function serialized(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

async function cancelOwned(plugin) {
  const pending = await pendingReminderIds(plugin);
  if (pending.length) await plugin.cancel({ notifications: pending.map(id => ({ id })) });
}

export function clearCareReminders(plugin = nativeReminderPlugin()) {
  return serialized(async () => {
    if (plugin) await cancelOwned(plugin);
  });
}

export function saveCareReminders(plugin, enabled) {
  return serialized(async () => {
    if (!plugin) throw new Error('이 기기에서는 예약 알림을 사용할 수 없어요.');
    const notifications = reminderNotifications(enabled);
    if (notifications.length) {
      let permission = await plugin.checkPermissions();
      if (permission.display === 'prompt' || permission.display === 'prompt-with-rationale') {
        permission = await plugin.requestPermissions();
      }
      if (permission.display !== 'granted') throw new Error('기기 설정에서 First Step 알림을 허용해 주세요.');
      if (plugin.areEnabled && !(await plugin.areEnabled()).value) {
        throw new Error('기기 설정에서 First Step 알림을 허용해 주세요.');
      }
    }
    await cancelOwned(plugin);
    try {
      if (notifications.length) await plugin.schedule({ notifications });
      const pending = await pendingReminderIds(plugin);
      if (pending.length !== notifications.length || notifications.some(item => !pending.includes(item.id))) {
        throw new Error('알림 예약을 확인하지 못했어요. 다시 시도해 주세요.');
      }
      return pending;
    } catch (error) {
      // A partial native schedule must not leave an unexpected reminder enabled.
      try { await cancelOwned(plugin); } catch { /* The caller re-reads actual pending state. */ }
      throw error;
    }
  });
}

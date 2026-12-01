import { useEffect, useState } from 'react';
import { nativeReminderPlugin, pendingReminderIds, REMINDER_SLOTS, saveCareReminders } from '../careReminders.js';

export default function ReminderSettings() {
  const [plugin] = useState(nativeReminderPlugin);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(Boolean(plugin));
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!plugin) return;
    let active = true;
    pendingReminderIds(plugin).then(value => {
      if (!active) return;
      setEnabled(value.length > 0);
      if (value.length && value.length !== REMINDER_SLOTS.length) {
        setMessage('일부 알림만 예약되어 있어요. 껐다가 다시 켜 주세요.');
      }
    })
      .catch(() => { if (active) { setFailed(true); setMessage('알림 설정을 불러오지 못했어요. 다시 열어 주세요.'); } })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [plugin]);

  const change = async next => {
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      const value = await saveCareReminders(plugin, next);
      setEnabled(value.length > 0);
      setMessage(value.length ? '돌봄 알림을 켰어요.' : '돌봄 알림을 껐어요.');
    } catch (error) {
      setFailed(true);
      setMessage(error?.message || '알림을 저장하지 못했어요. 다시 시도해 주세요.');
      try { setEnabled((await pendingReminderIds(plugin)).length > 0); } catch { /* Keep the last known state. */ }
    } finally {
      setBusy(false);
    }
  };

  return <section className="fs-setting-group" aria-labelledby="setting-notifications">
    <h3 id="setting-notifications">알림</h3>
    <label className="fs-setting-toggle">
      <span>전체 돌봄 알림</span>
      <input type="checkbox" checked={enabled} disabled={!plugin || busy}
        onChange={event => void change(event.target.checked)} />
    </label>
    <p className="fs-detail-note">{REMINDER_SLOTS.map(slot => slot.label).join(' · ')}</p>
    {plugin ? <p className="fs-detail-note">하루 세 번 꽃의 작은 인사를 받아요. 쉬어 가도 괜찮아요. 기기 상태에 따라 알림이 늦어질 수 있어요.</p>
      : <p className="fs-detail-note">예약 알림은 알림 플러그인이 연결된 Android 앱에서 사용할 수 있어요.</p>}
    {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
  </section>;
}

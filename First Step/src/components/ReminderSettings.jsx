import { useEffect, useState } from 'react';
import { nativeReminderPlugin, pendingReminderIds, REMINDER_SLOTS, saveCareReminders } from '../careReminders.js';

export default function ReminderSettings() {
  const [plugin] = useState(nativeReminderPlugin);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(Boolean(plugin));
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!plugin) return;
    let active = true;
    pendingReminderIds(plugin).then(value => { if (active) setSelected(value); })
      .catch(() => { if (active) { setFailed(true); setMessage('알림 설정을 불러오지 못했어요. 다시 열어 주세요.'); } })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [plugin]);

  const save = async () => {
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      const value = await saveCareReminders(plugin, selected);
      setSelected(value);
      setMessage(value.length ? '돌봄 알림을 예약했어요.' : '돌봄 알림을 껐어요.');
    } catch (error) {
      setFailed(true);
      setMessage(error?.message || '알림을 저장하지 못했어요. 다시 시도해 주세요.');
      try { setSelected(await pendingReminderIds(plugin)); } catch { /* Keep the current selection. */ }
    } finally {
      setBusy(false);
    }
  };

  return <section className="fs-setting-group" aria-labelledby="setting-notifications">
    <h3 id="setting-notifications">알림</h3>
    <p className="fs-detail-note">원하는 시간에만 꽃의 작은 인사를 받아요. 쉬어 가도 괜찮아요.</p>
    {REMINDER_SLOTS.map(slot => <label key={slot.id} className="fs-setting-toggle">
      <span>{slot.label}</span>
      <input type="checkbox" checked={selected.includes(slot.id)} disabled={!plugin || busy}
        onChange={event => setSelected(current => event.target.checked ? [...current, slot.id] : current.filter(id => id !== slot.id))} />
    </label>)}
    {plugin ? <><button type="button" className="fs-primary" disabled={busy} onClick={save}>알림 설정 저장</button>
      <p className="fs-detail-note">이 기기의 현지 시간을 기준으로 하루 최대 두 번 예약해요. 기기 상태에 따라 늦어질 수 있어요.</p></>
      : <p className="fs-detail-note">예약 알림은 알림 플러그인이 연결된 Android 앱에서 사용할 수 있어요.</p>}
    {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
  </section>;
}

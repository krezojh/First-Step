import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeMissionRecords, readMissionRecords, saveMissionRecord } from '../shared/missionHistory.js';
import { reconcileMissionRecords } from '../shared/missionSync.js';
import { loadMissionRecords, saveMissionRecordForUser } from './authService.js';

export default function useMissionHistory(userId, gardenCompletions = []) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pending = useRef(new Map());
  const active = useRef(false);
  const syncing = useRef(false);

  useEffect(() => {
    if (gardenCompletions.length) setRecords(current => mergeMissionRecords(gardenCompletions, current));
  }, [gardenCompletions]);

  const synchronize = useCallback(async () => {
    if (!userId || syncing.current) return;
    syncing.current = true;
    try {
      const retried = await Promise.allSettled([...pending.current.values()].map(async record => {
        await Promise.all([saveMissionRecord(record, userId), (record.gardenManaged ? Promise.resolve() : saveMissionRecordForUser(userId, record))]);
        pending.current.delete(record.id);
      }));
      const results = await Promise.allSettled([readMissionRecords(userId), loadMissionRecords(userId)]);
      if (!active.current) return;
      const local = results[0].status === 'fulfilled' ? results[0].value : [];
      const remote = results[1].status === 'fulfilled' ? results[1].value : [];
      let failed = [];
      // An outage is not evidence of an empty server account.
      if (results[1].status === 'fulfilled') {
        const reconciled = await reconcileMissionRecords({ userId, local, remote, save: saveMissionRecordForUser });
        failed = reconciled.pending;
        failed.forEach(record => pending.current.set(record.id, record));
      }
      if (!active.current) return;
      setRecords(current => mergeMissionRecords(remote, local, current));
      setError(results.some(result => result.status === 'rejected') || retried.some(result => result.status === 'rejected') || failed.length > 0 || pending.current.size > 0);
    } catch { if (active.current) setError(true); }
    finally {
      syncing.current = false;
      if (active.current) { setLoading(false); setRetrying(false); }
    }
  }, [userId]);

  useEffect(() => {
    const clearPhotos = event => {
      if (event.detail.userId !== userId) return;
      const affected = record => !event.detail.id || record.id === event.detail.id;
      setRecords(current => current.map(record => affected(record) ? { ...record, photo: null, hasPhoto: false } : record));
      for (const [id, record] of pending.current) if (affected(record)) pending.current.set(id, { ...record, photo: null, hasPhoto: false });
    };
    window.addEventListener('first-step:photos-deleted', clearPhotos);
    return () => window.removeEventListener('first-step:photos-deleted', clearPhotos);
  }, [userId]);
  useEffect(() => {
    active.current = true;
    void synchronize();
    const retry = () => { void synchronize(); };
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => {
      active.current = false;
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
    };
  }, [synchronize]);

  const addRecord = useCallback(record => {
    if (!userId) return;
    pending.current.set(record.id, record);
    setRecords(current => mergeMissionRecords(current, [record]));
    void Promise.all([saveMissionRecord(record, userId), record.gardenManaged ? Promise.resolve() : saveMissionRecordForUser(userId, record)])
      .then(() => { pending.current.delete(record.id); if (active.current) setRecords(current => current.map(row => row.id === record.id ? { ...row, photo: null, hasPhoto: Boolean(record.photo || row.hasPhoto) } : row)); })
      .catch(() => { if (active.current) setError(true); });
  }, [userId]);
  const retry = useCallback(() => { setRetrying(true); void synchronize(); }, [synchronize]);
  return { records, loading, error, retrying, addRecord, retry };
}

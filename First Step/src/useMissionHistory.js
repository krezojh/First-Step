import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeMissionRecords, readMissionRecords, saveMissionRecord } from '../shared/missionHistory.js';
import { loadMissionRecords, saveMissionRecordForUser } from './authService.js';

export default function useMissionHistory(userId) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pending = useRef(new Map());

  useEffect(() => {
    let active = true;
    setRecords([]);
    setError(false);
    setLoading(true);
    if (!userId) {
      setLoading(false);
      return () => { active = false; };
    }
    Promise.allSettled([readMissionRecords(userId), loadMissionRecords(userId)]).then(results => {
      if (!active) return;
      const local = results[0].status === 'fulfilled' ? results[0].value : [];
      const remote = results[1].status === 'fulfilled' ? results[1].value : [];
      setRecords(current => mergeMissionRecords(remote, local, current));
      setError(results.some(result => result.status === 'rejected'));
      setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  const addRecord = useCallback(record => {
    if (!userId) return;
    pending.current.set(record.id, record);
    setRecords(current => mergeMissionRecords(current, [record]));
    Promise.all([saveMissionRecord(record, userId), saveMissionRecordForUser(userId, record)])
      .then(() => { pending.current.delete(record.id); })
      .catch(() => setError(true));
  }, [userId]);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      for (const record of pending.current.values()) {
        await Promise.all([saveMissionRecord(record, userId), saveMissionRecordForUser(userId, record)]);
        pending.current.delete(record.id);
      }
      const [saved, remote] = await Promise.all([readMissionRecords(userId), loadMissionRecords(userId)]);
      setRecords(current => mergeMissionRecords(remote, saved, current));
      setError(pending.current.size > 0);
    } catch { setError(true); }
    finally { setRetrying(false); }
  }, [userId]);

  return { records, loading, error, retrying, addRecord, retry };
}

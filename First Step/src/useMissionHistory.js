import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeMissionRecords, readMissionRecords, saveMissionRecord } from '../shared/missionHistory.js';

export default function useMissionHistory() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pending = useRef(new Map());

  useEffect(() => {
    let active = true;
    readMissionRecords().then(saved => {
      if (active) setRecords(current => mergeMissionRecords(saved, current));
    }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const addRecord = useCallback(record => {
    pending.current.set(record.id, record);
    setRecords(current => mergeMissionRecords(current, [record]));
    saveMissionRecord(record).then(() => { pending.current.delete(record.id); })
      .catch(() => setError(true));
  }, []);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      for (const record of pending.current.values()) {
        await saveMissionRecord(record);
        pending.current.delete(record.id);
      }
      const saved = await readMissionRecords();
      setRecords(current => mergeMissionRecords(saved, current));
      setError(pending.current.size > 0);
    } catch { setError(true); }
    finally { setRetrying(false); }
  }, []);

  return { records, loading, error, retrying, addRecord, retry };
}

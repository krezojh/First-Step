import { useCallback, useEffect, useRef, useState } from 'react';
import { clearMissionRecords, mergeMissionRecords, readMissionRecords, saveMissionRecord } from '../shared/missionHistory.js';
import { loadMissionRecords, saveMissionRecordForUser } from './authService.js';

// 개발자 모드: 새로고침할 때마다 이 기기의 인증 기록을 비우고 시작한다.
// 서버에 쌓인 기록은 지우지 않고 이번 세션에서만 무시하며, 새 기록도 서버로 보내지 않는다.
// 실제 사용·파일럿 전에 반드시 false로 되돌릴 것.
const DEV_RESET_HISTORY_ON_RELOAD = false;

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
    if (DEV_RESET_HISTORY_ON_RELOAD) {
      clearMissionRecords(userId).catch(() => {}).finally(() => {
        if (!active) return;
        setRecords([]);
        setLoading(false);
      });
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
    Promise.all([
      saveMissionRecord(record, userId),
      DEV_RESET_HISTORY_ON_RELOAD ? Promise.resolve() : saveMissionRecordForUser(userId, record),
    ])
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

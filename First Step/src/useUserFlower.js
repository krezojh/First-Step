import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from './authService.js';
import { cacheUserFlower, createFlowerRepository, growthStorageKey, readLegacyFlower, readUserFlower } from '../shared/userFlower.js';

const repository = () => createFlowerRepository(requireSupabase());
const deviceStorage = () => { try { return window.localStorage; } catch { return null; } };
const loadError = '꽃 정보를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.';

export default function useUserFlower(userId) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(false);
  const [revision, setRevision] = useState(0);
  const pending = useRef(null);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      if (!userId) throw new Error('다시 로그인한 뒤 꽃을 만나 주세요.');
      const repo = repository();
      let saved = await repo.load(userId);
      const legacy = readLegacyFlower(deviceStorage(), userId);
      if (!saved && legacy) {
        saved = await repo.claim(userId, null, legacy.flowerId, legacy.startedAt);
        // Preserve the old animation timer for its known owner only.
        if (saved.acquisition_method === 'legacy' && legacy.growth) {
          try {
            if (!deviceStorage()?.getItem(growthStorageKey(userId))) {
              deviceStorage()?.setItem(growthStorageKey(userId), JSON.stringify(legacy.growth));
            }
          } catch { /* Account flower still remains saved. */ }
        }
      }
      if (cancelled) return;
      setRecord(saved ? cacheUserFlower(deviceStorage(), userId, saved) : null);
    })().catch(() => {
      if (cancelled) return;
      // A saved account flower can still be visited offline. Never start a new
      // acquisition if the server lookup failed and there is no owned cache.
      setRecord(readUserFlower(deviceStorage(), userId));
      setError(userId ? loadError : '다시 로그인한 뒤 꽃을 만나 주세요.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, revision]);

  const acquire = useCallback(color => {
    if (pending.current) return pending.current;
    pending.current = (async () => {
      const saved = await repository().claim(userId, color);
      cacheUserFlower(deviceStorage(), userId, saved);
      if (active.current) { setRecord(saved); setError(''); }
      return saved;
    })().finally(() => { pending.current = null; });
    return pending.current;
  }, [userId]);

  const change = useCallback(async flowerId => {
    if (pending.current) return false;
    setChanging(true);
    try {
      pending.current = repository().change(userId, flowerId);
      const saved = await pending.current;
      cacheUserFlower(deviceStorage(), userId, saved);
      if (active.current) { setRecord(saved); setError(''); }
      return true;
    } catch {
      if (active.current) setError('꽃을 저장하지 못했어요. 연결을 확인한 뒤 다시 골라 주세요.');
      return false;
    } finally {
      pending.current = null;
      if (active.current) setChanging(false);
    }
  }, [userId]);

  const retry = useCallback(() => setRevision(value => value + 1), []);
  return { record, loading, error, changing, acquire, change, retry };
}

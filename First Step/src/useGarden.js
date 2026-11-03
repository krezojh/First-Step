import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from './authService.js';
import { createGardenRepository, createGardenSync, gardenStorageKey } from '../shared/gardenState.js';

export default function useGarden(userId, enabled) {
  const sync = useRef(null);
  const [snapshot, setSnapshot] = useState({ ready: false, error: null, conflict: false, generation: 0 });
  useEffect(() => {
    if (!enabled) return;
    let storage;
    try { storage = window.localStorage; } catch { /* Server storage can still work. */ }
    const controller = createGardenSync({ userId, storage,
      repository: { load: id => createGardenRepository(requireSupabase()).load(id),
        save: (id, pending) => createGardenRepository(requireSupabase()).save(id, pending) },
      onChange: next => setSnapshot(previous => ({ ...next,
        // Only a remote hydration remounts the simulation, never its own save ack.
        generation: previous.generation + (next.restore ? 1 : 0),
      })),
    });
    sync.current = controller;
    void controller.start();
    const flush = () => { void controller.flush(); };
    const refresh = () => { void controller.refresh(); };
    const visible = () => { if (document.hidden) flush(); else refresh(); };
    const storageChanged = event => { if (event.key === gardenStorageKey(userId)) refresh(); };
    const timer = setInterval(flush, 2000);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pagehide', flush);
    window.addEventListener('storage', storageChanged);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('storage', storageChanged);
      document.removeEventListener('visibilitychange', visible);
      // update() has already written the outbox synchronously; next login retries it.
      controller.close();
      if (sync.current === controller) sync.current = null;
    };
  }, [userId, enabled]);
  const update = useCallback(state => sync.current?.update(state), []);
  const retry = useCallback(() => sync.current?.refresh({ acceptRemote: true }), []);
  const complete = useCallback((state, record) => {
    if (!sync.current) throw new Error('정원을 불러온 뒤 다시 시도해 주세요.');
    sync.current.complete(state, record);
  }, []);
  return { ...snapshot, update, retry, complete };
}

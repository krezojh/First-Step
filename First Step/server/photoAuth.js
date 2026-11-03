import { CONSENT_VERSION } from '../shared/consents.js';
import { createClient } from '@supabase/supabase-js';

export function photoAuthSettings(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  const client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return {
    allowedOrigins: (env.APP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
    async consumeQuota(token) {
      if (!client) throw new Error('Authentication service unavailable');
      const scoped = createClient(url, key, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await scoped.rpc('reserve_photo_verification');
      if (error) throw error;
      return data === true;
    },
    async authenticate(token) {
      if (!client) throw new Error('Authentication service unavailable');
      const { data, error } = await client.auth.getUser(token);
      if (error || !data.user) return null;
      const scoped = createClient(url, key, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: consents, error: consentError } = await scoped.from('user_consents').select('document_type').eq('user_id', data.user.id).eq('document_version', CONSENT_VERSION);
      if (consentError) throw consentError;
      if (!['service', 'privacy', 'ai'].every(type => consents.some(row => row.document_type === type))) return null;
      return data.user.id;
    },
  };
}

export function createPhotoLimiter({ now = Date.now, perMinute = 10, perDay = 100, maxConcurrent = 4 } = {}) {
  const accounts = new Map();
  const active = new Set();
  return {
    enter(userId) {
      if (active.has(userId) || active.size >= maxConcurrent) return false;
      active.add(userId); return true;
    },
    leave(userId) { active.delete(userId); },
    consume(userId) {
      const time = now();
      for (const [id, row] of accounts) if (time - row.dayStart >= 86400000) accounts.delete(id);
      const row = accounts.get(userId) || { minuteStart: time, dayStart: time, minute: 0, day: 0 };
      if (time - row.minuteStart >= 60000) { row.minuteStart = time; row.minute = 0; }
      if (row.minute >= perMinute || row.day >= perDay || (!accounts.has(userId) && accounts.size >= 10000)) return false;
      row.minute++; row.day++; accounts.set(userId, row); return true;
    },
  };
}

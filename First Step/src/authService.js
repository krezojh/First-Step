import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { createMissionRepository } from '../shared/missionSync.js';

import { CONSENT_VERSION, consentPayloads } from '../shared/consents.js';
export { CONSENT_VERSION, CONSENT_DOCUMENT_TYPES } from '../shared/consents.js';
export const PROFILE_ONBOARDING_VERSION = 2;

const redirectUrl = () => {
  const configured = import.meta.env.VITE_AUTH_REDIRECT_URL?.trim();
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location.protocol !== 'file:') return window.location.origin;
  return undefined;
};

export function getAuthErrorMessage(error) {
  const message = error?.message?.toLowerCase() || '';
  if (message.includes('invalid login credentials')) return '이메일 또는 비밀번호를 확인해 주세요.';
  if (message.includes('email not confirmed')) return '먼저 이메일 인증을 완료해 주세요.';
  if (message.includes('user already registered')) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (message.includes('password should be')) return '비밀번호는 8자 이상 입력해 주세요.';
  if (message.includes('rate limit')) return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
  if (message.includes('fetch')) return '서버에 연결하지 못했어요. 네트워크를 확인해 주세요.';
  return error?.message || '잠시 후 다시 시도해 주세요.';
}

export function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase 연결 정보가 없어요. First Step/.env.local 파일을 확인해 주세요.');
  }
  return supabase;
}

export async function signUpWithEmail({ email, password, displayName }) {
  const client = requireSupabase();
  return client.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName || '' },
      ...(redirectUrl() ? { emailRedirectTo: redirectUrl() } : {}),
    },
  });
}

export async function signInWithEmail({ email, password }) {
  return requireSupabase().auth.signInWithPassword({ email, password });
}

export async function resendSignupEmail(email) {
  return requireSupabase().auth.resend({
    type: 'signup',
    email,
    options: redirectUrl() ? { emailRedirectTo: redirectUrl() } : {},
  });
}

export async function getCurrentSession() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export function onAuthStateChange(callback) {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => data.subscription.unsubscribe();
}

export async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function loadProfile(userId) {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('display_name, missing_environment, onboarding_completed_at, onboarding_version')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveProfile(userId, { displayName, environment, completedAt }) {
  const { error } = await requireSupabase().from('profiles').upsert({
    id: userId,
    display_name: displayName || null,
    missing_environment: environment,
    onboarding_completed_at: completedAt,
    onboarding_version: PROFILE_ONBOARDING_VERSION,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function saveConsents(userId, state) {
  const rows = consentPayloads(userId, state);
  const { error } = await requireSupabase().from('user_consents').upsert(rows, { onConflict: 'user_id,document_type,document_version', ignoreDuplicates: true });
  if (error) throw error;
}
export async function loadConsents(userId) {
  const { data, error } = await requireSupabase().from('user_consents').select('document_type,document_version,accepted_at').eq('user_id', userId).eq('document_version', CONSENT_VERSION);
  if (error) throw error;
  return data || [];
}

export async function loadMissionRecords(userId) {
  return createMissionRepository(requireSupabase()).load(userId);
}

export async function saveMissionRecordForUser(userId, record) {
  return createMissionRepository(requireSupabase()).save(userId, record);
}

import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export const CONSENT_DOCUMENT_TYPES = ['service', 'privacy', 'ai'];
export const CONSENT_VERSION = import.meta.env.VITE_CONSENT_VERSION?.trim() || null;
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

export async function saveConsents(userId, acceptedAt) {
  if (!CONSENT_VERSION) return { skipped: true };
  const rows = CONSENT_DOCUMENT_TYPES.map(documentType => ({
    user_id: userId,
    document_type: documentType,
    document_version: CONSENT_VERSION,
    accepted_at: acceptedAt,
  }));
  const { error } = await requireSupabase().from('user_consents').upsert(rows);
  if (error) throw error;
  return { skipped: false };
}

export async function loadMissionRecords(userId) {
  const { data, error } = await requireSupabase()
    .from('mission_completions')
    .select('id, mission_id, kind, title, method, completed_at')
    .eq('user_id', userId)
    .order('completed_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(row => ({
    id: row.id,
    missionId: row.mission_id,
    kind: row.kind,
    title: row.title,
    method: row.method,
    completedAt: row.completed_at,
    photo: null,
  }));
}

export async function saveMissionRecordForUser(userId, record) {
  const { error } = await requireSupabase().from('mission_completions').upsert({
    id: record.id,
    user_id: userId,
    mission_id: record.missionId,
    kind: record.kind,
    title: record.title,
    method: record.method,
    completed_at: record.completedAt,
  });
  if (error) throw error;
}

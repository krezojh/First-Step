export function verificationEndpoint(env) {
  const base = (env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
  const supabase = (env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const headers = supabase && base.startsWith(`${supabase}/functions/v1/`) && env.VITE_SUPABASE_ANON_KEY
    ? { apikey: env.VITE_SUPABASE_ANON_KEY } : {};
  return { base, headers };
}

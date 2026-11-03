import { currentConsentVersions, hasCurrentConsents } from './consents.js';
export const ONBOARDING_STORAGE_KEY = 'first-step:onboarding:v1';
export const ONBOARDING_VERSION = 2;

export const TERM_IDS = ['service', 'privacy', 'ai'];
export const ENVIRONMENT_IDS = ['window', 'sunlight', 'plant'];

export const createOnboardingState = () => ({
  version: ONBOARDING_VERSION,
  step: 'terms',
  terms: Object.fromEntries(TERM_IDS.map(id => [id, false])),
  termsAcceptedAt: null,
  consentVersions: {},
  consentsPending: false,
  pendingEmail: null,
  account: null,
  environment: null,
  completedAt: null,
});

export function normalizeOnboardingState(value) {
  const fallback = createOnboardingState();
  if (!value || typeof value !== 'object' || value.version !== ONBOARDING_VERSION) return fallback;

  const terms = Object.fromEntries(TERM_IDS.map(id => [id, value.terms?.[id] === true]));
  const account = value.account && typeof value.account === 'object' && typeof value.account.email === 'string'
    ? {
        userId: typeof value.account.userId === 'string' ? value.account.userId : null,
        email: value.account.email,
        displayName: typeof value.account.displayName === 'string' ? value.account.displayName : '',
        mode: value.account.mode === 'login' ? 'login' : 'signup',
        authenticatedAt: typeof value.account.authenticatedAt === 'string' ? value.account.authenticatedAt : null,
      }
    : null;
  const environment = Array.isArray(value.environment)
    ? value.environment.filter(id => ENVIRONMENT_IDS.includes(id))
    : value.environment === 'none' ? [] : null;
  const termsAcceptedAt = typeof value.termsAcceptedAt === 'string' ? value.termsAcceptedAt : null;
  const pendingEmail = typeof value.pendingEmail === 'string' ? value.pendingEmail : null;
  const completedAt = typeof value.completedAt === 'string' ? value.completedAt : null;

  const consentVersions = value.consentVersions || {};
  const consentsPending = value.consentsPending === true;
  const termsAccepted = hasCurrentConsents({ terms, termsAcceptedAt, consentVersions });
  let step = 'terms';
  if (termsAccepted) step = 'account';
  if (termsAccepted && pendingEmail && !account) step = 'verify';
  if (termsAccepted && account) step = 'environment';
  if (termsAccepted && account && environment !== null && completedAt) step = 'complete';

  return { version: ONBOARDING_VERSION, step, terms, termsAcceptedAt, consentVersions, consentsPending, pendingEmail, account, environment, completedAt };
}

export function getResumeStep(state) {
  return normalizeOnboardingState(state).step;
}

export function setTerms(state, terms) {
  return normalizeOnboardingState({ ...state, terms, termsAcceptedAt: null, consentVersions: {}, consentsPending: false, step: 'terms' });
}

export function acceptTerms(state, now = new Date()) {
  const normalized = normalizeOnboardingState(state);
  if (!TERM_IDS.every(id => normalized.terms[id])) return normalized;
  return { ...normalized, step: 'account', termsAcceptedAt: now.toISOString(), consentVersions: currentConsentVersions(), consentsPending: true };
}

export function authenticate(state, account, now = new Date()) {
  const normalized = normalizeOnboardingState(state);
  return {
    ...normalized,
    step: 'environment',
    pendingEmail: null,
    account: {
      userId: typeof account.userId === 'string' ? account.userId : null,
      email: account.email.trim().toLowerCase(),
      displayName: account.displayName?.trim() || '',
      mode: account.mode === 'login' ? 'login' : 'signup',
      authenticatedAt: now.toISOString(),
    },
  };
}

export function waitForEmailVerification(state, email) {
  const normalized = normalizeOnboardingState(state);
  return { ...normalized, step: 'verify', pendingEmail: email.trim().toLowerCase() };
}

export function clearPendingVerification(state) {
  return normalizeOnboardingState({ ...state, pendingEmail: null, step: 'account' });
}

export function completeOnboarding(state, environment, now = new Date()) {
  const normalized = normalizeOnboardingState(state);
  if (!normalized.account || !Array.isArray(environment)) return normalized;
  return {
    ...normalized,
    step: 'complete',
    environment: environment.filter(id => ENVIRONMENT_IDS.includes(id)),
    completedAt: now.toISOString(),
  };
}

export function readOnboardingState(storage) {
  try {
    const saved = storage?.getItem(ONBOARDING_STORAGE_KEY);
    return normalizeOnboardingState(saved ? JSON.parse(saved) : null);
  } catch {
    return createOnboardingState();
  }
}

export function writeOnboardingState(storage, state) {
  try { storage?.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state)); }
  catch { /* The flow still works when storage is unavailable. */ }
}

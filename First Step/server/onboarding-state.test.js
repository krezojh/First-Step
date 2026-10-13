import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptTerms,
  authenticate,
  completeOnboarding,
  createOnboardingState,
  getResumeStep,
  normalizeOnboardingState,
  readOnboardingState,
  setTerms,
  waitForEmailVerification,
  writeOnboardingState,
} from '../shared/onboardingState.js';

const allTerms = { service: true, privacy: true, ai: true };
const now = new Date('2026-10-13T08:00:00.000Z');

test('a first visit and malformed storage start at required terms', () => {
  assert.equal(getResumeStep(createOnboardingState()), 'terms');
  assert.equal(normalizeOnboardingState({ version: 99, completedAt: now.toISOString() }).step, 'terms');
  assert.equal(readOnboardingState({ getItem: () => '{broken' }).step, 'terms');
});

test('agreement, account and survey advance one durable step at a time', () => {
  let state = setTerms(createOnboardingState(), allTerms);
  state = acceptTerms(state, now);
  assert.equal(getResumeStep(state), 'account');
  assert.equal(state.termsAcceptedAt, now.toISOString());

  state = authenticate(state, { userId: 'user-1', email: ' User@Example.com ', displayName: ' 새싹 ', mode: 'signup', password: 'must-not-save' }, now);
  assert.equal(getResumeStep(state), 'environment');
  assert.equal(state.account.email, 'user@example.com');
  assert.equal(state.account.userId, 'user-1');
  assert.equal(state.account.displayName, '새싹');
  assert.equal('password' in state.account, false);

  state = completeOnboarding(state, ['window', 'unknown'], now);
  assert.equal(getResumeStep(state), 'complete');
  assert.deepEqual(state.environment, ['window']);
});

test('selecting 해당 없음 is stored as an answered empty selection', () => {
  let state = acceptTerms(setTerms(createOnboardingState(), allTerms), now);
  state = authenticate(state, { email: 'returning@example.com', mode: 'login' }, now);
  state = completeOnboarding(state, [], now);
  assert.equal(state.step, 'complete');
  assert.deepEqual(state.environment, []);
});

test('email confirmation is a resumable step and passwords never enter saved state', () => {
  let state = acceptTerms(setTerms(createOnboardingState(), allTerms), now);
  state = waitForEmailVerification(state, ' NEW@Example.com ');
  assert.equal(getResumeStep(state), 'verify');
  assert.equal(state.pendingEmail, 'new@example.com');
  assert.equal(JSON.stringify(state).includes('password'), false);

  state = authenticate(state, { email: state.pendingEmail, mode: 'signup' }, now);
  assert.equal(getResumeStep(state), 'environment');
  assert.equal(state.pendingEmail, null);
});

test('completed signed-in users resume as complete after storage round trip', () => {
  const memory = new Map();
  const storage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
  };
  let state = acceptTerms(setTerms(createOnboardingState(), allTerms), now);
  state = authenticate(state, { email: 'returning@example.com', mode: 'login' }, now);
  state = completeOnboarding(state, ['sunlight', 'plant'], now);
  writeOnboardingState(storage, state);
  const restored = readOnboardingState(storage);
  assert.equal(restored.step, 'complete');
  assert.deepEqual(restored.environment, ['sunlight', 'plant']);
});

test('older unscoped browser state is reset instead of being assigned to another account', () => {
  const legacy = {
    version: 1,
    terms: allTerms,
    termsAcceptedAt: now.toISOString(),
    account: { email: 'old@example.com', mode: 'signup' },
    environment: ['window'],
    completedAt: now.toISOString(),
  };
  assert.equal(normalizeOnboardingState(legacy).step, 'terms');
  assert.equal(normalizeOnboardingState(legacy).account, null);
});

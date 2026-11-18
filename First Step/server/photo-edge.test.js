import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoHandler } from '../supabase/functions/_shared/photoHandler.js';
import { photoAuthSettings } from '../supabase/functions/_shared/photoAuth.js';
import { CONSENT_VERSION } from '../shared/consents.js';
import { verificationEndpoint } from '../shared/verificationEndpoint.js';

const image = 'data:image/jpeg;base64,/9j/AA==';
const payload = { image, missionId: 'drink' };
const origin = 'http://localhost:5173';
function setup(overrides = {}) {
  const calls = [];
  const handler = createPhotoHandler({ apiKey: 'secret-do-not-disclose', provider: 'openrouter', allowedOrigins: [origin],
    authenticate: async token => { calls.push(['auth', token]); return token === 'valid' ? 'alice' : null; },
    consumeQuota: async token => { calls.push(['quota', token]); return true; },
    fetchImpl: async () => { calls.push(['ai']); return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"verdict":"accepted"}' } }] }) }; },
    ...overrides });
  const request = (body = payload, { path = '/first-step-api/api/verify-photo', method = 'POST', headers = {}, ...options } = {}) => handler(new Request(`https://edge.example${path}`, {
    method, headers: { Origin: origin, Authorization: 'Bearer valid', 'Content-Type': 'application/json', ...headers },
    ...(method === 'GET' || method === 'OPTIONS' ? {} : { body: JSON.stringify(body) }), ...options,
  }));
  return { calls, request };
}

test('Edge validates session, reserves DB quota, then calls AI; legacy water route still works', async () => {
  const { request, calls } = setup();
  for (const path of ['/first-step-api/api/verify-photo', '/first-step-api/api/verify-water', '/api/verify-photo']) {
    const response = await request(payload, { path });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { verdict: 'accepted' });
  }
  assert.deepEqual(calls, Array.from({ length: 3 }, () => [['auth', 'valid'], ['quota', 'valid'], ['ai']]).flat());
});

test('Edge accepts the current window-view mission without reverting to the older criteria', async () => {
  const { request } = setup({ fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /At night a mostly dark view is acceptable/);
    assert.equal(body.temperature, 0);
    return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"verdict":"accepted"}' } }] }) };
  } });
  const response = await request({ image, missionId: 'windowview' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { verdict: 'accepted' });
});

test('public health/config and CORS preflight never authenticate or call AI', async () => {
  const { request, calls } = setup();
  assert.equal((await request(null, { method: 'GET', path: '/first-step-api/health' })).status, 200);
  const config = await request(null, { method: 'GET', path: '/first-step-api/api/verification-config' });
  assert.deepEqual(await config.json(), { provider: 'OpenRouter' });
  const preflight = await request(null, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204); assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /apikey/);
  assert.deepEqual(calls, []);
});

test('Edge blocks missing/invalid sessions, disallowed origins, methods and lookalike routes', async () => {
  for (const [options, status] of [
    [{ headers: { Authorization: '' } }, 401], [{ headers: { Authorization: 'Bearer expired' } }, 401],
    [{ headers: { Origin: 'https://hostile.example' } }, 403],
    [{ path: '/prefix/first-step-api/api/verify-photo' }, 404],
    [{ path: '/first-step-api/api/verification-config' }, 405], [{ method: 'GET' }, 405],
  ]) {
    const { request, calls } = setup(); const response = await request(payload, options);
    assert.equal(response.status, status); assert.ok(calls.every(([kind]) => kind === 'auth'));
  }
});

test('invalid JSON, mission, JPEG and oversized bodies do not reserve quota or call AI', async () => {
  for (const [body, options, status] of [
    [null, {}, 400], [{ ...payload, missionId: '__proto__' }, {}, 400], [{ ...payload, image: 'data:image/jpeg;base64,AAAA' }, {}, 400],
    [payload, { body: '{' }, 400], [payload, { headers: { 'Content-Type': 'text/plain' } }, 415],
    [payload, { headers: { 'Content-Length': String(3 * 1024 * 1024 + 1) } }, 413],
    [payload, { body: 'x'.repeat(3 * 1024 * 1024 + 1) }, 413],
  ]) {
    const { request, calls } = setup(); const response = await request(body, options);
    assert.equal(response.status, status); assert.deepEqual(calls, [['auth', 'valid']]);
  }
});

test('slow uploads time out and release the account concurrency slot', async () => {
  const { request, calls } = setup({ bodyTimeoutMs: 10 });
  let cancelled = false;
  const response = await request(payload, { body: new ReadableStream({ cancel() { cancelled = true; } }), duplex: 'half' });
  assert.equal(response.status, 408); assert.ok(cancelled);
  assert.deepEqual(calls, [['auth', 'valid']]);
  assert.equal((await request()).status, 200);
});

test('missing, exhausted or unavailable persistent quotas fail closed before AI', async () => {
  for (const [consumeQuota, status] of [[undefined, 503], [async () => false, 429], [async () => { throw Error('private database detail'); }, 503]]) {
    const { request, calls } = setup({ consumeQuota }); const response = await request();
    assert.equal(response.status, status); assert.ok(!JSON.stringify(await response.json()).includes('private database detail'));
    assert.deepEqual(calls, [['auth', 'valid']]);
  }
});

test('separate Edge instances both use the durable quota; local concurrency prevents duplicates', async () => {
  let reservations = 0; let aiCalls = 0; let release;
  const settings = { consumeQuota: async () => ++reservations === 1, fetchImpl: async () => { aiCalls++; await new Promise(resolve => { release = resolve; }); return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"verdict":"accepted"}' } }] }) }; } };
  const first = setup(settings); const second = setup(settings);
  const pending = first.request();
  while (!release) await new Promise(resolve => setImmediate(resolve));
  assert.equal((await first.request()).status, 429);
  assert.equal((await second.request()).status, 429);
  release(); assert.equal((await pending).status, 200); assert.equal(aiCalls, 1); assert.equal(reservations, 2);
});

test('provider and authentication errors never disclose server secrets', async () => {
  for (const overrides of [
    { authenticate: async () => { throw Error('secret-do-not-disclose'); } },
    { fetchImpl: async () => { throw Error('secret-do-not-disclose'); } },
    { fetchImpl: async () => ({ ok: false, status: 402 }) },
  ]) {
    const response = await setup(overrides).request(); assert.ok(response.status >= 500);
    assert.ok(!(await response.text()).includes('secret-do-not-disclose'));
  }
});

test('Edge authentication requires the verified user and all current consent documents', async () => {
  for (const [documents, authenticated] of [[['service', 'privacy', 'ai'], true], [['service', 'privacy'], false]]) {
    const queries = [];
    const client = { auth: { getUser: async token => ({ data: { user: token === 'valid' ? { id: 'alice' } : null }, error: null }) },
      from: () => ({ select: () => ({ eq: (...args) => { queries.push(args); return { eq: (...version) => { queries.push(version); return Promise.resolve({ data: documents.map(document_type => ({ document_type })), error: null }); } }; } }) }),
      rpc: async () => ({ data: true, error: null }) };
    const settings = photoAuthSettings({ SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'public' }, () => client);
    assert.equal(await settings.authenticate('expired'), null);
    assert.equal(await settings.authenticate('valid'), authenticated ? 'alice' : null);
    assert.deepEqual(queries, [['user_id', 'alice'], ['document_version', CONSENT_VERSION]]);
    assert.equal(await settings.consumeQuota('valid'), true);
  }
});

test('client adds public apikey only for its own Supabase function; local dev stays same-origin', () => {
  const env = { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: 'public' };
  assert.deepEqual(verificationEndpoint(env), { base: '', headers: {} });
  const base = `${env.VITE_SUPABASE_URL}/functions/v1/first-step-api`;
  assert.deepEqual(verificationEndpoint({ ...env, VITE_API_BASE_URL: base + '/' }), { base, headers: { apikey: 'public' } });
  assert.deepEqual(verificationEndpoint({ ...env, VITE_API_BASE_URL: 'https://other.example' }).headers, {});
});

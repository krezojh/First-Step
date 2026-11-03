// Runs against a local, mocked Supabase transport. No real account or API keys.
// Install Chromium with `npx playwright install chromium`, or set
// FIRST_STEP_BROWSER_CHANNEL=chrome to use an existing Chrome installation.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { emptyGarden } from '../shared/gardenState.js';
import { checkResponsiveLayout } from './check-responsive-layout.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const remote = new Map();
const missions = new Map();
const initial = { ...emptyGarden(), stage: 2, growthStartedAt: Date.now() - 4 * 3600000,
  given: { water: 1, sun: 0, air: 0, soil: 0 },
  supplying: { water: true, sun: false, air: false, soil: false },
  resources: { water: 37.125, sun: 100, air: 70, soil: 25 },
  doneMissions: { water: [], sun: [], air: ['breathe'], soil: ['bed'] } };
remote.set('alice', { user_id: 'alice', revision: 1, mutation_id: 'initial', state: initial });
missions.set('alice', [{ id: 'consumed', mission_id: 'drink', kind: 'water', title: '물 마시기', method: 'photo', completed_at: new Date().toISOString() }]);
let activeUser = 'alice';
let offline = false;
const errors = [];
const harness = server => server.middlewares.use('/__persistence_test', async (_request, response) => {
  const html = await server.transformIndexHtml('/__persistence_test', `<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"></head><div id="root"></div>
    <script type="module">
      import '/src/index.css';
      import React from 'react'; import { createRoot } from 'react-dom/client';
      import TabApp from '/src/TabApp.jsx';
      const root = createRoot(document.getElementById('root'));
      window.showAccount = id => root.render(React.createElement(TabApp, { userId: id, onSignOut() {} }));
      window.renderForReview = element => root.render(element);
      window.reviewReact = React;
      window.showAccount(${JSON.stringify(activeUser)});
    </script></html>`);
  response.setHeader('Content-Type', 'text/html'); response.end(html);
});
const vite = await createServer({ root, configFile: false, envDir: false,
  plugins: [react(), { name: 'persistence-test-harness', configureServer(server) { harness(server); } }],
  define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:54321'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('test-only-placeholder') },
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.FIRST_STEP_BROWSER_CHANNEL ? { channel: process.env.FIRST_STEP_BROWSER_CHANNEL } : {}) });
  const mock = async context => {
    await context.route('http://127.0.0.1:54321/**', async route => {
      if (offline) return route.abort('failed');
      const request = route.request();
      const url = new URL(request.url());
      const respond = (json, status = 200) => route.fulfill({ status, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(json) });
      if (request.method() === 'OPTIONS') return respond(null);
      const userId = url.searchParams.get('user_id')?.replace('eq.', '') ?? activeUser;
      if (url.pathname.endsWith('/user_flowers')) return respond({ user_id: userId, flower_id: 'crocus', initial_flower_id: 'crocus',
        initial_stage: 0, acquired_color: 'blue', acquisition_method: 'photo', acquired_at: '2026-10-01T00:00:00Z' });
      if (url.pathname.endsWith('/user_gardens')) return respond(remote.get(userId) ?? null);
      if (url.pathname.endsWith('/mission_completions')) {
        if (request.method() === 'POST') {
          const body = request.postDataJSON();
          const rows = missions.get(body.user_id) ?? [];
          if (!rows.some(row => row.id === body.id)) rows.push(body);
          missions.set(body.user_id, rows);
          return respond(null, 201);
        }
        return respond(missions.get(userId) ?? []);
      }
      if (url.pathname.endsWith('/save_user_garden')) {
        const body = request.postDataJSON(); const old = remote.get(activeUser);
        if (body.p_user_id !== activeUser) return respond({ code: '42501', message: 'Account changed' }, 403);
        if (old?.mutation_id === body.p_mutation_id) return respond([old]);
        if ((old?.revision ?? 0) !== body.p_expected_revision) return respond({ code: '40001', message: 'Garden revision conflict' }, 409);
        const row = { user_id: activeUser, state: body.p_state, revision: (old?.revision ?? 0) + 1, mutation_id: body.p_mutation_id };
        const rows = missions.get(activeUser) || [];
        for (const completion of body.p_completions || []) { assert.equal(completion.user_id, activeUser); assert.equal(completion.photo, undefined); if (!rows.some(entry => entry.id === completion.id)) rows.push(completion); }
        missions.set(activeUser, rows);
        remote.set(activeUser, row); return respond([row]);
      }
      return respond({ message: 'Unexpected mock request' }, 500);
    });
  };
  const context = await browser.newContext({ viewport: { width: 430, height: 900 } });
  await mock(context);
  const page = await context.newPage();
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const url = `${vite.resolvedUrls.local[0]}__persistence_test`;
  const snapshot = () => page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:alice'))?.state);
  const waitFor = async fn => {
    const limit = Date.now() + 10000;
    while (!(await fn())) { if (Date.now() > limit) throw Error('Browser check timed out'); await new Promise(resolve => setTimeout(resolve, 50)); }
  };
  await page.goto(url);
  await page.locator('.stage-label').waitFor().catch(async error => {
    console.error('Mocked test page:', await page.locator('body').innerText()); throw error;
  });
  assert.match(await page.locator('.stage-label').innerText(), /줄기/);
  await page.getByRole('button', { name: /^물 37%/ }).waitFor();
  assert.equal((await snapshot()).supplying.water, true);
  assert.equal((await snapshot()).given.water, 1);
  // Consumed historical completions must not refill the water vessel.
  assert.equal((await snapshot()).resources.water, 37.125);
  await page.getByRole('button', { name: /^미션$/ }).click();
  assert.equal(await page.getByRole('img', { name: '물 공급 완료', exact: true }).count(), 1);
  await page.getByRole('button', { name: /^꽃$/ }).click();
  // Sun supply drains in real animation frames, then pauses on reload.
  await page.getByRole('button', { name: /^햇빛 100%/ }).click();
  await waitFor(async () => (await snapshot()).resources.sun < 90);
  await page.reload(); await page.locator('.stage-label').waitFor();
  const restored = await snapshot();
  assert.ok(restored.resources.sun > 0 && restored.resources.sun < 100);
  assert.equal(restored.supplying.sun, true);
  assert.equal(restored.growthStartedAt, initial.growthStartedAt);
  assert.equal(restored.resources.water, 37.125);
  console.log('PASS: mounted UI restores stage, supply counts, partial balances, paused supply and consumed missions');

  // Offline changes survive a full reload and eventually reach the server.
  offline = true;
  await page.keyboard.press('w');
  await waitFor(async () => (await snapshot()).given.water === 2);
  await page.reload(); await page.locator('.stage-label').waitFor();
  assert.equal((await snapshot()).given.water, 2);
  assert.equal((await snapshot()).resources.water, 0);
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitFor(() => remote.get('alice').state.given.water === 2);
  console.log('PASS: offline outbox survives reload and synchronizes without replenishing spent resources');

  // Simulate a completion that was committed locally before its upload failed.
  await page.evaluate(async () => {
    const { saveMissionRecord } = await import('/shared/missionHistory.js');
    await saveMissionRecord({ id: 'failed-note', missionId: 'diary', kind: 'sun', title: '오늘 기록', method: 'note',
      completedAt: new Date().toISOString(), photo: 'device-only' }, 'alice');
  });
  await page.reload(); await page.locator('.stage-label').waitFor();
  await waitFor(() => missions.get('alice').some(row => row.id === 'failed-note'));
  const uploaded = missions.get('alice').find(row => row.id === 'failed-note');
  assert.equal(uploaded.method, 'note'); assert.equal(uploaded.photo, undefined);
  console.log('PASS: completion upload failure is recovered after reload, without sending private content');

  // A clean browser has no local state at all.
  const freshContext = await browser.newContext({ viewport: { width: 430, height: 900 } });
  await mock(freshContext);
  const fresh = await freshContext.newPage();
  fresh.on('pageerror', error => errors.push(error.message));
  await fresh.goto(url); await fresh.locator('.stage-label').waitFor();
  assert.match(await fresh.locator('.stage-label').innerText(), /줄기/);
  await fresh.getByRole('button', { name: /^물 0%/ }).waitFor();
  await freshContext.close();
  console.log('PASS: a second device restores the account from Supabase');

  activeUser = 'bob';
  await page.evaluate(() => window.showAccount('bob'));
  await waitFor(async () => (await page.locator('.stage-label').innerText()).includes('씨앗'));
  await page.getByRole('button', { name: /^물 0%/ }).waitFor();
  await waitFor(() => Boolean(remote.get('bob')));
  assert.equal(remote.get('bob').state.stage, 0);
  activeUser = 'alice';
  await page.evaluate(() => window.showAccount('alice'));
  await waitFor(async () => (await page.locator('.stage-label').innerText()).includes('줄기'));
  assert.equal((await snapshot()).given.water, 2);
  console.log('PASS: account switching isolates garden state');

  await waitFor(async () => !await page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:alice')).pending));
  // 줄기→봉오리는 세 장을 여섯 시간에 걸쳐 그린다 (GROWTH_HOURS[2] = 6). 두 시간이면 한 장
  const growthStart = Date.now() - 2 * 3600000;
  const grown = { ...emptyGarden(), stage: 3, growthStartedAt: growthStart };
  const previous = remote.get('alice');
  remote.set('alice', { user_id: 'alice', revision: previous.revision + 1, mutation_id: 'remote-growth', state: grown });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => (await page.locator('.stage-label').innerText()).includes('봉오리'));
  await page.locator('img[src$="crocus6.webp"]').waitFor();
  await page.reload(); await page.locator('img[src$="crocus6.webp"]').waitFor();
  assert.equal((await snapshot()).growthStartedAt, growthStart);
  await page.clock.setSystemTime(new Date(growthStart + 6 * 3600000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('img[src$="crocus8.webp"]').waitFor();
  assert.equal((await snapshot()).growthStartedAt, growthStart);
  console.log('PASS: focus sync and real growth frames resume from the original timestamp across reloads');

  await waitFor(async () => !await page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:alice')).pending));
  const readyToAdvance = { ...emptyGarden(), stage: 1, growthStartedAt: growthStart,
    given: { water: 2, sun: 1, air: 1, soil: 1 }, advanceAt: growthStart };
  remote.set('alice', { user_id: 'alice', revision: remote.get('alice').revision + 1, mutation_id: 'ready-to-advance', state: readyToAdvance });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => (await page.locator('.stage-label').innerText()).includes('줄기'));
  assert.deepEqual((await snapshot()).given, emptyGarden().given);
  console.log('PASS: an expired persisted stage-transition deadline advances exactly once');
  // Exercise the CURRENT App → MissionVerify path, including its durable reward.
  activeUser = 'review-ui';
  await page.evaluate(() => window.showAccount('review-ui'));
  await page.locator('.stage-label').waitFor();
  await page.getByRole('button', { name: '미션', exact: true }).click();
  await page.getByRole('button', { name: /^물 0%/ }).click();
  await page.locator('.care-panel .mission-item').first().click();
  await page.locator('dialog[open]').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.closest('dialog') !== null), true);
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.closest('dialog') !== null), true); }
  await page.keyboard.press('Escape'); await page.locator('dialog[open]').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.closest('.mission-item') !== null), true);
  await page.locator('.care-panel .mission-item').first().click();
  await page.locator('dialog[open]').waitFor();
  offline = true; await page.keyboard.press('1');
  await waitFor(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:review-ui')).completions || [])).length === 1);
  const durableCompletion = await page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:review-ui')).completions[0]);
  await page.reload(); await page.locator('.stage-label').waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('first-step:garden:v1:review-ui')).state.resources.water), 100);
  await page.getByRole('button', { name: '기록', exact: true }).click();
  await page.getByRole('heading', { name: durableCompletion.title, exact: true }).waitFor();
  offline = false; await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitFor(() => (missions.get(activeUser) || []).some(row => row.id === durableCompletion.id));
  assert.equal(missions.get(activeUser).filter(row => row.id === durableCompletion.id).length, 1);
  console.log('PASS: actual mission modal traps/restores focus, Escape closes it, and completion + reward survive offline reload together');
  activeUser = 'review-bloom';
  remote.set(activeUser, { user_id: activeUser, revision: 1, mutation_id: 'bloom', state: { ...emptyGarden(), stage: 5, growthStartedAt: Date.now() - 20 * 3600000 } });
  await page.evaluate(() => window.showAccount('review-bloom')); await page.locator('.stage-label').waitFor();
  await page.getByRole('button', { name: '기록', exact: true }).click();
  assert.match(await page.locator('.fs-growth li[aria-current="step"]').innerText(), /^만개(?:\n현재 단계)?$/);
  assert.equal(await page.locator('.fs-growth li').count(), 6);
  await page.getByRole('button', { name: '나', exact: true }).click();
  assert.ok((await page.locator('.fs-profile-card').innerText()).includes('만개'));
  await page.getByRole('button', { name: '약관과 개인정보 안내', exact: true }).click();
  await page.locator('dialog[open]').waitFor();
  assert.ok((await page.locator('dialog').innerText()).includes('rezonance@kaist.ac.kr'));
  await page.keyboard.press('Escape');
  console.log('PASS: full bloom has the same label across garden, journal and profile; policies are available after login');
  let photoCalls = 0;
  await context.route('**/api/verification-config', route => route.fulfill({ json: { provider: 'OpenAI' } }));
  await context.route('**/api/verify-photo', route => {
    assert.equal(route.request().headers().authorization, 'Bearer local-test-session');
    const body = route.request().postDataJSON(); assert.equal(body.missionId, 'drink'); assert.ok(body.image.startsWith('data:image/jpeg;base64,'));
    photoCalls++;
    return route.fulfill({ status: photoCalls === 1 ? 401 : 200, json: photoCalls === 1 ? { message: '다시 로그인해 주세요.' } : { verdict: 'accepted' } });
  });
  await page.evaluate(async () => {
    const React = window.reviewReact;
    const { MissionVerify } = await import('/src/VerifyMissions.jsx');
    const { RESOURCE_MISSIONS } = await import('/shared/missions.js');
    const { supabase } = await import('/src/supabaseClient.js');
    window.originalGetSession = supabase.auth.getSession;
    supabase.auth.getSession = async () => ({ data: { session: { access_token: 'local-test-session' } } });
    window.photoDone = 0;
    window.renderForReview(React.createElement(MissionVerify, { userId: 'review-ai', kind: 'water', mission: RESOURCE_MISSIONS.water.items.find(item => item.id === 'drink'), onDone() { window.photoDone++; }, onClose() { window.renderForReview(React.createElement('p', null, 'closed')); } }));
  });
  const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#55aadd' } }).jpeg().toBuffer();
  await page.locator('dialog[open] input[type="file"]').first().setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await page.getByRole('status').filter({ hasText: '다시 로그인해 주세요.' }).waitFor();
  assert.equal(await page.evaluate(() => window.photoDone), 0);
  await page.locator('dialog[open] input[type="file"]').first().setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await page.getByRole('button', { name: '다 했어요', exact: true }).click();
  assert.equal(await page.evaluate(() => window.photoDone), 1); assert.equal(photoCalls, 2);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const { supabase } = await import('/src/supabaseClient.js'); supabase.auth.getSession = window.originalGetSession; });
  console.log('PASS: current photo UI sends the session token, keeps authentication failure retryable and completes only after acceptance');
  await checkResponsiveLayout({ browser, mock, remote, url, setActiveUser: id => { activeUser = id; } });
  activeUser = 'alice';
  assert.deepEqual(errors, []);
  console.log('PASS: no browser runtime errors');
  await context.close();
} finally {
  await browser?.close();
  await vite.close();
}

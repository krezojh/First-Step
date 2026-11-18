// Isolated browser integration test: no live accounts, images, or database writes.
const { chromium, expect } = require(process.env.PLAYWRIGHT_MODULE || 'playwright/test');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const appDir = path.resolve(__dirname, '..');
const users = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const mapping = { red: 'anemone', green: 'daisy', blue: 'crocus' };

(async () => {
  const output = process.env.FLOWER_VERIFY_OUTPUT || await fs.mkdtemp(path.join(os.tmpdir(), 'first-flower-'));
  await fs.mkdir(output, { recursive: true });
  process.chdir(appDir);
  const { build, preview } = await import(pathToFileURL(path.join(appDir, 'node_modules/vite/dist/node/index.js')));
  await build({ root: appDir, logLevel: 'error', plugins: [{
    name: 'isolated-flower-account-fixture', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/main.jsx')) return `
        import React, { useState } from 'react'; import { createRoot } from 'react-dom/client';
        import './index.css'; import TabApp from './TabApp.jsx';
        import { prepareLegacyFlowerMigration } from '../shared/userFlower.js';
        prepareLegacyFlowerMigration(localStorage);
        function Fixture() {
          const [userId, setUserId] = useState(localStorage.getItem('test-user') || '${users[0]}');
          window.switchFlowerUser = id => { localStorage.setItem('test-user', id); setUserId(id); };
          return <TabApp userId={userId} onSignOut={() => setUserId(null)} />;
        }
        createRoot(document.getElementById('root')).render(<React.StrictMode><Fixture /></React.StrictMode>);
      `;
      if (id.endsWith('/src/authService.js')) return `
        import { createClient } from '@supabase/supabase-js';
        const client = createClient('https://flower-test.invalid', 'publishable-test', { auth: { persistSession: false, autoRefreshToken: false } });
        export function requireSupabase() { return client; }
        export async function getCurrentSession() { return null; }
        export async function loadMissionRecords() { return []; }
        export async function saveMissionRecordForUser() {}
      `;
    },
  }], build: { outDir: path.join(output, 'app'), emptyOutDir: false } });
  const server = await preview({ root: appDir, build: { outDir: path.join(output, 'app') }, preview: { host: '127.0.0.1', port: 5187, strictPort: true } });
  let browser;
  try {
    browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), headless: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Seoul' });
    await context.addInitScript(() => {
      window.createdPhotoUrls = [];
      window.revokedPhotoUrls = [];
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = blob => { const url = create(blob); window.createdPhotoUrls.push(url); return url; };
      URL.revokeObjectURL = url => { window.revokedPhotoUrls.push(url); revoke(url); };
    });
    const page = await context.newPage();
    const errors = [], requests = [], records = new Map(), gardens = new Map();
    let failSave = false, failLoad = false;
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.hostname === '127.0.0.1') return route.continue();
      if (url.hostname !== 'flower-test.invalid') { errors.push(`Unexpected remote request: ${url.hostname}`); return route.abort(); }
      const method = request.method();
      if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const payload = request.postDataJSON();
      requests.push({ path: url.pathname, method, payload });
      const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data) });
      const userId = await page.evaluate(() => localStorage.getItem('test-user')) || users[0];
      if (url.pathname.endsWith('/user_gardens')) {
        expect(url.searchParams.get('user_id')).toBe(`eq.${userId}`);
        return reply(gardens.get(userId) || null);
      }
      if (url.pathname.endsWith('/rpc/save_user_garden')) {
        expect(payload.p_user_id).toBe(userId);
        const previous = gardens.get(userId);
        if (previous?.mutation_id === payload.p_mutation_id) return reply([previous]);
        expect(payload.p_expected_revision).toBe(previous?.revision || 0);
        const garden = { user_id: userId, revision: (previous?.revision || 0) + 1,
          mutation_id: payload.p_mutation_id, state: payload.p_state };
        gardens.set(userId, garden);
        return reply([garden]);
      }
      if (url.pathname.endsWith('/rpc/claim_first_flower')) {
        if (failSave) { failSave = false; return reply({ message: 'Temporary save failure' }, 503); }
        if (!records.has(userId)) records.set(userId, {
          user_id: userId, flower_id: payload.p_legacy_flower_id || mapping[payload.p_color],
          initial_flower_id: payload.p_legacy_flower_id || mapping[payload.p_color], initial_stage: 0,
          acquired_color: payload.p_color, acquisition_method: payload.p_legacy_flower_id ? 'legacy' : 'photo',
          acquired_at: payload.p_legacy_acquired_at || new Date().toISOString(),
        });
        return reply([records.get(userId)]);
      }
      if (url.pathname.endsWith('/user_flowers')) {
        const scopedUser = url.searchParams.get('user_id')?.replace(/^eq\./, '');
        expect(scopedUser).toBe(userId);
        if (failLoad && method === 'GET') return reply({ message: 'Offline' }, 503);
        if (method === 'PATCH') {
          expect(Object.keys(payload)).toEqual(['flower_id']);
          const updated = { ...records.get(userId), ...payload };
          records.set(userId, updated);
          return reply(updated);
        }
        return reply(records.has(userId) ? [records.get(userId)] : []);
      }
      errors.push(`Unexpected API: ${url.pathname}`);
      return reply({}, 404);
    });
    const nav = name => page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('button', { name, exact: true });
    const capture = async (fill, width = 500, height = 350, centerFill = null) => {
      const png = await page.evaluate(({ fill, width, height, centerFill }) => {
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = fill; ctx.fillRect(0, 0, width, height);
        if (fill === 'mixed') { ctx.fillStyle = '#e02030'; ctx.fillRect(0, 0, width / 2, height); ctx.fillStyle = '#20c040'; ctx.fillRect(width / 2, 0, width / 2, height); }
        if (fill === 'expanded-band') {
          ctx.fillStyle = '#2040e0'; ctx.fillRect(0, 0, width, height);
          ctx.fillStyle = '#e02030'; ctx.fillRect(width * 0.36, height * 0.3, width * 0.28, height * 0.4);
        }
        if (centerFill) { ctx.fillStyle = centerFill; ctx.fillRect(width * 0.2, height * 0.2, width * 0.6, height * 0.6); }
        return canvas.toDataURL('image/png').split(',')[1];
      }, { fill, width, height, centerFill });
      await page.getByLabel('색 찾기 사진').setInputFiles({ name: 'color.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await expect(page.locator('.fs-color-roi')).toBeVisible();
      const photo = await page.locator('.fs-color-photo').boundingBox();
      const roi = await page.locator('.fs-color-roi').boundingBox();
      expect(Math.abs(roi.width / photo.width - 0.6)).toBeLessThan(0.01);
      expect(Math.abs(roi.height / photo.height - 0.6)).toBeLessThan(0.01);
      expect(Math.abs(roi.x - photo.x - photo.width * 0.2)).toBeLessThan(1);
      expect(Math.abs(roi.y - photo.y - photo.height * 0.2)).toBeLessThan(1);
    };
    const switchUser = async id => { await page.evaluate(id => window.switchFlowerUser(id), id); };
    await page.goto('http://127.0.0.1:5187/');
    await expect(page.getByRole('heading', { name: '마음에 드는 색을 찾아볼까요?' })).toBeVisible();
    await expect(page.getByRole('button', { name: /고르기/ })).toHaveCount(0);
    await page.screenshot({ path: path.join(output, '01-color-discovery.png') });
    for (const width of [320, 390, 412]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.locator('.fs-first-flower').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [fill, message] of [['#eeeeee', '흐리거나'], ['mixed', '여러 색']]) {
      await capture(fill);
      await expect(page.getByRole('status')).toContainText(message);
      await expect(page.getByRole('button', { name: /씨앗 받고/ })).toHaveCount(0);
    }
    for (const [fill, flower] of [['#ff8c00', '아네모네'], ['#ff69b4', '아네모네'],
      ['#dc00dc', '아네모네'], ['#ffff00', '데이지'], ['#80ff00', '데이지'],
      ['#8000ff', '크로커스'], ['#00ffff', '크로커스']]) {
      await capture(fill);
      await expect(page.getByRole('status')).toContainText(`${flower} 씨앗`);
      await expect(page.getByRole('button', { name: `${flower} 씨앗 받고 키우기` })).toBeVisible();
    }
    await capture('expanded-band');
    await expect(page.getByRole('status')).toContainText('크로커스 씨앗');
    expect(records.size).toBe(0);
    // Corrupt images are rejected and release their temporary blob URL.
    await page.getByLabel('색 찾기 사진').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await expect(page.getByRole('status')).toContainText('사진을 열기 어려워요');
    // The blue exterior must not influence the red central region.
    await capture('#2040e0', 500, 350, '#e02030');
    await expect(page.getByRole('status')).toContainText('아네모네 씨앗');
    // A cancelled native picker does not erase a good result.
    await page.getByLabel('색 찾기 사진').setInputFiles([]);
    await expect(page.getByRole('status')).toContainText('아네모네 씨앗');
    await page.screenshot({ path: path.join(output, '02-red-seed-found.png') });
    expect(records.size).toBe(0);
    failSave = true;
    await page.getByRole('button', { name: '아네모네 씨앗 받고 키우기' }).click();
    await expect(page.getByRole('status')).toContainText('아직 저장하지 못했어요');
    expect(records.size).toBe(0);
    const claimsBefore = requests.filter(r => r.path.endsWith('claim_first_flower')).length;
    await page.getByRole('button', { name: '아네모네 씨앗 받고 키우기' }).evaluate(button => { button.click(); button.click(); });
    await expect(page.getByRole('region', { name: '꽃을 돌보는 정원 · 씨앗' })).toBeVisible();
    expect(records.get(users[0]).flower_id).toBe('anemone');
    expect(requests.filter(r => r.path.endsWith('claim_first_flower')).length).toBe(claimsBefore + 1);
    expect(await page.evaluate(() => window.createdPhotoUrls.every(url => window.revokedPhotoUrls.includes(url)))).toBe(true);
    await page.screenshot({ path: path.join(output, '03-seed-garden.png') });
    await expect.poll(() => gardens.get(users[0])?.state.stage).toBe(0);
    const seed = gardens.get(users[0]);
    gardens.set(users[0], {
      ...seed, revision: seed.revision + 1, mutation_id: 'remote-sprout',
      state: { ...seed.state, stage: 1, growthStartedAt: Date.now() - 24 * 3600000 },
    });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('region', { name: '꽃을 돌보는 정원 · 새싹' })).toBeVisible();
    await expect(page.locator('img[src$="anemone2.webp"]')).toHaveCount(1);
    await page.evaluate(() => { window.originalGarden = document.querySelector('.garden-scene'); });
    await nav('나').click();
    await page.getByRole('button', { name: '꽃 바꾸기', exact: true }).click();
    await page.getByRole('button', { name: '데이지 고르기' }).click();
    await expect(page.locator('img[src$="bellis2.webp"]')).toHaveCount(1);
    await expect(page.getByRole('region', { name: '꽃을 돌보는 정원 · 새싹' })).toBeVisible();
    expect(await page.evaluate(() => window.originalGarden === document.querySelector('.garden-scene'))).toBe(true);
    expect(records.get(users[0]).initial_flower_id).toBe('anemone');
    await page.reload();
    await nav('나').click();
    await expect(page.locator('.fs-profile-card')).toContainText('데이지');
    // Offline known-account reload uses its cache, with a retry notice.
    failLoad = true;
    await page.reload();
    await expect(page.locator('.fs-flower-sync')).toContainText('다시 연결', { timeout: 20000 });
    await expect(page.getByRole('navigation')).toBeVisible();
    // Unknown account + failed load must never open acquisition or inherit Alice.
    await switchUser(users[1]);
    await expect(page.getByRole('button', { name: '다시 불러오기' })).toBeVisible({ timeout: 20000 });
    await expect(page.getByLabel('색 찾기 사진')).toHaveCount(0);
    failLoad = false;
    await page.getByRole('button', { name: '다시 불러오기' }).click();
    await expect(page.getByLabel('색 찾기 사진')).toHaveCount(1);
    await capture('#20b040', 300, 500);
    await expect(page.getByRole('status')).toContainText('데이지 씨앗');
    await page.getByRole('button', { name: '데이지 씨앗 받고 키우기' }).click();
    await expect(page.getByRole('region', { name: '꽃을 돌보는 정원 · 씨앗' })).toBeVisible();
    expect(records.get(users[1]).initial_flower_id).toBe('daisy');
    await switchUser(users[2]);
    await expect(page.getByLabel('색 찾기 사진')).toHaveCount(1);
    await capture('#2040e0');
    await expect(page.getByRole('status')).toContainText('크로커스 씨앗');
    await page.getByRole('button', { name: '크로커스 씨앗 받고 키우기' }).click();
    await expect(page.getByRole('region', { name: '꽃을 돌보는 정원 · 씨앗' })).toBeVisible();
    expect(records.get(users[2]).initial_flower_id).toBe('crocus');
    await switchUser(users[0]);
    await nav('나').click();
    await expect(page.locator('.fs-profile-card')).toContainText('데이지');
    // Real legacy migration path keeps a known owner's previous flower/date.
    const legacyUser = '44444444-4444-4444-8444-444444444444';
    await page.evaluate(id => {
      localStorage.removeItem('first-step:legacy-flower:v1');
      localStorage.setItem('first-step:onboarding:v1', JSON.stringify({ account: { userId: id } }));
      localStorage.setItem('first-step:flower', '"crocus"');
      localStorage.setItem('first-step:started-at', '"2026-10-13T00:00:00Z"');
      localStorage.setItem('test-user', id);
    }, legacyUser);
    await page.reload();
    await nav('나').click();
    await expect(page.locator('.fs-profile-card')).toContainText('크로커스');
    expect(records.get(legacyUser).acquisition_method).toBe('legacy');
    expect(records.get(legacyUser).acquired_at).toBe('2026-10-13T00:00:00Z');
    expect(await page.evaluate(() => localStorage.getItem('first-step:flower'))).toBe('"crocus"');
    // Only metadata crosses the network or enters persistent browser storage.
    for (const request of requests.filter(r => r.method === 'POST')) {
      expect(request.path).toMatch(/(?:claim_first_flower|save_user_garden)$/);
      if (request.path.endsWith('claim_first_flower')) {
        expect(Object.keys(request.payload).sort()).toEqual(['p_color', 'p_legacy_acquired_at', 'p_legacy_flower_id']);
      } else {
        expect(Object.keys(request.payload).sort()).toEqual(['p_completions', 'p_expected_revision', 'p_mutation_id', 'p_state', 'p_user_id']);
        expect(request.payload.p_completions).toEqual([]);
        expect(JSON.stringify(request.payload)).not.toMatch(/data:image|blob:|color\.png/);
      }
    }
    const persisted = await page.evaluate(() => JSON.stringify(localStorage));
    expect(persisted).not.toMatch(/data:image|blob:|color\.png/);
    expect(errors).toEqual([]);
    const report = { passed: true, colors: Object.keys(mapping), extendedHues: true, roi: 'central 60% per dimension', roiPreviewMatchesAnalysis: true, mixedAndLowColorRetry: true, corruptImage: true,
      saveFailureRetryWithoutRecapture: true, doubleClickSingleRequest: true, seedGarden: true, existingFlowerChangeAndGrowth: true,
      reload: true, offlineCache: true, failedLookupBlocksAcquisition: true, accountIsolation: true, noPhotoUploadOrPersistence: true,
      blobUrlsReleased: true, pickerCancellation: true, legacyMigration: true, widths: [320, 390, 412], browserErrors: errors, database: 'isolated mock; live SQL migration not executed' };
    await fs.writeFile(path.join(output, 'verification.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ output, ...report }, null, 2));
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

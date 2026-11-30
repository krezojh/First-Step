// Actual TabApp and actual migrated PostgreSQL sticker RPCs behind local transport.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startStickerPreview } from './preview-stickers.mjs';

const preview = await startStickerPreview({ port: 5180 });
const output = process.env.FIRST_STEP_SCREENSHOT_DIR || fileURLToPath(new URL('../test-results/stickers/', import.meta.url));
await mkdir(output, { recursive: true });
const errors = [], external = [], checks = [];
let browser;
const pass = text => { checks.push(text); console.log(`PASS: ${text}`); };
const until = async fn => {
  const deadline = Date.now() + 10000;
  while (!await fn()) {
    if (Date.now() > deadline) throw new Error('Sticker browser assertion timed out');
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};
try {
  browser = await chromium.launch({ headless: true, channel: process.env.FIRST_STEP_BROWSER_CHANNEL || 'chrome' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(preview.url + '/') || /^(data|blob):/.test(url)) return route.continue();
    external.push(url); return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const launch = () => page.getByRole('button', { name: '응원 스티커', exact: true });
  const dialog = () => page.getByRole('dialog', { name: '마음을 전해요', exact: true });
  const open = async () => { await launch().click(); await dialog().waitFor(); };
  const close = () => dialog().getByRole('button', { name: '닫기', exact: true }).click();
  const received = async () => { await open(); await dialog().getByRole('button', { name: '받은 마음', exact: true }).click(); };
  const placed = () => page.locator('.fs-sticker-layer .fs-sticker-placed:not(.fs-sticker-preview)');
  await page.goto(preview.url);
  await launch().waitFor();
  const icon = await launch().boundingBox();
  const scene = await page.locator('.garden-scene').boundingBox();
  assert.ok(icon.x > scene.x + scene.width / 2 && icon.y < scene.y + 80);
  await page.screenshot({ path: join(output, '01-gift-icon.png') });
  pass('flower screen exposes a clickable gift icon at the top right');
  await open();
  await dialog().getByLabel('내 닉네임').fill('테스트정원');
  await dialog().getByRole('button', { name: '등록하고 참여하기', exact: true }).click();
  await dialog().getByText('5 / 5', { exact: true }).waitFor();
  pass('nickname registration enables participation with five daily gifts');
  await dialog().getByRole('button', { name: '랜덤 선물', exact: true }).click();
  await dialog().getByText('선물할 수 있는 친구가 아직 없어요. 새로운 정원을 만나보세요.', { exact: true }).waitFor();
  await dialog().getByRole('button', { name: '새로운 정원 만나기', exact: true }).click();
  await page.locator('.fs-sticker-target').waitFor();
  await dialog().getByRole('button', { name: '친구 등록', exact: true }).click();
  await until(async () => await dialog().getByRole('button', { name: '꽃 보기', exact: true }).count() === 1);
  const friend = (await page.locator('.fs-sticker-target strong').innerText()).replace(/의 꽃$/, '');
  await dialog().getByRole('button', { name: '랜덤 선물', exact: true }).click();
  await page.locator('.fs-sticker-target strong').getByText(`${friend}의 꽃`, { exact: true }).waitFor();
  await dialog().getByRole('button', { name: '햇살', exact: true }).click();
  await dialog().getByRole('button', { name: '스티커 선물하기', exact: true }).click();
  await dialog().getByText('4 / 5', { exact: true }).waitFor();
  pass('empty-friend guidance, recommendation, friend registration and random gift work');
  for (let left = 3; left >= 0; left--) {
    await dialog().getByRole('button', { name: '랜덤 선물', exact: true }).click();
    await page.locator('.fs-sticker-target').waitFor();
    await dialog().getByRole('button', { name: '스티커 선물하기', exact: true }).click();
    await dialog().getByText(`${left} / 5`, { exact: true }).waitFor();
  }
  await dialog().getByRole('button', { name: '랜덤 선물', exact: true }).click();
  await page.locator('.fs-sticker-target').waitFor();
  assert.equal(await dialog().getByRole('button', { name: '스티커 선물하기', exact: true }).isDisabled(), true);
  // Bypass the UI to verify the sixth gift is also refused by the real SQL RPC.
  const sixth = await page.evaluate(async nickname => {
    const { supabase } = await import('/src/supabaseClient.js');
    return supabase.rpc('encouragement_stickers', { p_action: 'send', p_nickname: nickname, p_sticker: 'heart', p_request_id: crypto.randomUUID() });
  }, friend);
  assert.match(sixth.error.message, /daily_limit/);
  await page.screenshot({ path: join(output, '02-daily-limit.png') });
  pass('five sends exhaust the allowance; sixth send is blocked by both UI and database');
  await dialog().getByRole('button', { name: '받은 마음', exact: true }).click();
  assert.equal(await dialog().getByRole('button', { name: '붙이기', exact: true }).count(), 2);
  await page.screenshot({ path: join(output, '03-received-stickers.png') });
  await dialog().getByRole('button', { name: '붙이기', exact: true }).first().click();
  const tools = () => page.locator('.fs-sticker-tools');
  await tools().waitFor();
  assert.equal(await tools().getByRole('button', { name: '붙이기', exact: true }).isDisabled(), true);
  const hit = await page.locator('.fs-sticker-hit').boundingBox();
  await page.locator('.fs-sticker-hit').click({ position: { x: hit.width * .3, y: hit.height * .35 } });
  await tools().getByRole('button', { name: '붙이기', exact: true }).click();
  await until(async () => await placed().count() === 1);
  const firstPosition = await placed().first().getAttribute('style');
  await page.reload();
  await until(async () => await placed().count() === 1);
  assert.equal(await placed().first().getAttribute('style'), firstPosition);
  await page.screenshot({ path: join(output, '04-placed-after-reload.png') });
  pass('received sticker placement persists through a real page reload');
  await received();
  await dialog().getByRole('button', { name: '위치 수정', exact: true }).click();
  await tools().getByRole('button', { name: '오른쪽', exact: true }).click();
  await tools().getByRole('button', { name: '아래', exact: true }).click();
  await tools().getByRole('button', { name: '붙이기', exact: true }).click();
  await until(async () => await placed().count() === 1);
  assert.notEqual(await placed().first().getAttribute('style'), firstPosition);
  await received();
  await dialog().getByRole('button', { name: '위치 수정', exact: true }).click();
  await tools().getByRole('button', { name: '떼기', exact: true }).click();
  await launch().waitFor();
  assert.equal(await placed().count(), 0);
  await page.reload();
  await received();
  assert.equal(await dialog().getByRole('button', { name: '붙이기', exact: true }).count(), 2);
  pass('moving and removing persist; removal keeps the sticker in the received collection');
  await dialog().getByRole('button', { name: '붙이기', exact: true }).first().click();
  await tools().getByRole('button', { name: '왼쪽', exact: true }).click();
  await tools().getByRole('button', { name: '취소', exact: true }).click();
  assert.equal(await placed().count(), 0);
  await dialog().getByRole('button', { name: '보내는 마음', exact: true }).click();
  await dialog().getByRole('button', { name: '참여 끄기', exact: true }).click();
  await dialog().getByText('참여를 켜면 다른 정원과 마음을 나눌 수 있어요.', { exact: true }).waitFor();
  await dialog().getByRole('button', { name: '참여 켜기', exact: true }).click();
  await dialog().getByLabel('친구의 닉네임').fill('없는정원');
  await dialog().getByRole('button', { name: '찾기', exact: true }).click();
  await dialog().getByText('만날 수 있는 정원이 없어요.', { exact: true }).waitFor();
  await dialog().getByLabel('친구의 닉네임').fill(friend);
  await dialog().getByRole('button', { name: '찾기', exact: true }).click();
  await page.locator('.fs-sticker-target').waitFor();
  pass('cancel leaves placement unchanged; participation toggle and nickname lookup work');
  await close();
  for (const [width, height] of [[320, 568], [390, 844], [430, 932], [844, 390], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    await open();
    const box = await dialog().boundingBox();
    assert.ok(box.x >= -1 && box.x + box.width <= width + 1 && box.y >= -1 && box.y + box.height <= height + 1, `${width}x${height}: dialog fits`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    assert.equal(await launch().evaluate(el => el === document.activeElement), true);
  }
  pass('320/390/430px mobile, landscape and desktop dialogs fit; Escape restores focus');
  let unavailable = true;
  await context.route('**/__sticker_test_api/rest/v1/rpc/encouragement_stickers', route => unavailable
    ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'test outage' }) })
    : route.continue());
  await page.reload(); await open();
  await dialog().getByText('스티커 정보를 불러오지 못했어요.', { exact: true }).waitFor();
  unavailable = false;
  await dialog().getByRole('button', { name: '다시 불러오기', exact: true }).click();
  await dialog().getByText('0 / 5', { exact: true }).waitFor();
  pass('failed state load offers a working retry');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  pass('no browser runtime errors or external service requests');
  await writeFile(join(output, 'results.json'), JSON.stringify({ checks, errors, external, database: 'in-memory PGlite; all tracked migrations; no production DB', screenshots: output }, null, 2));
} catch (error) {
  console.error(error);
  if (browser) for (const context of browser.contexts()) for (const page of context.pages()) {
    console.error((await page.locator('body').innerText()).slice(0, 5000));
    await page.screenshot({ path: join(output, 'failure.png') });
  }
  process.exitCode = 1;
} finally { await browser?.close(); await preview.close(); }

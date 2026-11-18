import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyGarden } from '../shared/gardenState.js';

// Check visible geometry in the real TabApp, with the shared mocked account API.
// Resizing the same page also exercises browser chrome changes and rotation.
export async function checkResponsiveLayout({ browser, mock, remote, url, setActiveUser }) {
  const context = await browser.newContext({ viewport: { width: 430, height: 900 }, isMobile: true, hasTouch: true });
  await mock(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const viewports = [[280, 640], [320, 480], [320, 568], [360, 640], [360, 780], [375, 667],
    [390, 844], [412, 915], [430, 932], [540, 720], [768, 1024], [844, 390], [667, 320]];
  const checkGeometry = async label => {
    const geometry = await page.evaluate(() => {
      const box = el => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
      };
      const app = document.querySelector('.app-shell');
      return {
        viewport: { width: innerWidth, height: innerHeight },
        shell: box(document.querySelector('.fs-shell')), nav: box(document.querySelector('.fs-bottom-nav')),
        quota: box(document.querySelector('.stage-quota')), panel: box(document.querySelector('.care-panel')),
        appWidth: app.clientWidth, scrollWidth: app.scrollWidth,
        cells: [...document.querySelectorAll('.resource-cell')].map(el => ({
          cell: box(el), badge: box(el.querySelector('.resource-badge')),
          name: box(el.querySelector('.resource-name')), amount: box(el.querySelector('.resource-amount')),
        })),
      };
    });
    const { viewport, shell, nav, quota, panel, cells } = geometry;
    assert.ok(Math.abs(shell.width - Math.min(440, viewport.width)) < 1, `${label}: shell uses available width`);
    assert.ok(Math.abs(nav.bottom - viewport.height) < 1, `${label}: navigation stays at viewport bottom`);
    assert.ok(geometry.scrollWidth <= geometry.appWidth + 1, `${label}: no horizontal overflow`);
    assert.equal(cells.length, 4);
    for (const { cell, badge, name, amount } of cells) {
      assert.ok(cell.top >= quota.bottom - 1, `${label}: badge row overlaps stage card`);
      assert.ok(cell.bottom <= panel.top + 1, `${label}: badge row overlaps mission card`);
      assert.ok(badge.width >= 43 && badge.height >= 43, `${label}: badge remains a usable touch target`);
      assert.ok(Math.abs(badge.width - badge.height) < 1, `${label}: badge stays square`);
      assert.ok(badge.bottom <= name.top + 1 && name.bottom <= amount.top + 1, `${label}: labels do not overlap`);
      assert.ok(amount.bottom <= cell.bottom + 1, `${label}: amount is not clipped`);
      assert.ok(badge.left >= shell.left && badge.right <= shell.right, `${label}: badge stays inside screen`);
    }
    for (let i = 0; i < cells.length; i += 1) {
      for (let j = i + 1; j < cells.length; j += 1) {
        const a = cells[i].cell, b = cells[j].cell;
        assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1,
          `${label}: resource cells overlap`);
      }
    }
    await page.locator('.care-panel .mission-item').last().scrollIntoViewIfNeeded();
    const last = await page.locator('.care-panel .mission-item').last().boundingBox();
    assert.ok(last.y >= 0 && last.y + last.height <= nav.top + 1, `${label}: last mission is reachable above navigation`);
  };
  try {
    await page.goto(url);
    for (const stage of [0, 2, 5]) {
      const userId = `layout-${stage}`;
      setActiveUser(userId);
      remote.set(userId, { user_id: userId, revision: 1, mutation_id: 'layout',
        state: { ...emptyGarden(), stage, growthStartedAt: stage >= 2 ? Date.now() : null } });
      await page.evaluate(id => window.showAccount(id), userId);
      await page.getByRole('region', { name: /^꽃을 돌보는 정원 · / }).waitFor();
      await page.getByRole('button', { name: '미션', exact: true }).tap();
      const canvases = await page.locator('.resource-badge canvas').elementHandles();
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        await checkGeometry(`stage ${stage}, ${width}x${height}, recommendations`);
        if (process.env.FIRST_STEP_SCREENSHOT_DIR && stage === 0 &&
          ((width === 360 && height === 640) || (width === 390 && height === 844) || (width === 844 && height === 390))) {
          await mkdir(process.env.FIRST_STEP_SCREENSHOT_DIR, { recursive: true });
          await page.locator('.app-shell').evaluate(el => { el.scrollTop = 0; });
          await page.screenshot({ path: join(process.env.FIRST_STEP_SCREENSHOT_DIR, `recommendations-${width}x${height}.png`) });
        }
        await page.getByRole('button', { name: /^공기 0%/ }).tap();
        await page.getByRole('button', { name: '공기 미션 닫기', exact: true }).waitFor();
        await checkGeometry(`stage ${stage}, ${width}x${height}, open missions`);
        if (process.env.FIRST_STEP_SCREENSHOT_DIR && stage === 0 && width === 360 && height === 640) {
          await mkdir(process.env.FIRST_STEP_SCREENSHOT_DIR, { recursive: true });
          await page.locator('.app-shell').evaluate(el => { el.scrollTop = 0; });
          await page.screenshot({ path: join(process.env.FIRST_STEP_SCREENSHOT_DIR, 'missions-360x640.png') });
        }
        await page.getByRole('button', { name: '공기 미션 닫기', exact: true }).tap();
        await page.getByRole('button', { name: '공기 미션 닫기', exact: true }).waitFor({ state: 'detached' });
      }
      assert.ok(await canvases[0].evaluate(el => el.isConnected), 'resizing preserves the canvas animation node');
      await page.setViewportSize({ width: 390, height: 700 });
      const safeArea = await page.addStyleTag({ content: '.fs-bottom-nav { --fs-nav-height: 96px; }' });
      await checkGeometry(`stage ${stage}, extra home-indicator space`);
      await safeArea.evaluate(el => el.remove());
      await page.getByRole('button', { name: '꽃', exact: true }).tap();
      assert.ok(await canvases[0].evaluate(el => el.isConnected), 'tab changes preserve the canvas animation node');
      const strip = await page.locator('.badge-layer').boundingBox();
      assert.ok(strip.x >= 0 && strip.x + strip.width <= 390, 'flower badge strip fits screen');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: ${viewports.length} viewport sizes × 3 stages × closed/open mission panels, rotation, scrolling and safe-area space`);
  } finally {
    await context.close();
  }
}

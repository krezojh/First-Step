// Real React hooks and browser media playback; no account or external services.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

const files = ['01-click.wav', '02-water.wav', '03-air.wav', '04-soil.wav', '05-sun.wav', '06-growth.wav'];
const durations = [0.34, 0.99, 1.42, 1.28, 1.52, 2.65];
const primaryTrack = '/first-step/audio/geoffharvey-the-tree-of-life-fantasy-rpg-392751.mp3';
const fallbackTrack = '/first-step/audio/forest-whisper-theme.ogg';
const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, envDir: false, base: '/first-step/',
  cacheDir: 'node_modules/.vite-soundscape',
  plugins: [react(), { name: 'soundscape-test', configureServer(server) {
    server.middlewares.use('/first-step/__soundscape_test', async (_request, response) => {
      const html = await server.transformIndexHtml('/first-step/__soundscape_test', `<!doctype html>
        <html><body><div id="root"></div><script type="module">
          import React from 'react';
          import { createRoot } from 'react-dom/client';
          import useSoundscape from '/src/useSoundscape.js';
          const root = createRoot(document.getElementById('root'));
          function Harness() {
            const api = useSoundscape();
            window.soundscape = api;
            React.useEffect(() => { document.body.dataset.ready = 'true'; }, []);
            return React.createElement(React.Fragment, null,
              React.createElement('button', { id: 'music', onClick: () => api.changeMusic(!api.musicEnabled) }, 'music'),
              React.createElement('button', { id: 'effects', onClick: () => api.setEffectsEnabled(!api.effectsEnabled) }, 'effects'),
              React.createElement('button', { id: 'outside' }, 'outside'),
              React.createElement('div', { className: 'fs-shell' },
                React.createElement('button', { id: 'click' }, 'click'),
                React.createElement('button', { id: 'disabled', disabled: true }, 'disabled'),
                ...['water', 'air', 'soil', 'sun', 'growth'].map(kind => React.createElement('button',
                  { id: kind, key: kind, onClick: () => api.playEffect(kind) }, kind))));
          }
          window.unmountSoundscape = () => root.unmount();
          root.render(React.createElement(React.StrictMode, null, React.createElement(Harness)));
        </script></body></html>`);
      response.setHeader('Content-Type', 'text/html');
      response.end(html);
    });
  } }], server: { host: '127.0.0.1', port: 0, hmr: false },
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.FIRST_STEP_BROWSER_CHANNEL ? { channel: process.env.FIRST_STEP_BROWSER_CHANNEL } : {}) });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.audioCalls = [];
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.audioCalls.push({ src: this.src, audio: this });
      if (window.rejectEffects && this.src.endsWith('.wav')) return Promise.reject(new Error('Playback blocked'));
      return original.call(this);
    };
  });
  const url = `${vite.resolvedUrls.local[0]}__soundscape_test`;
  const ready = () => page.waitForFunction(() => document.body.dataset.ready === 'true').catch(async error => {
    console.error('Harness errors:', errors, await page.locator('body').innerText());
    throw error;
  });
  const calls = () => page.evaluate(() => window.audioCalls.map(call => new URL(call.src).pathname));
  await page.goto(url); await ready();
  assert.deepEqual(await page.evaluate(() => [window.soundscape.musicEnabled, window.soundscape.effectsEnabled]), [false, true]);
  assert.deepEqual(await calls(), []);

  // Fetch and decode every real WAV through a non-root deployment base.
  const decoded = await page.evaluate(async names => {
    const context = new AudioContext();
    try {
      return await Promise.all(names.map(async name => {
        const response = await fetch(`/first-step/audio/effects/${name}`);
        if (!response.ok) throw Error(`Missing WAV: ${name}`);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        return { channels: buffer.numberOfChannels, duration: buffer.duration };
      }));
    } finally { await context.close(); }
  }, files);
  decoded.forEach((item, index) => {
    assert.equal(item.channels, 2);
    assert.ok(Math.abs(item.duration - durations[index]) < 0.002);
  });
  console.log('PASS: all six bundled WAVs decode from a deployment subpath');

  await page.locator('#outside').click();
  await page.evaluate(() => document.getElementById('disabled').click());
  assert.deepEqual(await calls(), []);
  await page.locator('#click').click();
  await page.waitForFunction(() => window.audioCalls[0].audio.currentTime > 0);
  await page.waitForFunction(() => !window.audioCalls[0].audio.hasAttribute('src'));
  assert.deepEqual(await calls(), ['/first-step/audio/effects/01-click.wav']);
  for (const kind of ['water', 'air', 'soil', 'sun', 'growth']) await page.locator(`#${kind}`).click();
  assert.deepEqual((await calls()).slice(1), files.slice(1).flatMap(file => [
    '/first-step/audio/effects/01-click.wav', `/first-step/audio/effects/${file}`,
  ]));
  await page.evaluate(() => { window.soundscape.playEffect('water'); window.soundscape.playEffect('water'); });
  assert.equal(await page.evaluate(() => window.audioCalls.at(-1).audio !== window.audioCalls.at(-2).audio), true);
  await page.waitForFunction(() => window.audioCalls.slice(-2).every(call => call.audio.currentTime > 0 && !call.audio.paused));
  console.log('PASS: button/resource/growth triggers play files and repeated rewards overlap');

  await page.locator('#effects').click();
  await page.waitForFunction(() => !window.soundscape.effectsEnabled);
  assert.equal(await page.evaluate(() => window.audioCalls.every(call => call.audio.paused && !call.audio.hasAttribute('src'))), true);
  const mutedCount = (await calls()).length;
  await page.locator('#growth').click();
  assert.equal((await calls()).length, mutedCount);
  await page.locator('#music').click();
  await page.waitForFunction(() => window.soundscape.musicEnabled);
  await page.waitForFunction(path => window.audioCalls.some(call =>
    new URL(call.src).pathname === path && call.audio.currentTime > 0 && !call.audio.paused), primaryTrack);
  assert.ok(!(await calls()).includes(fallbackTrack));
  assert.equal(await page.evaluate(() => window.audioCalls.at(-1).audio.loop && window.audioCalls.at(-1).audio.volume === 0.2), true);
  // Reload with the MP3 unavailable to verify the fallback separately.
  await page.route(`**${primaryTrack}`, route => route.fulfill({ status: 404, body: '' }));
  await page.reload(); await ready();
  assert.deepEqual(await page.evaluate(() => [window.soundscape.musicEnabled, window.soundscape.effectsEnabled]), [true, false]);
  await page.locator('#outside').click();
  await page.waitForFunction(path => window.audioCalls.some(call =>
    new URL(call.src).pathname === path && call.audio.currentTime > 0 && !call.audio.paused), fallbackTrack);
  await page.locator('#music').click();
  await page.waitForFunction(() => !window.soundscape.musicEnabled);
  assert.equal(await page.evaluate(() => window.audioCalls.every(call => call.audio.paused)), true);
  console.log('PASS: bundled MP3 plays first, fallback plays after a load error, and preferences persist independently');

  await page.locator('#effects').click();
  await page.evaluate(() => { window.rejectEffects = true; window.soundscape.playEffect('soil'); });
  await page.waitForFunction(() => !window.audioCalls.at(-1).audio.hasAttribute('src'));
  await page.evaluate(() => { window.rejectEffects = false; window.soundscape.playEffect('growth'); });
  await page.waitForFunction(() => window.audioCalls.at(-1).audio.currentTime > 0);
  await page.evaluate(() => window.unmountSoundscape());
  assert.equal(await page.evaluate(() => window.audioCalls.every(call => call.audio.paused && !call.audio.hasAttribute('src'))), true);
  assert.deepEqual(errors, []);
  console.log('PASS: blocked playback, completed voices and StrictMode/unmount clean up without errors');
} finally {
  if (browser) await browser.close();
  await vite.close();
}

// Explicitly isolated preview: real React UI + actual sticker SQL in PGlite.
// The other garden endpoints are in-memory transport mocks, not production APIs.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { emptyGarden } from '../shared/gardenState.js';
import { createStickerDb, TEST_USERS } from './sticker-test-db.mjs';

export async function startStickerPreview({ port = 5178 } = {}) {
  const database = await createStickerDb();
  const { db, rpc, place, withUser } = database;
  const [me, sunny, butterfly, resting] = TEST_USERS;
  await rpc(sunny, 'register', '햇살친구');
  await rpc(butterfly, 'register', '나비정원');
  await rpc(resting, 'register', '쉬는정원');
  await rpc(resting, 'disable');
  const initial = { ...emptyGarden(), stage: 5, growthStartedAt: Date.now() - 72 * 3600000 };
  let garden = { user_id: me, state: initial, revision: 1, mutation_id: 'preview-initial' };
  const origin = `http://127.0.0.1:${port}`;
  let welcomeSent = false;
  const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false, envDir: false, cacheDir: 'node_modules/.vite-stickers',
    define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(`${origin}/__sticker_test_api`),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('local-preview-placeholder') },
    plugins: [react(), { name: 'isolated-sticker-preview', configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url, origin);
        const reply = (data, status = 200) => {
          response.statusCode = status;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(data));
        };
        if (url.pathname.startsWith('/__sticker_test_api/')) {
          try {
            const chunks = [];
            for await (const chunk of request) chunks.push(chunk);
            const text = Buffer.concat(chunks).toString();
            const body = text ? JSON.parse(text) : {};
            const route = url.pathname.replace('/__sticker_test_api/rest/v1/', '');
            if (route === 'rpc/encouragement_stickers' && request.method === 'POST') {
              const data = await rpc(me, body.p_action, body.p_nickname, body.p_sticker, body.p_request_id);
              if (body.p_action === 'register' && !welcomeSent) {
                welcomeSent = true;
                await rpc(sunny, 'send', data.nickname, 'heart', crypto.randomUUID());
                await rpc(butterfly, 'send', data.nickname, 'butterfly', crypto.randomUUID());
                return reply(await rpc(me, 'state'));
              }
              return reply(data);
            }
            if (route === 'rpc/place_encouragement_sticker' && request.method === 'POST') {
              return reply(await place(me, body.p_gift_id, body.p_x, body.p_y));
            }
            if (route === 'user_flowers' && request.method === 'GET') {
              return reply(await withUser(me, async tx => (await tx.query('select * from user_flowers')).rows[0]));
            }
            if (route === 'user_gardens' && request.method === 'GET') return reply(garden);
            if (route === 'mission_completions' && request.method === 'GET') return reply([]);
            if (route === 'rpc/save_user_garden' && request.method === 'POST') {
              if (body.p_user_id !== me) return reply({ message: 'Account changed', code: '42501' }, 403);
              if (garden.mutation_id === body.p_mutation_id) return reply([garden]);
              if (garden.revision !== body.p_expected_revision) return reply({ message: 'Garden revision conflict', code: '40001' }, 409);
              // Missions are outside this preview's scope; never pretend to save a completion.
              if (body.p_completions?.length) return reply({ message: 'Sticker preview only: mission completion is unavailable' }, 400);
              garden = { user_id: me, state: body.p_state, revision: garden.revision + 1, mutation_id: body.p_mutation_id };
              return reply([garden]);
            }
            return reply({ message: `Unsupported local preview route: ${route}` }, 404);
          } catch (error) { return reply({ message: error.message, code: error.code || 'P0001' }, 400); }
        }
        if (url.pathname === '/') {
          const html = await server.transformIndexHtml('/', `<!doctype html><html lang="ko"><head>
            <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
            <title>First Step · 스티커 테스트</title></head><body><div id="root"></div>
            <script type="module">
              import '/src/index.css';
              import React from 'react'; import { createRoot } from 'react-dom/client';
              import TabApp from '/src/TabApp.jsx';
              createRoot(document.getElementById('root')).render(React.createElement(TabApp,
                { userId: '${me}', onSignOut() { window.location.reload(); } }));
            </script></body></html>`);
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          // Even a mistaken future URL cannot contact an external API from this preview.
          response.setHeader('Content-Security-Policy', "connect-src 'self'; form-action 'self'");
          response.end(html);
          return;
        }
        next();
      });
    } }], server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  });
  try { await vite.listen(); }
  catch (error) { await vite.close(); await db.close(); throw error; }
  return { url: origin, database, close: async () => { await vite.close(); await db.close(); } };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const preview = await startStickerPreview();
  console.log(`Sticker test preview: ${preview.url}\nIn-memory local database only. No production credentials. Restart resets all test data.\nRegister a nickname using the top-right gift icon; two welcome stickers arrive automatically.\nTest friends: 햇살친구, 나비정원. Daily sending allowance: 5.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await preview.close(); process.exit(0); });
}

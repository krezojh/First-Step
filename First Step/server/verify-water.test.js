import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { getAISettings, judgePhoto, judgeWater, waterMiddleware } from './verify-water.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';

const image = 'data:image/jpeg;base64,/9j/AA==';

// cue는 그 미션의 기준에만 나오는 문구다. 다른 미션의 기준이 실려 가면 걸린다.
// 제목은 기준 문서에서 바로 읽어, 제목을 고쳐도 이 검사가 따라오게 둔다
for (const [missionId, cue] of [
  ['drink', 'drinkable liquid'], ['brush', 'toothbrush'],
  ['curtain', 'curtain, blind or shade'], ['lamp', 'light fitting is visibly switched on'],
  ['rain', 'live weather surface'], ['temperature', 'air temperature'],
  ['song', 'music app'],
]) {
  test(`photo endpoint verifies ${missionId} with its own criteria`, async () => {
    await withServer({ apiKey: 'test', provider: 'openrouter', fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      assert.ok(body.messages[0].content.includes(cue));
      assert.ok(body.messages[1].content[0].text.includes(PHOTO_MISSIONS[missionId].title));
      return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"verdict":"accepted"}' } }] }) };
    } }, async base => {
      const res = await fetch(`${base}/api/verify-photo`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-session' }, body: JSON.stringify({ image, missionId }) });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { verdict: 'accepted' });
    });
  });
}

test('unsupported missions are rejected before an AI request', async () => {
  const settings = { apiKey: 'test', fetchImpl: async () => { assert.fail('AI must not be called'); } };
  await assert.rejects(judgePhoto(image, 'unknown', settings), e => e.code === 'invalid_mission');
  await withServer(settings, async base => {
    for (const missionId of ['unknown', '__proto__', null]) {
      const res = await fetch(`${base}/api/verify-photo`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-session' }, body: JSON.stringify({ image, missionId }) });
      assert.equal(res.status, 400);
    }
  });
});
const response = verdict => ({ ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ verdict }) }] }] }) });

test('detects OpenRouter keys in the existing setting without sending them to OpenAI', () => {
  assert.equal(getAISettings({ AI_API_KEY: 'deployed-secret', OPENROUTER_API_KEY: 'old-secret', AI_PROVIDER: 'openai' }).apiKey, 'deployed-secret');
  assert.deepEqual(getAISettings({ OPENAI_API_KEY: 'sk-or-v1-test', OPENAI_VISION_MODEL: 'gpt-4.1-mini' }), {
    apiKey: 'sk-or-v1-test', provider: 'openrouter', model: 'openai/gpt-4.1-mini',
  });
  assert.equal(getAISettings({ OPENAI_API_KEY: 'sk-proj-test' }).provider, 'openai');
});

test('OpenRouter sends image with strict schema only to the approved OpenAI provider', async () => {
  const result = await judgeWater(image, { apiKey: 'sk-or-v1-test', provider: 'openrouter', fetchImpl: async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'openai/gpt-4.1-mini');
    assert.equal(body.temperature, 0);
    assert.equal(body.seed, 1);
    assert.deepEqual(body.provider.only, ['openai']);
    assert.equal(body.provider.allow_fallbacks, false);
    assert.equal(body.messages[1].content[1].image_url.url, image);
    assert.equal(body.response_format.json_schema.strict, true);
    return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"verdict":"accepted"}' } }] }) };
  } });
  assert.deepEqual(result, { verdict: 'accepted' });
  await assert.rejects(judgeWater(image, { apiKey: 'test', provider: 'openrouter', model: 'another/model' }), e => e.code === 'configuration');
});

test('OpenRouter rejects invalid or truncated responses', async () => {
  for (const data of [{ error: {} }, { choices: [{ finish_reason: 'length' }] }, { choices: [{ finish_reason: 'stop', message: { content: 'invalid' } }] }]) {
    await assert.rejects(judgeWater(image, { apiKey: 'test', provider: 'openrouter', fetchImpl: async () => ({ ok: true, json: async () => data }) }));
  }
});

for (const verdict of ['accepted', 'retry', 'uncertain']) {
  test(`keeps AI verdict ${verdict} and sends image securely`, async () => {
    const result = await judgeWater(image, { apiKey: 'test-secret', fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/responses');
      assert.equal(options.headers.Authorization, 'Bearer test-secret');
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.equal(body.temperature, 0);
      assert.equal(body.input[0].content[1].image_url, image);
      assert.equal(body.text.format.strict, true);
      return response(verdict);
    } });
    assert.deepEqual(result, { verdict });
  });
}

test('rejects malformed, refused, incomplete and failed AI results', async () => {
  for (const reply of [response('wrong'), { ok: false }, { ok: true, json: async () => ({ status: 'incomplete' }) },
    { ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'refusal', refusal: 'No' }] }] }) }]) {
    await assert.rejects(judgeWater(image, { apiKey: 'test', fetchImpl: async () => reply }));
  }
});

test('service failures are distinguished without exposing raw responses', async () => {
  for (const [status, code] of [[401, 'authentication'], [403, 'permission'], [402, 'credits'], [429, 'rate_limit'], [400, 'configuration'], [404, 'configuration'], [500, 'upstream']]) {
    await assert.rejects(judgeWater(image, { apiKey: 'test-secret', fetchImpl: async () => ({ ok: false, status }) }), error => error.code === code);
  }
  await withServer({ apiKey: 'test-secret', fetchImpl: async () => ({ ok: false, status: 401 }) }, async base => {
    const res = await fetch(`${base}/api/verify-water`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-session' }, body: JSON.stringify({ image }) });
    const text = await res.text();
    assert.equal(JSON.parse(text).code, 'authentication');
    assert.ok(!text.includes('test-secret'));
  });
});

async function withServer(settings, run) {
  const middleware = waterMiddleware({ authenticate: async token => token === 'test-session' ? 'test-user' : null, ...settings });
  const server = createServer((req, res) => middleware(req, res, () => { res.writeHead(404); res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('HTTP endpoint handles missing key, invalid image, wrong origin, oversized body and valid photo', async () => {
  await withServer({}, async base => {
    const res = await fetch(`${base}/api/verify-water`, { method: 'POST' });
    assert.equal(res.status, 503);
  });
  let calls = 0;
  await withServer({ apiKey: 'test', fetchImpl: async () => { calls++; return response('accepted'); } }, async base => {
    const post = (body, headers = {}) => fetch(`${base}/api/verify-water`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-session', ...headers }, body });
    assert.equal((await post(JSON.stringify({ image: 'data:image/jpeg;base64,YWJjZA==' }))).status, 400);
    assert.equal((await post('invalid json')).status, 400);
    assert.equal((await post(JSON.stringify({ image }), { Origin: 'http://untrusted.example' })).status, 403);
    assert.equal((await post(JSON.stringify({ image: 'a'.repeat(3 * 1024 * 1024) }))).status, 413);
    const res = await post(JSON.stringify({ image }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { verdict: 'accepted' });
    assert.equal(calls, 1);
  });
});

test('HTTP photo API refuses missing or invalid sessions before spending AI calls', async () => {
  let calls = 0;
  await withServer({ apiKey: 'test', fetchImpl: async () => { calls++; return response('accepted'); } }, async base => {
    for (const Authorization of [undefined, 'Bearer invalid']) {
      const headers = { 'Content-Type': 'application/json', ...(Authorization ? { Authorization } : {}) };
      const result = await fetch(base + '/api/verify-photo', { method: 'POST', headers, body: JSON.stringify({ image, missionId: 'drink' }) });
      assert.equal(result.status, 401);
    }
  });
  assert.equal(calls, 0);
});

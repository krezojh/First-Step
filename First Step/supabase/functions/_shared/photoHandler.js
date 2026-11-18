import { createPhotoLimiter } from './photoAuth.js';
import { PHOTO_MISSIONS } from './photoMissions.js';
import { judgePhoto } from './photoJudge.js';

const MAX_BODY = 3 * 1024 * 1024;
const routes = ['/api/verify-photo', '/api/verify-water', '/api/verification-config', '/health'];
const error = (status, message) => Object.assign(new Error(message), { status });

async function readBody(request, timeoutMs) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw error(413, '사진 크기가 커요. 작은 사진으로 다시 시도해 주세요.');
  const reader = request.body?.getReader();
  if (!reader) throw error(400, '사진을 다시 선택해 주세요.');
  let timer;
  let done = false;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(error(408, '사진 전송 시간이 지났어요. 다시 시도해 주세요.')), timeoutMs); });
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const next = await Promise.race([reader.read(), deadline]);
      if (next.done) { done = true; break; }
      size += next.value.byteLength;
      if (size > MAX_BODY) throw error(413, '사진 크기가 커요. 작은 사진으로 다시 시도해 주세요.');
      chunks.push(next.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw error(400, '사진을 다시 선택해 주세요.'); }
  } finally {
    clearTimeout(timer);
    if (!done) void reader.cancel().catch(() => {});
  }
}

function validImage(image) {
  if (typeof image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) return false;
  try {
    const bytes = atob(image.split(',')[1]);
    return bytes.length >= 4 && bytes.charCodeAt(0) === 255 && bytes.charCodeAt(1) === 216 && bytes.charCodeAt(2) === 255;
  } catch { return false; }
}

export function createPhotoHandler(settings) {
  const limiter = settings.limiter || createPhotoLimiter();
  return async request => {
    const path = new URL(request.url).pathname;
    const route = path.startsWith('/first-step-api/') ? path.slice('/first-step-api'.length) : path;
    const origin = request.headers.get('origin');
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
    const send = (status, data) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers });
    if (!routes.includes(route)) return send(404, { message: '요청한 기능을 찾지 못했어요.' });
    if (origin && !settings.allowedOrigins?.includes(origin)) return send(403, { message: '앱 화면에서 다시 시도해 주세요.' });
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, apikey, x-client-info';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      return send(204);
    }
    if (request.method === 'GET' && route === '/health') return send(200, { status: 'ok' });
    if (request.method === 'GET' && route === '/api/verification-config') return send(200, { provider: settings.provider === 'openrouter' ? 'OpenRouter' : 'OpenAI' });
    if (request.method !== 'POST' || !['/api/verify-photo', '/api/verify-water'].includes(route)) return send(405, { message: '사진을 선택해서 다시 시도해 주세요.' });
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return send(401, { message: '로그인 후 사진을 다시 확인해 주세요.' });
    let userId;
    try { userId = await settings.authenticate(token); }
    catch { return send(503, { message: '로그인 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.' }); }
    if (!userId) return send(401, { message: '로그인과 약관 동의 후 사진을 다시 확인해 주세요.' });
    if (!settings.apiKey) return send(503, { message: '사진 확인 기능을 준비 중이에요. 잠시 후 다시 시도해 주세요.' });
    if (!limiter.enter(userId)) return send(429, { message: '사진을 확인 중이에요. 잠시 후 다시 시도해 주세요.' });
    try {
      if (!request.headers.get('content-type')?.startsWith('application/json')) return send(415, { message: '사진을 다시 선택해 주세요.' });
      const body = await readBody(request, settings.bodyTimeoutMs ?? 15000);
      const missionId = route === '/api/verify-water' ? 'drink' : body?.missionId;
      if (!Object.hasOwn(PHOTO_MISSIONS, missionId)) return send(400, { message: '사진 인증 미션을 다시 선택해 주세요.' });
      if (!validImage(body?.image)) return send(400, { message: '사진 파일을 다시 선택해 주세요.' });
      if (!limiter.consume(userId)) return send(429, { message: '오늘 사진 확인을 많이 이용했어요. 잠시 쉬었다 다시 만나요.' });
      // The DB quota is mandatory: separate Edge instances cannot share an in-memory limiter.
      let reserved;
      try { reserved = await settings.consumeQuota(token); }
      catch { return send(503, { message: '사진 확인 한도를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.' }); }
      if (reserved !== true) return send(429, { message: '사진 확인 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' });
      return send(200, await judgePhoto(body.image, missionId, settings));
    } catch (cause) {
      if ([400, 408, 413].includes(cause.status)) return send(cause.status, { message: cause.message });
      const messages = {
        authentication: 'AI 연결 키를 확인해 주세요.', permission: 'AI 모델 사용 권한을 확인해 주세요.',
        credits: 'AI 서비스의 사용 잔액이 부족해요.', rate_limit: 'AI 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',
        configuration: 'AI 모델 연결 설정을 확인해 주세요.', invalid_result: 'AI의 확인 결과를 읽지 못했어요. 다시 시도해 주세요.',
        timeout: 'AI의 응답을 기다리다 시간이 지났어요. 다시 시도해 주세요.',
        upstream: 'AI 서비스에서 오류가 발생했어요.', connection: '사진 확인 결과를 받지 못했어요. 잠시 후 다시 시도해 주세요.',
      };
      const code = ['TimeoutError', 'AbortError'].includes(cause.name) ? 'timeout' : Object.hasOwn(messages, cause.code) ? cause.code : 'connection';
      return send(502, { code, message: messages[code] });
    } finally { limiter.leave(userId); }
  };
}

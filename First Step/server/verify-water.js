import { createPhotoLimiter } from './photoAuth.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';
import { judgePhoto } from '../supabase/functions/_shared/photoJudge.js';
export { getAISettings, judgePhoto, judgeWater } from '../supabase/functions/_shared/photoJudge.js';
const MAX_BODY = 3 * 1024 * 1024;

export function waterMiddleware(settings) {
  const limiter = settings.limiter || createPhotoLimiter();
  return async (req, res, next) => {
    const route = req.url?.split('?')[0];
    if (!['/api/verify-photo', '/api/verify-water', '/api/verification-config'].includes(route)) return next();
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    const origin = req.headers.origin;
    // HTTPS 개발 서버(npm run dev:phone)는 HTTP/2로 응답해서 Host 대신 :authority 헤더가 온다
    const host = req.headers.host ?? req.headers[':authority'];
    const allowed = !origin || settings.allowedOrigins?.includes(origin) || (() => { try { return new URL(origin).host === host; } catch { return false; } })();
    if (!allowed) return send(403, { message: '앱 화면에서 다시 시도해 주세요.' });
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.writeHead(204); return res.end();
    }
    if (route === '/api/verification-config' && req.method === 'GET') {
      return send(200, { provider: settings.provider === 'openrouter' ? 'OpenRouter' : 'OpenAI' });
    }
    if (req.method !== 'POST') return send(405, { message: '사진을 선택해서 다시 시도해 주세요.' });
    if (!settings.apiKey) return send(503, { message: '사진 확인 기능을 준비 중이에요. 잠시 후 다시 시도해 주세요.' });
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return send(401, { message: '로그인 후 사진을 다시 확인해 주세요.' });
    let userId;
    try { userId = await settings.authenticate?.(token); }
    catch { return send(503, { message: '로그인 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.' }); }
    if (!userId) return send(401, { message: '로그인 후 사진을 다시 확인해 주세요.' });
    if (!limiter.enter(userId)) return send(429, { message: '사진을 확인 중이에요. 잠시 후 다시 시도해 주세요.' });
    try {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { message: '사진을 다시 선택해 주세요.' });
      req.setTimeout(15000, () => req.destroy());
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) { send(413, { message: '사진 크기가 커요. 작은 사진으로 다시 시도해 주세요.' }); req.resume(); return; }
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(400, { message: '사진을 다시 선택해 주세요.' }); }
      const missionId = route === '/api/verify-water' ? 'drink' : body?.missionId;
      if (!Object.hasOwn(PHOTO_MISSIONS, missionId)) return send(400, { message: '사진 인증 미션을 다시 선택해 주세요.' });
      if (typeof body?.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.image)) {
        return send(400, { message: '사진을 다시 선택해 주세요.' });
      }
      const bytes = Buffer.from(body.image.split(',')[1], 'base64');
      if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        return send(400, { message: '사진 파일을 다시 선택해 주세요.' });
      }
      if (!limiter.consume(userId)) return send(429, { message: '오늘 사진 확인을 많이 이용했어요. 잠시 쉬었다 다시 만나요.' });
      if (settings.consumeQuota && !await settings.consumeQuota(token)) return send(429, { message: '사진 확인 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' });
      send(200, await judgePhoto(body.image, missionId, settings));
    } catch (error) {
      const code = ['TimeoutError', 'AbortError'].includes(error.name) ? 'timeout' : error.code || 'connection';
      const messages = {
        authentication: 'AI 연결 키를 확인해 주세요. 사진 판단은 아직 진행되지 않았어요.',
        permission: '이 키로 해당 AI 모델을 사용할 권한이 없어요. 사진 판단은 완료되지 않았어요.',
        credits: 'AI 서비스의 사용 잔액이 부족해요. 사진 판단은 아직 진행되지 않았어요.',
        rate_limit: 'AI 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',
        configuration: 'AI 모델 연결 설정을 확인해 주세요. 사진 판단은 완료되지 않았어요.',
        invalid_result: 'AI의 확인 결과를 읽지 못했어요. 다시 시도해 주세요.',
        timeout: 'AI의 응답을 기다리다 시간이 지났어요. 다시 시도해 주세요.',
        upstream: 'AI 서비스에서 오류가 발생했어요. 사진 판단을 완료하지 못했어요.',
        connection: 'AI 서비스의 확인 결과를 받지 못했어요. 잠시 후 다시 시도해 주세요.',
      };
      if (!res.writableEnded) send(502, { code, message: messages[code] || messages.connection });
    } finally { limiter.leave(userId); }
  };
}

import { readFile, writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { getAISettings } from '../supabase/functions/_shared/photoJudge.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const envPath = join(root, '.env.local');
const cliVersion = '3.0.0';

async function main() {
  const original = await readFile(envPath, 'utf8');
  const env = parseEnv(original);
  const url = new URL(env.VITE_SUPABASE_URL);
  const projectRef = url.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/)?.[1];
  if (url.protocol !== 'https:' || !projectRef || !env.VITE_SUPABASE_ANON_KEY) throw Error('기존 Supabase URL과 공개 키 설정을 확인해 주세요.');
  const ai = getAISettings(env);
  if (!ai.apiKey || !['openai', 'openrouter'].includes(ai.provider)) throw Error('기존 AI 키와 제공업체 설정을 확인해 주세요.');
  if (ai.provider === 'openrouter' && ai.model !== 'openai/gpt-4.1-mini') throw Error('지원하는 OpenRouter 모델 설정을 확인해 주세요.');
  const allowedOrigins = [...new Set([
    'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost', 'https://localhost', 'capacitor://localhost',
    ...(env.APP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
  ])];
  for (const origin of allowedOrigins) {
    const parsed = new URL(origin);
    if (!['http:', 'https:', 'capacitor:'].includes(parsed.protocol) || `${parsed.protocol}//${parsed.host}` !== origin) throw Error('APP_ALLOWED_ORIGINS에는 경로 없는 정확한 앱 주소를 넣어 주세요.');
  }
  if (process.argv.includes('--check')) {
    console.log('설정 확인 완료: Supabase 연결 설정 있음, AI 키 있음, 온라인 배포 준비 가능. 네트워크 요청과 파일 변경은 하지 않았습니다.');
    return;
  }
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw Error('npm run deploy:api로 실행해 주세요.');
  const sensitive = [ai.apiKey, env.VITE_SUPABASE_ANON_KEY, process.env.SUPABASE_ACCESS_TOKEN].filter(Boolean);
  const run = args => {
    const result = spawnSync(process.execPath, [npmCli, 'exec', '--yes', `--package=supabase@${cliVersion}`, '--', 'supabase', ...args], {
      cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, windowsHide: true,
    });
    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    if (/AccessTokenRequiredError|Access token not provided|not logged in/i.test(output)) throw Error('Supabase 로그인이 필요합니다. 터미널에서 npx supabase@3.0.0 login을 한 번 실행한 뒤 다시 실행해 주세요.');
    if (result.error || result.status !== 0 || /"_tag"\s*:\s*"Error"/.test(output)) {
      let safe = output;
      for (const secret of sensitive) safe = safe.replaceAll(secret, '[숨김]');
      console.error(safe.trim());
      throw Error('Supabase 작업에 실패했습니다. 앱 연결 주소는 변경하지 않았습니다.');
    }
  };
  // Check CLI access before making any hosted changes or writing a secret file.
  run(['projects', 'list']);
  const temporary = await mkdtemp(join(tmpdir(), 'first-step-secrets-'));
  const file = join(temporary, 'function.env');
  try {
    const secrets = { AI_API_KEY: ai.apiKey, AI_PROVIDER: ai.provider, AI_VISION_MODEL: ai.model, APP_ALLOWED_ORIGINS: allowedOrigins.join(',') };
    // Only these four server settings are uploaded; never the whole .env.local file.
    await writeFile(file, Object.entries(secrets).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n'), { mode: 0o600 });
    console.log('AI 키와 서버 설정을 Supabase의 비밀 설정에 저장합니다. 키는 표시하지 않습니다.');
    run(['secrets', 'set', `--remote=${projectRef}`, '--env-file', file, '--yes']);
    console.log('사진 인증 API를 배포합니다.');
    run(['functions', 'deploy', 'first-step-api', `--remote=${projectRef}`, '--use-api', '--no-verify-jwt', '--yes']);
  } finally {
    await unlink(file).catch(cause => { if (cause.code !== 'ENOENT') throw cause; });
    await rmdir(temporary);
  }
  const base = `${url.origin}/functions/v1/first-step-api`;
  const headers = { apikey: env.VITE_SUPABASE_ANON_KEY };
  const health = await fetch(`${base}/health`, { headers, signal: AbortSignal.timeout(20000) });
  if (!health.ok || (await health.json()).status !== 'ok') throw Error('배포 후 연결 확인에 실패했습니다. 앱 연결 주소는 변경하지 않았습니다.');
  const unauthorized = await fetch(`${base}/api/verify-photo`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(20000) });
  if (unauthorized.status !== 401) throw Error('비로그인 요청 차단을 확인하지 못했습니다. 앱 연결 주소는 변경하지 않았습니다.');
  // Refuse to overwrite edits made by the user while deployment was running.
  if (await readFile(envPath, 'utf8') !== original) throw Error('배포 중 .env.local이 변경되었습니다. 앱 연결 주소를 직접 확인해 주세요.');
  const next = original.replace(/^\s*VITE_API_BASE_URL\s*=.*(?:\r?\n|$)/gm, '').trimEnd() + `\nVITE_API_BASE_URL=${base}\n`;
  await writeFile(envPath, next, { mode: 0o600 });
  console.log('배포와 비로그인 차단 확인 완료. 실제 AI는 호출하지 않았습니다. npm run dev를 다시 실행하면 온라인 API를 사용합니다.');
}

main().catch(cause => { console.error(cause.message); process.exitCode = 1; });

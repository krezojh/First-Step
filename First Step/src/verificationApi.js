import { getCurrentSession } from './authService.js';
import { verificationEndpoint } from '../shared/verificationEndpoint.js';

// npm run dev:phone(휴대폰으로 PC 개발 서버에 접속)에서는 판정을 같은 주소의 개발 서버로 보낸다.
// Supabase 판정 서버는 휴대폰 주소에서 온 요청을 받지 않는다("앱 화면에서 다시 시도해 주세요")
const { base, headers } = import.meta.env.MODE === 'phone' ? { base: '', headers: {} } : verificationEndpoint(import.meta.env);
export const verificationConfig = signal => fetch(`${base}/api/verification-config`, { signal, headers });
export async function verifyPhoto(image, missionId, signal) {
  const session = await getCurrentSession();
  if (!session?.access_token) throw new Error('로그인 후 사진을 다시 확인해 주세요.');
  return fetch(`${base}/api/verify-photo`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ image, missionId }), signal,
  });
}

import { getCurrentSession } from './authService.js';
import { verificationEndpoint } from '../shared/verificationEndpoint.js';

const { base, headers } = verificationEndpoint(import.meta.env);
export const verificationConfig = signal => fetch(`${base}/api/verification-config`, { signal, headers });
export async function verifyPhoto(image, missionId, signal) {
  const session = await getCurrentSession();
  if (!session?.access_token) throw new Error('로그인 후 사진을 다시 확인해 주세요.');
  return fetch(`${base}/api/verify-photo`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ image, missionId }), signal,
  });
}

import { defineConfig, loadEnv } from 'vite';
import { getAISettings, waterMiddleware } from './server/verify-water.js';
import { photoAuthSettings } from './server/photoAuth.js';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
// npm run dev:phone (--mode phone)일 때만 HTTPS로 띄운다. 휴대폰 브라우저는 https에서만 카메라를 열어 준다.
// 인증서는 @vitejs/plugin-basic-ssl이 즉석에서 만든다. 평소 npm run dev와 빌드는 그대로다
export default defineConfig(async ({ mode }) => {
  const phone = mode === 'phone';
  const ssl = phone ? (await import('@vitejs/plugin-basic-ssl')).default() : null;
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const install = (server) => { server.middlewares.use(waterMiddleware({ ...getAISettings(env), ...photoAuthSettings(env) })); };
  return {
  plugins: [react(), { name: 'water-photo-api', configureServer: install, configurePreviewServer: install }, ...(ssl ? [ssl] : [])],
  // 휴대폰으로 접속할 때는 사진 판정을 Supabase가 아니라 이 PC의 개발 서버(같은 주소)로 보낸다.
  // Supabase 판정 서버는 허용된 주소만 받아서, 휴대폰 주소(https://192.168…:5173)는 "앱 화면에서 다시 시도해 주세요"로 막힌다.
  // 판정에는 .env.local의 서버용 AI 키를 그대로 쓴다
  ...(phone ? { define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } } : {}),
  resolve: {
    alias: {
      // framer-motion이 react/jsx-runtime을 찾을 수 있도록 명시적 경로 연결
      'react/jsx-runtime': path.resolve('./node_modules/react/jsx-runtime.js'),
    },
  },
};
});

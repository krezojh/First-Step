import { defineConfig, loadEnv } from 'vite';
import { getAISettings, waterMiddleware } from './server/verify-water.js';
import { photoAuthSettings } from './server/photoAuth.js';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const install = (server) => { server.middlewares.use(waterMiddleware({ ...getAISettings(env), ...photoAuthSettings(env) })); };
  return {
  plugins: [react(), { name: 'water-photo-api', configureServer: install, configurePreviewServer: install }],
  resolve: {
    alias: {
      // framer-motion이 react/jsx-runtime을 찾을 수 있도록 명시적 경로 연결
      'react/jsx-runtime': path.resolve('./node_modules/react/jsx-runtime.js'),
    },
  },
};
});

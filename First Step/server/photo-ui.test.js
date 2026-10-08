import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

test('capture missions expose upload only; original photo missions retain camera and upload', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: PhotoMission } = await server.ssrLoadModule('/src/PhotoMission.jsx');
    for (const [missionId, title] of [['rain', '비 오는 날'], ['temperature', '오늘 기온 확인'], ['song', '노래 듣기']]) {
      const html = renderToStaticMarkup(React.createElement(PhotoMission, { missionId }));
      assert.ok(html.includes(title));
      assert.ok(html.includes('캡처 이미지 업로드'));
      assert.ok(!html.includes('사진 촬영'));
      assert.ok(!html.includes('capture='));
      assert.equal((html.match(/type="file"/g) || []).length, 1);
    }
    for (const missionId of ['drink', 'brush', 'curtain', 'lamp']) {
      const html = renderToStaticMarkup(React.createElement(PhotoMission, { missionId }));
      assert.ok(html.includes('사진 촬영'));
      assert.ok(html.includes('사진 업로드'));
      assert.ok(html.includes('capture="environment"'));
      assert.equal((html.match(/type="file"/g) || []).length, 2);
    }
  } finally { await server.close(); }
});

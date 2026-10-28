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

test('mission tab lists real AI missions and separates today completions', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { Missions } = await server.ssrLoadModule('/src/TabApp.jsx');
    const history = { records: [] };
    const available = renderToStaticMarkup(React.createElement(Missions, { history, onStartMission() {} }));
    assert.ok(available.includes('물 마시기'));
    assert.ok(available.includes('노래 듣기'));
    assert.ok(available.includes('AI 사진 인증'));
    assert.ok(!available.includes('내 꽃의 색을 찾아보세요'));

    const completed = renderToStaticMarkup(React.createElement(Missions, {
      history: { records: [{ missionId: 'drink', method: 'photo', completedAt: new Date().toISOString() }] },
      onStartMission() {},
    }));
    assert.ok(completed.includes('오늘 완료'));
  } finally { await server.close(); }
});

test('mission tab removes a window mission when the onboarding survey says there is no window', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { Missions } = await server.ssrLoadModule('/src/TabApp.jsx');
    const html = renderToStaticMarkup(React.createElement(Missions, {
      history: { records: [] },
      unavailableEnvironment: ['window'],
      onStartMission() {},
    }));
    assert.ok(!html.includes('커튼 열기'));
    assert.ok(html.includes('전등 켜기'));
  } finally { await server.close(); }
});

test('capture completion still counts as completed after preserving its actual method', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { Missions } = await server.ssrLoadModule('/src/TabApp.jsx');
    const html = renderToStaticMarkup(React.createElement(Missions, {
      history: { records: [{ id: 'capture', missionId: 'curtain', method: 'capture', completedAt: new Date().toISOString() }] },
      onStartMission() {},
    }));
    assert.ok(!html.includes('커튼 열기'));
    assert.ok(html.includes('전등 켜기'));
  } finally { await server.close(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RESOURCE_MISSIONS } from '../shared/missions.js';
import { STAGES } from '../shared/gardenRules.js';
import { emptyGarden } from '../shared/gardenState.js';

test('the actual MissionVerify screen gives photos a camera choice and captures upload only', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { MissionVerify } = await server.ssrLoadModule('/src/VerifyMissions.jsx');
    for (const kind of ['water', 'sun', 'air']) {
      for (const id of ['drink', 'brush', 'curtain', 'lamp', 'rain', 'temperature', 'song']) {
        const mission = RESOURCE_MISSIONS[kind].items.find(row => row.id === id); if (!mission) continue;
        const html = renderToStaticMarkup(React.createElement(MissionVerify, { userId: 'alice', kind, mission, onClose() {}, onDone() {} }));
        assert.ok(html.includes('<dialog')); assert.ok(html.includes(mission.label));
        assert.equal(html.includes('capture="environment"'), mission.verify !== 'capture');
        assert.equal((html.match(/type="file"/g) || []).length, mission.verify === 'capture' ? 1 : 2);
      }
    }
  } finally { await server.close(); }
});

test('actual garden mission screen uses six shared stages and filters unavailable environments', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');
    assert.equal(STAGES.length, 6); assert.equal(STAGES[5], '만개');
    for (const stage of [0, 2, 5]) {
      const html = renderToStaticMarkup(React.createElement(App, { view: 'missions', currentHour: 12, flower: 'crocus', initialGarden: { ...emptyGarden(), stage, growthStartedAt: stage ? Date.now() : null }, unavailableEnvironment: ['window'] }));
      assert.ok(html.includes(STAGES[stage])); assert.ok(!html.includes('커튼 열기')); assert.ok(!html.includes('창문 열기')); assert.ok(!html.includes('창밖 보기'));
    }
  } finally { await server.close(); }
});

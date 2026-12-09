import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RESOURCE_MISSIONS } from '../shared/missions.js';
import { STAGES } from '../shared/gardenRules.js';
import { emptyGarden } from '../shared/gardenState.js';

test('the actual MissionVerify screen offers a single upload button and never forces the camera', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { MissionVerify } = await server.ssrLoadModule('/src/VerifyMissions.jsx');
    for (const kind of ['water', 'sun', 'air']) {
      for (const id of ['drink', 'brush', 'curtain', 'lamp', 'rain', 'temperature', 'song']) {
        const mission = RESOURCE_MISSIONS[kind].items.find(row => row.id === id); if (!mission) continue;
        const html = renderToStaticMarkup(React.createElement(MissionVerify, { userId: 'alice', kind, mission, onClose() {}, onDone() {} }));
        assert.ok(html.includes('<dialog')); assert.ok(html.includes(mission.label));
        // 버튼은 하나다. 촬영으로 열지 보관함으로 열지는 기기가 묻고, 앱이 강제하지 않는다
        assert.ok(!html.includes('capture='));
        assert.equal((html.match(/type="file"/g) || []).length, 1);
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

test('big missions open on one preparation step at a time and can be skipped', async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { MissionVerify } = await server.ssrLoadModule('/src/VerifyMissions.jsx');
    const { PHOTO_MISSIONS } = await import('../shared/photoMissions.js');
    for (const [kind, id, skip] of [['water', 'shower', '바로 시작'], ['water', 'dishes', '바로 찍기'], ['soil', 'trash', null], ['soil', 'takeout', '바로 시작']]) {
      const mission = RESOURCE_MISSIONS[kind].items.find(row => row.id === id);
      assert.ok(mission?.prep?.length, `${id} has preparation steps`);
      const html = renderToStaticMarkup(React.createElement(MissionVerify, { userId: 'alice', kind, mission, onClose() {}, onDone() {} }));
      // 첫 단계 하나만 보이고, 뒤 단계는 아직 보이지 않는다
      // 상자 안 안내는 문장마다 한 줄씩 끊어 그리므로 문장 단위로 확인한다
      const sentences = (text) => text.split(/(?<=[.?!])\s+/);
      assert.ok(sentences(mission.prep[0].label).every((line) => html.includes(line)));
      assert.ok(!sentences(mission.prep[1].label).some((line) => html.includes(line)));
      assert.ok(html.includes(mission.prep[0].done));
      // 위에 o─o─o 길이 보인다. 하기 · 찍기 칸까지 더해 그린다(단계 자체가 미션이면 더하지 않는다)
      const total = mission.prep.length + (mission.verify === 'manual' ? 0 : 1);
      assert.ok(html.includes(`${total}단계 중 1번째`));
      // 단계 자체가 미션인 쓰레기 버리기는 건너뛸 것이 없다
      if (skip) assert.ok(html.includes(skip)); else assert.ok(!html.includes('바로 '));
      assert.ok(!html.includes('type="file"'));
    }
    // 쓰레기는 사진으로 확인하지 않는다
    assert.ok(!Object.hasOwn(PHOTO_MISSIONS, 'trash'));
  } finally { await server.close(); }
});

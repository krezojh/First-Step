import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS, BLOOM_PEBBLES, pebblesFrom } from '../src/features/garden/pebbles.js';
import { earnsPebble, pebbleKindsFor, EMPTY_COUNTS } from '../shared/gardenRules.js';

test('꽃이 반응하지 않는 공급에만 돌이 놓여, 만개까지 11개다', () => {
  for (const flower of ['crocus', 'daisy', 'anemone']) {
    const counts = [0, 1, 2, 3, 4, 5].map((stage) => pebbleKindsFor(stage, EMPTY_COUNTS, flower).length);
    assert.deepEqual(counts, [0, 0, 2, 4, 7, 11], flower);
  }
  assert.equal(pebbleKindsFor(5, EMPTY_COUNTS, 'crocus').length, BLOOM_PEBBLES);
});

test('씨앗 단계와 단계를 마치는 공급, 그림이 넘어가는 공급에는 돌이 없다', () => {
  // 씨앗: 두 번 모두 반응이 보인다
  assert.equal(earnsPebble(0, EMPTY_COUNTS, 'water', 'crocus'), false);
  assert.equal(earnsPebble(0, { ...EMPTY_COUNTS, water: 1 }, 'soil', 'crocus'), false);
  // 새싹(5번): 1번째 조용 → 돌, 2번째 그림 넘어감, 3번째 조용 → 돌, 4번째 그림, 5번째 단계 마침
  assert.equal(earnsPebble(1, EMPTY_COUNTS, 'water', 'crocus'), true);
  assert.equal(earnsPebble(1, { ...EMPTY_COUNTS, water: 1 }, 'air', 'crocus'), false);
  assert.equal(earnsPebble(1, { ...EMPTY_COUNTS, water: 2, air: 1, sun: 1 }, 'soil', 'crocus'), false);
  // 몫을 넘겨 준 것(개발자 키)은 꽃이 바뀌지 않으니 돌을 받는다
  assert.equal(earnsPebble(1, { ...EMPTY_COUNTS, soil: 1 }, 'soil', 'crocus'), true);
});

test('돌은 연달아 놓이지 않는다', () => {
  // 반개(8번): 그림이 한 장만 넘어가 조용한 공급이 길게 이어져도 하나 걸러 하나
  let given = { ...EMPTY_COUNTS };
  const order = ['water', 'air', 'sun', 'soil', 'water', 'air', 'sun', 'water'];
  const got = order.map((kind) => {
    const earned = earnsPebble(4, given, kind, 'crocus');
    given = { ...given, [kind]: given[kind] + 1 };
    return earned;
  });
  for (let i = 1; i < got.length; i += 1) assert.ok(!(got[i] && got[i - 1]), `${i}번째에 연달아 놓였다`);
  assert.equal(got.filter(Boolean).length, 4);
});

test('돌 사이는 넉넉히 비어 있고, 한 송이 몫은 휴대폰 화면 가운데 폭 안에 놓인다', () => {
  for (let i = 0; i < SLOTS.length; i += 1) {
    for (let j = i + 1; j < SLOTS.length; j += 1) {
      const a = SLOTS[i];
      const b = SLOTS[j];
      assert.ok(Math.hypot(a.x - b.x, (a.y - b.y) * 1.8) - (a.r + b.r) >= 14, `${i}번과 ${j}번이 너무 붙었다`);
    }
  }
  const bloom = pebblesFrom(pebbleKindsFor(5, EMPTY_COUNTS, 'crocus'));
  assert.equal(bloom.length, BLOOM_PEBBLES);
  for (const p of bloom) assert.ok(p.x - p.rx >= 625 && p.x + p.rx <= 1125, `${p.id}가 화면 밖`);
});

test('n번째 돌은 늘 같은 자리, 같은 모양이고 모르는 요소는 건너뛴다', () => {
  assert.deepEqual(pebblesFrom(['water', 'sun']), pebblesFrom(['water', 'sun']));
  assert.equal(pebblesFrom(['water', 'rock', 'sun']).length, 2);
});

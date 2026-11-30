import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStickerDb, TEST_USERS } from '../scripts/sticker-test-db.mjs';

test('sticker migration: actual PostgreSQL functions, quota, privacy and placement', async t => {
  const { db, rpc, place, withUser } = await createStickerDb();
  const [alice, bob, carol, dave] = TEST_USERS;
  try {
    await t.test('registration validates nicknames, uniqueness and opt-in', async () => {
      assert.equal((await rpc(alice, 'state')).nickname, null);
      for (const name of ['a', 'ab@cd', 'a b', 'a'.repeat(17)]) await assert.rejects(rpc(alice, 'register', name), /invalid_nickname/);
      assert.equal((await rpc(alice, 'register', '작은정원')).nickname, '작은정원');
      await rpc(bob, 'register', 'Sunny');
      await assert.rejects(rpc(carol, 'register', 'sUnNy'), /nickname_taken/);
      await rpc(carol, 'register', '나비정원');
      await rpc(dave, 'register', '쉬는정원');
      await rpc(dave, 'disable');
      assert.equal(await rpc(alice, 'lookup', '쉬는정원'), null);
      assert.equal((await rpc(alice, 'register', '다른이름')).nickname, '작은정원');
    });
    await t.test('recommendations exclude self and friends; random selects enabled friends', async () => {
      assert.equal(await rpc(alice, 'random_friend'), null);
      assert.equal((await rpc(alice, 'add', 'Sunny')).isFriend, true);
      assert.equal((await rpc(alice, 'recommend')).nickname, '나비정원');
      assert.equal((await rpc(alice, 'random_friend')).nickname, 'Sunny');
      await rpc(bob, 'disable');
      assert.equal(await rpc(alice, 'random_friend'), null);
      await rpc(bob, 'enable');
      const state = await rpc(alice, 'state');
      assert.deepEqual(Object.keys(state.friends[0]).sort(), ['enabled', 'flower', 'nickname']);
    });
    let giftId;
    await t.test('only five daily gifts, retries are idempotent, invalid targets consume nothing', async () => {
      const firstRequest = randomUUID();
      assert.equal(await rpc(alice, 'send', '없음', 'heart', randomUUID()), null);
      assert.equal((await rpc(alice, 'state')).remaining, 5);
      assert.equal((await rpc(alice, 'send', 'Sunny', 'heart', firstRequest)).remaining, 4);
      assert.equal((await rpc(alice, 'send', 'Sunny', 'heart', firstRequest)).remaining, 4);
      await assert.rejects(rpc(alice, 'send', 'Sunny', 'sun', firstRequest), /invalid_gift/);
      // Overlapping callers share the database quota and cannot exceed five.
      const results = await Promise.allSettled(Array.from({ length: 6 }, () => rpc(alice, 'send', 'Sunny', 'clover', randomUUID())));
      assert.equal(results.filter(r => r.status === 'fulfilled').length, 4);
      assert.equal(results.filter(r => r.status === 'rejected' && /daily_limit/.test(r.reason.message)).length, 2);
      assert.equal((await rpc(alice, 'state')).remaining, 0);
      const received = (await rpc(bob, 'state')).received;
      assert.equal(received.length, 5);
      giftId = received[0].gift_id;
      assert.deepEqual(Object.keys(received[0]).sort(), ['gift_id', 'nickname', 'sent_at', 'sticker', 'x', 'y']);
      const day = (await db.query("select gift_day::text, (clock_timestamp() at time zone 'Asia/Seoul')::date::text as today from sticker_daily_quota where sender_id=$1", [alice])).rows[0];
      assert.equal(day.gift_day, day.today);
      await db.query('update sticker_daily_quota set gift_day=gift_day-1 where sender_id=$1', [alice]);
      assert.equal((await rpc(alice, 'state')).remaining, 5);
    });
    await t.test('recipient places, moves, reloads and removes; other accounts cannot edit', async () => {
      assert.equal(await place(alice, giftId, .4, .4), false);
      assert.equal(await place(bob, giftId, .4, .4), true);
      assert.equal((await rpc(bob, 'state')).received.find(g => g.gift_id === giftId).x, .4);
      await place(bob, giftId, .8, .7);
      assert.equal((await rpc(bob, 'state')).received.find(g => g.gift_id === giftId).x, .8);
      for (const [x, y] of [[0, .5], [.5, 1], [null, .5], [NaN, .5]]) await assert.rejects(place(bob, giftId, x, y), /invalid_position/);
      await place(bob, giftId);
      assert.equal((await rpc(bob, 'state')).received.find(g => g.gift_id === giftId).x, null);
    });
    await t.test('thirty placed stickers maximum; placed old gifts remain visible', async () => {
      for (let n = 0; n < 105; n++) await db.query(`insert into sticker_gifts(sender_id,recipient_id,request_id,sticker,sent_at)
        values($1,$2,$3,'sun',now()-$4*interval '1 day')`, [carol, bob, randomUUID(), n]);
      const ids = (await db.query('select gift_id from sticker_gifts where recipient_id=$1 order by sent_at asc limit 31', [bob])).rows.map(r => r.gift_id);
      for (const id of ids.slice(0, 30)) await place(bob, id, .5, .5);
      await assert.rejects(place(bob, ids[30], .5, .5), /placement_limit/);
      await place(bob, ids[0], .6, .5);
      const received = (await rpc(bob, 'state')).received;
      assert.equal(received.length, 100);
      assert.equal(received.filter(g => g.x !== null).length, 30);
      await place(bob, ids[0]);
      assert.equal(await place(bob, ids[30], .5, .5), true);
    });
    await t.test('anonymous RPC and direct tables denied; friend removal and opt-out enforced', async () => {
      await assert.rejects(rpc(null, 'state'), /auth_required/);
      await db.transaction(async tx => {
        await tx.exec('set local role anon');
        await assert.rejects(tx.query("select encouragement_stickers('state')"), /permission denied/);
      });
      for (const table of ['sticker_profiles', 'sticker_friends', 'sticker_gifts', 'sticker_daily_quota']) {
        await assert.rejects(withUser(alice, tx => tx.query(`select * from ${table}`)), /permission denied/);
      }
      await rpc(alice, 'remove', 'Sunny');
      assert.equal((await rpc(alice, 'state')).friends.length, 0);
      await rpc(alice, 'disable');
      await assert.rejects(rpc(alice, 'send', 'Sunny', 'heart', randomUUID()), /disabled/);
    });
  } finally { await db.close(); }
});

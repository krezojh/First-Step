import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { RESOURCE_MISSIONS } from '../shared/missions.js';
import { emptyGarden } from '../shared/gardenState.js';
import { MISSION_METHODS, missionPayload } from '../shared/missionSync.js';

const alice = '10000000-0000-4000-8000-000000000001';
const bob = '10000000-0000-4000-8000-000000000002';
const noFlower = '10000000-0000-4000-8000-000000000003';
const deploymentSqlDirectory = process.env.FIRST_STEP_SQL_DIR;
const deploymentFiles = ['01_atomic_mission_rewards.sql', '02_consent_and_retention.sql', '03_photo_quota.sql'];
const deploymentCheck = { skip: deploymentSqlDirectory ? false : '별도 SQL 검사: FIRST_STEP_SQL_DIR에 전달받은 SQL 폴더를 지정하세요.' };
const sqlFile = name => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');

test('migrations run in PostgreSQL: verification routes, owner isolation, retries, CAS and cascade', async t => {
  const db = new PGlite();
  try {
    // Minimal Supabase auth contract; all application tables/functions/policies
    // below come from tracked baseline migrations and, when supplied, external deployment SQL.
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users values ('${alice}'), ('${bob}'), ('${noFlower}');`);
    for (const file of ['202610130001_onboarding', '202610130002_mission_completions', '202610280001_first_flower']) {
      await db.exec(await sqlFile(file));
    }
    await db.query(`insert into public.mission_completions(id,user_id,mission_id,kind,title,method,completed_at)
      values('existing', $1, 'brush', 'water', 'Existing photo', 'photo', now())`, [alice]);
    // 정원 관련 마이그레이션은 전부 순서대로 돌린다. 새로 추가하면 여기에도 적어야
    // 실제 배포와 같은 스키마로 검사된다
    for (const file of ['202610280002_garden_and_mission_methods', '202611030001_garden_daily_supply',
      '202611110001_guided_mission_method']) {
      await db.exec(await sqlFile(file));
    }
    if (deploymentSqlDirectory) {
      for (const file of deploymentFiles) await db.exec(await readFile(path.join(deploymentSqlDirectory, file), 'utf8'));
    }
    const asUser = async (id, fn) => {
      await db.exec('set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      try { return await fn(); } finally { await db.exec('reset role'); }
    };
    const save = (revision, mutation, state = emptyGarden(), expectedUser = alice) => db.query(
      'select * from public.save_user_garden($1::uuid, $2, $3, $4::jsonb)', [expectedUser, revision, mutation, JSON.stringify(state)]);
    await asUser(alice, () => db.query("select * from public.claim_first_flower('red')"));
    await asUser(bob, () => db.query("select * from public.claim_first_flower('blue')"));

    await t.test('every live app method is accepted and old records remain; unknown methods fail', async () => {
      const methods = [...new Set(Object.values(RESOURCE_MISSIONS).flatMap(group => group.items.map(item => item.verify)))];
      assert.ok(methods.length >= 9);
      methods.forEach(method => assert.ok(MISSION_METHODS.includes(method), method));
      await asUser(alice, async () => {
        for (const method of MISSION_METHODS) {
          const payload = missionPayload(alice, { id: method, missionId: 'sample', kind: 'sun', title: 'Mission', method,
            completedAt: '2026-10-28T00:00:00Z', photo: 'private', note: 'private', audio: 'private' });
          await db.query(`insert into public.mission_completions(id,user_id,mission_id,kind,title,method,completed_at)
            values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set method = excluded.method`, Object.values(payload));
        }
        assert.equal((await db.query('select * from public.mission_completions')).rows.length, MISSION_METHODS.length + 1);
        await assert.rejects(db.query(`insert into public.mission_completions(id,user_id,mission_id,kind,title,method,completed_at)
          values('bad',$1,'m','sun','bad','unknown',now())`, [alice]), { code: '23514' });
        assert.equal((await db.query("select method from public.mission_completions where id='existing'")).rows[0].method, 'photo');
      });
    });

    await t.test('save is idempotent, rejects stale revisions, and changing flower preserves progress', async () => {
      await asUser(alice, async () => {
        const initial = (await save(0, 'seed')).rows[0];
        assert.equal(Number(initial.revision), 1);
        const state = { ...emptyGarden(), stage: 4, growthStartedAt: 1793100000000, advanceAt: null,
          resources: { water: 22.75, sun: 100, air: 0, soil: 15 }, given: { water: 2, sun: 1, air: 0, soil: 1 } };
        const grown = (await save(1, 'grown', state)).rows[0];
        assert.deepEqual(grown.state, state);
        assert.equal(Number((await save(1, 'grown', state)).rows[0].revision), 2);
        await assert.rejects(save(1, 'stale'), { code: '40001' });
        await assert.rejects(save(2, 'grown', emptyGarden()), { code: '22023' });
        await db.query("update public.user_flowers set flower_id='daisy'");
        assert.deepEqual((await db.query('select state from public.user_gardens')).rows[0].state, state);
        assert.equal((await db.query('select initial_flower_id from public.user_flowers')).rows[0].initial_flower_id, 'anemone');
      });
    });

    await t.test('RLS hides another account and direct writes, forgery, and anonymous RPC are denied', async () => {
      await asUser(bob, async () => {
        assert.equal((await db.query('select * from public.user_gardens')).rows.length, 0);
        assert.equal((await db.query('select * from public.mission_completions')).rows.length, 0);
        await save(0, 'bob', emptyGarden(), bob);
        await assert.rejects(save(1, 'old-alice-request'), { code: '42501' });
        assert.equal((await db.query('select state from public.user_gardens')).rows[0].state.stage, 0);
        await assert.rejects(db.query('update public.user_gardens set revision=999'), { code: '42501' });
        await assert.rejects(db.query('delete from public.user_gardens'), { code: '42501' });
        await assert.rejects(db.query(`insert into public.mission_completions(id,user_id,mission_id,kind,title,method,completed_at)
          values('forged',$1,'m','water','forged','manual',now())`, [alice]), { code: '42501' });
      });
      await asUser(noFlower, () => assert.rejects(save(0, 'no-flower', emptyGarden(), noFlower), { code: '23503' }));
      await db.exec('set role anon');
      try { await assert.rejects(save(0, 'anon'), { code: '42501' }); }
      finally { await db.exec('reset role'); }
      await asUser('', () => assert.rejects(save(0, 'no-auth'), { code: '42501' }));
      assert.equal((await db.query('select * from public.user_gardens')).rows.length, 2);
    });

    await t.test('invalid snapshots fail before saving, including private fields and missing keys', async () => {
      await asUser(alice, async () => {
        const missing = emptyGarden(); delete missing.version;
        for (const state of [null, {}, missing, { ...emptyGarden(), stage: 8 },
          { ...emptyGarden(), stage: 3 }, { ...emptyGarden(), photo: 'private' },
          { ...emptyGarden(), resources: { water: 101, sun: 0, air: 0, soil: 0 } },
          { ...emptyGarden(), given: { water: -1, sun: 0, air: 0, soil: 0 } },
          { ...emptyGarden(), advanceAt: 'bad' }]) {
          await assert.rejects(save(2, 'invalid', state), { code: '22023' });
        }
        assert.equal(Number((await db.query('select revision from public.user_gardens')).rows[0].revision), 2);
      });
    });

    await t.test('garden reward and completion insert commit together, retries deduplicate and CAS failure rolls both back', deploymentCheck, async () => {
      await asUser(alice, async () => {
        const entry = missionPayload(alice, { id: 'atomic', missionId: 'drink', kind: 'water', title: 'Water', method: 'photo', completedAt: new Date().toISOString() });
        const rpc = (revision, id, state, rows) => db.query('select * from public.save_user_garden($1,$2,$3,$4::jsonb,$5::jsonb)', [alice,revision,id,JSON.stringify(state),JSON.stringify(rows)]);
        const state = emptyGarden(); state.resources.water = 100;
        await assert.rejects(rpc(0, 'stale-with-record', state, [entry]), { code: '40001' });
        assert.equal((await db.query("select * from public.mission_completions where id='atomic'")).rows.length, 0);
        await rpc(2, 'atomic-reward', state, [entry]); await rpc(2, 'atomic-reward', state, [entry]);
        assert.equal((await db.query("select * from public.mission_completions where id='atomic'")).rows.length, 1);
        assert.equal((await db.query('select state from public.user_gardens')).rows[0].state.resources.water, 100);
        await assert.rejects(rpc(3, 'private', state, [{ ...entry, photo: 'private' }]), { code: '42501' });
      });
    });
    await t.test('paid-photo quota is owner-scoped, requires current consents and survives new callers', deploymentCheck, async () => {
      await asUser(alice, async () => {
        await assert.rejects(db.query('select public.reserve_photo_verification()'), { code: '42501' });
        for (const type of ['service','privacy','ai']) await db.query("insert into public.user_consents values($1,$2,'2026-11-03',now())", [alice,type]);
        for (let i=0; i<10; i++) assert.equal((await db.query('select public.reserve_photo_verification() as allowed')).rows[0].allowed, true);
        assert.equal((await db.query('select public.reserve_photo_verification() as allowed')).rows[0].allowed, false);
        await assert.rejects(db.query('update public.photo_verification_usage set day_count=0'), { code: '42501' });
      });
      await db.exec("update public.photo_verification_usage set minute_started_at=now()-interval '2 minutes', day_count=100");
      await asUser(alice, async () => assert.equal((await db.query('select public.reserve_photo_verification() as allowed')).rows[0].allowed, false));
    });
    await t.test('withdrawal archives for six months, removes active account and is inaccessible to users', deploymentCheck, async () => {
      await asUser(alice, async () => {
        await assert.rejects(db.query('select * from private.withdrawn_accounts'), { code: '42501' });
        await assert.rejects(db.query('select public.archive_and_delete_account($1)', [alice]), { code: '42501' });
        await assert.rejects(db.query("update public.user_consents set accepted_at=now()"), { code: '42501' });
      });
      await db.query('select public.archive_and_delete_account($1)', [bob]);
      assert.equal((await db.query('select * from auth.users where id=$1', [bob])).rows.length, 0);
      assert.equal((await db.query("select expires_at = withdrawn_at + interval '6 months' as correct from private.withdrawn_accounts")).rows[0].correct, true);
      assert.equal(Number((await db.query('select public.purge_expired_accounts() as removed')).rows[0].removed), 0);
      await db.exec("update private.withdrawn_accounts set expires_at=now()-interval '1 second'");
      assert.equal(Number((await db.query('select public.purge_expired_accounts() as removed')).rows[0].removed), 1);
    });

    await t.test('account deletion cascades to garden and mission metadata', async () => {
      await db.query('delete from auth.users where id=$1', [alice]);
      assert.equal((await db.query('select * from public.user_gardens where user_id=$1', [alice])).rows.length, 0);
      assert.equal((await db.query('select * from public.mission_completions where user_id=$1', [alice])).rows.length, 0);
    });
  } finally { await db.close(); }
});

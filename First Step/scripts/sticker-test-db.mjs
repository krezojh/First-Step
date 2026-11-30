// In-memory PostgreSQL only. Never loads environment files or connects to Supabase.
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const TEST_USERS = [1, 2, 3, 4].map(n => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
export async function createStickerDb() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;`);
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(directory)).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, directory), 'utf8'));
  }
  for (const id of TEST_USERS) await db.query('insert into auth.users values ($1)', [id]);
  const withUser = (id, fn) => db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id || '']);
    return fn(tx);
  });
  const rpc = (id, action, nickname = null, sticker = null, requestId = null) => withUser(id, async tx =>
    (await tx.query('select public.encouragement_stickers($1,$2,$3,$4::uuid) as data', [action, nickname, sticker, requestId])).rows[0].data);
  const place = (id, giftId, x = null, y = null) => withUser(id, async tx =>
    (await tx.query('select public.place_encouragement_sticker($1::uuid,$2::float8,$3::float8) as data', [giftId, x, y])).rows[0].data);
  for (const [index, id] of TEST_USERS.entries()) {
    await withUser(id, tx => tx.query('select * from public.claim_first_flower($1)', [['blue', 'green', 'red', 'blue'][index]]));
  }
  return { db, withUser, rpc, place };
}

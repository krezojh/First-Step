begin;

-- Accepted versions are historical evidence; a later login must not rewrite them.
drop policy "Users can update their consents" on public.user_consents;
revoke update on public.user_consents from authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.withdrawn_accounts (
  user_id uuid primary key,
  withdrawn_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '6 months'),
  data jsonb not null
);
revoke all on private.withdrawn_accounts from public, anon, authenticated;

-- Run only after the operator verifies a withdrawal request received by email.
-- Authentication credentials and tokens are deliberately NOT archived.
create function public.archive_and_delete_account(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare account_email text;
begin
  select to_jsonb(u)->>'email' into account_email from auth.users u where u.id = p_user_id for update;
  if not found then raise exception 'Account not found'; end if;
  insert into private.withdrawn_accounts(user_id, data) values(p_user_id, jsonb_build_object(
    'email', account_email,
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_user_id),
    'flower', (select to_jsonb(f) from public.user_flowers f where f.user_id = p_user_id),
    'garden', (select to_jsonb(g) from public.user_gardens g where g.user_id = p_user_id),
    'missions', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.mission_completions m where m.user_id = p_user_id),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.user_consents c where c.user_id = p_user_id)
  ));
  delete from auth.users where id = p_user_id;
end;
$$;
create function public.purge_expired_accounts() returns bigint
language plpgsql security definer set search_path = '' as $$
declare removed bigint;
begin
  delete from private.withdrawn_accounts where expires_at <= now();
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.archive_and_delete_account(uuid) from public, anon, authenticated;
revoke all on function public.purge_expired_accounts() from public, anon, authenticated;
grant execute on function public.archive_and_delete_account(uuid) to service_role;
grant execute on function public.purge_expired_accounts() to service_role;

commit;

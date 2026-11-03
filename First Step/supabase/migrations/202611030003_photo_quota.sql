begin;

create table public.photo_verification_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minute_started_at timestamptz not null,
  minute_count integer not null check (minute_count >= 0),
  day_started date not null,
  day_count integer not null check (day_count >= 0)
);
alter table public.photo_verification_usage enable row level security;
revoke all on public.photo_verification_usage from public, anon, authenticated;

-- Database locking makes limits survive server restarts and multiple API workers.
create function public.reserve_photo_verification() returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); usage public.photo_verification_usage;
  today date := timezone('Asia/Seoul', now())::date;
begin
  if owner_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if (select count(*) from public.user_consents where user_id = owner_id
      and document_version = '2026-11-03' and document_type in ('service','privacy','ai')) <> 3 then
    raise exception 'Current consent required' using errcode = '42501';
  end if;
  insert into public.photo_verification_usage(user_id,minute_started_at,minute_count,day_started,day_count)
    values(owner_id,now(),0,today,0) on conflict(user_id) do nothing;
  select * into usage from public.photo_verification_usage where user_id = owner_id for update;
  if usage.day_started <> today then usage.day_started := today; usage.day_count := 0; end if;
  if usage.minute_started_at <= now() - interval '1 minute' then usage.minute_started_at := now(); usage.minute_count := 0; end if;
  if usage.minute_count >= 10 or usage.day_count >= 100 then return false; end if;
  update public.photo_verification_usage set minute_started_at = usage.minute_started_at,
    minute_count = usage.minute_count + 1, day_started = usage.day_started, day_count = usage.day_count + 1
    where user_id = owner_id;
  return true;
end;
$$;
revoke all on function public.reserve_photo_verification() from public, anon;
grant execute on function public.reserve_photo_verification() to authenticated;

commit;

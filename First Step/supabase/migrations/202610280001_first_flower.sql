begin;

-- Only seed metadata is synchronized here. Later growth uses the existing game.
-- No image, thumbnail, EXIF, or original file is stored in this table.
create table public.user_flowers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  flower_id text not null check (flower_id in ('anemone', 'daisy', 'crocus')),
  initial_flower_id text not null check (initial_flower_id in ('anemone', 'daisy', 'crocus')),
  initial_stage smallint not null default 0 check (initial_stage = 0),
  acquired_color text,
  acquisition_method text not null check (acquisition_method in ('photo', 'legacy')),
  acquired_at timestamptz not null default now(),
  constraint valid_first_flower_color check (
    (acquisition_method = 'legacy' and acquired_color is null)
    or (acquisition_method = 'photo' and acquired_color is not null and (
      (acquired_color = 'red' and initial_flower_id = 'anemone')
      or (acquired_color = 'green' and initial_flower_id = 'daisy')
      or (acquired_color = 'blue' and initial_flower_id = 'crocus')
    ))
  )
);

alter table public.user_flowers enable row level security;
create policy "Users can read their flower" on public.user_flowers for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "Users can acquire their seed" on public.user_flowers for insert
  to authenticated with check ((select auth.uid()) = user_id and flower_id = initial_flower_id);
create policy "Users can change their flower" on public.user_flowers for update
  to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.user_flowers from anon, authenticated;
grant select, insert on public.user_flowers to authenticated;
-- Existing flower-change UI may change species, never acquisition metadata.
grant update (flower_id) on public.user_flowers to authenticated;

create function public.claim_first_flower(
  p_color text,
  p_legacy_flower_id text default null,
  p_legacy_acquired_at timestamptz default null
) returns setof public.user_flowers
language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  seed_id text;
begin
  if owner_id is null then raise exception 'Authentication required'; end if;
  if p_legacy_flower_id is not null then
    if p_legacy_flower_id not in ('anemone', 'daisy', 'crocus') or p_color is not null then
      raise exception 'Invalid legacy flower';
    end if;
    seed_id := p_legacy_flower_id;
  else
    seed_id := case p_color when 'red' then 'anemone' when 'green' then 'daisy' when 'blue' then 'crocus' end;
    if seed_id is null then raise exception 'Unsupported color'; end if;
  end if;

  insert into public.user_flowers (user_id, flower_id, initial_flower_id, acquired_color, acquisition_method, acquired_at)
  values (owner_id, seed_id, seed_id, p_color,
    case when p_legacy_flower_id is null then 'photo' else 'legacy' end,
    case when p_legacy_flower_id is null then now() else least(coalesce(p_legacy_acquired_at, now()), now()) end)
  on conflict (user_id) do nothing;
  -- Retries and concurrent requests return the first granted seed unchanged.
  return query select * from public.user_flowers where user_id = owner_id;
end;
$$;

revoke all on function public.claim_first_flower(text, text, timestamptz) from public;
grant execute on function public.claim_first_flower(text, text, timestamptz) to authenticated;

commit;

begin;

-- Keep the actual verification route, including existing photo/timer/manual rows.
alter table public.mission_completions drop constraint if exists mission_completions_method_check;
alter table public.mission_completions add constraint mission_completions_method_check
  check (method in ('photo', 'timer', 'manual', 'capture', 'photoOrCapture',
    'beforeAfter', 'bracket', 'note', 'record', 'steps'));

create function public.valid_garden_state(s jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare k text; item jsonb; field text;
begin
  if s is null or jsonb_typeof(s) <> 'object' or s->>'version' <> '1'
    or jsonb_typeof(s->'version') <> 'number'
    or not (s ?& array['version','stage','growthStartedAt','advanceAt','given','supplying','resources','doneMissions'])
    or jsonb_typeof(s->'stage') <> 'number' or (s->>'stage')::numeric not between 0 and 5
    or (s->>'stage')::numeric <> trunc((s->>'stage')::numeric) then return false; end if;
  -- Reject unknown fields so photos, notes, audio and other personal content cannot
  -- accidentally be included in a garden snapshot.
  if s - array['version','stage','growthStartedAt','advanceAt','given','supplying','resources','doneMissions'] <> '{}'::jsonb then return false; end if;
  foreach field in array array['growthStartedAt','advanceAt'] loop
    item := s->field;
    if item <> 'null'::jsonb and (jsonb_typeof(item) <> 'number'
      or (item #>> '{}')::numeric <= 0 or (item #>> '{}')::numeric > 8640000000000000
      or (item #>> '{}')::numeric <> trunc((item #>> '{}')::numeric)) then return false; end if;
  end loop;
  if (s->>'stage')::int >= 2 and s->'growthStartedAt' = 'null'::jsonb then return false; end if;
  foreach field in array array['given','supplying','resources','doneMissions'] loop
    if jsonb_typeof(s->field) <> 'object' or not ((s->field) ?& array['water','sun','air','soil'])
      or (s->field) - array['water','sun','air','soil'] <> '{}'::jsonb then return false; end if;
  end loop;
  foreach k in array array['water','sun','air','soil'] loop
    if jsonb_typeof(s->'given'->k) <> 'number' or (s->'given'->>k)::numeric not between 0 and 1000
      or (s->'given'->>k)::numeric <> trunc((s->'given'->>k)::numeric)
      or jsonb_typeof(s->'supplying'->k) <> 'boolean'
      or jsonb_typeof(s->'resources'->k) <> 'number' or (s->'resources'->>k)::numeric not between 0 and 100
      or jsonb_typeof(s->'doneMissions'->k) <> 'array' then return false; end if;
    if jsonb_array_length(s->'doneMissions'->k) > 64 then return false; end if;
    for item in select value from jsonb_array_elements(s->'doneMissions'->k) loop
      if jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') not between 1 and 64 then return false; end if;
    end loop;
  end loop;
  return true;
exception when others then return false;
end;
$$;

create table public.user_gardens (
  user_id uuid primary key references public.user_flowers(user_id) on delete cascade,
  state jsonb not null check (public.valid_garden_state(state)),
  revision bigint not null check (revision >= 1),
  mutation_id text not null check (char_length(mutation_id) between 1 and 128),
  updated_at timestamptz not null default now()
);
alter table public.user_gardens enable row level security;
create policy "Users can read their garden" on public.user_gardens for select
  to authenticated using ((select auth.uid()) = user_id);
revoke all on public.user_gardens from anon, authenticated;
grant select on public.user_gardens to authenticated;

create function public.save_user_garden(p_user_id uuid, p_expected_revision bigint, p_mutation_id text, p_state jsonb)
returns setof public.user_gardens
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); current_row public.user_gardens;
begin
  if owner_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- Reject delayed requests from a previous login using the new login's session.
  if p_user_id is distinct from owner_id then raise exception 'Account changed' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0
    or p_mutation_id is null or char_length(p_mutation_id) not between 1 and 128
    or public.valid_garden_state(p_state) is distinct from true then
    raise exception 'Invalid garden state' using errcode = '22023';
  end if;
  -- Serialize initial inserts as well as updates for this authenticated owner.
  perform 1 from public.user_flowers where user_id = owner_id for update;
  if not found then raise exception 'Acquire a flower first' using errcode = '23503'; end if;
  select * into current_row from public.user_gardens where user_id = owner_id for update;
  if found then
    if current_row.mutation_id = p_mutation_id then
      if current_row.state <> p_state then raise exception 'Mutation reused with different state' using errcode = '22023'; end if;
      return next current_row; return;
    end if;
    if current_row.revision <> p_expected_revision then
      raise exception 'Garden revision conflict' using errcode = '40001';
    end if;
    update public.user_gardens set state = p_state, revision = revision + 1,
      mutation_id = p_mutation_id, updated_at = now() where user_id = owner_id returning * into current_row;
  else
    if p_expected_revision <> 0 then raise exception 'Garden revision conflict' using errcode = '40001'; end if;
    insert into public.user_gardens(user_id, state, revision, mutation_id)
      values(owner_id, p_state, 1, p_mutation_id) returning * into current_row;
  end if;
  return next current_row;
end;
$$;
revoke all on function public.save_user_garden(uuid, bigint, text, jsonb) from public, anon;
grant execute on function public.save_user_garden(uuid, bigint, text, jsonb) to authenticated;

commit;

begin;

drop function public.save_user_garden(uuid, bigint, text, jsonb);
create function public.save_user_garden(p_user_id uuid, p_expected_revision bigint, p_mutation_id text, p_state jsonb, p_completions jsonb default '[]'::jsonb)
returns setof public.user_gardens
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); current_row public.user_gardens; completion jsonb;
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
  if p_completions is null or jsonb_typeof(p_completions) <> 'array' or jsonb_array_length(p_completions) > 128 then
    raise exception 'Invalid completion batch' using errcode = '22023';
  end if;
  for completion in select value from jsonb_array_elements(p_completions) loop
    if completion->>'user_id' is distinct from owner_id::text or completion - array['id','user_id','mission_id','kind','title','method','completed_at'] <> '{}'::jsonb then
      raise exception 'Invalid completion owner or content' using errcode = '42501';
    end if;
    insert into public.mission_completions(id,user_id,mission_id,kind,title,method,completed_at)
      values(completion->>'id',owner_id,completion->>'mission_id',completion->>'kind',completion->>'title',completion->>'method',(completion->>'completed_at')::timestamptz)
      on conflict(id) do nothing;
    if not exists(select 1 from public.mission_completions where id = completion->>'id' and user_id = owner_id) then
      raise exception 'Completion belongs to another account' using errcode = '42501';
    end if;
  end loop;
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
revoke all on function public.save_user_garden(uuid, bigint, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_user_garden(uuid, bigint, text, jsonb, jsonb) to authenticated;

commit;

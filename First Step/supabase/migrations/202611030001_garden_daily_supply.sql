begin;

-- 하루에 요소당 한 번만 공급하도록, 정원 상태에 '마지막으로 다 준 시각'을 더한다.
-- 기존 칸들의 검사는 그대로 두고 lastSupplyAt만 선택 항목으로 허용한다.
-- 아직 이 칸이 없는 예전 저장본도, 예전 빌드가 보내는 상태도 그대로 통과해야 한다.
create or replace function public.valid_garden_state(s jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare k text; item jsonb; field text;
begin
  if s is null or jsonb_typeof(s) <> 'object' or s->>'version' <> '1'
    or jsonb_typeof(s->'version') <> 'number'
    or not (s ?& array['version','stage','growthStartedAt','advanceAt','given','supplying','resources','doneMissions'])
    or jsonb_typeof(s->'stage') <> 'number' or (s->>'stage')::numeric not between 0 and 5
    or (s->>'stage')::numeric <> trunc((s->>'stage')::numeric) then return false; end if;
  -- 사진·메모·녹음 같은 개인적인 내용이 정원 스냅샷에 섞여 들어가지 않도록
  -- 모르는 칸은 계속 막는다. lastSupplyAt만 아는 칸으로 추가한다.
  if s - array['version','stage','growthStartedAt','advanceAt','given','supplying','resources','doneMissions','lastSupplyAt'] <> '{}'::jsonb then return false; end if;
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
  -- lastSupplyAt은 있을 때만 검사한다. 네 요소만 담고, 값은 null이거나 시각이다.
  if s ? 'lastSupplyAt' then
    if jsonb_typeof(s->'lastSupplyAt') <> 'object'
      or not ((s->'lastSupplyAt') ?& array['water','sun','air','soil'])
      or (s->'lastSupplyAt') - array['water','sun','air','soil'] <> '{}'::jsonb then return false; end if;
    foreach k in array array['water','sun','air','soil'] loop
      item := s->'lastSupplyAt'->k;
      if item <> 'null'::jsonb and (jsonb_typeof(item) <> 'number'
        or (item #>> '{}')::numeric <= 0 or (item #>> '{}')::numeric > 8640000000000000
        or (item #>> '{}')::numeric <> trunc((item #>> '{}')::numeric)) then return false; end if;
    end loop;
  end if;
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

commit;

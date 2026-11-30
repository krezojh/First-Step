-- Opt-in nickname directory and private encouragement gifts.
-- All client access goes through one authenticated RPC; no garden state, email
-- or account identifiers are exposed to other users.
create table public.sticker_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (nickname = btrim(nickname) and char_length(nickname) between 2 and 16),
  enabled boolean not null default true
);
create unique index sticker_profiles_nickname_key on public.sticker_profiles (lower(nickname));
create table public.sticker_friends (
  owner_id uuid not null references public.sticker_profiles(user_id) on delete cascade,
  friend_id uuid not null references public.sticker_profiles(user_id) on delete cascade,
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
create table public.sticker_daily_quota (
  sender_id uuid not null references public.sticker_profiles(user_id) on delete cascade,
  gift_day date not null,
  used integer not null check (used between 1 and 5),
  primary key (sender_id, gift_day)
);
create table public.sticker_gifts (
  sender_id uuid not null references public.sticker_profiles(user_id) on delete cascade,
  recipient_id uuid not null references public.sticker_profiles(user_id) on delete cascade,
  request_id uuid not null,
  gift_id uuid not null unique default gen_random_uuid(),
  x double precision,
  y double precision,
  check ((x is null and y is null) or (x is not null and y is not null and x between 0.08 and 0.92 and y between 0.20 and 0.88)),
  sticker text not null check (sticker in ('heart','sun','sprout','butterfly','rainbow','clover')),
  sent_at timestamptz not null default clock_timestamp(),
  primary key (sender_id, request_id),
  check (sender_id <> recipient_id)
);
create index sticker_gifts_recipient_time on public.sticker_gifts (recipient_id, sent_at desc);
alter table public.sticker_profiles enable row level security;
alter table public.sticker_friends enable row level security;
alter table public.sticker_daily_quota enable row level security;
alter table public.sticker_gifts enable row level security;
revoke all on public.sticker_profiles, public.sticker_friends, public.sticker_daily_quota, public.sticker_gifts from public, anon, authenticated;

create function public.encouragement_stickers(
  p_action text,
  p_nickname text default null,
  p_sticker text default null,
  p_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := (clock_timestamp() at time zone 'Asia/Seoul')::date;
  my_profile public.sticker_profiles%rowtype;
  target public.sticker_profiles%rowtype;
  previous public.sticker_gifts%rowtype;
  remaining integer;
  result jsonb;
begin
  if me is null then raise exception 'sticker_auth_required'; end if;
  if p_action = 'register' then
    if p_nickname is null or char_length(btrim(p_nickname)) not between 2 and 16
       or btrim(p_nickname) !~ '^[[:alnum:]가-힣_-]+$' then
      raise exception 'sticker_invalid_nickname';
    end if;
    begin
      insert into public.sticker_profiles(user_id, nickname)
      values (me, btrim(p_nickname)) on conflict (user_id) do nothing;
    exception when unique_violation then raise exception 'sticker_nickname_taken';
    end;
  end if;
  select * into my_profile from public.sticker_profiles where user_id = me;

  if p_action in ('enable','disable') and my_profile.user_id is not null then
    update public.sticker_profiles set enabled = p_action = 'enable' where user_id = me;
    select * into my_profile from public.sticker_profiles where user_id = me;
  end if;

  if p_action in ('state','register','enable','disable') then
    select 5 - coalesce((select used from public.sticker_daily_quota
      where sender_id = me and gift_day = today), 0) into remaining;
    return jsonb_build_object(
      'nickname', my_profile.nickname, 'enabled', coalesce(my_profile.enabled,false),
      'remaining', remaining,
      'friends', coalesce((select jsonb_agg(jsonb_build_object('nickname',p.nickname,'flower',f.flower_id,'enabled',p.enabled and f.user_id is not null) order by p.nickname)
        from public.sticker_friends s join public.sticker_profiles p on p.user_id=s.friend_id
        left join public.user_flowers f on f.user_id=p.user_id where s.owner_id=me), '[]'::jsonb),
      -- Do not alias this row as x: its x coordinate would shadow the row in to_jsonb(x).
      'received', coalesce((select jsonb_agg(to_jsonb(received_gift) order by received_gift.sent_at desc) from
        (select g.gift_id, g.sticker, p.nickname, g.sent_at, g.x, g.y from public.sticker_gifts g
         join public.sticker_profiles p on p.user_id=g.sender_id
         where g.recipient_id=me order by (g.x is not null) desc, g.sent_at desc limit 100) received_gift), '[]'::jsonb)
    );
  end if;

  if my_profile.user_id is null then raise exception 'sticker_register_first'; end if;
  if p_action = 'remove' then
    delete from public.sticker_friends s using public.sticker_profiles p
      where s.owner_id=me and s.friend_id=p.user_id and lower(p.nickname)=lower(btrim(p_nickname));
    return jsonb_build_object('ok',true);
  end if;
  if not my_profile.enabled then raise exception 'sticker_disabled'; end if;
  if p_action = 'send' then
    if p_request_id is null or p_sticker is null or p_sticker not in ('heart','sun','sprout','butterfly','rainbow','clover') then
      raise exception 'sticker_invalid_gift';
    end if;
    -- Serialize quota checks and idempotency across devices for the same sender.
    perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
    select * into previous from public.sticker_gifts where sender_id=me and request_id=p_request_id;
    if found then
      if previous.sticker <> p_sticker or not exists
        (select 1 from public.sticker_profiles where user_id=previous.recipient_id and lower(nickname)=lower(btrim(p_nickname))) then
        raise exception 'sticker_invalid_gift';
      end if;
      return jsonb_build_object('ok',true,'remaining',5-coalesce((select used from public.sticker_daily_quota where sender_id=me and gift_day=today),0));
    end if;
  end if;
  if p_action in ('lookup','add','send') then
    select p.* into target from public.sticker_profiles p join public.user_flowers f on f.user_id=p.user_id
      where lower(p.nickname)=lower(btrim(p_nickname)) and p.enabled and p.user_id<>me;
  elsif p_action = 'recommend' then
    select p.* into target from public.sticker_profiles p join public.user_flowers f on f.user_id=p.user_id
      where p.enabled and p.user_id<>me and not exists
        (select 1 from public.sticker_friends s where s.owner_id=me and s.friend_id=p.user_id)
      order by random() limit 1;
  elsif p_action = 'random_friend' then
    select p.* into target from public.sticker_profiles p join public.user_flowers f on f.user_id=p.user_id
      join public.sticker_friends s on s.friend_id=p.user_id
      where p.enabled and s.owner_id=me order by random() limit 1;
  else
    raise exception 'sticker_unknown_action';
  end if;
  if target.user_id is null then return null; end if;
  if p_action = 'add' then
    insert into public.sticker_friends(owner_id,friend_id) values(me,target.user_id) on conflict do nothing;
  elsif p_action = 'send' then
    -- The database clock, not the phone, defines the shared daily allowance.
    today := (clock_timestamp() at time zone 'Asia/Seoul')::date;
    insert into public.sticker_daily_quota as q(sender_id,gift_day,used) values(me,today,1)
      on conflict(sender_id,gift_day) do update set used=q.used+1 where q.used<5 returning 5-used into remaining;
    if not found then raise exception 'sticker_daily_limit'; end if;
    insert into public.sticker_gifts(sender_id,recipient_id,request_id,sticker)
      values(me,target.user_id,p_request_id,p_sticker);
    return jsonb_build_object('ok',true,'remaining',remaining);
  end if;
  select jsonb_build_object('nickname',target.nickname,'flower',f.flower_id,'enabled',true,
    'isFriend',exists(select 1 from public.sticker_friends s where s.owner_id=me and s.friend_id=target.user_id))
    into result from public.user_flowers f where f.user_id=target.user_id;
  return result;
end;
$$;
revoke all on function public.encouragement_stickers(text,text,text,uuid) from public, anon;
grant execute on function public.encouragement_stickers(text,text,text,uuid) to authenticated;

-- Coordinates are normalized to the garden scene. Only the recipient may edit.
-- Keep placed gifts in the state response even when older than recent gifts.
create function public.place_encouragement_sticker(
  p_gift_id uuid, p_x double precision default null, p_y double precision default null
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sticker_auth_required'; end if;
  if (p_x is null) <> (p_y is null) or
     (p_x is not null and (not (p_x between 0.08 and 0.92) or not (p_y between 0.20 and 0.88))) then
    raise exception 'sticker_invalid_position';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 1));
  if p_x is not null and not exists (
    select 1 from public.sticker_gifts where recipient_id=me and gift_id=p_gift_id and x is not null
  ) and (select count(*) from public.sticker_gifts where recipient_id=me and x is not null) >= 30 then
    raise exception 'sticker_placement_limit';
  end if;
  update public.sticker_gifts set x=p_x,y=p_y where recipient_id=me and gift_id=p_gift_id;
  return found;
end;
$$;
revoke all on function public.place_encouragement_sticker(uuid,double precision,double precision) from public, anon;
grant execute on function public.place_encouragement_sticker(uuid,double precision,double precision) to authenticated;

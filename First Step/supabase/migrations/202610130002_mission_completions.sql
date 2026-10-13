begin;

alter table public.profiles
  add column if not exists onboarding_version smallint not null default 0;

create table if not exists public.mission_completions (
  id text primary key check (char_length(id) between 1 and 128),
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id text not null check (char_length(mission_id) between 1 and 64),
  kind text not null check (kind in ('water', 'sun', 'air', 'soil')),
  title text not null check (char_length(title) between 1 and 100),
  method text not null check (method in ('photo', 'timer', 'manual')),
  completed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists mission_completions_user_completed_idx
  on public.mission_completions (user_id, completed_at desc);

alter table public.mission_completions enable row level security;

create policy "Users can read their mission completions"
  on public.mission_completions for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their mission completions"
  on public.mission_completions for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their mission completions"
  on public.mission_completions for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.mission_completions to authenticated;

commit;

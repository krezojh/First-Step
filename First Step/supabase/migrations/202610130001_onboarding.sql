begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 20),
  missing_environment text[] not null default '{}',
  onboarding_completed_at timestamptz,
  onboarding_version smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_valid_environment
    check (missing_environment <@ array['window', 'sunlight', 'plant']::text[])
);

create table if not exists public.user_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  document_type text not null check (document_type in ('service', 'privacy', 'ai')),
  document_version text not null,
  accepted_at timestamptz not null,
  primary key (user_id, document_type, document_version)
);

alter table public.profiles enable row level security;
alter table public.user_consents enable row level security;

create policy "Users can read their profile"
  on public.profiles for select
  using ((select auth.uid()) = id);

create policy "Users can create their profile"
  on public.profiles for insert
  with check ((select auth.uid()) = id);

create policy "Users can update their profile"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users can read their consents"
  on public.user_consents for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their consents"
  on public.user_consents for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their consents"
  on public.user_consents for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_consents to authenticated;

commit;

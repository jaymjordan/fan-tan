-- Lantern Days: Public Victoria & Invited Cast Schema
-- Run this in the Supabase SQL Editor for project:
-- https://srqesrhrofevukdtndoq.supabase.co

-- 1. Invited email allowlist (managed by project owner in Supabase Dashboard)
create table if not exists public.invited_emails (
  email text primary key,
  family_access boolean not null default true,
  story_access boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.invited_emails enable row level security;
-- No public select/insert/update policies: only triggers (security definer) and Dashboard can read this table.

-- 2. User profiles (holds display name and server-controlled access flags)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Visitor',
  family_access boolean not null default false,
  story_access boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can update own display name" on public.profiles;
create policy "Users can update own display name"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Prevent non-service-role clients from escalating family_access or story_access
create or replace function public.guard_profile_access_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.family_access := old.family_access;
    new.story_access := old.story_access;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_access_flags on public.profiles;
create trigger trg_guard_profile_access_flags
  before update on public.profiles
  for each row execute function public.guard_profile_access_flags();

-- Auto-create profile on signup and grant invited flags if email is in invited_emails
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invited_emails%rowtype;
  has_invite boolean := false;
begin
  if new.email is not null then
    select * into inv from public.invited_emails where lower(email) = lower(new.email);
    has_invite := found;
  end if;

  insert into public.profiles (id, display_name, family_access, story_access)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Visitor'),
    case when has_invite then inv.family_access else false end,
    case when has_invite then inv.story_access else false end
  )
  on conflict (id) do update set
    family_access = excluded.family_access or public.profiles.family_access,
    story_access = excluded.story_access or public.profiles.story_access,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Also sync invite flags if an anonymous user later links an invited email
drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email and new.email is not null)
  execute function public.handle_new_user();

-- 3. Saved characters (sculpted Mixamo presets or Victoria Cast selections)
create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 18),
  kind text not null check (kind in ('preset', 'custom')),
  preset_id text,
  base_model_id text not null default 'hero',
  scarf_colour text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, is_active)
);

alter table public.characters enable row level security;

drop policy if exists "Users manage own characters" on public.characters;
create policy "Users manage own characters"
  on public.characters for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Public Victoria progress (Passport stamps, minigame best scores, last position)
create table if not exists public.player_progress (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_map text not null default 'chinatown',
  last_x real not null default 34.91,
  last_y real not null default 0,
  last_z real not null default -10.03,
  last_yaw real not null default -1.291,
  stamps jsonb not null default '[]'::jsonb,
  best_scores jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.player_progress enable row level security;

drop policy if exists "Users manage own progress" on public.player_progress;
create policy "Users manage own progress"
  on public.player_progress for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

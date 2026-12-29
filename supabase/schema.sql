-- ชวนวิ่ง normalized database schema (version 4).
-- Run once in Supabase SQL Editor, or from the project with `npm run db:push`.
-- Safe to run again: all statements use IF NOT EXISTS / idempotent grants.

create extension if not exists pgcrypto;

-- 1) Accounts: login identity and password hash only. No running-event data here.
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  username_lower text not null unique,
  password_hash text not null,
  password_salt text not null,
  birth_date date,
  role text not null default 'user' check (role in ('user', 'admin')),
  token_version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade path for an existing users table created before the admin role.
alter table public.users add column if not exists role text not null default 'user';
alter table public.users add column if not exists token_version integer not null default 0;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'users_role_check' and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_role_check check (role in ('user', 'admin'));
  end if;
end $$;

-- 2) Running profile / statistics: one row per account, separate from events.
create table if not exists public.running_stats (
  user_id uuid primary key references public.users(id) on delete cascade,
  pace_easy text not null default '',
  pace_long text not null default '',
  pace_tempo text not null default '',
  pace_interval text not null default '',
  pace_recovery text not null default '',
  zone1_min integer,
  zone1_max integer,
  zone2_min integer,
  zone2_max integer,
  zone3_min integer,
  zone3_max integer,
  zone4_min integer,
  zone4_max integer,
  zone5_min integer,
  zone5_max integer,
  details text not null default '',
  updated_at timestamptz not null default now()
);

-- 3) Running invitations ("run club posts"). owner_id is NULL for demo seed
-- rows that do not belong to a real account; real posts reference users(id).
create table if not exists public.runs (
  id text primary key,
  owner_id uuid references public.users(id) on delete cascade,
  host_name text not null,
  title text not null,
  starts_at timestamptz not null,
  details text not null,
  pace text not null,
  distance_km numeric(6, 1),
  duration_min integer,
  location_name text not null,
  location_address text not null default '',
  lat double precision not null,
  lng double precision not null,
  visibility text not null check (visibility in ('public', 'private')),
  join_code text,
  time_zone text not null default 'Asia/Bangkok',
  created_at timestamptz not null default now()
);

alter table public.runs add column if not exists time_zone text not null default 'Asia/Bangkok';

create index if not exists runs_starts_at_idx on public.runs (starts_at);
create index if not exists runs_owner_id_idx on public.runs (owner_id);

-- 4) Who joined which run. Real users reference users(id); demo seed participants
-- have user_id = NULL and keep their fixture key in participant_key.
create table if not exists public.run_participants (
  run_id text not null references public.runs(id) on delete cascade,
  participant_key text not null,
  user_id uuid references public.users(id) on delete cascade,
  display_name text not null,
  joined_at timestamptz not null default now(),
  is_host boolean not null default false,
  primary key (run_id, participant_key)
);

create unique index if not exists run_participants_run_user_unique
  on public.run_participants (run_id, user_id)
  where user_id is not null;

create index if not exists run_participants_user_id_idx
  on public.run_participants (user_id);

comment on table public.users is 'ชวนวิ่ง accounts — username, password hash, optional birth date';
comment on table public.running_stats is 'ชวนวิ่ง running profile — paces by run type, heart-rate zones 1–5, notes';
comment on table public.runs is 'ชวนวิ่ง running invitations / run club posts';
comment on table public.run_participants is 'Membership between accounts (or demo seed people) and runs';

-- Server-only access. The browser never talks to these tables directly;
-- Express uses the service_role / secret key from .env.
alter table public.users enable row level security;
alter table public.running_stats enable row level security;
alter table public.runs enable row level security;
alter table public.run_participants enable row level security;

revoke all on table public.users from anon, authenticated;
revoke all on table public.running_stats from anon, authenticated;
revoke all on table public.runs from anon, authenticated;
revoke all on table public.run_participants from anon, authenticated;

grant select, insert, update, delete on table public.users to service_role;
grant select, insert, update, delete on table public.running_stats to service_role;
grant select, insert, update, delete on table public.runs to service_role;
grant select, insert, update, delete on table public.run_participants to service_role;

-- Upgrade note: the old single-row table public.run_club_state is no longer read
-- by the app. After migrating its data with scripts/migrate-state-to-tables.mjs
-- and verifying, it can be removed with:
--   drop table if exists public.run_club_state;

-- Phase V (T-3111): storage for the new engine. One set of tables for every coach (tenant_id).
-- A sheet is stored row by row as jsonb (cells as the server code sees them; dates as {"$d": iso}), because the
-- server code adds columns at runtime and maps them by header name: a fixed typed table per sheet would break
-- that (see docs/platform/Design.md §4). Only the engine (service role) touches these tables: RLS is on with no
-- policies, and anon / authenticated have no grants.
-- Idempotent: safe to run again.

create table if not exists tenant_state (
  tenant_id text primary key,
  version   bigint not null default 0,          -- bumped by every save (optimistic check for reads that write)
  triggers  jsonb  not null default '[]'::jsonb, -- installed triggers (ScriptApp): {h, every?, at?, day?} (T-3121)
  updated_at timestamptz not null default now()
);
alter table tenant_state add column if not exists trigger_last jsonb not null default '{}'::jsonb;  -- cron.js: key → last run (ms)
alter table tenant_state add column if not exists mail_sent jsonb not null default '{}'::jsonb;     -- emails sent today {day, n} (T-3123)

create table if not exists sheet_meta (
  tenant_id text not null,
  sheet     text not null,
  version   bigint not null default 0,          -- bumped when the sheet changes (engine reuses unchanged sheets)
  n_rows    integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),  -- getSheets() order = creation order, like Google
  primary key (tenant_id, sheet)
);

create table if not exists sheet_rows (
  tenant_id text not null,
  sheet     text not null,
  row_no    integer not null,                   -- 1-based, like the sheet
  cells     jsonb not null default '[]'::jsonb,
  primary key (tenant_id, sheet, row_no)
);

create table if not exists props (
  tenant_id text not null,
  key       text not null,
  value     text not null,
  primary key (tenant_id, key)
);

-- CacheService: unlogged (lost on a crash is fine, like Google's cache).
create unlogged table if not exists cache (
  tenant_id  text not null,
  key        text not null,
  value      text not null,
  hash       text not null,
  expires_at timestamptz not null,
  primary key (tenant_id, key)
);
create index if not exists cache_expires on cache (expires_at);

-- Usage watch (T-3134): calls and answered bytes per WIB day, failed requests (where + tenant only), watch state.
create table if not exists usage_daily (
  day   date primary key,
  calls bigint not null default 0,
  bytes bigint not null default 0
);
create table if not exists usage_errors (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  where_ text not null,
  tenant text not null default ''
);
create index if not exists usage_errors_at on usage_errors (at);
create table if not exists usage_state (
  key   text primary key,
  value jsonb not null
);
-- Staged import (T-3127): moveExport answers saved between the calls of one copy; emptied when the copy is done.
create table if not exists move_stage (
  tenant_id text not null,
  k         text not null,
  v         jsonb not null,
  at        timestamptz not null default now(),
  primary key (tenant_id, k)
);

-- Coach sign-up (T-3173, adapters/signup.js). signups: a form waiting for its email code (30 minutes); after the
-- account exists the form (PIN included) is emptied and the row stays only as a count for the limits (pruned after 2 days).
create table if not exists signups (
  id         text primary key,
  email      text not null,
  slug       text not null,
  ip         text not null default '',
  data       jsonb not null default '{}'::jsonb,
  code_hash  text not null default '',
  key_hash   text not null default '',
  tries      integer not null default 0,
  sends      integer not null default 1,
  created_at timestamptz not null default now(),
  sent_at    timestamptz not null default now()
);
create index if not exists signups_email on signups (email, created_at);
create index if not exists signups_ip on signups (ip, created_at);
-- Coaches made on the platform (sign-up now, XNK HQ later, T-3141). Public: brand, place, city (app start page).
create table if not exists tenants (
  tenant_id  text primary key,
  brand      text not null,
  email      text not null,
  wa         text not null default '',
  place      text not null default '',
  city       text not null default '',
  build      text not null default 'lib',
  source     text not null default 'signup',
  blocked    boolean not null default false,    -- the owner can block (D59)
  created_at timestamptz not null default now()
);
create unique index if not exists tenants_email on tenants (email);
alter table tenants add column if not exists hidden boolean not null default false;   -- XNK HQ: off the coach search list (still works)

alter table tenant_state enable row level security;
alter table sheet_meta   enable row level security;
alter table sheet_rows   enable row level security;
alter table props        enable row level security;
alter table cache        enable row level security;
alter table usage_daily  enable row level security;
alter table move_stage   enable row level security;
alter table usage_errors enable row level security;
alter table usage_state  enable row level security;
alter table signups      enable row level security;
alter table tenants      enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on tenant_state, sheet_meta, sheet_rows, props, cache, usage_daily, usage_errors, usage_state, signups, tenants from anon, authenticated;
  end if;
end $$;

-- Files: storage.sql (Supabase Storage buckets; a plain Postgres has no storage schema).

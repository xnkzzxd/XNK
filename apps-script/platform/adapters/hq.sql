-- XNK HQ on tables (T-3177, docs/platform/HQ.md). The owner's dashboard /adminxnk reads these through the engine route
-- …/xnk-engine/hq. Numbers and settings only: no client names, numbers or data ever land here.
-- Only the engine (service role) touches them: RLS on, no policies, no grants for anon / authenticated.
-- Idempotent: safe to run again.

create table if not exists hq_coaches (
  slug          text primary key,
  exec          text not null,                         -- coach server: Apps Script /exec or engine …/xnk-engine/<slug>
  secret        text not null,                         -- HUB_SECRET of that coach (opens hubStatus / hubExport)
  registered_at timestamptz not null default now(),
  status        jsonb,                                 -- last check {at, ok, problems[], data} (was ST_<slug>)
  push          jsonb not null default '{}'::jsonb,    -- {on, active, relay, exec, subs, at, error} (was PUSH_<slug>)
  out_state     jsonb,                                 -- coach left {at, day, deleteOn, done, hub, final} (was OUT_<slug>)
  site_queue    text not null default ''               -- new site address the coach has not accepted yet (SITEQ_<slug>)
);

create table if not exists hq_subs (
  slug    text primary key references hq_coaches (slug) on update cascade on delete cascade,
  tier    text not null default 'gratis',
  cycle   text not null default 'bulanan',
  price   bigint not null default 0,
  due     text not null default '',                    -- YYYY-MM-DD (WIB) or ''
  email   text not null default '',
  ro      text not null default 'auto',                -- auto | on | off
  setup   jsonb not null default '{"kind":"none","price":0,"paidAt":""}'::jsonb,
  sent    jsonb not null default '{}'::jsonb,          -- reminder emails sent {"<due>|<days>": iso}
  pushed  jsonb,                                       -- read-only state last sent to the coach
  thanks  jsonb                                        -- D86 thank-you months (once)
);

create table if not exists hq_payments (
  id     bigserial primary key,
  slug   text not null references hq_coaches (slug) on update cascade on delete cascade,
  at     text not null,                                -- ISO time it was recorded (the dashboard's key for edit / delete)
  date   text not null,                                -- YYYY-MM-DD paid
  amount bigint not null,
  kind   text not null,                                -- langganan | setup | lifetime | putus
  due    text not null default '',
  next   text not null default '',
  note   text not null default ''
);
create index if not exists hq_payments_slug on hq_payments (slug, id);

create table if not exists hq_plans (
  slug         text primary key references hq_coaches (slug) on update cascade on delete cascade,
  add_f        jsonb not null default '[]'::jsonb,
  off_f        jsonb not null default '[]'::jsonb,
  limits       jsonb,
  enforce_from text not null default '',
  features     jsonb,                                  -- frozen list for lifetime coaches
  pushed       jsonb,                                  -- plan last sent {key, at, error, usage}
  brand        jsonb                                   -- custom brand last sent {on, at, error} (was BRAND_<slug>)
);

create table if not exists hq_history (
  slug        text not null references hq_coaches (slug) on update cascade on delete cascade,
  day         text not null,                           -- YYYY-MM-DD (WIB)
  active30    integer, total integer, done7 integer, next7 integer,
  mail        integer, fetch_n integer, trigger_min numeric,   -- trigger minutes can be fractional (0.02)
  ok          smallint not null default 0,
  primary key (slug, day)
);

create table if not exists hq_settings (
  key   text primary key,
  value jsonb not null
);

-- T-3176: coaches from self sign-up (xnkcoach.id/daftar) are registered by the engine, not copied from the old HQ;
-- their trial end lives in hq_subs.trial (T-3180).
alter table hq_coaches add column if not exists source text not null default '';   -- '' (hub / wizard) | 'signup'
alter table hq_subs    add column if not exists trial  text not null default '';   -- YYYY-MM-DD: Pro until this day, then Free
alter table hq_history alter column trigger_min type numeric;  -- was integer in the first version

alter table hq_coaches  enable row level security;
alter table hq_subs     enable row level security;
alter table hq_payments enable row level security;
alter table hq_plans    enable row level security;
alter table hq_history  enable row level security;
alter table hq_settings enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_coaches, hq_subs, hq_payments, hq_plans, hq_history, hq_settings from anon, authenticated;
  end if;
end $$;

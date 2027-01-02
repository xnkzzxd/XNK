-- Phase AY (docs/kalender/README.md): Google Calendar connections of coaches (adapters/kalender.js).
-- Outside the coach's own sheets on purpose: a Google permission never ends up in a backup, an export or a browser.
-- Only the engine (service role) touches these tables: RLS on, no policies, no grants. Idempotent: safe to run again.

create table if not exists gcal_links (
  tenant_id   text not null,
  coach_id    text not null,
  token_enc   text not null,                            -- Google refresh token, AES-GCM (Vault xnk_gcal_enc_key)
  calendar_id text not null default '',                 -- the separate "XNK" calendar this app made; '' = not made yet
  can_out     boolean not null default false,           -- what the coach allowed on Google's own screen
  can_busy    boolean not null default false,
  out_on      boolean not null default true,            -- the two switches in the panel
  busy_on     boolean not null default true,
  status      text not null default 'ok' check (status in ('ok', 'lost')),   -- lost = permission withdrawn in Google
  out_ver     bigint not null default -1,               -- tenant_state.version the events were last sent for
  out_day     text not null default '',
  out_at      timestamptz,
  busy_at     timestamptz,
  busy_hash   text not null default '',
  lease_until timestamptz,                              -- one sync at a time, without holding a database connection
  created_at  timestamptz not null default now(),
  primary key (tenant_id, coach_id)
);
-- What was sent, so only changes go to Google. Ids and times only, no names.
create table if not exists gcal_events (
  tenant_id text not null,
  coach_id  text not null,
  event_id  text not null,
  hash      text not null,
  start_at  timestamptz not null,
  primary key (tenant_id, coach_id, event_id),
  foreign key (tenant_id, coach_id) references gcal_links (tenant_id, coach_id) on delete cascade
);
-- One started connection: 10 minutes, used once. The browser holds the secret, the table its hash.
create table if not exists gcal_states (
  id         text primary key,
  tenant_id  text not null,
  coach_id   text not null,
  label      text not null,
  created_at timestamptz not null default now()
);

alter table gcal_links  enable row level security;
alter table gcal_events enable row level security;
alter table gcal_states enable row level security;
revoke all on gcal_links, gcal_events, gcal_states from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on gcal_links, gcal_events, gcal_states from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on gcal_links, gcal_events, gcal_states from authenticated; end if;
end $$;

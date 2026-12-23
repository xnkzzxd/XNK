-- Content inside the apps (T-3554, docs/apps/T-3554-design.md): tips & news, exercise fixes and program templates that
-- the Content Manager (adapters/konten-app.js) publishes to every coach and client at once. No coach, client or money data.
-- Only the engine (service role) touches them: RLS on, no policies, no grants for anon / authenticated. Idempotent.

create table if not exists hq_content_app (
  id         text primary key,                      -- made on the device: a repeated save never makes a second item
  kind       text not null,                         -- tip | gerakan | template
  ref        text not null default '',              -- exercise id / template id; '' for a tip
  draft      jsonb not null,                        -- what the editor shows; coaches and clients never get this
  why        text not null default '',              -- why the draft cannot be published yet ('' = it can)
  live_n     int,                                   -- the version that is Terbit now; null = not in the apps
  first_at   timestamptz,                           -- first time Terbit (the date the apps show; an edit is not "new")
  by_role    text not null default 'owner',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists hq_content_app_ref on hq_content_app (kind, ref) where ref <> '';

create table if not exists hq_content_app_versions (   -- every Terbit; the newest 20 per item stay
  item_id text not null references hq_content_app (id) on delete cascade,
  n       int not null,
  data    jsonb not null,
  at      timestamptz not null default now(),
  primary key (item_id, n)
);

create table if not exists hq_content_live (           -- one row: exactly what every coach and client gets
  id   int primary key default 1 check (id = 1),
  v    bigint not null default 1,                       -- goes up with every Terbit / Tarik; part of the apps' data version
  data jsonb not null default '{}'::jsonb,
  at   timestamptz not null default now()
);

alter table hq_content_app          enable row level security;
alter table hq_content_app_versions enable row level security;
alter table hq_content_live         enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_content_app, hq_content_app_versions, hq_content_live from anon, authenticated;
  end if;
end $$;

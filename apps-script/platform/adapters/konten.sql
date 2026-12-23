-- XNK Konten (T-3553, docs/apps/T-3553-content-social.md): XNK's own social media plan, read through the engine route
-- …/xnk-engine/konten. Posts, their pictures and the devices that get the reminder. No coach, client or money data.
-- Only the engine (service role) touches them: RLS on, no policies, no grants for anon / authenticated.
-- Needs adapters/hq.sql (login key and PIN live in hq_settings). Idempotent: safe to run again.

create table if not exists hq_content (
  id          bigserial primary key,
  cid         text unique,                         -- made on the device: a repeated save never makes a second post
  title       text not null default '',
  day         text not null default '',            -- YYYY-MM-DD (WIB) or ''
  time        text not null default '',            -- HH:MM (WIB) or ''
  networks    text not null default '',            -- 'instagram,tiktok,threads'
  status      text not null default 'ide',         -- ide | draf | siap | terbit
  pillar      text not null default '',            -- docs/brand/README.md: data | process | start | roots | built
  caption     text not null default '',
  hashtags    text not null default '',
  notes       text not null default '',
  approved_at timestamptz,                         -- owner only; a helper's change clears it
  posted_at   timestamptz,                         -- set when marked Terbit
  reminded    text not null default '',            -- '<day> <time>' the reminder was sent for (once per planned time)
  by_role     text not null default 'owner',       -- who changed it last: owner | helper
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists hq_content_day on hq_content (day);

create table if not exists hq_content_media (
  id         text primary key,                     -- file id in private storage, folder "konten"
  content_id bigint not null references hq_content (id) on delete cascade,
  pos        int not null default 0,
  type       text not null,
  w          int not null default 0,
  h          int not null default 0,
  thumb      text not null default '',             -- small JPEG data URL for the lists
  design     jsonb,                                -- poster maker settings, to open the poster again
  photo      text not null default '',             -- file id of the photo inside the poster
  created_at timestamptz not null default now()
);
create index if not exists hq_content_media_post on hq_content_media (content_id, pos);

create table if not exists hq_content_subs (
  endpoint   text primary key,                     -- Web Push address or 'fcm:<token>' (Android app)
  p256dh     text not null default '',
  auth       text not null default '',
  label      text not null default '',
  created_at timestamptz not null default now(),
  ok_at      timestamptz                           -- last push that arrived at the push service
);

alter table hq_content       enable row level security;
alter table hq_content_media enable row level security;
alter table hq_content_subs  enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_content, hq_content_media, hq_content_subs from anon, authenticated;
    revoke all on sequence hq_content_id_seq from anon, authenticated;
  end if;
end $$;

-- XNK Konten (T-3553, docs/apps/T-3553-content-social.md): XNK's own social media plan, read through the engine route
-- …/xnk-engine/konten. Posts, their pictures, the devices that get the reminder, the app
-- screens and the AI keys of the writer. No coach, client or money data.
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
  threads     text not null default '',            -- own text for Threads; empty = the caption
  idea        text not null default '',            -- what the AI was asked to write about
  approved_at timestamptz,                         -- owner only; a helper's change clears it
  posted_at   timestamptz,                         -- set when marked Terbit
  reminded    text not null default '',            -- '<day> <time>' the reminder was sent for (once per planned time)
  by_role     text not null default 'owner',       -- who changed it last: owner | helper
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists hq_content_day on hq_content (day);
-- Phase AQ (docs/konten/README.md)
alter table hq_content add column if not exists kind    text  not null default 'xnk';   -- xnk (for coaches) | coach (the owner as a coach)
alter table hq_content add column if not exists answers text  not null default '';      -- the owner's answers to the story questions
alter table hq_content add column if not exists sources jsonb not null default '[]';    -- checked papers (adapters/konten-riset.js), pick = used
-- Phase AV (docs/konten/README.md, "Kata-kataku")
alter table hq_content add column if not exists ai_text jsonb;                          -- what the AI wrote {caption, threads, slides: [text]}; '' = nothing, a missing part = not known
-- Wave 2 (T-3953…T-3955): the story the owner approved, the chosen hook, the first reply on Threads, and lines without proof
alter table hq_content add column if not exists story      text  not null default '';
alter table hq_content add column if not exists hook       text  not null default '';
alter table hq_content add column if not exists hook_style text  not null default '';   -- opini | tanya | cerita | sendiri
alter table hq_content add column if not exists reply      text  not null default '';
alter table hq_content add column if not exists marks      jsonb not null default '[]';   -- caption and Threads: [{f, text, safe, app}]; a slide keeps its own in design.cek

-- Wave 3 (T-3956): the owner does not want to type the numbers of this post
alter table hq_content add column if not exists no_result boolean not null default false;

-- Phase AX (T-4050): which shape the carousel has (konten/formula.js), and where the post comes from:
-- 'fakta:<key>' a feature · 'riset:<paper>' · 'remix:<post id>' · 'tanya' a client's question · 'seri:<id>:<n>' part n of a series
alter table hq_content add column if not exists formula text not null default '';
alter table hq_content add column if not exists origin  text not null default '';

-- How a post did, typed by the owner after a week (T-3956). One row per post and network; null = not filled in.
create table if not exists hq_content_results (
  post_id  bigint not null references hq_content (id) on delete cascade,
  net      text   not null check (net in ('instagram', 'tiktok', 'threads')),
  views    int    not null check (views > 0),
  likes    int    check (likes >= 0),
  comments int    check (comments >= 0),
  saves    int    check (saves >= 0),
  shares   int    check (shares >= 0),
  follows  int    check (follows >= 0),
  at       timestamptz not null default now(),
  primary key (post_id, net)
);

-- Earlier versions of a post (T-4076): its texts and slide designs just before they were replaced, the newest 10. No pictures: a slide is drawn again from its design.
create table if not exists hq_content_versions (
  id      bigserial primary key,
  post_id bigint not null references hq_content (id) on delete cascade,
  at      timestamptz not null default now(),
  by_role text  not null default '',
  why     text  not null default '',                -- what was replaced: teks | slide | kembali (an earlier version was brought back)
  data    jsonb not null                            -- {caption, hashtags, threads, reply, marks, media: [{id, type, w, h, design, photo}]}
);
create index if not exists hq_content_versions_post on hq_content_versions (post_id, id);

create table if not exists hq_content_media (
  id         text primary key,                     -- file id in private storage, folder "konten"
  content_id bigint not null references hq_content (id) on delete cascade,
  pos        int not null default 0,
  type       text not null,                        -- '' = not drawn yet: the page draws it from design when the post opens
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

-- App screenshots for the phone slides, small JPEG data URLs (thumb 160 px, data 900 px).
create table if not exists hq_content_screens (
  id         text primary key,
  name       text not null,
  thumb      text not null default '',
  data       text not null default '',
  created_at timestamptz not null default now()
);

-- The owner's photos and memes (Phase AQ). The file is in private storage like the posts; only name and words ever reach an AI.
create table if not exists hq_content_pictures (
  id         text primary key,                     -- file id in private storage, folder "konten"
  type       text not null,
  name       text not null,
  words      text not null default '',             -- what it shows, when it fits
  ok         boolean not null default false,       -- a photo: nobody else in it, or they agreed. Without it the picture is never given out
  thumb      text not null default '',
  w          int not null default 0,
  h          int not null default 0,
  created_at timestamptz not null default now()
);

-- AI keys (adapters/konten-ai.js). key_enc is encrypted by the engine and never leaves the server.
create table if not exists hq_content_ai_keys (
  id           uuid primary key default gen_random_uuid(),
  label        text not null unique,                -- G1, Q2 …
  provider     text not null check (provider in ('gemini', 'groq', 'openai', 'anthropic', 'openrouter')),
  last4        text not null default '',
  key_hash     text not null unique,                -- sha256: blocks the same key twice
  key_enc      text not null,
  model        text not null default '',
  models       jsonb not null default '[]',
  model_manual boolean not null default false,      -- true = the owner picked the model
  tier         text not null default 'unknown' check (tier in ('paid', 'free', 'unknown')),
  status       text not null default 'checking' check (status in ('checking', 'ready', 'paused', 'error')),
  note         text not null default '',
  checked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists hq_content_ai_one_free on hq_content_ai_keys (provider) where tier = 'free' and status = 'ready';

create table if not exists hq_content_ai_steps (
  id         text primary key,
  name       text not null,
  pos        int not null,
  main_key   uuid references hq_content_ai_keys (id) on delete set null,
  backup_key uuid references hq_content_ai_keys (id) on delete set null,
  manual     boolean not null default false,        -- true = the owner picked; automatic assignment leaves it alone
  check (main_key is null or backup_key is null or main_key <> backup_key)
);
insert into hq_content_ai_steps (id, name, pos) values ('carousel', 'Tulis slide', 1), ('caption', 'Caption', 2), ('threads', 'Teks Threads', 3), ('style', 'Cek gaya', 4)
  on conflict (id) do nothing;

create table if not exists hq_content_ai_usage (
  id         bigserial primary key,
  key_id     uuid references hq_content_ai_keys (id) on delete set null,
  step_id    text not null default '',
  at         timestamptz not null default now(),
  ok         boolean not null,
  backup     boolean not null default false,
  tokens_in  int not null default 0,
  tokens_out int not null default 0,
  ms         int not null default 0,
  error      text not null default ''
);
create index if not exists hq_content_ai_usage_at on hq_content_ai_usage (at);

-- The paper database (T-3656): guidelines, reviews and meta-analyses with our own short summary. Starter set: adapters/konten-papers.js.
create table if not exists hq_content_papers (
  id         text primary key,                      -- DOI in small letters, or 'pmid<number>'
  topic      text not null default 'lain',          -- konten/rules.js TOPICS
  title      text not null,
  by         text not null default '',
  year       int  not null default 0,
  journal    text not null default '',
  type       text not null,                         -- konten-riset.js TYPES
  url        text not null,
  open       boolean not null default false,        -- the whole article is free
  answer     text not null,                         -- what it found, in Indonesian
  quotes     jsonb not null default '[]',           -- the sentences behind it, really in the abstract
  studies    int  not null default 0,
  strength   text not null check (strength in ('kuat', 'sedang', 'lemah')),
  abs        text not null default '',              -- the abstract, for the AI to read again ('' = starter set: its sentences are enough)
  origin     text not null check (origin in ('awal', 'ai', 'sendiri')),
  gone       boolean not null default false,        -- removed by the owner: the starter set and the AI never bring it back
  created_at timestamptz not null default now()
);

-- The owner's own words (T-3950, adapters/konten-suara.js): samples, and what the owner changed in a text of the AI.
create table if not exists hq_content_voice (
  id         text primary key,                      -- hash of the text: the same text never comes in twice
  kind       text not null default 'both' check (kind in ('coach', 'xnk', 'both')),
  use        text not null check (use in ('caption', 'threads', 'cerita', 'chat', 'slide')),
  origin     text not null check (origin in ('tempel', 'wa', 'wawancara', 'edit')),
  text       text not null,
  before     text not null default '',              -- what the AI wrote; '' = a sample
  ask        text not null default '',              -- the interview question it answers
  post_id    bigint references hq_content (id) on delete set null,
  active     boolean not null default true,         -- false = kept, but not shown to the AI
  gone       boolean not null default false,        -- a lesson the owner removed: saving its post again never brings it back
  created_at timestamptz not null default now()
);

create table if not exists hq_content_settings (
  key   text primary key,                           -- 'papers' (version of the starter set) | 'style' (the owner's writing style) | 'auto' (steps assigned by themselves)
  value jsonb not null
);

alter table hq_content       enable row level security;
alter table hq_content_media enable row level security;
alter table hq_content_subs  enable row level security;
alter table hq_content_screens enable row level security;
alter table hq_content_pictures drop constraint if exists hq_content_pictures_type_check;
alter table hq_content_pictures add constraint hq_content_pictures_type_check check (type in ('foto', 'meme', 'lepas'));   -- lepas = a cut-out on white
alter table hq_content_pictures enable row level security;
alter table hq_content_ai_keys enable row level security;
alter table hq_content_ai_steps enable row level security;
alter table hq_content_ai_usage enable row level security;
alter table hq_content_papers enable row level security;
alter table hq_content_settings enable row level security;
alter table hq_content_voice enable row level security;
alter table hq_content_results enable row level security;
alter table hq_content_versions enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_content, hq_content_media, hq_content_subs, hq_content_screens, hq_content_pictures, hq_content_papers, hq_content_ai_keys, hq_content_ai_steps, hq_content_ai_usage, hq_content_settings, hq_content_voice, hq_content_results, hq_content_versions from anon, authenticated;
    revoke all on sequence hq_content_id_seq, hq_content_ai_usage_id_seq, hq_content_versions_id_seq from anon, authenticated;
  end if;
end $$;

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
-- Phase AM (T-3406): a foreign coach's plan price and payments are whole US cents. Rupiah rows keep 'IDR'.
alter table hq_subs     add column if not exists cur text not null default 'IDR';
alter table hq_payments add column if not exists cur text not null default 'IDR';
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

-- ── New XNK HQ, wave 1 (docs/platform/HQ2.md, adapters/hq2.js) ─────────────────────────────────────────────────────
-- Perks, promo codes, referrals, banners and the change log. Same rules as above: service role only, no client data.

alter table hq_coaches  add column if not exists inactive boolean not null default false;  -- nonaktif: coach panel read-only, clients keep working
alter table hq_coaches  add column if not exists hidden   boolean not null default false;  -- hidden from the coach search list
alter table hq_plans    add column if not exists custom   jsonb;                            -- one-off plan {name, clients, coaches, price, features[]}
alter table hq_payments add column if not exists method   text not null default '';       -- transfer | qris | tunai | ''
alter table hq_payments add column if not exists code     text not null default '';       -- promo code given with this payment
alter table hq_payments add column if not exists disc_src text not null default '';       -- discount used on this bill: perk:<id> | code:<id>

-- Per coach: free access (plan + end date + what happens after) or a discount (% / Rp, number of bills or forever).
-- One open row per coach and kind (ended_at = '').
create table if not exists hq_perks (
  id          bigserial primary key,
  slug        text not null references hq_coaches (slug) on update cascade on delete cascade,
  kind        text not null check (kind in ('free', 'discount')),
  tier        text not null default '',            -- free: plan given (free … studio, or 'custom' = hq_plans.custom)
  until       text not null default '',            -- free: last free day YYYY-MM-DD (WIB); '' = forever
  after       text not null default 'free',        -- free: free | bill (bill the given plan) | tier (bill after_tier)
  after_tier  text not null default '',
  disc_kind   text not null default '',            -- discount: pct | rp
  disc_value  bigint not null default 0,
  bills       integer,                             -- discount: number of bills, null = every bill
  reason      text not null default '',
  notify      boolean not null default false,      -- tell the coach when it ends
  created_at  timestamptz not null default now(),
  ended_at    text not null default '',
  end_note    text not null default ''
);
create unique index if not exists hq_perks_open on hq_perks (slug, kind) where ended_at = '';

-- Promo codes. kind pct | rp (per bill, `bills` bills or forever) | months (free months added to the paid period).
create table if not exists hq_codes (
  code        text primary key,                    -- upper case A–Z 0–9 -
  kind        text not null check (kind in ('pct', 'rp', 'months')),
  value       bigint not null,
  bills       integer,                             -- pct / rp: bills it lasts, null = every bill
  max_uses    integer,                             -- null = no limit
  plans       jsonb not null default '[]'::jsonb,  -- plans it works for; [] = every paid plan
  until       text not null default '',            -- last day it can be used, '' = no end
  is_on       boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists hq_code_uses (
  id          bigserial primary key,
  code        text not null references hq_codes (code) on update cascade on delete cascade,
  slug        text not null references hq_coaches (slug) on update cascade on delete cascade,
  at          timestamptz not null default now(),
  by          text not null default 'owner',       -- owner | coach
  pay_at      text not null default ''             -- hq_payments.at it came with, if any
);
create index if not exists hq_code_uses_slug on hq_code_uses (slug);

-- Referral (D77): a coach invited by another through xnkcoach.id/daftar?ajak=<slug>; 1 free month per paying invite.
create table if not exists hq_referrals (
  invited     text primary key references hq_coaches (slug) on update cascade on delete cascade,
  inviter     text not null references hq_coaches (slug) on update cascade on delete cascade,
  signed_at   timestamptz not null default now(),
  paid_at     text not null default '',            -- first paid bill of the invited coach
  rewarded_at text not null default '',            -- free month given to the inviter
  reward      text not null default ''
);
create index if not exists hq_referrals_inviter on hq_referrals (inviter);

-- Banner at the top of coach panels.
create table if not exists hq_banners (
  id          bigserial primary key,
  text        text not null,
  target      text not null default 'all' check (target in ('all', 'free', 'trial', 'paid')),
  until       text not null default '',            -- last day shown, '' = until stopped
  is_on       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Every HQ change: when, coach, what, who, coach told yes / no. Slug is plain text so the log outlives a deleted coach.
create table if not exists hq_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  slug        text not null default '',
  what        text not null,
  by          text not null default 'owner',       -- owner | sistem | coach
  notified    boolean not null default false
);
create index if not exists hq_log_slug on hq_log (slug, id);

alter table hq_perks     enable row level security;
alter table hq_codes     enable row level security;
alter table hq_code_uses enable row level security;
alter table hq_referrals enable row level security;
alter table hq_banners   enable row level security;
alter table hq_log       enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_perks, hq_codes, hq_code_uses, hq_referrals, hq_banners, hq_log from anon, authenticated;
  end if;
end $$;

-- ── HQ upgrade (T-3670, docs/platform/HQ2.md "Chat"): templates, private notes, use counts ──────────────────────────
-- WhatsApp templates the owner changed or added; the built-in texts live in adapters/hq2.js (CHAT_TPL).
create table if not exists hq_chat_templates (
  key        text primary key,                     -- a built-in key (changed text) or 'x…' (the owner's own)
  name       text not null,
  text       text not null,
  updated_at timestamptz not null default now()
);

-- Private notes per coach, with an optional follow-up day.
create table if not exists hq_notes (
  id         bigserial primary key,
  slug       text not null references hq_coaches (slug) on update cascade on delete cascade,
  text       text not null default '',
  follow     text not null default '',             -- YYYY-MM-DD (WIB) or ''
  done       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists hq_notes_slug on hq_notes (slug, id);

-- How often a coach used the panel per day, by function name; all client calls together under fn '~klien'. Counts only.
create table if not exists hq_use (
  slug    text not null references hq_coaches (slug) on update cascade on delete cascade,
  day     text not null,                           -- YYYY-MM-DD (WIB)
  fn      text not null,
  n       integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (slug, day, fn)
);

alter table hq_chat_templates enable row level security;
alter table hq_notes          enable row level security;
alter table hq_use            enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_chat_templates, hq_notes, hq_use from anon, authenticated;
  end if;
end $$;

-- ── Payments that turn a plan on by themselves (T-4207, docs/hq/README.md §5) ───────────────────────────────────────
-- One row per QR a coach opened in Bayar. amount is unique for 8 days, so the amount alone tells whose payment it is.
create table if not exists hq_pay_orders (
  id          text primary key,
  slug        text not null references hq_coaches (slug) on update cascade on delete cascade,
  tier        text not null,                       -- starter | pro30 | pro | studio | custom
  cycle       text not null,                       -- bulanan | tahunan | lifetime
  code        text not null default '',
  price       bigint not null,                     -- after discount and code
  amount      bigint not null,                     -- what the QR asks for (a little lower than price)
  status      text not null default 'open' check (status in ('open', 'paid', 'bukti', 'ganti', 'batal')),
  created_at  timestamptz not null default now(),
  until       timestamptz not null,
  paid_at     timestamptz,
  undo        jsonb                                -- what was there before, for Batalkan
);
create index if not exists hq_pay_orders_amount on hq_pay_orders (amount, created_at);
create index if not exists hq_pay_orders_slug on hq_pay_orders (slug, created_at);

-- Money the reader in the HQ Android app saw come in: amount, time and a fingerprint, never a name or the text.
create table if not exists hq_pay_in (
  id          bigserial primary key,
  fp          text not null unique,
  amount      bigint not null,
  at          timestamptz not null,
  got_at      timestamptz not null default now(),
  status      text not null default 'belum' check (status in ('belum', 'cocok', 'bukti', 'lain')),
  order_id    text references hq_pay_orders (id) on delete set null,
  note        text not null default ''
);
create index if not exists hq_pay_in_status on hq_pay_in (status, at);

alter table hq_pay_orders enable row level security;
alter table hq_pay_in     enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on hq_pay_orders, hq_pay_in from anon, authenticated;
  end if;
end $$;

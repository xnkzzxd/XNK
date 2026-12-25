# XNK HQ on database tables (T-3177)

The new HQ (perks, codes, custom plans, log; 2026-12-16) is in [HQ2.md](HQ2.md).

Owner's choice 2026-12-12: XNK HQ is **rewritten on real tables** in the engine's Postgres, not run as the old
`Pusat.gs` on the engine (PR 297, closed as superseded). This page is the plan for step 1 (same HQ, new home) and
what follows in step 2 (the new HQ pages of Open.md §6).

## Step 1 · Same HQ, new home

What the owner sees does not change: `/adminxnk` keeps its look and its calls (`{fn, args}` → `{ok, data}`), only
`pusatUrl` in hub.json changes to the engine (`…/functions/v1/xnk-engine/hq`). Every function the page, the coach
setup wizard (`pusatRegister`) and the hub workflow Push XNK (`pusatPushTargets`) call answers in the same shape.

### Where things live

| Old (Script Properties of the HQ project) | New |
| --- | --- |
| `COACHES` (slug → exec, secret, at) | `hq_coaches` one row per coach (`slug` primary key, `exec`, `secret`, `registered_at`) |
| `ST_<slug>` last check | `hq_coaches.status` (jsonb) |
| `HIST_<slug>` 30 days of numbers | `hq_history` one row per coach and WIB day (typed numeric columns) |
| `SUB_<slug>` subscription | `hq_subs` one row per coach (tier, cycle, price, due, email, ro, setup, sent, pushed, thanks) |
| `SUB_<slug>.pay` payments | `hq_payments` one row per payment (`id`, `slug`, `at`, `date`, `amount`, `kind`, `due`, `next`, `note`) |
| `PLAN_<slug>`, `BRAND_<slug>` | `hq_plans` one row per coach (`add`, `off`, `limits`, `enforce_from`, `features`, `pushed`, `brand`) |
| `PUSH_<slug>` | `hq_coaches.push` (jsonb; the relay secret stays service-role only) |
| `OUT_<slug>` coach left | `hq_coaches.out` (jsonb) |
| `SITEQ_<slug>` | `hq_coaches.site_queue` |
| `LATEST_LIB`, `PUSHKICK_LAST`, fetch count, guess counters, sessions key | `hq_settings` (key → jsonb) |
| `PUSAT_PIN`, `PUSAT_ENROLL_CODE` | `hq_settings` as salted SHA-256 hashes, never plain |
| `GITHUB_TOKEN`, `PUSAT_PUSH_SECRET`, `PUSAT_EMAIL`, `PUSAT_WA`, `HUB_URL`, `HUB_REPO`, `XNK_REPO`, `QUOTA_*` | `hq_settings` (service role only, like the coaches' secrets in `hq_coaches`) |
| the old HQ's own `/exec` | `hq_settings.PUSAT_OLD_URL` (from Vault `xnk_move_hq` at the copy) |
| Backup state `BK_*`, `BKST_*` and the Drive folders | stay on the old Apps Script HQ (below) |

Every slug column references `hq_coaches(slug) on update cascade`, so **Ganti slug** is one `update` instead of
moving eight property keys. RLS is on with no policies and anon / authenticated have no grants, like every other
engine table: only the engine (service role) reads them. No client data is ever stored here (numbers only, as today).

### Code

- `apps-script/platform/adapters/hq.sql` — the tables (idempotent).
- `apps-script/platform/adapters/hq.js` — the HQ server: `createHq({sql, pure, fetch, mail, ownerEmail, now})` →
  `handle(body)`, `tick()` and `importProps(props)`. Plain JavaScript, runs in Node (tests) and Deno (engine). One
  call = one transaction under an advisory lock: the HQ state (a few coaches) is loaded, the ported functions work on
  it as they did on Script Properties, and the changed rows are written back.
- `out/worker-hq.js` — hq.js plus Pusat.gs as text, loaded by the function only on the first HQ call or tick.
- Tests: `apps-script/platform/tests/hq.test.js` loads the same Script Properties into the old HQ (vm) and the new
  tables, and checks both answer the dashboard alike and call the coaches alike (Postgres, like CI).
- The fixed tables that must stay equal to other files (`PUSAT_TIERS`, `PUSAT_PLAN_TIER`, `PUSAT_SETUP`, reserved
  slugs, `cleanPlace_`, `subStatus_`, date helpers) are **read from `xnk-pusat/src/Pusat.gs`** at build time, so
  the existing tests that compare them with `hub-harga.js` and `Plan.gs` keep guarding one source.
- Engine route: `…/xnk-engine/hq` (POST, same contract as the old `/exec`). The existing 5-minute `_tick` also runs
  `hq.tick()`: the daily check at 06:00 WIB and the Push XNK kick every 10 minutes from 05:00 to 22:59 WIB. HQ
  runs only where `hq_settings` holds a session key (xnk-prod after the copy), so xnk-test stays quiet.
- Network: Deno `fetch`. Apps Script coaches answer a POST with a 302; the HQ posts with `redirect: 'manual'` and
  then GETs the `Location`, like `postAppsRaw_` did. Engine coaches (after sign-up) answer the POST directly.
- Email: Resend (`createResendMail`) to the owner's address (`PUSAT_EMAIL`, else Vault `xnk_owner_email`).

### Google Drive stays on the old HQ ("Google helper")

Supabase has no Drive. Weekly backups of Apps Script coaches, **Backup sekarang**, the final backup + Excel of a
leaving coach and the backup folder rename keep running on the old Apps Script HQ. After the copy it only does
that (function `pusatOld`, guarded by the existing `PUSAT_PUSH_SECRET`); its dashboard functions, daily check and
push kick stop, so nothing runs twice. The new HQ reads backup status from it (10-minute copy) and forwards the
buttons. When the last Apps Script coach has moved, the helper is switched off (engine coaches have the nightly
Drive copy from `runPushBack`, T-3126).

### Copy (one time, rehearsal first)

1. Owner runs `setupMoveSecret` in the old HQ editor and saves Vault `xnk_move_hq` = `{"exec", "secret"}`.
2. `POST …/xnk-engine/hq/_import` (cron secret) reads `pusatMoveExport` (Script Properties without backup state) and
   writes the tables in one transaction; the answer has counts only. Running it again replaces the tables.
   A rehearsal copy answers the dashboard but its timer stays off (`tick` answers `skipped: 'gladi'`), so the
   daily email, subscription reminders and push kicks are not sent twice; only the final copy sets `LIVE`.
3. Compare `pusatOverview` from both servers field by field, then the dashboard on both (screenshots, phone and
   desktop).
4. With the owner's OK: `{"final": true}` marks the old HQ moved (its timers stop) and turns the new timers on, then
   `pusatUrl` in hub.json changes. Afterwards run `setupMoveSecret` once more in the old HQ (rotates the secret,
   which was shown in chat on 12 Dec).

Rollback: put the old `pusatUrl` back and clear `PUSAT_MOVED_TO` in the old HQ; nothing was deleted there.

## Step 2 · New HQ pages (after sign-up, T-3174)

Open.md §6 (D66): coaches from the `tenants` table (sign-ups), actions (change plan, extend, mark paid with proof,
block / unblock, hide from search, reset PIN, close account), money, growth, capacity, banner. These read the same
`hq_*` tables plus `tenants`; screens are built first and shown to the owner (D114).

**Moved hub coaches (2026-12-25):** HQ calls a coach whose `hub.json` entry has `moved.exec` on the engine and keeps that address in
`hq_coaches.exec` (`execOf` in `adapters/hq.js`). Before this, plans, bills and checks for Claudia and Vinna still went to their old
Apps Script copies, so they never reached the live apps.

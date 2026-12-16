# Phase V tasks (T-3100+)

Status key: `[ ]` open · `[~]` in progress · `[x]` done · `[-]` dropped. 👤 = needs the owner. Every task is one PR with tests, and every PR from Wave 1 on must pass the pixel diff (R1). Nothing here switches off the old system (R2) until Wave 7.

## Wave 0 · Accounts and ground rules
- [x] **T-3100** Approve this plan (👤, approved 2026-12-05).
- [x] **T-3101** Accounts checklist (👤 creates, Claude writes the steps): Supabase free project "xnk-test" (Singapore; kept for good as the test project, D46), free Cloudflare account (Pages only), Resend account, 2FA and recovery codes, all owned by the owner's account.
- [x] **T-3102** Email provider: **Resend** (owner, D40). Account setup is part of T-3101.
- [x] **T-3103** Repo layout: `apps-script/platform/` (adapters, Worker build, tools, tests), CI job `platform` added to `checks`.

## Wave 1 · The engine (proof on one screen first)
- [x] **T-3110** Spike: the portal's **Hari ini** screen running on a Supabase Edge Function with the demo seed in the test project; screenshots on a phone next to today's, call times and **CPU time per call** (against the 2 s limit). Go / no-go for the approach and for Edge Functions vs the USD 5 fallback (👤 looks at it).
- [x] **T-3111** Adapters: `SpreadsheetApp`, `PropertiesService`, `CacheService` (cache table), `LockService` (advisory lock), `Utilities`, `Session`, starting from `tools/demo-runtime.js`. Built in `apps-script/platform/adapters/` (google.js, engine.js, memory-store.js, pg-store.js, schema.sql); storage changed to one row table for every sheet (Design §4).
- [x] **T-3112** `tools/build-worker.js`: bundle `src/*.gs` + adapters into the Edge Function (and the Workers fallback target); `doPost`-compatible endpoint with the same `{ok, data}` / error codes. Built: `out/worker.js` + `worker/index.ts`, deployed as `xnk-engine` on `xnk-test` (demo tenant on the real tables).
- [x] **T-3113** Run the whole `pt-scheduler/tests` suite against the real adapters (local Postgres in CI). All green. Done: `XNK_ENGINE=1` in `tests/harness.js` (database round trip after every call): 936 pass, 3 grid-tidy tests skipped on purpose (no grid in Postgres), 0 fail; CI step in job `platform`.
- [x] **T-3114** `browser-check.js` with `RPC_MODE=worker`; `tools/pixel-diff.js` (old vs new backend, phone / tablet / desktop, light / dark). Both required in CI. Done: the browser check runs with `XNK_ENGINE=1` (every answer from the new engine, all checks pass) and `apps-script/platform/tools/pixel-diff.js` compares 42 screens (all identical); CI job `browser check (new engine)`, required through `checks`.

## Wave 2 · Files, cron, outside services
- [x] **T-3120** `DriveApp` → Supabase Storage (photos, proofs, coach photos), data URLs unchanged.
- [x] **T-3121** Cron (`pg_cron` + `pg_net`): reminders, warm cache, push planner per tenant.
- [x] **T-3122** Web Push signed in the Worker (no GitHub relay for moved coaches).
- [x] **T-3123** Email through the chosen provider; reminder digests by email and Telegram alerts moved to coach push for moved coaches (D13); quota counting.
- [x] **T-3124** Measure every API function on the new engine; list the slow ones (for Wave 6).

## Wave 3 · Copy tools and the rehearsal with the owner's data (D56)
- [x] **T-3125** Copy a coach: `moveExport` (+ owner `setupMoveSecret`, `MOVE_SECRET`), engine route `_import` = pull → load → verify (row counts, cell checksums, properties); `PUSH_GH_TOKEN` and `TELEGRAM_*` left out (the new engine sends pushes itself, T-3122; Telegram dropped, D13). At the copy, set `NOTIF_PUSH_ALERTS=true` and `NOTIF_EMAIL_REMINDERS=on` (T-3123).
- [x] **T-3125b** Files from Drive into Storage (`moveFiles` + route `_files`, Design §5): run on `xnk-prod` 2026-12-07, 6 files copied (5 client photos, 1 coach photo), 0 missing; the data holds no progress photos or proofs. 40 read calls compared on both systems 2026-12-09.
- [x] **T-3126** `push-back`: nightly copy into the old Sheet, run by the old Apps Script project (`runPushBack` + owner `setupPushBack(url)` in `src/Pindah.gs`; engine route `<tenant>/_export`, MOVE_SECRET, live coaches only).
- [x] **T-3128** Free-plan fit (D55): the cron asks the engine once for all coaches (`.../xnk-engine/_tick`, `engine.tickAll`: 3 coaches at a time, 100 s budget, the ones left go first next time). The size per coach moved to the usage watch in T-3134.
- [~] **T-3127** Rehearsal (D56; copies are marked `XNK_REHEARSAL`: no push, email only to the coach; `xnkcoach.id/xnk` shows the test copy until the move, owner's choice): copy the owner's real data privately into the production project (T-3132 first), `verify-tenant` on every screen's answer, pixel diff with real data, 👤 clicks through on the phone for 2–3 days; fix every difference found. The live site is not touched.

## Wave 4 · New domain and the owner's move
- [ ] **T-3130** 👤 ~~Buy `xnkcoach.id`~~ (bought 2026-12-06), point it to Cloudflare; email DNS records (SPF, DKIM, DMARC).
- [~] **T-3131** Pages on the new domain (same build); redirect pages on the old addresses with the login handoff. Built: `tools/build-redirect.js` (login + unsent saves in `#handoff=…`, old service workers removed), receiver in `src/Scripts.html`, client portal at `xnkcoach.id/xnk/klien/`, switch `apps-script/platform/moved.json` (off; xnk.my.id pages + the portal folder pulled by book.xnkbooking.my.id). Left: xnkbooking.my.id landing (owner's choice).
- [~] **T-3132** Production project on the **Free plan** (D55), in the XNK Coach org next to `xnk-test` (2 active projects is the Free maximum); daily keep-awake job for both projects. Made 2026-12-06: `xnk-prod` (ref `fzxwcdlhxylzffmgfesu`, Singapore), tables + buckets applied, Vault `xnk_no_demo` (no demo tenants); keep-awake `.github/workflows/keep-awake.yml` (`_ping`). Left: engine deploy + cron after this merge, 👤 `RESEND_API_KEY` secret.
- [~] **T-3133** Cutover night for xnk.my.id → xnkcoach.id/xnk, **Sunday 23:00 WIB** (Design §5), then 2 weeks of watching. Way back ready.
  - [x] Pause notice + freeze: Script Property `MOVE_PAUSE` set through `setMovePause(MOVE_SECRET, {at, min, to, freeze})` (src/Pindah.gs); band in panel and portal from 2 days before until the pause ends; `freeze` = the T-2251 read-only gate, also on production.
  - [x] Move-night state machine `adapters/cutover.js` + engine route `<tenant>/_cutover`, workflow `moved.yml` (branch `moved-switch`) + `pages.yml` switch, xnkbooking.my.id landing on the new engine (`landingExec`).
  - [~] Engine v8 deployed on `xnk-prod`, real move armed (`XNK_CUTOVER` at 2026-12-13T16:00Z), pg_cron `xnk-cutover` every minute (checked 2026-12-09). Dry run on xnk-test: not recorded.
  - [x] 40 read calls compared on both systems (T-3125b second half): one gap (old Google Form reviews), fixed by copying that spreadsheet too.
- [x] **T-3134** Backups (built: nightly copy into `XNK Backup/<coach>/Malam` after the copy back, 8 kept, alerts, `setupMoveSource` restore path, [Restore.md](Restore.md); usage watch + grouped error emails in `adapters/usage.js`; the restore is rehearsed on `xnk-test` during T-3127; the Rp 750rb check has no monthly paid item to watch yet): nightly 02:00 WIB full copy to the owner's Drive (D47), the only backup on Free, with a restore rehearsed on the test project; daily usage watch with alerts at 70 % / 90 % of the Free limits (Design §8b) and the Rp 750rb alert for paid items (D29); grouped error alerts (D48).
- [ ] **T-3135** Move `/demo` and `/app` to the new domain (D35, D36).

## Wave 5 · Hub coaches, then XNK HQ
- [~] **T-3140** Cutover runbook as a script; smallest coach first, one a week, faster after three smooth moves (D27). Free-plan coaches included (D20). Built 2026-12-12 ([HubMove.md](HubMove.md)): Library pages on app.xnkcoach.id (`build: "lib"`), import sets `XNK_BUILD` / `XNK_OWNER_EMAIL` / `SITE_URL`, `dry` move on xnk-test, copy back switched on by the script, hub.json `moved` redirect with this coach's login only, old reminders / push stop after the move. Left: dry run + look-check for Claudia and Vinna, then each move night (👤 date).
- [ ] **T-3141** XNK HQ reads the `tenants` table; adding a coach from XNK HQ with no Google project.
- [x] **T-3142** Android and desktop apps rebuilt with the new URL (D34); retire the sideloaded iPhone app and `ios.yml` (D30). Built 2026-12-12 (PR 292): panel app → `app.xnkcoach.id/xnk/`, client app → `app.xnkcoach.id/xnk/klien/`, hub app → `app.xnkcoach.id/` (owner: all apps now), `ios/` + `ios.yml` removed; release `app-latest` republished 2026-12-12.

## Wave 6 · Speed (starts right after the owner's move, D26, alongside Wave 5)
- [ ] **T-3150** Rewrite the hottest reads in SQL, one function per PR, each proven equal to the old answer.
- [ ] **T-3151** Turn off the warm cache for moved coaches once measurements show it no longer helps (D41).

## Wave 7 · Settle the old system as a permanent backup
- [ ] **T-3160** The old Apps Script projects stay installed for good (D15), read-only, with the nightly copy. Keep their deploy pipeline working so a way back stays possible; drop only the GitHub push relay for moved coaches.

## Wave 8 · XNK Coach for every coach (plan in [Open.md](Open.md); owner's round 7, D57–D115, answered 2026-12-07)
- [x] **T-3170** Parity check: every public function in `tests/api-lists.js` marked ok / changed / dropped on the engine (Open.md §7). Built 2026-12-10: [Parity.md](Parity.md), generated by `apps-script/platform/tools/parity.js` from `tools/parity.json` (288 functions: 259 ok, 14 changed, 15 dropped); `tests/parity.test.js` fails on a new function that reaches `UrlFetchApp` without a verdict, or a stale Parity.md.
- [x] **T-3188** One server build for every coach: the 57 Library text swaps (brand, site address, owner WhatsApp number, Form reviews, `LOCK_DEFAULT_ON`, "Didukung XNK") must hold on the engine ([Parity.md](Parity.md) `library`). Built 2026-12-10: the engine runs the Library build itself for a coach with prop `XNK_BUILD=lib` (`out/worker-lib.js`, loaded on first use; `engine.js` option `variants`); CI runs the whole suite on it (`check-compat.js`, `XNK_ENGINE=1`). A hub coach's move sets `XNK_BUILD=lib` (T-3140).
- [x] **T-3171** Worker `xnkcoach-app` on `app.xnkcoach.id`: app start page, `/<slug>/` panel and `/<slug>/klien/` portal from the same build, per-slug storage prefix (D57). Built: `tools/build-app.js` (coach list `app/coaches.json`, start page `app/index.html`), deployed by xnkcoach.yml; hub coaches join at their move (build `lib`, Wave 5).
- [x] **T-3172** `free` plan in `PLAN_TIERS` (3 clients, core features, push only) + `hub-harga.js` + XNK HQ tiers (D60).
- [ ] **T-3173** Sign-up `xnkcoach.id/daftar`: email code, slug check, PIN, Turnstile, limits; engine creates the tenant (D59). Built 2026-12-12 (draft PR, closed until the owner opens it): `adapters/signup.js`, engine route `_signup`, pages `/daftar/`, `/syarat/`, `/privasi/`, signed-up coaches on app.xnkcoach.id ([STATUS.md](STATUS.md)).
- [ ] **T-3174** Table `coach_public` + Pengaturan → Halaman & akun (page, slug, plan, close account) (D62).
- [ ] **T-3175** Coach page template `xnkcoach.id/<slug>` and the market `xnkcoach.id/cari` from the public data, edge-cached (D62). First part built 2026-12-11: the hub's coach page at xnkcoach.id/<slug>/ and the existing search pointing at it, list from hub.json (Zan); the section template and `coach_public` data follow with T-3174.
- [ ] **T-3176** Plan payments with proof, confirmed in XNK HQ (D63). Built 2026-12-12 (draft PR, screenshots to the owner): panel Pengaturan → Akun → **Bayar / naik paket** (`src/BayarPaket.gs`, part 34, sheet `#sheet-pp`): pick plan + cycle, bank / QRIS from XNK HQ (`XNK_PLAN.pay`), proof photo to the coach's private Drive (`PLAN_PAY_REQ`), allowed in read-only mode. XNK HQ: proofs listed on Uang (engine coaches from the `props` table at once, Apps Script coaches with the daily `hubStatus.payReq`), photo via `hubPayProof`, Konfirmasi = payment + plan push (`pusatPayDecide`), Tolak needs a reason, owner email from the 5-minute tick, bank / QRIS in "Rekening untuk coach" (`PAY_INFO`, set again after the final copy). Sign-up coaches are registered in `hq_coaches` (`source = 'signup'`, trial in `hq_subs.trial`) and survive the final copy.
- [~] **T-3177** XNK HQ on the database, all at launch (D66): coaches, actions, money, growth, capacity, banner (Open.md §6). Plan: [HQ.md](HQ.md). Step 1 (same HQ on `hq_*` tables, Drive on the old HQ as helper) built 2026-12-12, not switched on; step 2 (new pages) after sign-up.
- [ ] **T-3178** Inactive Free accounts: reminder, freeze, page hidden (D61).
- [ ] **T-3180** Trial, downgrade and referral: 14-day Pro trial (D68; built 2026-12-12 with T-3173: `XNK_PLAN.trialUntil` / `after`), pick-who-stays on downgrade (D74), invite links with a free month per paying invite (D77).
- [ ] **T-3181** Sign-up extras: Syarat & Kebijakan Privasi draft for the owner (D73), guided tour (D80), client self-register switch (D69), Studio owners adding coaches (D84), Bantuan page + paid WhatsApp (D72).
- [ ] **T-3182** Coach brand on installed apps for paid plans (D70); Free portal hides paid parts (D79); search order (D71); waitlist at 90 % of a Free limit (D83).
- [x] **T-3183** New prices at launch (D85–D94): `PLAN_TIERS`, `hub-harga.js`, `PUSAT_TIERS` together (tests compare them); setup Standar removed, Custom kept; thank-you months for setup payers; Studio extra-coach add-on; unpaid → Free. Built 2026-12-10 (prices live at once, Zan); the 14-day trial is T-3180.
- [~] **T-3184** Realtime "changed" signals (D96–D99). Built 2026-12-16 for **every** save (owner widened it: "for EVERYTHING"): `adapters/live.js` + `parts/app/40-langsung.part`, see STATUS. Left: sets stream while the coach watches a live workout (D98).
- [ ] **T-3185** "Kirim pengingat" list on Hari ini + coach push for Free coaches (D101, screenshots first); iPhone install card (D105).
- [x] **T-3186** Measure CPU per call on the owner's real data (xnkcoach.id/xnk) before the move night (D103); pass = main screens at least 30 % faster than Apps Script (D115).
- [ ] **T-3187** Security and data: "Hapus akun" request + coach confirm + deletion (D107; built 2026-12-12 with "Unduh data saya" and "Minta perbaikan data" (D116–D118), off until `DATA_REQUESTS_ENABLED`, [HapusAkun.md](HapusAkun.md), breach runbook [Kebocoran.md](Kebocoran.md)), monthly restore drill on xnk-test (D108), PIN-lock email to the coach (D109), Turnstile + email link on sign-up (D110), move-night live checklist with automatic repoint (D111), 07:00 health email for 2 weeks then weekly (D112, built 2026-12-10: `usage.health`). Built 2026-12-10: restore drill (`_drill`, `adapters/drill.js`, Restore.md) and PIN-lock email (`_pinLockMail_`).
- [~] **T-3189** Nightly backup for coaches who live only on the engine (signed up, no Apps Script copy): the old XNK HQ project pulls each one 01:00–05:59 WIB into `XNK Backup/<coach>/Malam/<coach> <date>.json.gz` (8 kept, 06:00 email when one is missing), restore and the monthly drill read it through `pusatNight` (Restore.md). Built 2026-12-12 (`adapters/night.js`, `runPusatNight`); setup on prod left (Restore.md "Setup"). Must run before sign-up opens.
- [ ] **T-3179** Move xnkcoach.id/xnk → app.xnkcoach.id/xnk with a redirect (D58); xnk.web.id coaches then move straight into the new app (Wave 5, D65).

## After Phase V (separate phases)
**English first (D38)**, client "Hapus akun" button (D39), UI tidy-up with approved screenshots (D43), then invoices with QRIS, Health Connect, a bigger marketplace, coach custom domains (D32).

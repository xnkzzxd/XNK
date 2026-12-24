# Phase V status (newest first)

## 2026-12-16 · Google Analytics only on public pages

- Owner (2026-12-11, confirmed 2026-12-16): gtag G-93SRTYH3SG removed from `src/Index.html`, so the logged-in panel and portal no longer load Google Analytics on any site. The Library swap that stripped it is gone. Guard: `tests/no-analytics.test.js`. No screen change.

## 2026-12-16 · Live updates for everything (T-3184, built; owner widened D96–D97)
- Owner 2026-12-16: "real time update … not just perpanjang, but for EVERYTHING". D96–D97 limited Realtime to Jadwal and the live workout; now every save on the engine sends a signal.
- How: after a saved request the engine reads the cache versions the server code already bumps (`adm:ver`, `mv:<id>`, `mv:*`, `openslots:ver`, `shared:ver`) and sends a Supabase Realtime Broadcast to the coach panel, that client, or every client (`adapters/live.js`). Only a signal travels (D99); the app reloads through the engine with its normal login. Topics are HMAC names per coach / client, given only in `getAdminBootstrap` / `getPortalBootstrap.live`; the saving device ignores its own signal (token hash).
- Browser: `parts/app/40-langsung.part` (one WebSocket, closed after 60 s hidden, reconnect catches up once). Panel → `loadAllData` (+ Keuangan, open client page); portal → `portalLiveRefresh` (package, sessions left, schedule, free hours, then `getPortalMore` when its version changed). The 60-second check stays as a fallback. Apps Script and hub coaches get no `live` field, so nothing changes there. `XNK_REALTIME=off` (function env) turns it off.

## 2026-12-14 · xnkcoach.id SEO, GEO and share images

- `apps-script/platform/tools/seo-xnkcoach.js` (run by build-xnkcoach.js, xnkcoach.id only; the hub build is unchanged): new share images (1200 × 630, black/white, Anton + Inter, one 50° cut) from `xnk-library/tools/build-og.js`. Front page and /daftar/ are committed in `platform/site/og/` (`build-og.js --static`); each coach page and city page gets its own image, drawn in xnkcoach.yml from `og-jobs.json` (Playwright; the front image stays as fallback).
- Meta: large cards with size/type/alt everywhere, og tags on /daftar/, /privasi/, /syarat/; landing description names the offer; two FAQ rows ("Apa itu XNK Coach?", "Berapa harga XNK Coach?", prices from hub-harga.js).
- Structured data: app (publisher, features, screenshots), organisation (logo, Instagram, contact), coach pages on xnkcoach.id instead of xnk.web.id, WebPage + breadcrumbs on sign-up and legal pages.
- sitemap + /daftar/, /privasi/, /syarat/; robots.txt names AI answer engines with the same rules; llms.txt rewritten (facts, prices, FAQ, sign-up instead of WhatsApp).

## 2026-12-13 · Hapus coach for sign-up coaches; sign-up coaches in Masuk (T-3173)

- XNK HQ → a sign-up coach's ⋯ menu has only **Hapus coach…** (same `pusatLeave`, branch `kind: 'hapus'`): tenants.blocked at once (engine answers "Akun coach ini sudah ditutup.", no ticks), off the xnkcoach.id / app.xnkcoach.id lists (engine dispatches `xnk-signup`), read-only, push off. **Aktifkan lagi** until day 30; on day 30 the daily check deletes the tenant's rows, Storage files (`files.purgeAll`), `tenants` / `signups` rows and the HQ rows. The nightly Drive copies stay (XNK Backup/<slug>/Malam).
- xnkcoach.id Masuk list: xnkcoach.yml reads `_coaches` before the build; sign-up coaches get a card opening app.xnkcoach.id/<slug>/klien/, and a typed name opens their app.

## 2026-12-13 · xnkcoach.id landing follows what shipped

- Only on xnkcoach.id (`landingFiles(…, {signup})` → `landingSignup` in build-hub.js; xnk.web.id byte for byte the same): Daftar and "Pilih <paket>" open `/daftar/`; section 06 is self sign-up (Pro free 14 days, then Free) instead of the WhatsApp form; stats "Coba Pro · 14 hari gratis"; FAQ: how to join, how to pay a plan (panel → bank transfer proof), the client's data rights (link to Privasi), xnkcoach.id addresses; security card "Cadangan tiap malam"; apps note (they open app.xnkcoach.id, install over the old one); Masuk prefix `xnkcoach.id/`.

## 2026-12-12 · Hub coaches can move (T-3140, built, nobody moved yet)

- Runbook [HubMove.md](HubMove.md). Claudia and Vinna run Library lib-v97, which already has the move tools.
- app.xnkcoach.id builds a hub coach's Library pages (`app/coaches.json` `build: "lib"`, brand, storage prefix `<slug>:` as on the hub).
- Import: a coach with `HUB_SECRET` gets `XNK_BUILD=lib`, `XNK_OWNER_EMAIL` (the Google account `moveExport` runs as) and `SITE_URL` (move option `site`).
- Move script: `dry` (xnk-test: no freeze, no triggers, nothing live), copy back switched on right after "live" (`movePushBack`), redirect dispatch to the hub repo (Vault `xnk_gh_dispatch_hub`). `adapters/move.sql` = the SQL-editor helper.
- Hub: hub.json `"moved": {app, exec}` (Hub XNK aksi `pindah` / `batal-pindah`): redirect pages carry only this coach's login and unsent saves and remove only its workers and caches; info page reads the engine. Push XNK skips moved coaches.
- Old project after the move (frozen + copying back): `runReminderTick`, `runWarmTick`, `runPushTick`, `pushRelayPull`, `sendDailyReminderEmail`, `sendWeeklyReportEmail` stop (`_moveRetired_`), so nothing arrives twice. Since 2026-12-24 this also covers the owner's old project (it kept emailing reminder lists from the night copy).


## 2026-12-12 · Plan payments from the panel (T-3176, same draft PR as sign-up)

- Coach: Pengaturan → Akun → **Bayar / naik paket**: pick Starter / Pro 30 / Pro Unlimited / Studio and bulanan / tahunan / lifetime, transfer to the bank or QRIS XNK HQ sends, upload the proof photo, wait. Works in read-only mode. No payment gateway (D63).
- XNK HQ (new HQ on the engine only): Uang shows "Bukti bayar menunggu" and "Rekening untuk coach"; Konfirmasi lunas records the payment, starts the paid period today (after a trial) and pushes the plan; Tolak sends the reason to the coach. One email to the owner per new proof (5-minute tick, only once HQ is live).
- Sign-up coaches are registered in XNK HQ at sign-up (trial kept in `hq_subs.trial`); the final copy from the old HQ keeps them.
- To switch on: apply `hq.sql` (new columns), set the bank / QRIS in HQ → Uang after the final copy (a QRIS image link on raw.githubusercontent.com works on the hub's CSP).

## 2026-12-12 · Coach sign-up xnkcoach.id/daftar (T-3173, draft PR; closed until the owner opens it)

- `adapters/signup.js` + engine route `POST …/xnk-engine/_signup` (`check` / `start` / `resend` / `verify`): name, WhatsApp, email → address (live check: reserved and rude words, our tables, hub addresses from xnkcoach.id/_taken.json) + place and city → 6-digit PIN + consent + Cloudflare Turnstile → a 6-digit email code **and** an email link (D110), 30 minutes, 5 wrong codes, a new code once a minute (3 per form). Limits: 5 forms per IP per hour, 3 per email per day, 50 new coaches a day, one account per email. The form (PIN included) is emptied as soon as the account exists.
- A new coach = an empty tenant on the Library build (`XNK_BUILD=lib`, brand = the name), `XNK_PLAN` = Pro with `trialUntil` = sign-up day + 14 (WIB) and `after: free` (D68, Zan 2026-12-12), the coach row through their own `saveCoach`, triggers `runReminderTick` + `runPushTick`, the hub's push key, email digests on (Free drops them by itself). New tables `signups` and `tenants` (schema.sql); public `GET …/_coaches` (slug, name, place, city).
- Trial (Plan.gs `_planTrial_`): after `trialUntil` the plan reads as `after` with nothing written; `getAdminBootstrap.plan.trialUntil` / `trialEnded`. Pick-who-stays on downgrade (D74, T-3180, built 2026-12-24): 3 days to pick, then automatic; `src/PilihKlien.gs`, rules in docs/plan/README.md.
- app.xnkcoach.id: `build-app.js --signups` adds signed-up coaches (Library build through `build-tenant.js` with `{engine: true}`); the engine dispatches `xnk-signup` to rebuild it (Vault `xnk_gh_dispatch`); `/<slug>/?baru` waits on the 404 page until the build is live.
- Pages `/daftar/`, `/syarat/`, `/privasi/` (`platform/site/`, `tools/build-signup.js`). Syarat and Privasi are drafts for the owner (D73). The Privacy text does not claim the PIN is hashed (Zan 2026-12-12: change the text, no hashing first).
- Open switches: Vault `xnk_signup_open` = `on` opens sign-up on xnk-prod (the test project is always open, with Cloudflare's test Turnstile secret); Vault `xnk_turnstile_secret` + repo variable `TURNSTILE_SITEKEY` for the real keys (until then Cloudflare's test key, which production refuses).
- Not in it: the coach page xnkcoach.id/<slug> for new coaches and Halaman & akun (T-3174/T-3175), parent-consent tick (own PR), the landing's Daftar button still opens the WhatsApp form.
## 2026-12-12 · Nightly backup for signed-up coaches (T-3189, built, not switched on)

- Coaches made by sign-up live only on xnk-prod (Free: no backups) and have no Apps Script copy. The old XNK HQ project (Google helper, keeps running after HQ moves) now pulls each of them every night 01:00–05:59 WIB and keeps `XNK Backup/<coach>/Malam/<coach> <date>.json.gz` in the owner's Drive, 8 kept; one email at 06:00 WIB when a coach is missing (`runPusatNight`, `setupNight`).
- Engine: `POST …/_backup` (who) and `…/<coach>/_backup` (the whole store as gzip, `move.backupDump`: every sheet and property, trigger names), guarded by Vault `xnk_backup`; `adapters/night.js`. The health email adds "Cadangan malam coach baru: x dari y".
- Restore and the monthly drill read the copies through `pusatNight` (moveExport's shape), so `_import` restores a signed-up coach with `{"backup": "latest"}` and the drill takes turns over them too. Tested end to end: backup → Drive → restore gives the same checksum per sheet, dates and number-like text exact.
- Not in it: photos and payment proofs in Supabase Storage. Setup on prod: [Restore.md](Restore.md) "Setup".

## 2026-12-12 · XNK HQ on database tables (T-3177 step 1, built, not switched on)

- Owner's choice: HQ is rewritten on real tables, not run as `Pusat.gs` on the engine (PR 297 closed as superseded). Plan: [HQ.md](HQ.md).
- Tables `hq_coaches`, `hq_subs`, `hq_payments`, `hq_plans`, `hq_history`, `hq_settings` (`adapters/hq.sql`, service role only, numbers and settings, no client data). PIN and enrol code are stored as salted hashes.
- `adapters/hq.js` answers the dashboard's calls with the same shapes; prices, plans and rules are read from `Pusat.gs`, so one source stays guarded by the existing tests. Engine route `…/xnk-engine/hq`; the 5-minute `_tick` also runs the 06:00 WIB daily check and the Push XNK kick once HQ is copied in.
- Google Drive (weekly backups, final backup + Excel, folder rename) stays on the old Apps Script HQ as the "Google helper" (`pusatOld`); after `{"final": true}` the old HQ answers only that.
- Left: apply `hq.sql` on xnk-prod, deploy old HQ code, `setupMoveSecret` + Vault `xnk_move_hq` (Zan), copy (rehearsal), compare dashboards (screenshots), then `final` + `pusatUrl` in hub.json.

## 2026-12-11 · Coach pages and coach search on xnkcoach.id (T-3175, first part)

- Each active coach's public page is now **xnkcoach.id/<slug>/**: the hub's `/<slug>/info/` page, pixel for pixel the same (phone and desktop, light and dark), built by `coachPageFiles` / `infoPage(c, {origin, klien})` in `build-hub.js`. Data still comes from that coach's own backend (Apps Script until their move, Wave 5); "Daftar / Booking" opens the coach's portal (the new app for moved coaches, xnk.web.id for the rest). A coach with its own `infoUrl` (the owner: xnkbooking.my.id) keeps it.
- The coach search (the list in the landing's Masuk sheet, the city pages, sitemap, `llms.txt`) points at those pages; the card shows `xnkcoach.id/<slug>`. `/cari` opens the Masuk sheet (`/#masuk`), `/kota/<city>` goes to `/personal-trainer/<city>/`. `cari` and `kota` are reserved slugs.
- Coach list = hub.json as today (Zan, 2026-12-11); a Supabase `coach_public` table comes with sign-up (T-3174). The hub build (xnk.web.id) is byte for byte unchanged.

## 2026-12-10 · Apps point at app.xnkcoach.id (T-3142)

- Android `-PxnkPanel` and the desktop "XNKPanel" apps open `https://app.xnkcoach.id/xnk/`; the default Android build (the owner's clients) opens `/xnk/klien/`. The hub app (`XNK-*`, Android and desktop) opens the start page `https://app.xnkcoach.id/` (owner's choice: all apps now; hub coaches can use it once they move, Wave 5). App IDs unchanged, version 1.3. Every `xnkcoach.id` host stays inside the Android app.
- The sideloaded iPhone app and `ios.yml` are removed (D30).
- Publishing: a merge to `main` rebuilds and uploads release `app-latest`, so it merges only after app.xnkcoach.id is live.

## 2026-12-10 · Monthly restore drill (D108) and PIN-lock email (D109) (T-3187, part)

- **Restore drill:** engine route `_drill` (cron secret, refused on production) restores one coach's newest nightly Drive copy (`XNK Backup/<coach>/Malam`) into tenant `restore-test` on xnk-test once a WIB month from 09:00, through the same staged `_import` a real restore uses (`moveExport` now takes `{backup: 'latest' | id}`, only copies inside that coach's Malam folder, for that request only). It checks every sheet (rows + checksum) and the copy's age (older than 2 days = nightly backup stopped), drops the tenant, and emails the owner. Coaches take turns by name (`adapters/drill.js`). Schedule: `adapters/drill.sql` (pg_cron `xnk-drill`, days 1–3, every 10 min) on xnk-test only. Needs Vault `xnk_move_<coach>` on xnk-test for each coach to drill.
- **PIN lock:** the 10th wrong panel PIN in 10 minutes now also sends one email to the coach (`_pinLockMail_`, through `_mailSend_`): number of tries and the WIB time the lock ends, never the PIN. A mail error or empty quota never changes the lock.

## 2026-12-10 · xnkcoach.id landing: no more old addresses

- After the owner's move the landing on xnkcoach.id still sent people to xnk.web.id and xnk.my.id. `landingFiles(hub, {base, origin, dest, demo})` now takes the site's own address (canonical, share image, structured data, city pages, `llms.txt`, a sitemap of xnkcoach.id pages only), the coaches whose apps moved (`dest`, from `moved.json` plus hub coaches with `panelUrl`/`klienUrl`: Masuk, "Lanjutkan" and stored logins open them directly, so typing `xnk` or `jizdan` opens xnkcoach.id/xnk/) and the demo address. Masuk accepts a pasted `xnkcoach.id/…` or `xnk.web.id/…` link.
- The demo is served at xnkcoach.id/demo/ (same page as xnk.my.id/demo/; robots hides it). Hub coaches (Claudia, Vinna) still open on xnk.web.id.
- The hub build (xnk.web.id, no options) is byte for byte unchanged; the landing looks pixel for pixel the same (phone and desktop, light and dark).
- Hub repo: the owner's `panelUrl`/`klienUrl` in hub.json now point at xnkcoach.id/xnk/ (were the old redirect pages).

## 2026-12-10 · Free plan and new prices (T-3172, T-3183)

- Five tiers everywhere (`PLAN_TIERS`, `hub-harga.js`, `PUSAT_TIERS`, poster; tests compare them): Free 3 active clients (push only, no email), Starter Rp 99rb up to 10, Pro 30 Rp 249rb, Pro Unlimited Rp 399rb, Studio Rp 699rb for 5 coaches + Rp 99rb per extra coach. Yearly 10×, lifetime 36×. Live at once on xnk.web.id and XNK HQ (Zan).
- Beli putus and Setup Standar are no longer sold (old buyers keep working), Custom stays. Thank-you months for past setup payers (Standar 2, Custom 6) through HQ **Bulan terima kasih setup**.
- Unpaid after the 7-day grace → Free until paid (D93), no read-only by date. Today's `gratis` hub coaches stay unlimited (Komplimen). Old Libraries get the nearest old tier with Free / Pro 30 limits.

## 2026-12-10 · app.xnkcoach.id (T-3171, Wave 8 step 1)

- `tools/build-app.js` builds Worker `xnkcoach-app`: start page `/` in the coach panel login look (owner's rule). It opens the last coach, or the only login on the device, at once; with `?pilih` it shows "Sudah masuk di HP ini" (one tap per login), Coach / Klien, and a coach picker: up to 5 coaches listed, more = search-first (name, place, city; accents and dashes ignored, a pasted link works, Enter opens the first, best 5 shown) plus one city dropdown (no chip rows). `/<slug>/` panel and `/<slug>/klien/` portal on the engine (`<engine>/<slug>`), each with the hub's per-slug storage prefix and its own service-worker cache prefix. Coaches are listed in `app/coaches.json` (only `xnk` now; hub coaches join at their move with build `lib`). xnkcoach.yml deploys it after xnkcoach.id; `wrangler.jsonc` asks for the custom domain app.xnkcoach.id.
- Invite link (owner's choice after comparing Trainerize, PT Distinction, TrueCoach, Glofox): `app.xnkcoach.id/?c=<slug>` opens that coach's client login at once (`&d=coach` = panel) and remembers it, so a coach shares one wa.me link and clients never search. An unknown `?c=` only fills the search; `?pilih` keeps the page.
- Nothing changes for anyone yet: xnkcoach.id/xnk keeps working; its redirect to app.xnkcoach.id/xnk (D58) comes later, with login carry-over.

## 2026-12-10 · Hub coaches' Library build on the engine (T-3188)

- Hub coaches run the Library build (57 build-time swaps: brand, address, no owner WhatsApp number, lock on by default, plan and read-only rules). The engine now runs it too: prop `XNK_BUILD=lib` picks `out/worker-lib.js` (built by `tools/build-worker.js` from `xnk-library/tools/build-lib.js`, services passed through the Library's own context), fetched only on that coach's first call, so the owner's cold start is unchanged.
- Checked: the whole pt-scheduler suite against the Library on the engine's sheet model differs from production only in the 19 expected places (new CI step); `tests/variants.test.js` runs both builds side by side in one engine.

## 2026-12-10 · Every function checked on the engine (T-3170)

- [Parity.md](Parity.md): all 288 browser-callable functions, generated by `tools/parity.js` (static call graph over `src/*.gs`). 259 ok, 14 changed (old-system-only move tools, editor-only setup), 15 dropped (Telegram test, GitHub push relay, Sheets tidy-up, hub-only calls replaced by Wave 8).
- Only `UrlFetchApp` needs a verdict per function: Telegram senders, email, Drive, Form reviews and triggers have engine equivalents.
- Follow-up: hide the Telegram card in Pengaturan for moved coaches (UI, screenshots first).

## 2026-12-10 · Reminders never ran on the engine

- `_reminderTickRun_` found each reminder's handler with `globalThis[name]`. On the engine all server code runs inside one function scope, so `globalThis` has none of them: every reminder (hidup sehat, makan, PR, sesi besok…) was skipped as "belum ada" and logged nothing. Only the auto-program review (called directly) ran. `_rmdHandlerFn_` now falls back to a fixed list of the handlers; `_rmdMissingHandlers_()` must stay empty (tests/cron.test.js). Never look a function up through `globalThis` in `src/`.

## 2026-12-10 · Health email (D112) and stopped ticks

- `usage.health()`: one email to the owner from 07:00 WIB, every day for 14 days after any coach's move (props `XNK_CUTOVER`), then Mondays. It holds yesterday's calls, data out and errors, Free-plan usage %, and per live coach the last reminder run, emails sent today and the last nightly copy to the Sheet (`exportSeen` on `_export`). Numbers and coach names only. Slowest calls are not recorded yet.
- `tickStart` / `tickEnd`: a tick killed by the CPU limit used to leave no trace; the next tick now counts it as error `tick-stopped`, so it shows in the error email and the health email.
- 2026-12-10: the nightly copy back to the owner's Sheet was switched on from Supabase with `movePushBack` (PR 286).

## 2026-12-10 · Tick no longer breaks the CPU limit

- **No owner emails since the move:** Apps Script ran as the coach's Google account, so `Session.getEffectiveUser()` was the address for the reminder lists (wa.me buttons), the 05:00 / 20:00 daily email, session alerts and the weekly report. The engine had no such user, so these emails had no recipient and none went out on 10 Dec. The worker now gives the engine `effectiveUser(tenant, props)`: prop `XNK_OWNER_EMAIL` of a moved coach (set it at each hub coach's move), and for the owner's own coach (`XNK_OWNER_TENANT`, default `xnk`) Vault `xnk_owner_email`.
- After the move, 1 in 3 warm-cache runs (`runWarmTick`, every 15 min) ended in "CPU Time exceeded" (HTTP 546/503) inside the 5-minute tick. The engine now skips it on Supabase (`skipTriggers`, D41: warm cache off once proven fast); reminders, push and emails are unchanged.

## 2026-12-09 · The owner's move ran (T-3133)
- Brought forward from Sun 13 Dec to Wed 9 Dec by the owner (no client banner; the owner expected no use the next day). Re-armed `XNK_CUTOVER` at 15:08 UTC; the automatic script ran: pause 15:09:34, import done 15:15:06 (41 sheets, 7,693 rows; the 40 plus the old form reviews as `_xnk_ext`), files 15:16:48 (6 listed, 0 to copy), check ok (65 clients), live, redirect dispatched, done 15:16:49 UTC (22:16 WIB). The first cron call at 15:08 died with `WORKER_RESOURCE_LIMIT` and the next one carried on; worth watching on Free.
- xnk.my.id, /legacy/ and the portal now redirect to xnkcoach.id/xnk/ (branch `moved-switch`); this change makes `moved.json` `on: true` on main so the branch can be deleted. Engine answers `getServerInfo` and `getPriceListPublic` for tenant `xnk`.
- Not done before the move (owner's call): dry run on xnk-test, screens look-check on real data. Left: `setupPushBack` (owner), health email D112, two weeks of watching, delete cron `xnk-cutover` after a few days.

## 2026-12-09 · T-3101 accounts, T-3125b ticked
- 2026-12-09 read-only check of the live Sheet against the copy on `xnk-prod` (Sheets API, read-only token for `xnkgymos@gmail.com`; tab names, headers and row counts, no cell contents, no review text): 40 tabs on both sides, none missing, headers identical on all 40. 28 tabs have the same row count; 12 have more rows live than in the copy (WorkoutLog, FoodLog, Tasks, ReminderLog, PushOutbox, Schedules, Logs, WorkoutSessions, Idem, Progress, SessionRatings, CoachTimeOff), all rows added since the copy, none fewer. Sunday's fresh import brings them. Not covered: cell contents (the import's own checksum did that), the pixel diff on real data (needs the owner's login).
- The old Google Form reviews sheet ("Evaluasi & Testimoni Sesi Personal Training (Responses)", tab `Form Responses 1`) is readable: header + 21 reviews. Not confirmed against `EVAL_SHEET_ID` (Script Properties are not readable here). After the move: check that `_xnk_ext:<id>` exists with 21 rows plus the header.
- T-3125b ticked after checking `xnk-prod`: 6 objects in `xnk-public`, `xnk-private` empty (no photos or proofs in the data). Move armed for Sun 13 Dec 23:00 WIB (`XNK_CUTOVER`, step `pause`), cron `xnk-cutover` and `xnk-tick` active, engine v8, Resend verified for the domain. T-3127 stays open: phone testing and the pixel diff with real data are not recorded.
- Owner confirmed the accounts are done (Supabase `xnk-test` and `xnk-prod`, Cloudflare, Resend with its key on `xnk-prod`). T-3101 ticked.

## 2026-12-09 · T-3133 automatic move night
- 2026-12-09 T-3125b data check (39 read calls, owner's Chrome, old vs new on the rehearsal copy): same answers apart from data added since the copy, except the owner's 21 old Google Form reviews (separate spreadsheet `EVAL_SHEET_ID`, not copied). Fixed: `moveExport` adds it as sheet `_xnk_ext:<id>`, the engine serves it through `openById` (read only, not in `getSheets()`), the way back skips it. Seen but harmless: some `Schedules` phone cells are numbers on the old side and text on the new.
- `adapters/cutover.js` + engine route `<tenant>/_cutover` run the owner's move night by themselves (D111): old system read-only → live copy → files → checks → XNK_LIVE → redirect → one email. A failure before "live" switches the old system back on. pg_cron calls it every minute; nothing runs before the set time.
- Redirect switch without pushing to the protected `main`: `moved.yml` creates branch `moved-switch`, `pages.yml` builds with `moved.json` forced on while it exists (way back: delete the branch, re-run Pages). The xnkbooking.my.id landing points at the new engine when on (`landingExec`).
- Tests: `platform/tests/cutover.test.js`, `pt-scheduler/tests/build-site.test.js`.
- 2026-12-09 T-3133 pause notice: `setMovePause(MOVE_SECRET, {at, min, to, freeze})` stores `MOVE_PAUSE`; `getAdminBootstrap` / `getPortalBootstrap` carry `pause` from 2 days before `at` until `at + min`; the band `#mv-band` joins the black top band on phones; `freeze: true` makes the old system read-only (same gate as T-2251, also without HUB_SECRET) and only the move-night script switches it.

## 2026-12-06 · xnkcoach.id front page = XNK Coach landing
- 2026-12-07 T-3131 redirects built (switch off): `apps-script/platform/moved.json` {"on": true} turns xnk.my.id (/, /next/, /legacy/) and the portal folder into redirect pages to xnkcoach.id/xnk/ and /xnk/klien/, carrying login + unsent saves in the URL fragment; old service workers remove themselves. New: client portal at xnkcoach.id/xnk/klien/.
- 2026-12-07 T-3125b files: `moveFiles` (Pindah.gs, MOVE_SECRET) + engine route `<tenant>/_files` copy every referenced Drive file (progress photos, proofs, coach and client photos) into Storage under the same id; skips files already there, 90 s per call. To run on xnk-prod after merge + engine deploy and an Apps Script deploy.
- 2026-12-07 T-3186 speed check (owner's Chrome, real data, read calls): Supabase 86–108 ms median vs Apps Script 3.5–9.7 s; passes D115 for every measured call; saves (6–11 s → 0.15–0.19 s) and the client portal (4–13 s → 0.1–0.5 s) pass too (Speed.md).
- 2026-12-07 Owner confirmed the move night: **Sunday 13 Dec 2026, 23:00 WIB**, only if the real-data speed check (T-3186) passes this week (D115: main screens at least 30 % faster than Apps Script); client banner from Fri 11 Dec. If the check fails, the date is held and the owner is told why.
- 2026-12-07 D106–D110 (owner): client login stays number-only (accepted risk); "Hapus akun" request confirmed by the coach; monthly restore drill on xnk-test; PIN lock emails the coach; Turnstile + email link on sign-up. D111–D112: move night = live checklist, automatic repoint when checks pass; daily 07:00 health email for 2 weeks, then weekly. D113–D114: no pills / no empty space on new screens only; Wave 8 screens built first, then screenshots for the owner's OK before merging.
- 2026-12-07 D95–D105 (owner): coach lock kept, finer only when measured; Realtime "changed" signals for Jadwal and live workout only; wa.me list for clients without push, on Hari ini + push for Free coaches; approval list; split heavy calls; latest save wins; iPhone install card. Project rule: no assumptions.
- 2026-12-07 D94 (owner, after a competitor review): prices grow with clients: Free 3 · Starter 99rb (10) · Pro 30 249rb · Pro Unlimited 399rb · Studio 699rb (+99rb per coach above 5); replaces D82, D89, D92.
- 2026-12-07 Pricing D85–D93 (owner): Setup Standar dropped, Custom kept; 2 / 6 free months for past setup payers; Lifetime kept (36 × monthly); trial replaces first month free; monthly 99 / 199 / 499rb, yearly 10 ×, from the Wave 8 launch; Studio +79rb per coach above 5; unpaid → Free.
- 2026-12-07 D68–D84 (owner, second question round): 14-day Pro trial, coach chooses client self-register, coach brand on paid plans, search by match then rating, help page + WhatsApp for paid, Claude-drafted terms approved by the owner, pick who stays on downgrade, separate client logins per coach, no verified badge, referral month, xnkbooking.my.id redirects to xnkcoach.id/xnk, clean Free portal, guided tour, public launch, Starter 15, waitlist at 90 %, Studio owners add coaches.
- 2026-12-07 D67 (owner): after the move Supabase keeps running the same code as Apps Script; only slow busy reads are rewritten in SQL (Wave 6), each proven equal. A full rewrite was weighed and not chosen.
- 2026-12-07 Wave 8 planned ([Open.md](Open.md)): xnkcoach.id public, app.xnkcoach.id the app, self-serve sign-up with a Free plan (3 clients), coach pages edited by coaches, XNK HQ on the database, parity check; decisions D57–D66 answered by the owner the same day (Free = 3 clients, anyone signs up, template + sections, manual QRIS payments, freeze after 90 days, stop new Apps Script coaches, full HQ at launch, owner's move first); nothing built yet.
- 2026-12-07 xnkcoach.id deploy: Cloudflare's Git builds did not start on pushes to `site-xnkcoach` (they built `main`, whose root is the old panel wrapper, and showed it on xnkcoach.id). `xnkcoach.yml` now also runs `wrangler deploy` itself when the repo secrets `CLOUDFLARE_API_TOKEN` (Workers edit) and `CLOUDFLARE_ACCOUNT_ID` exist; Cloudflare's own Git link should be disconnected so a push to `main` never replaces the site.
- Owner: xnkcoach.id is the XNK Coach landing, not the panel. `build-xnkcoach.js --hub <hub repo>` now puts the hub landing (and the city pages, fonts, images, `llms.txt`) at the front, built by `landingFiles(hub, {base})` in `xnk-library/tools/build-hub.js`; coach cards, city lists and the "open my last coach" jump go to `https://xnk.web.id/<slug>/` until each coach moves. robots.txt hides `/xnk/`; no sitemap (the hub's lists xnk.web.id pages). xnk.web.id is unchanged.
- `/xnk/` stays the owner's panel. Its backend is the owner's copy on Supabase (`xnk-prod`, tenant `xnk`; owner's choice: the rehearsal copy until the move night, then the live engine); repo variable `XNKCOACH_EXEC` overrides it. Workflow `xnkcoach.yml` checks out the hub repo and also runs daily, so new coaches appear.

## 2026-12-06 · T-3127 copy in steps
- The first copy of the owner's real Sheet stopped at the Edge Function's 150 s limit (Free). `_import` now copies in steps: each call reads moveExport answers for at most 90 s and saves them in table `move_stage`, then answers `{"done": false}`; the next identical call reuses them, and the last one loads and checks everything, then empties the stage (`stagedCall` in `adapters/move.js`). A stage older than 2 hours or `{"restart": true}` starts over. In a rehearsal, rows added to the old Sheet while copying wait for the next copy (`fit`); the cutover copy runs while the old site is read-only.
- Tests: `platform/tests/move.test.js` (several calls, every answer read once, same data; rows added meanwhile are left out).

## 2026-12-06 · T-3127 safety switch for the rehearsal copy
- Owner chose: until the move night, `xnkcoach.id/xnk` shows a **test copy on Supabase** with the owner's real data; clients keep using xnk.my.id.
- Every `_import` copy is now marked `XNK_REHEARSAL=true`: the engine sends no push at all and emails only the coach's own `NOTIF_EMAIL` (any other address is held). The cutover copy uses `{"live": true}`.
- Test: `platform/tests/rehearsal.test.js`.

## 2026-12-06 · T-3132 production project (Free)
- New Free project `xnk-prod` (ref `fzxwcdlhxylzffmgfesu`, Singapore) in the XNK Coach org, next to `xnk-test` (2 active projects = the Free maximum). Engine tables and the two Storage buckets are applied; it holds no coach data yet.
- Engine: `GET .../xnk-engine/_ping` (one tiny database read) and Vault `xnk_no_demo` (production never makes a demo tenant on request). Workflow `keep-awake.yml` pings both projects daily at 04:17 WIB.
- Next: deploy the engine and the cron job on `xnk-prod` after this merges; the owner adds `RESEND_API_KEY` there.

## 2026-12-06 · T-3134 nightly Drive backup, restore path, usage watch
- Old system: when the nightly copy back (T-3126) finishes, `runPushBack` copies the whole Sheet into the owner's Drive `XNK Backup/<coach>/Malam/<coach> <date>` and keeps the last 8 (D47). Its own `Malam` folder, so XNK HQ's weekly copies in `XNK Backup/<coach>` are never pruned by it (or the other way round).
- Alerts (D48): a failed copy emails the owner at once; at 06:00 WIB an unfinished night emails once that day. Text holds only the coach name, the date and a count.
- Restore: owner-only `setupMoveSource(id)` makes `moveExport` read a backup copy, so the existing `_import` loads it; runbook in [Restore.md](Restore.md). Rehearsal on `xnk-test` with a Drive copy of the owner's Sheet during T-3127 (nightly copies start only after the move).
- Tests: `platform/tests/move.test.js` (copy after the night, folder path, 8 kept oldest out, failure and late alerts once, restore reads the copy and goes back).
- New engine: usage watch (`adapters/usage.js`, tables `usage_daily` / `usage_errors` / `usage_state`). Every call and its answer size is counted per WIB day; the cron tick checks once a day from 08:00 WIB (database, Storage, calls and egress this month, size per coach) and emails the owner the first time a metric reaches 70 % or 90 % in a month. Failed requests and cron runs (where + coach only) are emailed grouped, at most every 30 minutes. Owner address only in Vault `xnk_owner_email`.
- Tests: `platform/tests/usage.test.js` (levels, once per level per month, before 08:00 nothing, errors grouped and quiet for 30 minutes, no mailer = no crash).

## 2026-12-06 · T-3126 nightly copy back into the old Sheet
- Old system: `runPushBack` (hourly trigger, works 01:00–05:59 WIB) and owner-only `setupPushBack(url)` in `src/Pindah.gs`. Off until the owner runs `setupPushBack` on the move night; nothing changes on the live site.
- New engine: route `<tenant>/_export` answers the store in `moveExport`'s shape, guarded by the coach's `MOVE_SECRET` and only for a coach marked live, so the rehearsal copy can never be written over the live Sheet.
- `moveExport` no longer copies any `MOVE_*` property; `runPushBack` never runs on the new engine.
- Test: `platform/tests/move.test.js` (a booking made on the new engine reaches the old Sheet, dates stay dates, settings come back, the old project keeps its secret and read-only switch, done once a day, a not-live coach is never written).

## 2026-12-06 · T-3128 one cron call for all coaches (Free plan)
- pg_cron now posts `.../xnk-engine/_tick` once every 5 minutes (about 8,700 function calls a month whatever the number of coaches) instead of once per coach. The engine (`tickAll`) runs the coaches three at a time; a failing coach never stops the others; past a 100 s budget no new coach starts and the ones left go first next time.
- Test: `platform/tests/cron.test.js` (every coach ticked, push-only coach included, failure isolated, over-budget coaches go first).
- The size per coach is reported by the usage watch (T-3134) instead.

## 2026-12-06 · xnkcoach.id/xnk works now (owner's request), still on Apps Script
- The same static panel as xnk.my.id is built for `xnkcoach.id/xnk/` (`tools/build-xnkcoach.js`: own manifest and service worker scoped to `/xnk/`, `/` redirects to `/xnk/`), talking to the same live Apps Script backend, so both addresses work on the same data. Workflow `xnkcoach.yml` builds after the backend deploy and pushes the files to branch `site-xnkcoach`; Cloudflare (owner's account) publishes that branch with no build step, as Pages or as a Worker with static assets (the branch carries a `wrangler.jsonc` for `npx wrangler deploy`). The Supabase move itself is unchanged; at the owner's cutover `xnkcoach.id/xnk` is repointed to the new engine and xnk.my.id redirects (T-3131, T-3133).

## 2026-12-06 · T-3125 copy a coach into the new engine
- Old system: `src/Pindah.gs` adds `moveExport(secret, req)` (public, guarded only by Script Property `MOVE_SECRET`, refuses when it is unset, so nothing changes until the owner runs `setupMoveSecret` in the editor) and owner-only `setupMoveSecret`.
- New engine: route `<tenant>/_import` (cron secret) reads the coach straight from Google, writes it in one transaction and checks every sheet (row count + checksum of every cell) and every property; it answers counts only (Design §5).
- Tests: `platform/tests/move.test.js` (refusals, full copy with paging, dates and invalid dates, props left out, triggers, logins work on the copy, verify catches differences, every installed trigger has a schedule).
- Next: T-3125b (files + compared answers), then the rehearsal with the owner's data.

## 2026-12-06 · Plan: Supabase stays on the Free plan (D55)
- Owner: no Supabase Pro. D9 and D24 changed, new D55 (Free limits), Design §8b rewritten (Drive export is the main backup, keep-awake job, one cron call for all coaches, usage watch at 70 % / 90 %), Risks K9/K10/K10b, TODO T-3128 added, T-3132 and T-3134 changed.
- Owner changed the order (D56): no 2-week fake test coach; a private rehearsal with the owner's real data, then the owner's move to xnkcoach.id/xnk as soon as the needed steps are built; then speed, hub coaches one a week, English. Risk K12 added.
- Measured on `xnk-test`: about 460 bytes per sheet row with index; estimate about 200 client-years fit in 500 MB.

## 2026-12-06 · T-3124 every API function timed (Wave 2 complete)
- `apps-script/platform/tools/measure.js` times 98 of the 108 read functions plus everyday writes on the demo data (memory and Postgres); results and live numbers in [Speed.md](Speed.md). Nothing is slow on demo data (slowest first open 107 ms locally; live 670 ms for a first-day `getPortalMore` burst, ~100 ms on a second open). The 10 not timed need a specific photo, bill or session id.
- Next: Wave 3 (T-3125 copy tools) after the owner says go.

## 2026-12-06 · T-3123 email through Resend, Telegram alerts as coach push
- Email: sent through Resend after the save, counted per coach per day, the code's own reserve and quota counting unchanged (Design §3 "Email and alerts"). Waiting on the owner: a Resend account and its key saved as the Supabase function secret `RESEND_API_KEY` (never in chat or code); until then email is skipped quietly. Free Resend = 100 emails/day for the whole account.
- Telegram → push: `_notifPushAlert_` (Push.gs) sends owner alerts as a coach push when `NOTIF_PUSH_ALERTS=true`; off on Apps Script.
- Tests: `platform/tests/mail.test.js` (send after save, daily cap with the reserve, no provider, provider failure, Resend request), `pt-scheduler/tests/push.test.js` (alert as push, off by default).
- Next: T-3124 measure every API call.

## 2026-12-06 · T-3122 Web Push sent by the new engine
- `adapters/push.js` signs (VAPID) and encrypts (aes128gcm) pushes with Web Crypto; the engine sends after a request that queued one and on every cron tick, using the same outbox rules as the GitHub relay (Design §3 "Web Push"). `src` change: `pushRelayPull` / `pushRelayAck` split into a secret check + `_pushRelayPullImpl_` / `_pushRelayAckImpl_` (same behaviour on Apps Script).
- Tests: `platform/tests/push.test.js` (a browser decrypts the message, the VAPID JWT verifies, status mapping, unknown hosts never called, coach alert planned → sent → acknowledged, hub key used only for the hub public key, a renewal request queues the alert).
- Checked live on `xnk-test` (demo data, a throwaway test key and a fake device): a client renewal request queued the coach alert; right after the answer the engine planned, signed, encrypted and sent it to Google's push service, which refused the fake device (404), so the device was removed exactly as the relay does.
- Next: T-3123 email via Resend.

## 2026-12-06 · T-3121 timed jobs on Supabase cron
- Triggers keep their schedule; pg_cron job `xnk-tick` (every 5 min) asks the engine per coach, `adapters/cron.js` picks the due ones (Design §3 "Timed jobs"). Secret only in Supabase Vault (`adapters/cron.sql`); `tenant_state.trigger_last` remembers each run.
- Checked live on `xnk-test` (demo data): turning on "Siapkan data di latar" saved `{h: runWarmTick, every: 15}`; the cron call ran it (467 ms) and saved its last run; a wrong secret is refused.
- Tests: `platform/tests/cron.test.js` (intervals, daily / weekly hours, missed-hour window, install → tick → remember on memory and Postgres, failing trigger).
- Next: T-3122 Web Push sent by the engine itself.

## 2026-12-06 · T-3120 photos and payment proofs in Supabase Storage (Wave 2 started)
- `DriveApp` on the new engine is backed by Supabase Storage (`adapters/files.js`, Design §3 "Files"): buckets `xnk-private` and `xnk-public` (`adapters/storage.sql`, applied to `xnk-test`). Progress photos and proofs stay private and reach the browser only as data URLs; coach and client profile photos are public with a Supabase URL.
- Checked live on `xnk-test` (demo data): client progress photo upload → private bucket; read back as a data URL (one extra pass, 119 ms); client profile photo → public bucket, its URL opens the picture; the private photo is not reachable through any public URL.
- `src` change: `_publicFileUrl_` / `_ownPhotoUrl_` in Kode.gs; on Apps Script they give today's Drive URLs (whole suite and Library compat unchanged).
- Tests: `platform/tests/files.test.js` (progress photo, profile photos and URL check, payment proof with trash, missing files, Storage REST paths).
- Next: T-3121 timed jobs on Supabase cron.

## 2026-12-05 · T-3114 Rule #1 proven on the new engine (Wave 1 complete)
- **Full browser check on the new engine:** `XNK_ENGINE=1 PAGES=static browser-check.js` (every server answer from the new engine's sheet model, a database round trip per call): all checks pass, phone pass included.
- **Pixel comparison:** `apps-script/platform/tools/pixel-diff.js` shows the same static app from the same demo data, answered once by today's engine and once by the new one: panel Dashboard, Jadwal, Klien and portal Hari ini, Latihan, Progres, Lainnya, each on phone / tablet / desktop in light and dark. **42 of 42 screens are pixel-identical.** Runs with old against old (`SELF=1`) showed Chromium sometimes draws the logo (a CSS mask picture) late, and a few title-bar corner pixels can move between any two runs. The tool now waits until every mask picture is decoded, and takes up to 4 shots per side; a screen passes only when some old shot equals some new shot exactly (a real difference repeats in every shot).
- CI: new job `browser check (new engine)` (browser check + pixel comparison, pictures uploaded on failure), required through `checks`.
- Next: Wave 2 (T-3120+) per TODO.md.

## 2026-12-05 · T-3113 the whole test suite passes on the new engine
- `XNK_ENGINE=1` makes `pt-scheduler/tests/harness.js` use the new engine's sheet model (`platform/tests/engine-harness.js`) and do a database round trip after every server call (same jsonb encoding as Postgres). Result: **936 pass, 0 fail, 3 skipped on purpose** (Rapikan's grid and formatting tests; Postgres has no grid). CI job `platform` runs it on every pull request.
- **Found and fixed a time-zone trap:** the server code uses local-time dates (`getHours`, `new Date(y, m, d)` …) as Jakarta time, because Apps Script runs in the script's zone; Supabase runs in UTC. The engine now gives the code a Date whose local time is Jakarta (`makeLocalDate` in `adapters/google.js`; Jakarta is a fixed UTC+07:00), checked under UTC and New York machine zones.
- Rows now come back as wide as the sheet (like Sheets' `getValues`); two tests changed from "undefined" to "empty" so they hold on both engines.
- Next: T-3114 screen checks (browser-check on the new engine + pixel diff old vs new).

## 2026-12-05 · T-3112 the new engine runs on Supabase with real tables
- `tools/build-worker.js` → `out/worker.js` (adapters + all `src/*.gs`, no imports, 1.6 MB) and `out/demo-seed.json` (demo sample data, no secrets); `worker/index.ts` = Edge Function **`xnk-engine`** on `xnk-test` (`.../functions/v1/xnk-engine/<tenant>`), code fetched at a pinned commit, data in the T-3111 tables through the function's own database URL.
- Checked live on the `demo` tenant: login 75 ms, admin bootstrap 137 ms, client login 35 ms, a booking 334 ms (write lock, saved, row in `sheet_rows`), `getPortalMore` 599 ms while the booking saved at the same moment (it saw the conflict and ran again under the lock, as designed). Cold start 1.75 s (fetch code + first seed).
- Security advisor: only the expected "RLS on, no policies" notes (no browser access by design).
- Next: T-3113 the whole pt-scheduler suite on these adapters.

## 2026-12-05 · T-3111 adapters on real tables
- `apps-script/platform/adapters/`: `google.js` (the Google services over a snapshot, copy-on-write sheets, row-level diff), `engine.js` (load → run the unchanged `src/*.gs` → save; write functions under a per-coach advisory lock, reads that write saved optimistically and rerun under the lock on conflict), `memory-store.js`, `pg-store.js` (Postgres; unchanged sheets stay in isolate memory), `schema.sql`.
- Storage changed from "one typed table per sheet" to one jsonb row table for every sheet, because the code adds columns at runtime (Design §4 updated with the reason).
- Tests `tests/adapters.test.js`: cell codec, harness surface parity, copy-on-write diff, cache, login / bootstrap / booking equal to the Apps Script harness and persisted, 4 parallel bookings with none lost, error shapes, optimistic rerun; the same engine tests against Postgres (CI starts a Postgres 16 service).
- Next: T-3112 build the Edge Function from these adapters and deploy it to `xnk-test`.

## 2026-12-05 · Wave 1 order approved; T-3103 repo layout
- Owner approved the Wave 1 order: T-3103 → T-3111/T-3112 → T-3113 → T-3114, one PR each.
- Done: `apps-script/platform/README.md` (layout and rules), `tests/spike.test.js` (bundle builds from today's src, Hari ini calls, saved state, error shapes), CI job `platform (new engine)` required through `checks`.

## 2026-12-05 · T-3110 spike: Hari ini runs on Supabase
- The real server code (all 40 `src/*.gs`, unchanged) runs on the Edge Function `xnk-api` in the free test project `xnk-test` (Singapore), with the demo seed. Same `doPost` contract, so the unchanged static app just points `exec` at it.
- **Screen:** portal Hari ini at 390 px, new engine vs today's demo engine, same data: identical except the mouse pointer (159 of 241,800 pixels, all inside the pointer). Picture: project file `phase-v/hari-ini-today-vs-supabase.png`.
- **CPU per call** (server code is synchronous, so run time = CPU): `getPortalBootstrap` 3–9 ms, `getPortalMore` 96 ms on an empty cache then 2–43 ms, login 2 ms. Cold start 280 ms (fetch code 84 ms + boot), first-ever boot with seeding 1.1 s. All far under the 2 s limit.
- **Round trip** from a browser in Indonesia: about 100 ms warm, 380–600 ms on a fresh worker.
- **Spike shortcuts (not the real design yet):** all sheets saved as one jsonb row (`spike_state`), CacheService in worker memory, one tenant, code fetched from GitHub at a pinned commit, page served through raw.githack.com because Supabase does not serve HTML. T-3111 replaces the storage with real tables.
- Code: `apps-script/platform/spike/` (`build-spike.js`, `edge/index.ts`, `out/bundle.js`, `site/`).
- Recommendation: **go** with Edge Functions; the USD 5 Workers plan is not needed. **Owner chose go (2026-12-05).** Next: T-3111 adapters on real tables.

## 2026-12-05 · Round 5 of owner decisions (D47–D54)
- Nightly Drive backup 02:00, grouped error alerts, 30-day way back, client banner the day before, emails at today's hours, HQ at /adminxnk, standard encryption, logins carried over.
- Done: PRD round-5 table + D24; Design §5, §8b; TODO T-3134.

## 2026-12-05 · Round 4 of owner decisions (D39–D46)
- "Hapus akun" after the migration, email via Resend, warm cache off once proven, no status page, UI tidy-up later with screenshots, coach leaving as now, old domains redirect forever, test project kept.
- Done: PRD round-4 table; T-3102 ticked; T-3101, T-3151; Design §6, §8; Risk K9.

## 2026-12-05 · Round 3 of owner decisions (D16–D38)
- 24 answers by tap: storage, history, approvals, the owner at /xnk, free coaches move, prices unchanged, Telegram gone for all, Sunday 23:00, backups to Drive, push on by default, speed right after the owner's move, smallest coach first one a week, alert-and-decide, cost alert Rp 750rb, iPhone app dropped, one version, custom domains later, notif@xnkcoach.id, apps rebuilt, /app and /demo move, owner tests the test coach, English first.
- Done: PRD round-3 table; Design §5, §6, §8b, §9, §10; TODO T-3127, T-3133–T-3135, T-3140, T-3142, Wave 6.

## 2026-12-05 · Second round of owner decisions
- Test on **Supabase Edge Functions** (free); Cloudflare Workers USD 5 only if the numbers demand it. Domain **xnkcoach.id**. **Telegram dropped** after the move (email digests + push alerts). Hub coaches told by **in-app banner only**. Old Apps Script system **never switched off**.
- Done: PRD D2, D8, D9, D13–D15; Design §1–§3, §5, §6, §8; Risks K6, K7; TODO T-3101, T-3110–T-3112, T-3121, T-3123, T-3130, T-3160.

## 2026-12-05 · Plan rewritten from zero
- Owner decided: Supabase + Cloudflare, every coach moves, UI exactly the same (R1), old system keeps running (R2), test coach first, login as now, night pause per coach, nightly copy back to Sheets, new XNK Coach domain, free Supabase while testing, English after.
- Done: new PRD, Design, Risks, TODO (T-3100+); the first plan moved to `archive-2026-10/`. No app code changed.
- Next: **T-3100** owner approves; then T-3101 accounts and T-3110 spike (Hari ini on the new engine).

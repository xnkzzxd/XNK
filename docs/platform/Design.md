# Phase V Design: same app, new engine

What and why: [PRD.md](PRD.md). Tasks: [TODO.md](TODO.md). Risks: [Risks.md](Risks.md).

## 0. The idea in one paragraph

Since Phase AAA every site is static HTML that talks to the server through **one function**, `rpc(fn, args, meta)` in `Scripts.html`, which posts `{fn, args, cid, re}` to **one URL**, `window.XNK_CONFIG.exec`. The screens never talk to Google directly. So the move is: **build a new server that answers the same `{fn, args}` with the same answers, then change that one URL per coach.** The HTML, CSS and browser JavaScript are not touched at all, which is how R1 (exact UI) is kept by construction, not by care.

The new server runs **the same `src/*.gs` code**, unchanged, on Supabase Edge Functions (Cloudflare Workers as a fallback), with the Google services it uses (`SpreadsheetApp`, `PropertiesService`, `CacheService`, `LockService`, …) replaced by small adapters backed by Supabase. This is not a guess: `tools/demo-runtime.js` (391 lines) already runs the whole server in a browser with fake Google services, and `tests/harness.js` runs the 800+ tests the same way. Phase V turns that fake into a real, durable one.

Why not rewrite the 256 functions in SQL/TypeScript first? Because a rewrite is months of work where every function can drift from today's behaviour, and R1 + R2 forbid drift. Running the same code first gives exact parity on day one; hot spots are rewritten later (Wave 6), one function at a time, each checked against the old answers.

## 1. Pieces

```
phone / laptop
   │  same static pages (Cloudflare Pages, new domain xnkcoach.*)
   │  rpc(fn, args) → XNK_CONFIG.exec = https://api.xnkcoach.*/<coach>
   ▼
Supabase Edge Function "xnk-api" (fallback: Cloudflare Worker)
   │  same src/*.gs, bundled once; adapters below; one tenant per request
   ├─ Supabase Postgres (Singapore): one table per sheet, per tenant
   ├─ Supabase Storage: progress photos, payment proofs, coach photos (private buckets)
   ├─ cache table (or Workers KV on the fallback): CacheService, versioned keys like today
   ├─ cron (pg_cron calling the function): runReminderTick, runWarmTick, runPushTick per tenant
   └─ fetch: email provider, Web Push (signed in the Worker)
old Apps Script project of each coach: keeps running until its cutover,
then only receives the nightly copy (D7)
```

## 2. Where the code runs

- **Supabase Edge Functions first (owner's choice, free while testing).** Limits: 2 s CPU per request on every plan (async I/O such as database queries does not count), 150 s wall clock on Free and 400 s on paid plans, 256 MB memory, 20 MB bundle ([limits](https://supabase.com/docs/guides/functions/limits)). The risk is CPU: starting 22,000 lines and a heavy call like `getClientBundle` or the finance page must stay under 2 s. Wave 1 measures exactly that (T-3110, T-3124).
- **Fallback: Cloudflare Workers Paid (USD 5/month)**: up to 5 min CPU per request, 64 MiB script, cron triggers, Jakarta edge ([limits](https://developers.cloudflare.com/workers/platform/limits/)); the free plan's 10 ms CPU is too small. Only if the measurements show Edge Functions are too tight, and only after the owner sees the numbers. The adapters are written for both (plain JavaScript, `fetch`, Web Crypto), so switching is a build target, not a rewrite.
- Below, "the Worker" means whichever of the two runs the code.
- The Worker is built by a new `tools/build-worker.js` from `src/*.gs` (same idea as `xnk-library/tools/build-lib.js`): concatenate the `.gs` files, prepend the adapters, export `fetch` and `scheduled`. No `.gs` file changes for the Worker. Any difference needed later goes through the existing `TEXT_SWAPS` pattern, so production Apps Script output stays byte-identical.

## 3. Adapters (the fake Google, made real)

Surface used by `src/*.gs` today (counted 2026-12-05): `PropertiesService` 93, `SpreadsheetApp` ~60, `LockService` 51, `Utilities` ~60, `CacheService` 27, `ScriptApp` 19 (triggers), `DriveApp` ~19, `UrlFetchApp` 4, `MailApp` 2, `Session` 5, `ContentService` 2.

| Google service | New backing | Notes |
| --- | --- | --- |
| `SpreadsheetApp` (sheets, ranges, `getValues`, `appendRow`, `setValues`, `flush`) | `sheet_rows` (one jsonb row per sheet row) | §4. Sheets are loaded before the request (unchanged ones stay in isolate memory); changed rows are saved after it, in one transaction. |
| `PropertiesService` | table `props(tenant, key, value)` | Secrets (token key, Telegram token, VAPID key) stay in this table, readable only by the Worker's service role. |
| `CacheService` | unlogged Postgres table `cache(tenant, key, value, hash, expires)` (Workers KV on the fallback) | Same TTLs; keys get the tenant prefix. |
| `LockService.getScriptLock` | Postgres advisory lock per tenant | Same "one writer per coach" semantics as today, but now held for milliseconds, not seconds. |
| `ScriptApp` triggers | `pg_cron` + `pg_net` calling the function (Cron Triggers on the fallback) | One cron every 5 min loops over tenants and calls their `runReminderTick` / `runWarmTick` / `runPushTick`, which keep their own WIB-hour gates and throttles. `newTrigger` / `deleteTrigger` become a per-tenant on/off flag. |
| `DriveApp` (photos, proofs, coach photos, backup folders) | Supabase Storage | Private buckets; files are served as data URLs exactly as today (rule 7b). Coach photos (public today) get a public bucket. |
| `UrlFetchApp` | `fetch` | Quota counting (`Kuota.gs`) keeps counting. Telegram calls become no-ops for moved coaches (D13). |
| `MailApp` | email provider (Resend or similar, chosen in T-3102) | Same `_mailSend_` entry point; the daily cap becomes a setting. |
| `Utilities` (dates, UUID, HMAC, base64, blobs) | Web Crypto + small helpers | Already written once in `demo-runtime.js` (sync SHA-256/HMAC). `formatDate` keeps `Asia/Jakarta`. |
| `Session` | tenant config | `getScriptTimeZone` = tenant time zone; `requireOwner_` (editor-only tools) becomes owner-only through XNK HQ. |

**Files (built in T-3120, `adapters/files.js`).** Two Storage buckets: `xnk-private` (progress photos, payment proofs, trash) and `xnk-public` (only what the code shares on purpose with `setSharing`: coach and client profile photos). Paths `<tenant>/d/<id>`, ids `sb-<uuid>`; folders are just names. Only the function (service key) touches them; there are no storage policies, so a browser key cannot list or read the private bucket. The code is synchronous and Storage is not, so new files are kept in memory and saved before the rows that point at them, trash (a move into `<tenant>/trash/`, private) and sharing after. `getFileById` returns a handle at once; reading its bytes when the file is not loaded yet records the id, refuses any later fetch or mail in that pass, and the engine loads the file and runs the request again (one extra pass, ~120 ms live). Private files still reach the browser only as data URLs from token-checked functions (rule 7b). Public profile photos get a Supabase URL through `_publicFileUrl_` (Kode.gs); `updateMemberPhoto` accepts it through `_ownPhotoUrl_`. On Apps Script both helpers return today's Drive URLs, so production is unchanged. Moving existing Drive files is part of the copy tool (§5).

**Timed jobs (built in T-3121, `adapters/cron.js`, `cron.sql`).** `ScriptApp.newTrigger` now keeps the schedule the code asks for (`{h, every, at, day}`: every N minutes/hours/days, at a WIB hour, on a weekday) in `tenant_state.triggers`. One pg_cron job (`xnk-tick`, every 5 minutes) posts `.../xnk-engine/_tick` **once for all coaches** (T-3128, D55: one Edge Function call per tick whatever the number of coaches); `engine.tickAll` visits every coach with triggers or a Web Push key, three at a time, starts no new coach after 100 s and lets the ones left go first on the next call (`<tenant>/_tick` still runs one coach, for manual checks); the function checks the `x-xnk-cron` secret (made inside the database and kept only in Supabase Vault, read by both sides), `cron.js` picks the due triggers (interval with 1 minute slack; an "at hour" trigger once per WIB day within 3 hours of its hour), and `engine.tick` runs each under the coach's lock like a time-driven trigger. The last run is saved in `tenant_state.trigger_last` in the same transaction, without bumping the data version. A failing trigger still counts as run, so it waits for its next turn. So the reminder tick stays hourly, warm cache 15 minutes, push planner 10 minutes, the daily emails at 05:00 / 20:00 and the weekly report on Monday 07:00, exactly as in Apps Script; their own gates and throttles are unchanged. **Exception (2026-12-10, D41):** the worker passes `skipTriggers: ['runWarmTick']`, so the warm cache is not built on Supabase (reads already take 40–350 ms; building the admin page plus 11 client pages took ~3 s and broke the 2 s CPU limit of the tick 1 in 3 times). The skipped trigger counts as run.

**Web Push (built in T-3122, `adapters/push.js`).** Apps Script could not sign or encrypt a push, so it planned messages in `PushOutbox` and a GitHub workflow sent them. The new engine sends them itself with Web Crypto: VAPID (RFC 8292, ES256) and aes128gcm encryption (RFC 8291). It reuses the unchanged outbox rules through `_pushRelayPullImpl_` / `_pushRelayAckImpl_` (Push.gs, split out of `pushRelayPull` / `pushRelayAck`, which still check the relay secret on Apps Script). It sends right after a request that queued a push (after the answer, `EdgeRuntime.waitUntil`) and on every cron tick (which also runs the planner), so moved coaches need no GitHub relay or `PUSH_GH_TOKEN`; the copy tool leaves `PUSH_GH_TOKEN` out (T-3125). A hub coach's server never holds the hub's private key: the function reads it from Vault (`xnk_hub_vapid_private`) and uses it only when the coach's public key is the hub key. Only real push hosts are ever called.

**Email and alerts (built in T-3123, `adapters/mail.js`).** `MailApp.sendEmail` keeps each email in the run's result; the engine sends it through Resend only after the rows are saved, so a failed save sends nothing. Resend has no "remaining today", so the engine counts what it sent per coach and WIB day (`tenant_state.mail_sent`) and `getRemainingDailyQuota` returns the cap (`XNK_MAIL_CAP`, default 100) minus that; `_mailSend_` and Kuota.gs keep their reserve and counting unchanged. The key is the function secret `RESEND_API_KEY`, set by the owner; without it email is skipped quietly. Note: Resend's free plan allows 100 emails a day for the whole account, so with several moved coaches the paid plan is needed. Telegram is dropped for moved coaches (D13): with `NOTIF_PUSH_ALERTS=true` (set by the copy tool) `kirimNotifTelegram_` also sends the same alert as a coach push (`_notifPushAlert_` in Push.gs: first line = title, no HTML), and the wa.me reminder lists go to the email digest (`NOTIF_EMAIL_REMINDERS=on`, the existing `kirimEmailTombol_`). Without those properties nothing changes on Apps Script.

**Local time (found in T-3113).** Apps Script runs in the script's zone, and the code uses local-time Date methods as Jakarta time; Supabase runs in UTC. The engine passes the code a `Date` whose local time is Jakarta (`makeLocalDate` in `adapters/google.js`, fixed UTC+07:00, no daylight saving since 1964), so `new Date(y, m, d)`, `getHours()` and friends mean the same as today.

**Dates.** Sheets turns some cells into `Date` objects; the code handles that (`_isoDateCell_`, `_appendRow_`). The adapter stores each cell as Sheets would show it to `getValues()` (number, string, boolean or date) with its type, so the code sees exactly what it sees today. The copy tool (§5) records the type of every cell.

## 4. Data: one row table for every sheet (changed in T-3111)

**Changed 2026-12-05 (T-3111).** The first idea was one typed table per sheet (`t_<sheet>`, one column per header). Building the adapters showed the server code inserts columns at runtime (`insertColumnAfter`, `_ensure…Columns_`), maps them by header name and sometimes rewrites whole ranges; a fixed table per sheet would need schema changes at runtime and a second mapping layer, with more ways to differ from Sheets. So every sheet is stored the same way, in `apps-script/platform/adapters/schema.sql`:

| Table | Holds |
| --- | --- |
| `sheet_rows(tenant_id, sheet, row_no, cells jsonb)` | One row per sheet row; `cells` = the values as `getValues()` returns them (dates as `{"$d": iso}`, trailing empty cells dropped). |
| `sheet_meta(tenant_id, sheet, version, n_rows, created_at)` | Sheet list in creation order (`getSheets()`), row count, and a version bumped on every change. |
| `props(tenant_id, key, value)` | Script Properties (secrets included). |
| `cache(tenant_id, key, value, hash, expires_at)` | CacheService, **unlogged** (like Google's cache, may be lost). |
| `tenant_state(tenant_id, version, triggers)` | One version per coach, bumped by every save; installed trigger names. |

- **One request** = load a snapshot, run the unchanged synchronous code on it (`adapters/google.js`, copy-on-write sheets), save only the rows that changed in one transaction (`adapters/engine.js`, `adapters/pg-store.js`). The isolate keeps loaded sheets in memory and reloads only sheets whose `version` moved, so a warm request is three small queries.
- **One writer per coach**: functions in `_apiWrites_()` take `pg_advisory_xact_lock` before loading (Apps Script's script lock, held for milliseconds). A read that still writes (a session, a migration, a memo) saves only if the coach's version did not move; otherwise it runs again under the lock. `LockService` in the code is then a no-op.
- **Cache**: every load brings the cache index plus values up to 2 KB; larger values come from isolate memory when their hash matches, else they count as a miss and the code rebuilds them (it always can).
- Real SQL tables for reports and speed work can be added later as views or copies over `sheet_rows`; they are not needed for parity.
- **Tenant = a coach.** Every row carries `tenant_id`. Row Level Security is on for all tables with **no browser access at all**: only the engine (service role) reads or writes. The browser never gets a Supabase key, so the existing token checks (`requireAdmin_`, `requireMember_`, `_coachGate_`, `_planGate_`, `_lockGate_`, `_readonlyGate_`) stay the only doors, exactly as today.
- Tokens stay valid: they are signed with a key from Script Properties, and that key is copied with the properties (§5), so nobody is logged out by the move.

## 5. Copy tool and cutover (one coach, one night)

Tools (new, in `apps-script/platform/tools/`):
- **Copy (built in T-3125, `adapters/move.js`):** the engine route `POST …/xnk-engine/<tenant>/_import` (cron secret) calls the coach's own `moveExport` (`src/Pindah.gs`) straight from Supabase, so no data passes through GitHub, a browser or a laptop. `moveExport` is guarded by Script Property `MOVE_SECRET` (constant-time, refuses when unset; the owner creates it with `setupMoveSecret` in the editor and puts `{"exec", "secret"}` into Vault as `xnk_move_<tenant>`). It answers the sheet list, the Script Properties (without `TELEGRAM_*`, `PUSH_GH_TOKEN`, `MOVE_SECRET`) and the trigger names, then each sheet in pages of real values (`getValues`, dates as `{$d}`). `pull` → `load` (`store.put`, one transaction, sheet order kept; trigger schedules from `TRIGGER_SPECS`, because Apps Script reports only the handler) → `verify` (per sheet: row count and an FNV checksum of every stored cell, plus every property). The answer holds only counts and results. A tenant with prop `XNK_LIVE=true` (set at its cutover) is never replaced; an existing copy needs `{"replace": true}`. Every copy starts as a **rehearsal** (prop `XNK_REHEARSAL=true`, T-3127): it holds the clients' real push subscriptions and addresses, so the engine sends no push and emails only the coach's own `NOTIF_EMAIL`; the cutover copy is sent with `{"live": true}`, which leaves the flag out.
- **Files (built in T-3125b):** the engine route `POST …/xnk-engine/<tenant>/_files` (cron secret, same Vault entry) calls the coach's own `moveFiles` (`src/Pindah.gs`, same `MOVE_SECRET`). It lists every Drive file the data refers to (ProgressPhotos `File ID`, Pembayaran / Pengeluaran `Bukti File ID`, Coaches `Foto File ID` / `Foto URL`, MemberData column F photo URL) and hands over one file at a time; the route stores each under the **same id** (`files.put`, private unless Drive shares it with anyone), so `DriveApp.getFileById` keeps working with no sheet change. Ids not in the data are refused; files already in Storage are skipped, so it can run again (also after the move night); 90 s per call, repeat while `done: false`. Answers counts only (listed, had, copied, gone, big > 10 MB, failed). Drive is never changed.
- **Still to build (T-3125b, second half):** 40 read calls (bootstraps, `getClientBundle` for 5 clients, `getPortalMore`, finance page, slots) sent to **both** systems and compared answer by answer (ignoring times like `at`). A first check on 2026-12-07 found the same answer sizes on both (Speed.md).
- `push-back` (built in T-3126) — the nightly copy from Postgres to the coach's Sheet (D7). It runs **inside the old Apps Script project**, so Google credentials never leave Google: `runPushBack` (hourly trigger, works 01:00–05:59 WIB until the day's copy is complete) posts `{secret, req}` to the engine route `<tenant>/_export`, which checks the coach's `MOVE_SECRET` against Vault `xnk_move_<tenant>` and answers only for a coach marked live (`XNK_LIVE=true`), so a rehearsal copy can never overwrite the live Sheet. Each sheet is read whole (pages of 2,000 rows), then its contents are rewritten; sheets the engine does not have are left alone; progress survives the 6-minute limit in `MOVE_PUSHBACK_STATE`. Script Properties come back without deleting any and without the old project's own move / read-only switches and secrets. Off until the owner runs `setupPushBack(url)` on the move night, or until Supabase calls the public `movePushBack(MOVE_SECRET, url)` on the old project (same guard as `moveExport`; works while the old project is frozen).

Cutover night (about 30 minutes, **Sunday 23:00 WIB** for the owner (D23), never on the 1st–3rd of a month, never during Ramadan sahur hours). Hub coaches go smallest first, one a week, faster after three smooth moves (D27). After a move, errors alert the owner by push + email and the owner decides whether to switch back (D28):
1. In-app banner two days before for the coach (D14) and the day before for their clients (D50), both through the existing `Content` pengumuman. No personal message.
2. 23:00 WIB: old system goes **read-only** for that coach (existing `hubReadonly` gate, Phase T-2251) so no write is lost.
3. `_import` (pull → load → verify) and the compared answers. Any mismatch = stop, turn read-only off, try another night.
4. Point the coach's pages to the new API (`exec` in `hub.json`, or `XNK_CONFIG.exec` for xnk.my.id) and publish.
5. Smoke test on a phone: coach login, client login, one booking, one workout save, one food log.
6. Done. The old project stays installed, read-only, receiving the nightly copy, for good (D15).

**Automatic move night for the owner (built in T-3133, D111: no go/no-go stop).** One state machine `adapters/cutover.js` behind the engine route `POST …/xnk-engine/<tenant>/_cutover` (cron secret; state in the tenant's props `XNK_CUTOVER`, written back after each call because the live copy replaces the props). `{"start": true, "at": ISO, "to": client address, "min": 30}` arms it and calls the old system's `setMovePause` (notice band in panel and portal from 2 days before). A pg_cron job then calls the route every minute; nothing happens before `at`. Steps: `pause` (old system read-only through `setMovePause` freeze) → `import` (`{replace, live}` copy, staged) → `files` → `check` (MemberData rows, engine `getServerInfo`) → `live` (`XNK_LIVE`, rehearsal off, through the store) → `redirect` (GitHub dispatch `xnk-moved` with Vault `xnk_gh_dispatch` = `{"token","repo"}`; workflow `moved.yml` creates branch `moved-switch`, and `pages.yml` builds with `moved.json` forced on while that branch exists, because `main` is protected; without the Vault entry the step is skipped and the switch is flipped by hand) → `done`. Import and files each read for up to 90 s, so they never share one call (Edge limit 150 s). A failure before `live` switches the old system back on and stops (nothing lost, clients keep the old address); from `live` on the old system stays read-only. The owner gets one email: on a failure, or a short "done" summary. The xnkbooking.my.id landing is built against the new engine (`moved.json` `landingExec`) when the switch is on.

**Way back (R2):** run `push-back` once more (so writes made on the new system reach the Sheet), turn read-only off on the old system, point `exec` back. Guaranteed and rehearsed for the first 30 days (D49); after that still possible through the nightly copy, only on purpose.

## 6. New domain and carried-over logins (D8)

- New domain **`xnkcoach.id`** (owner's pick; bought in T-3130). Pages: `xnkcoach.id` (hub landing), `xnkcoach.id/<slug>/` and `/<slug>/klien/` like today's hub, the owner at **`xnkcoach.id/xnk`** like any coach (D19, with the custom landing at `/xnk/` and the portal at `/xnk/klien/`), XNK HQ at `/adminxnk`, the demo at `/demo` (D36) and the offline app at `/app` (D35). Coach custom domains come later (D32).
- Old addresses (xnk.my.id, xnk.web.id, xnkbooking.my.id, book.xnkbooking.my.id) stay on GitHub Pages and become **redirect pages, for good** (D45; the domains keep being renewed). Browser storage belongs to each address, so the redirect page reads the device's saved token (`xnk_admin_token`, `xnk_member_token`, hub-prefixed keys) and passes it to the new address **in the URL fragment** (`#handoff=…`), which is never sent to any server; the new page stores it under the same key and removes the fragment at once. Device caches are not carried; they refill on the first open.
- Home-screen icons and installed apps point at the old address and keep working through the redirect; the portal shows the existing "Tambah ke Layar Utama" hint once on the new address.
- The Android shell and desktop apps (`android/`, Pake) are rebuilt with the new URL (D34); old builds follow the redirect. The sideloaded iPhone app (`ios/`, `ios.yml`) is retired (D30).
- Push subscriptions belong to the old address's service worker, so devices are asked once to turn push on again on the new address (copy unchanged).

## 7. Proving R1 (exact UI)

- **Every existing check runs against the new engine in CI**: `node --test` with the harness swapped for the real adapters (against a local Postgres in CI), and `browser-check.js` with `RPC_MODE=worker` next to `static` and `gas`.
- **Pixel diff:** a new `tools/pixel-diff.js` takes the same screenshots (phone 390, tablet, desktop 1440; light and dark; every main screen, using the demo seed) against the old and the new backend and fails on any changed pixel. Required on every Phase V PR.
- The static pages are built by the same `tools/build-static.js`; the only change is the `exec` value.

## 8. Push, email and Telegram

- Web Push: the Worker can sign VAPID and encrypt payloads itself, so after a coach's cutover their pushes are sent straight from the cron, and the GitHub Actions relay (`push.yml`, `hub-push.js`) is no longer needed for them. Same planner (`Push.gs`), same texts.
- **Telegram is dropped for moved coaches (D13).** Set `NOTIF_EMAIL_REMINDERS=on` for them: the reminder digests (`_rmdSendDigest_` → `kirimEmailTombol_`, same texts and `wa.me` buttons) go by email, and the alert sends that went to Telegram (`kirimNotifTelegram_` callers: renewal request, low rating, hold request, package finished) go through `_pushEvent_` to the coach's devices. Same rule as before: first name and number only, never comments or health data.
- Email goes through **Resend** from notif@xnkcoach.id (D40, D33); the daily cap becomes a setting.

## 8b. Backups and cost

- **Supabase Free plan, also in production (D9, D55).** There are no Supabase backups on Free, so the **nightly (02:00 WIB) full export** of every tenant into the owner's Google Drive `XNK Backup/<slug>` is the main backup, last 8 kept (D47) (the old Apps Script projects already have Drive access, so they pull it, like `push-back`) (D24). The nightly copy back into each coach's Sheet (D7) is the second copy. A failed backup alerts at once (D48), and the restore path (`load-tenant` from the Drive copy) is tested on the test project before the owner's move. **Built (T-3134 part 1):** the copy is made by `runPushBack` right after the night's copy back is complete (that Sheet now equals the new store), as a Drive copy into `XNK Backup/<coach>/Malam` (own folder, so XNK HQ's weekly copies and these never prune each other); a failed copy emails the owner at once, an unfinished night emails at 06:00 WIB, once a day. Restore = owner `setupMoveSource(<copy id>)` on the old project, then the usual `_import` ([Restore.md](Restore.md)).
- **Staying awake:** a Free project pauses after 7 days without use. Production has clients every day; as insurance a daily GitHub Actions job (`keep-awake.yml`, 04:17 WIB) calls `GET .../xnk-engine/_ping` on both projects, which does one tiny database read (no key, no data).
- **Projects:** `xnk-test` (`vfaxucdmpysloakcxgru`, demo tenants allowed) and `xnk-prod` (`fzxwcdlhxylzffmgfesu`, both Singapore, Free). Production holds Vault secret `xnk_no_demo`, so no `demo*` tenant is ever created there on request.
- **Edge Function calls (500,000 a month):** the cron tick asks the engine **once for all coaches** (one call loops over them) instead of one call per coach, every 5 minutes = about 8,700 calls a month whatever the number of coaches. Measured user traffic plus that stays well under the limit; the usage watch below checks it.
- **Database (500 MB):** one sheet row costs about 460 bytes with its index on `xnk-test` (measured 2026-12-06), plus about 13 MB of fixed overhead. Estimate: an active client adds about 5,000 rows a year (workout sets are most of it), about 2.3 MB, so 500 MB holds roughly 200 client-years. The real numbers per coach come from `pull-sheet` in T-3125. Cache rows are short-lived and pruned.
- **Storage (1 GB):** progress photos and payment proofs are already shrunk in the browser before upload; at about 200 KB each that is about 5,000 pictures.
- **Usage watch** (replaces the money-only check of D29): a daily check reads database size, storage size, egress and Edge Function calls, and alerts the owner by push + email at **70 %** of any Free limit (and again at 90 %), with the numbers and the choices (trim old data, or pay). The Rp 750rb alert stays for anything that does cost money (domain, email). **Built (T-3134 part 2, `adapters/usage.js`):** the engine counts every call and the bytes it answered per WIB day (`usage_daily`; Supabase does not tell a function its own usage without an account token, so egress is an estimate from answers), and the 5-minute cron tick checks once a day from 08:00 WIB: database size, Storage size, calls and egress this month, and sheet bytes per coach. The first time a metric reaches 70 % or 90 % in a month the owner gets one email (address only in Vault `xnk_owner_email`, sent through Resend); push to the owner joins once the owner's own coach runs on the new engine. Numbers and coach names only.
- System errors reach the owner grouped, at most one alert every 30 minutes; site down, a failed cutover or a failed backup alert at once (D48). **Built (T-3134):** a failed request or cron run is noted as where + coach only (`usage_errors`, kept 7 days); the cron tick emails them grouped, at most one email every 30 minutes; a failed or unfinished nightly backup emails at once from the old project.

## 9. XNK HQ and the hub

- XNK HQ (`apps-script/xnk-pusat`) moves last, as its own tenant-less Worker route reading the `tenants` table instead of calling `hubStatus` per coach.
- Per-coach Library versions (Phase AB) disappear for moved coaches: one version serves everyone (D31); the owner's plan gates (`Plan.gs`) and feature locks keep working per tenant.
- Adding a coach after the move: a row in `tenants` + seed sheets, from XNK HQ. No Google project.

## 10. Speed work (after parity, right after the owner's move, D26)

Measured first (`Kuota`-style timing per function). Then, one function at a time, the hottest reads (`getPortalBootstrap`, `getAdminBootstrap`, `getClientBundle`, `getOpenSlots`) read only the rows they need with SQL instead of whole sheets. Each rewrite must return the same answer as the old code for the demo seed and for a copy of real data (`verify-tenant` calls).

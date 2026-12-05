# Phase V tasks (T-3000+)

Status key: `[ ]` open · `[~]` in progress · `[x]` done · `[-]` dropped. 👤 = needs the owner. Every task is one PR with tests, and every PR from Wave 1 on must pass the pixel diff (R1). Nothing here switches off the old system (R2) until Wave 7.

## Wave 0 · Accounts and ground rules
- [ ] **T-3000** Approve this plan (👤).
- [ ] **T-3001** Accounts checklist (👤 creates, Claude writes the steps): Cloudflare account with Workers Paid (USD 5), Supabase free project "xnk-test" (Singapore), 2FA and recovery codes, all owned by the owner's account.
- [ ] **T-3002** Pick the email provider (Claude compares 2–3 with current prices; 👤 decides).
- [ ] **T-3003** Repo layout: `apps-script/platform/` (adapters, Worker build, tools, tests), CI job `platform` added to `checks`.

## Wave 1 · The engine (proof on one screen first)
- [ ] **T-3010** Spike: the portal's **Hari ini** screen running on the new engine with the demo seed in the test Supabase project; screenshots on a phone next to today's, and call times. Go / no-go for the approach (👤 looks at it).
- [ ] **T-3011** Adapters: `SpreadsheetApp`, `PropertiesService`, `CacheService` (KV), `LockService` (advisory lock), `Utilities`, `Session`, starting from `tools/demo-runtime.js`.
- [ ] **T-3012** `tools/build-worker.js`: bundle `src/*.gs` + adapters into the Worker; `doPost`-compatible endpoint with the same `{ok, data}` / error codes.
- [ ] **T-3013** Run the whole `pt-scheduler/tests` suite against the real adapters (local Postgres in CI). All green.
- [ ] **T-3014** `browser-check.js` with `RPC_MODE=worker`; `tools/pixel-diff.js` (old vs new backend, phone / tablet / desktop, light / dark). Both required in CI.

## Wave 2 · Files, cron, outside services
- [ ] **T-3020** `DriveApp` → Supabase Storage (photos, proofs, coach photos), data URLs unchanged.
- [ ] **T-3021** Cron: reminders, warm cache, push planner per tenant.
- [ ] **T-3022** Web Push signed in the Worker (no GitHub relay for moved coaches).
- [ ] **T-3023** Email through the chosen provider; Telegram through fetch; quota counting.
- [ ] **T-3024** Measure every API function on the new engine; list the slow ones (for Wave 6).

## Wave 3 · Copy tools and the test coach
- [ ] **T-3025** `pull-sheet` (+ cell types) and owner-only `exportProps`; `load-tenant`; `verify-tenant` (counts, checksums, 40 compared answers).
- [ ] **T-3026** `push-back`: nightly copy into the old Sheet, run by the old Apps Script project.
- [ ] **T-3027** Test coach on the new engine with fake data, used daily for 2 weeks (👤 uses it on the phone); fix every difference found.

## Wave 4 · New domain and the owner's move
- [ ] **T-3030** 👤 Buy the domain (recommended `xnkcoach.id`), point it to Cloudflare; email DNS records.
- [ ] **T-3031** Pages on the new domain (same build); redirect pages on the old addresses with the login handoff.
- [ ] **T-3032** 👤 Upgrade Supabase to Pro; production project.
- [ ] **T-3033** Cutover night for xnk.my.id (Design §5), then 2 weeks of watching. Way back ready.

## Wave 5 · Hub coaches, then XNK HQ
- [ ] **T-3040** Cutover runbook as a script; one coach per night, smallest first.
- [ ] **T-3041** XNK HQ reads the `tenants` table; adding a coach from XNK HQ with no Google project.
- [ ] **T-3042** Native shells and desktop apps rebuilt with the new URL.

## Wave 6 · Speed (after parity)
- [ ] **T-3050** Rewrite the hottest reads in SQL, one function per PR, each proven equal to the old answer.

## Wave 7 · Retire the old system (only after weeks clean, 👤 decides)
- [ ] **T-3060** Stop the Apps Script deploys for moved coaches; keep or drop the nightly Sheet copy (👤).

## After Phase V (separate phases)
English (D10), invoices with QRIS, Health Connect, a bigger marketplace.

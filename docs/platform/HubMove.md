# Move a hub coach to the new engine (T-3140)

For Claudia, Vinna and every later xnk.web.id coach. Same move-night machine as the owner's (`adapters/cutover.js`), with
what a hub coach needs on top. Lessons from the owner's move (9 Dec): do the dry run on xnk-test and look at the screens
on real data **before** the move night.

## What is different for a hub coach

| Part | Owner (xnk) | Hub coach |
| --- | --- | --- |
| Server code on the engine | own build | Library build: the import sets `XNK_BUILD=lib` (coach has `HUB_SECRET`) |
| Who emails go to | Vault `xnk_owner_email` | `XNK_OWNER_EMAIL` = the coach's Google account (from `moveExport`; lib-v97 sends none, so pass `"owner"` in the move; dry run 12 Dec found it empty) |
| Portal link in texts / QR | fixed | `SITE_URL` = `https://app.xnkcoach.id/<slug>` (move option `site`) |
| New pages | xnkcoach.id/xnk | panel `coach.xnkcoach.id/<slug>/`, portal `app.xnkcoach.id/<slug>/klien/` (`app/coaches.json`, `build: "lib"`; split 2026-12-16) |
| Old address | moved.json | hub.json `"moved": {app, exec}`: redirect pages that carry this coach's login only (storage prefix `<slug>:`), remove only this coach's workers and caches |
| Redirect step | dispatch to XNK (`xnk_gh_dispatch`) | dispatch to the hub repo (Vault `xnk_gh_dispatch_hub`), else Claude runs Hub XNK → `pindah` |
| Way back | `movePushBack` by hand | called by the move script right after "live" |
| Old reminders / push | stop the same way (since 2026-12-24) | stop on the old project once it is frozen and copying back (`_moveRetired_`); Push XNK skips moved coaches |
| Backups | owner's Drive `XNK Backup/xnk/Malam` | the coach's Drive `XNK Backup/<slug>/Malam` (old project runs as the coach); HQ's weekly copy keeps working from the old Sheet |

## Before (once per coach)

1. 👤 Zan, in the coach's Google account: open the coach's Apps Script project (the XNK Template script) → run
   `setupMoveSecret` → copy the secret from the execution log. Never paste it in chat.
2. 👤 Supabase SQL editor, on **xnk-test and xnk-prod**: Vault secret `xnk_move_<slug>` =
   `{"exec": "<coach /exec from hub.json>", "secret": "<from step 1>"}`.
3. 👤 xnk-prod Vault has `xnk_hub_vapid_public` / `xnk_hub_vapid_private` (the hub's push key; private = hub secret
   `HUB_VAPID_PRIVATE`). Without them a moved coach's clients get no push.
4. Engine with this change deployed on both projects; `adapters/move.sql` applied on both.

## Dry run (xnk-test, the coach keeps working, nothing is frozen)

5. `select public.xnk_move_call('<slug>', '_cutover', '{"start": true, "dry": true, "at": "<now UTC>", "site": "https://app.xnkcoach.id/<slug>", "owner": "<coach Google account>"}');`
   then call `_cutover` again (by hand or `cron.schedule`) until `done`. Dry = no freeze, no notice band, the copy
   stays a rehearsal without triggers (no reminder or email to the coach), not live, no copy back, no redirect.
6. Check the email / state: every sheet same, files copied, `getServerInfo` answers.
7. Look-check on real data: Claude builds the pages against xnk-test into `C:\Projects\xnk-gladi`; Zan serves it
   (`npx http-server C:\Projects\xnk-gladi -p 8080`), logs in at `http://localhost:8080/<slug>/` with the coach PIN and
   opens each main screen (look only, no saves). Claude compares with the live coach on xnk.web.id.

## Move night (xnk-prod, Zan approves the date first)

8. Add the coach to `app/coaches.json` (`build: "lib"`, brand and place from hub.json) and merge, so
   `app.xnkcoach.id/<slug>/` exists. It is not linked anywhere until the redirect.
9. `select public.xnk_move_call('<slug>', '_cutover', '{"start": true, "at": "<UTC>", "min": 30, "to": "https://app.xnkcoach.id/<slug>/klien/", "site": "https://app.xnkcoach.id/<slug>", "owner": "<coach Google account>"}');`
   (notice band on the old app from 2 days before) and `cron.schedule('xnk-cutover-<slug>', '* * * * *', …)`.
10. The script: freeze (read-only) → live copy → files → check → live + copy back on → redirect. A failure before
    "live" unfreezes the old app; nothing is lost.
11. If the redirect step was skipped: Hub XNK → aksi `pindah` (slug, panel `https://app.xnkcoach.id/<slug>/`, mesin
    `https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/<slug>`). Way back: aksi `batal-pindah`.
11b. A coach with an own domain (Vinna: coachvin.my.id, a GitHub Pages site built by `build-tenant.js` from its repo): move with `"to": "https://<domain>/klien/", "site": "https://<domain>"`, hub `moved.app` = `https://<domain>/`, and right after "live" set the repo's `config.json` `exec` to `<engine>/<slug>` (the CLI builds engine sites by itself). Vinna is on app.xnkcoach.id/vinna too (Zan, 13 Dec: both addresses work). The domain site serves the app itself (no redirect, logins stay there). **Moving it to Cloudflare (owner 2026-12-16):** `apps-script/platform/app/coaches.json` gives the coach `"domain"`; `build-app.js --domains` builds the same files as the GitHub Pages site (no storage prefix, so logins stay) into its own assets-only Worker `xnkcoach-d-<slug>` (routes `<domain>` and `www.<domain>`), deployed by `xnkcoach.yml` with app.xnkcoach.id, so it is never behind. Steps: add the domain to Cloudflare (Free plan), copy any DNS records it does not import (coachvin.my.id had only GitHub Pages A/AAAA + `www` CNAME, no mail), set the two Cloudflare nameservers at the registrar (Vinna: IDwebhost), wait until Cloudflare says Active, re-run `xnkcoach.id`, check the site, then disable the repo's `situs.yml`. If the zone still has the old site's A / AAAA / CNAME rows, the deploy deletes them (Cloudflare code 100117) and deploys again. coachvin.my.id moved on 2026-12-16 (Worker `xnkcoach-d-vinna`); the Vinna repo's `situs.yml` is disabled and its Pages site no longer gets traffic.
12. After: `cron.unschedule('xnk-cutover-<slug>')`. The 07:00 health email lists the coach for 14 days by itself
    (`XNK_CUTOVER`). XNK HQ still talks to the old project (status, plan, read-only, weekly backup); until HQ reads
    moved coaches from the engine (T-3141, HQ thread) a plan change in HQ must also be set on the engine by hand.

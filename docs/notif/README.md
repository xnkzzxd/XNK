# Phase AL — Notifications on Supabase (T-3300+)

Plan (owner-facing): https://claude.ai/artifact/3jJR4YW7ekc6KCvPVXKy5E

## Owner decisions (2026-12-13)
- Turn coach alerts back on at once for moved coaches (done on prod: `NOTIF_PUSH_ALERTS=true`, `NOTIF_EMAIL_REMINDERS=on`).
- Android: **both**: a Trusted Web Activity when Chrome is on the phone, native FCM as the fallback.
- Quiet hours **21:00–06:00 WIB** for non-urgent notifications (each user can change it later).
- Coach alerts: **the coach picks per type**; important types on by default, the rest off (still in the bell list, Wave 3).

## Why
The engine has no outside calls, so Telegram is gone. Coach alerts reach the coach only as push (`_notifPushAlert_`)
and the wa.me reminder lists only by email. The Android shell is a plain WebView (no push).

## Waves
- [x] **T-3300** Wave 0: props on prod (SQL, owner-approved).
- [x] **T-3301** Wave 1 (server): `src/Notif.gs` — alert types → coach groups (`NOTIF_ADMIN_GROUPS`, `NOTIF_TYPES`),
  default-off groups stored as `+group` in PushSubs "Mati" (`_pushEffOff_` / `_pushRawOff_`, old devices never get a
  new noisy group), clean push text (`_notifPlain_`: no emoji, HTML, links or phone numbers; explicit `opts.push`
  wins), deep links `/?buka=<screen>&id=<id>` (`_notifUrl_`), quiet hours (`NOTIF_QUIET`, default `21-6`, `off`
  disables; `_notifQuietUntil_`; only coach event alerts, `msg.quiet`; urgent types and sessions within 12 h go at
  once), PushOutbox columns L–M `Kirim Setelah`, `Tag` (own tag per event, so alerts no longer replace each other),
  payload `ts`. Groups that already push (`perpanjangan`, `cuti`, `ulasan`) and digests (`ringkasan`) are not
  pushed twice.
- [x] **T-3302** Wave 2: service worker (`tools/sw-app.template.js`): white status-bar badge `badge-96.png`, event time,
  renotify, open alerts of one kind folded into one summary (`NOTIF_GROUP`, "3 booking baru"), app icon count
  (`setAppBadge`; the app clears it when visible), `/?buka=sesi|klien|dashboard` opens that screen at start
  (`notifBukaFromUrl`) or in an open window (`postMessage {xnk:'buka'}`); Safari endpoints get a Declarative Web Push
  payload when `SITE_URL` is set (`_pushDeclarative_`). Notifikasi card: switches shown at once, Jam tenang select
  (coach, `setNotifQuiet`), **Kirim tes** (`sendAdminTestPush` / `sendMyTestPush`, 15 s throttle, this device only).
- [x] **T-3303** Wave 3 (built, waiting for the owner's OK on screenshots): sheet `NotifLog` (30 days, pruned at 03:00;
  reminder links wiped after 3 days). Every `kirimNotifTelegram_` alert is kept (`_notifLogAlert_`, coach id from
  `memberId`); every tick digest (`_rmdSendDigest_` with a running job) is saved once per job and slot
  (`_notifLogDigest_`, id `P-<jenis>-<slot>`) and pushes the coach "Kirim pengingat" (group `pengingat`); a saved list
  counts as done when Telegram is not set up. Admin `getNotifCenter` (coaches: own clients' alerts only, no lists),
  `markNotifCenterSeen`, owner `markReminderSent`; `getAdminBootstrap.bell = {unread, todo}` (numbers only).
  Panel part 35: the top-bar bell opens "Pemberitahuan" (Kirim pengingat, Booking baru, alerts by day; rows open the
  same screen as the push), `#sheet-nbr` sends one client at a time ("Kirim ke <nama>"); the Dashboard is unchanged (owner, 14 Dec: lists live in
  the bell and push only). The client bell was already built in Phase X (`_notifCalc_`). `NOTIF_BELL=false` turns it off.
- [~] **T-3304** Wave 4: Android app = TWA with FCM fallback; desktop install card.
  - Built (4a): `android/` `MainActivity` (same launcher component, so home-screen icons stay) opens the site as a
    Trusted Web Activity through `androidbrowserhelper` when the phone has a TWA browser (`TwaProviderPicker`), with
    notification delegation (`DelegationService`, small icon `ic_notif`, Android 13 permission activity); otherwise
    `WebActivity` (the old WebView). `apps-script/platform/app/android.json` (packages + release key SHA-256) →
    `build-app.js` writes `app.xnkcoach.id/.well-known/assetlinks.json`; `apps.yml` fails when a release APK is signed
    with a key not listed there; `xnkcoach.yml` warns when the file is not served. The page marks a TWA by the first
    `android-app://` referrer (sessionStorage `xnk_twa` → `html.app-shell`). The "Pasang aplikasi" card also shows on
    `coach.xnkcoach.id/xnk/` and hides in the apps and in an installed PWA.
  - 4b (built): phones without a TWA browser (WebView shell) get native push through FCM. The app (XnkPush.java, Firebase set up in code: project xnk-coach-push, API key from CI secret `XNK_FCM_API_KEY`) gives the page `window.XNKPush` (ok/perm/token/ask/forget, only on xnkcoach.id pages); part 15 saves `{fcm: token}`, stored as endpoint `fcm:<token>` (`_pushCleanSub_`). The engine sends `fcm:` endpoints through FCM HTTP v1 (adapters/push.js `sendFcm`, OAuth RS256 from Supabase secret `FCM_SERVICE_ACCOUNT` = the service account JSON). Without both secrets it stays off. Tap opens the `url` extra resolved against the page that saved the token.
- [x] **T-3305** Wave 5: bill push came with Keuangan Wave 4. Delivery stats in XNK HQ (2026-12-16): the engine counts each push round per tenant (`usage.pushSeen` → `usage_state` `push:<tenant>`, 14 WIB days) and HQ `overview.pushStats` (`usage.pushView`: PushSubs devices coach / client / app + 7-day sent / failed / removed) feeds the Sistem card **Notifikasi push** and the coach panel line; red when ≥ 20 % of ≥ 10 did not arrive. Numbers only.

## Rules for new code
- A new coach alert: call `kirimNotifTelegram_(text, { type, push: {title, body}, url, at })` with a type from
  `NOTIF_TYPES`. Push text: first name only, no phone numbers, no emoji.
- A new coach group: add it to `NOTIF_ADMIN_GROUPS` (and `PUSH_KINDS` in part 15 for the switch label).

# T-3680: reopen where you left, stay logged in

Zan, 2026-12-25: the coach app started from zero after every back swipe, close, or Home.

## Decisions (Zan)

| # | Decision |
| --- | --- |
| 1 | Reopened within 1 hour = the last screen. Later = Dashboard (clients: Hari ini). |
| 2 | Logged in as long as the app is used: 90 days from the last visit, renewed at each visit. |
| 3 | Back on the Dashboard hides the app like Home does; it stays open. On other screens back goes one step back. |
| 4 | For every coach app and client app, on Android, computer and browser. |
| 5 | Away over an hour with a running workout or an open form: it stays. |
| 6 | Lost phone: change the PIN (logs out every other device). No new button. |

## Causes

- `MainActivity` handed the home address to `WebActivity` on every icon tap, and `WebActivity` loaded it again.
- Back on the first screen closed `WebActivity`, which destroyed the page.
- `MainActivity` was `singleTask`: tapping the icon closes the browser page (TWA client apps) above it.
- The panel never stored its last screen, and a login ended 30 days after the PIN was typed.

## How it works

- `parts/app/50-lanjut-layar.part`: `xnk_lanjut` in localStorage, bound to the login (`tokenSig`). Holds the screen, open client / session / bill, tabs, Keuangan and Pengaturan section, calendar day, scroll position, and the key of a running workout. `?buka=` (a tapped notification) wins.
- `_renewToken_` (Kode.gs): `getAdminBootstrap.renew` / `getPortalBootstrap.renew`, at most about once a day. The new token carries `i` and `g`, the digests of the first token, so device copies, queues and save numbers stay valid. `ADMIN_SESSION_DAYS` (Pengaturan → Keamanan) = days since the last visit.
- Android: `WebActivity.onBackPressed` asks `window.xnkBack()`; leaving uses `moveTaskToBack`. XNK HQ and Konten use the same shell and also stop reloading.

## Limits

- Text in an unsaved form is lost when Android itself closes the app. A running workout is not.
- Client apps that open in Chrome (TWA): back on the first screen is handled by Chrome, which closes the page. Reopening shows the last screen again from the device copy.
- The Android part needs the new app version (update prompt). The web part reaches everyone with the release.

Tests: `tests/session-renew.test.js`, browser-check "Lanjut dari layar terakhir", `android/tests/emulator.js` ("Home and icon", "back on the first screen").

# Phase AR: passkey login for coaches (T-3700)

A coach logs in with a fingerprint, face or screen lock instead of typing the PIN. Asked by the owner on 2026-12-25.

## The owner's choices (2026-12-25)
1. Coach panel only: every coach and team coach. Not XNK HQ, Konten or clients.
2. The PIN always stays as a backup.
3. One offer per device after a PIN login, plus a menu row to add or remove.
4. Changing the PIN removes every passkey of that login ("lost phone = change the PIN" stays one step).
5. The owner's account (`xnk`) first. Every other coach only after the owner's yes.

## Where it works

| Where | State |
| --- | --- |
| Browser (phone, computer) | tested in Chromium with a virtual authenticator |
| iPhone Home Screen | should work; **not tried on a device** |
| Android app | needs the app update of this phase and a WebView with WebAuthn; **not tried on a device** |
| Windows app (WebView2) | unsure; no automatic offer, the row in Keamanan stays; **not tried** |
| Mac app (WKWebView) | no: needs an Apple-signed app. Hidden there |

A passkey belongs to one web address: one made on coachvin.my.id does not work on coach.xnkcoach.id.

## How it works
- Switch: Script Property `PASSKEY_ENABLED=true` per account. Empty = off, nothing on screen. Apps Script never offers it (no `XnkVerify`).
- `src/Passkey.gs`: public `getPasskeyLogin`, `passkeyLogin`; admin `getPasskeys`, `addPasskey`, `removePasskey` (a team coach sees only their own).
- Stored: Script Property `PASSKEY_<id>` with the **public** key, login and PIN version. Nothing secret, no fingerprint: that never leaves the device. Max 10 per login.
- Challenges are signed, live 5 minutes, and a login challenge works once.
- Server code is synchronous and WebCrypto is not, so `XnkVerify` (`platform/adapters/passkey.js`) stops the run, the engine checks the signature and runs the request again.
- Allowed addresses (`_passkeyHosts_`): `coach.xnkcoach.id` and the hosts of `PANEL_URL` / `SITE_URL`, never `app.xnkcoach.id`; plus the Android app's signing key.
- Android: `WebActivity.passkeys()` and the `XNKPasskey` user-agent mark; `assetlinks.json` carries `get_login_creds`.
- Browser: `parts/app/51-passkey.part`, `parts/theme/36-passkey.part`, sheet `#sheet-psk` (prefix `psk-`), device flag `xnk_psk_offer`.

## Checks
`platform/tests/passkey.test.js` (forged, replayed, expired, PIN change, team coach) and `platform/tools/passkey-check.js` (the real panel and engine in Chromium).

## Release
1. Merge after the owner's OK on the screenshots; new engine pin on xnk-prod ([apps/Release.md](../apps/Release.md)).
2. Set `PASSKEY_ENABLED=true` for `xnk` only. The owner tries iPhone Home Screen, the Android app and the Windows app.
3. Done 2026-12-26: works on the owner's Android phone, then on for every coach (also new sign-ups, `adapters/signup.js`), with an answer on the Bantuan page. iPhone and the Windows app are not yet tried on a real device.

Way back: remove `PASSKEY_ENABLED`; everyone uses the PIN again.

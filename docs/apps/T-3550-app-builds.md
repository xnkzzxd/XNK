# T-3550 Build the missing apps

**Model:** Sonnet 5.6, high · Decisions O1–O6

## Build

1. **One list** `apps.json` (name, address, Android ID, icon, file name). `apps.yml` and `android/app/build.gradle` read it instead of one
   hand-written flag per app. Existing IDs and file names never change, so installed apps keep updating.
2. **Android:** Owner, Content, Coach Vinna and Vinna. Coach-side apps use the WebView + FCM path, the client app may use TWA (Agent.md,
   native shells). Each new ID needs an entry in `apps-script/platform/app/android.json`. The Firebase apps exist already (project
   `xnk-coach-push`, registered 2026-12-23); put these values in `FCM_APP_ID` in `android/app/build.gradle`:

   | App | Package name | Firebase App ID |
   | --- | --- | --- |
   | XNK HQ | `id.xnkcoach.hq` | `1:528264205813:android:736b0dccb8980989047cbc` |
   | XNK Konten | `id.xnkcoach.konten` | `1:528264205813:android:c144e545efc8965f047cbc` |
   | Coach Vinna | `id.my.coachvin.coach` | `1:528264205813:android:6e8facbe6ccefece047cbc` |
   | Vinna (client) | `id.my.coachvin.klien` | `1:528264205813:android:09ee8013db259f37047cbc` |

3. **Windows and Mac:** the same four, plus XNK Coach (ten files), through Pake as today.
4. **Icons:** there is no Vinna logo (Zan, 2026-12-23). Use the icons coachvin.my.id installs with today (white for the coach app, black for
   the client app) with Vinna's name. The Owner and Content icons stay in the XNK family.
5. **Links stay inside:** `coachvin.my.id` and `xnkcoach.id` join the shell's allowed addresses; WhatsApp and phone links open outside.
6. **Updates:** `version.json` and the "Aplikasi Android" card know every app, so each one updates itself.
7. The Content app is added to `apps.json` but built only once T-3553 has an address.
8. **Release files are public.** The Owner and Content shells hold no secret; the page behind them asks for the login. Test that.

## Done when

- [ ] The workflow builds every file, and signing and assetlinks checks pass.
- [ ] Android emulator pass for each new app: opens the right address, back button, file save, WhatsApp link, update card.
- [ ] XNK, XNK Coach and XNK Panel update in place from the current version.
- [ ] Zan OKs names and icons in one picture, and installs each Windows and Android file once.

## Start prompt

> Build T-3550 from docs/apps/T-3550-app-builds.md on a branch from `claude/six-apps`. Read docs/apps/README.md first.
> The Firebase apps are already registered; no browser is needed.

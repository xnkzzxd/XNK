# T-3551 Download page and iPhone guide

**Model:** Sonnet 5.6, medium · Decisions O2–O4

## Build

1. **xnkcoach.id/aplikasi:** finds the device and shows the one right button first (client or coach), the other files below. The Owner and
   Content apps are not listed here; Zan gets their links in XNK HQ. Vinna's downloads are on coachvin.my.id.
2. **First-open help**, short, with pictures: Android "izinkan dari sumber ini", Windows "More info → Run anyway", Mac "Open Anyway" in
   System Settings. Check the current wording of each system when building.
3. **iPhone:** three pictured steps to add the app to the Home Screen from Safari, and the note that notifications only work from there.
   The existing in-app hint (`#a2hs`, part 01) links to it, and a "Pasang di iPhone" row in Pengaturan and Saya opens it any time.
4. No file size or version typed by hand: read them from `version.json`.

## Done when

- [x] Right first button on Android, iPhone, Windows and Mac user agents. Works at 360 px, light and dark.
- [x] SEO files updated (`tools/seo-xnkcoach.js`), English copy included.

## Start prompt

> Build T-3551 from docs/apps/T-3551-download-iphone.md on a branch from `claude/six-apps`, after T-3550. Read docs/apps/README.md first.

## Built (2026-12-23, live 2026-12-24)

- Page: `apps-script/platform/tools/build-aplikasi.js` + `site/aplikasi.html`; `/aplikasi/`, `/en/aplikasi/`, and `coachvin.my.id/aplikasi/`.
  Coach is shown first on xnkcoach.id; `?untuk=klien` picks the client app.
- Look (Zan, 24 Dec: the first version did not match our UI): the page is the coach panel's login screen. It loads the panel's own
  theme file, with the same logo, segmented control, buttons, cards and the black art panel on wide screens. No top bar.
- Sizes and version: `apps.yml` writes `files` into `version.json` and then re-runs `xnkcoach.yml`, which passes it with `--release`.
- In the app, "Cara pasang" opens a sheet on the same page instead of linking to the download page: Add to Home Screen saves the page
  that is open, so a link would have installed the download page.
- XNK HQ → Kesehatan → "Aplikasi saya" has the owner's own apps (XNK Konten appears when its hold is lifted).
- Not checked on real devices: the Windows, Mac, Android and iOS 26 wording.

## Coach or client first (24 Dec 2026, Zan asked for clearer downloads)

- xnkcoach.id section 08 has one card per app, "Untuk coach" (XNK Coach) and "Untuk klien" (XNK), each with Android, iPhone, Windows and Mac links to `/aplikasi/?untuk=<coach|klien>#<android|iphone|windows|mac>`. The "Pasang dari browser" card is gone.
- `/aplikasi/` without `?untuk=` shows only the choice "Saya coach" / "Saya klien"; nothing can be downloaded before it is made. The big button names the app.

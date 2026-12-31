# T-3685 Send the client app (2026-12-31)

Problem (Zan): coaches struggled to send clients the app or its link. The link was offered only once, for 30 seconds, after saving a client, and the message did not say how to install.

Zan's choices:

- **Kirim aplikasi** in the client page's ⋯ menu (opens WhatsApp to that client; Zan 2026-12-31: no fifth button on the card) and on the Klien list (share, copy message, copy link).
- One message with two links, also used for a new client. Renewals keep their own message.
- The install link opens a page for that coach's clients: the coach's name, only this phone's steps, no coach / client choice.
- Android clients in the browser get the same install bar as iPhone clients after login. "Nanti" hides it for 7 days.

| Part | Where |
| --- | --- |
| Links and text | `_clientApp_`, `_clientAppFrom_`, `_clientAppText_` in `src/PosterData.gs` |
| Buttons and sheet | `appShareOpen` in part 06 (list: part 05, client card: part 20) |
| Install page | `installPage` in `platform/tools/build-app.js`, page from `build-aplikasi.js` (`client`) |
| Redirect xnkcoach.id/<slug>/pasang | `tools/build-xnkcoach.js` |
| Android bar | `androidInstallUrl`, `a2hsGo` in part 01 |

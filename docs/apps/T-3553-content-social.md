# T-3553 Content Manager, part 1: XNK's own social media

**Model:** Opus 5.6, high · Decisions O7, O8, O9

## Build

1. **Own page** next to HQ, on its own address (**konten.xnkcoach.id**, Zan 2026-12-23; see the note), same engine, own login role. It never loads HQ data.
2. **Calendar** (month and list): post, date and time, network, status Ide → Draf → Siap → Terbit.
3. **Post editor:** caption with a character count per network, hashtags, notes, images. Texts follow the voice and pillars in
   [brand/README.md](../brand/README.md).
4. **Poster maker:** the drawing code of the coach posters (T-3505), with XNK's own templates and prices from `hub-harga.js`.
5. **On the day:** a push "Waktunya posting"; one tap copies the caption and opens the share sheet with the image (desktop: download).
   Zan posts and marks it Terbit.
6. **Roles:** `owner` now. `helper` is built into the permission check from the first line: content functions only, may move a post to Siap,
   only the owner marks it approved. No helper login is created yet.
7. **Tables** `hq_content`, `hq_content_media`; images in private storage. Row security on, like the other `hq_*` tables.
   Creating them on production needs Zan's yes.

Networks (Zan, 2026-12-23): Instagram, TikTok, Threads. First entries: the week 2 kit (Post 4, Post 5, the Threads update).

## Done when

- [x] Tests: a helper token is refused by every HQ function and by content approval; the owner can do everything.
- [x] Phone and laptop pass, light and dark. The reminder arrives once, at the planned time in Zan's time zone.

> **One app (Zan, 2026-12-23):** konten.xnkcoach.id still serves Zan's earlier XNK Konten (private repo `xnk-konten`, 16–17 Dec; data in schema
> `konten` and function `konten-ai` on xnk-test). Its AI writer, keys, writing style and screen gallery are now part of this app, which takes the address
> at go-live. Until then the old app keeps running: never deploy over that address, never touch that schema or function.

> **Live 2026-12-24 (Zan's yes):** the new app has konten.xnkcoach.id; its data was copied to xnk-prod. The old site stays at xnk-konten.pages.dev, its
> schema and function on xnk-test, as the way back: remove the custom domain from Worker `xnkcoach-konten`, then run Deploy in repo xnk-konten.

## As built (2026-12-23)

| Part | Where |
| --- | --- |
| Page | `apps-script/platform/konten/` (index.html, konten.css, konten.js, poster.js, sw.js); look = `hq/hq.css` plus additions |
| Rules shared by page and server | `konten/rules.js` (statuses, networks, limits, hashtags, who may do what) |
| Server | `adapters/konten.js`, engine route `/konten`; tables in `adapters/konten.sql`; files in the private folder `konten` |
| AI writer | `adapters/konten-ai.js` (providers, keys, steps), `adapters/konten-write.js` (prompts, style check) |
| Build | `tools/build-konten.js` → own Worker `xnkcoach-konten` on konten.xnkcoach.id, deployed by `xnkcoach.yml` |
| Try it here | `XNK_PG_URL=… node apps-script/platform/tools/konten-dev.js` (PIN 123456) |
| Checks | `tests/konten*.test.js` (fake AI in `tests/fake-ai.js`), `tools/konten-check.js` (in CI) |

- **Login:** the owner uses the HQ PIN, with its own token that XNK HQ refuses (and the other way round). A helper gets a PIN by storing a hash under
  `CONTENT_HELPER_HASH` in `hq_settings`; there is none yet. Wrong PINs share the HQ limit.
- **Limits checked 2026-12-23:** Instagram 2,200 characters and 5 hashtags, TikTok 4,000 with pictures, Threads 500. They live in `rules.js`.
- **Reminder:** `kontenTick()` on the engine's 5-minute tick, once per post, WIB. Web Push, or FCM inside the Android app.
- **AI writer:** in a post, "Tulis dengan AI" writes a carousel, a caption or the Threads text; each is one server call, 150 an hour. Main key and
  backup per step, chosen by itself unless Zan picks; keys are encrypted with the function secret `KONTEN_ENC_KEY` (on xnk-prod: Vault `xnk_konten_enc_key`) and never sent back (only the last
  four characters). Without that secret the AI parts say so and the rest works. A helper may write, but never sees or changes keys and style.
- **Slides** are poster designs (`s-phone`, `s-title`, `s-number`, `s-end`), drawn on the device at 2160 × 2700. A media row with an empty `type` holds
  a design that is not drawn yet; opening its post draws and stores it (used to bring the old draft over).
- **Poster helpers** come from `27-poster.part` at build time (the block between `// ── warna:` and `// ── isi tiap jenis ──`): keep those two headings.

**Going live, after Zan's yes:** run `konten.sql` on xnk-prod, set `KONTEN_ENC_KEY` there, deploy the engine from main, copy the draft, screens, style and keys
from the old app, add the first posts, move konten.xnkcoach.id from the old site to the Worker, run the xnkcoach workflow,
then tell T-3550 to release the XNK Konten apps.

## Start prompt

> Build T-3553 from docs/apps/T-3553-content-social.md on a branch from `claude/six-apps`. Read docs/apps/README.md, docs/platform/HQ2.md and
> docs/brand/README.md first.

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

> **Note (found 2026-12-23):** konten.xnkcoach.id already serves Zan's earlier XNK Konten (private repo `xnk-konten`, 16–17 Dec: AI carousel writer,
> AI keys, screenshot gallery; data in schema `konten` on xnk-test; its calendar and insights were not built). The new build claims **no domain**
> until Zan chooses how the two become one. Never deploy over that address, and never touch that schema or the function `konten-ai`.

## As built (2026-12-23, not live)

| Part | Where |
| --- | --- |
| Page | `apps-script/platform/konten/` (index.html, konten.css, konten.js, poster.js, sw.js); look = `hq/hq.css` plus additions |
| Rules shared by page and server | `konten/rules.js` (statuses, networks, limits, hashtags, who may do what) |
| Server | `adapters/konten.js`, engine route `/konten`; tables in `adapters/konten.sql`; files in the private folder `konten` |
| Build | `tools/build-konten.js` → own Worker `xnkcoach-konten`, deployed by `xnkcoach.yml` only when repo variable `KONTEN_PAGE` = `1` |
| Try it here | `XNK_PG_URL=… node apps-script/platform/tools/konten-dev.js` (PIN 123456) |
| Checks | `tests/konten.test.js`, `tests/konten-page.test.js`, `tools/konten-check.js` (in CI) |

- **Login:** the owner uses the HQ PIN, with its own token that XNK HQ refuses (and the other way round). A helper gets a PIN by storing a hash under
  `CONTENT_HELPER_HASH` in `hq_settings`; there is none yet. Wrong PINs share the HQ limit.
- **Limits checked 2026-12-23:** Instagram 2,200 characters and 5 hashtags, TikTok 4,000 with pictures, Threads 500. They live in `rules.js`.
- **Reminder:** `kontenTick()` on the engine's 5-minute tick, once per post, WIB. Web Push, or FCM inside the Android app.
- **Poster helpers** come from `27-poster.part` at build time (the block between `// ── warna:` and `// ── isi tiap jenis ──`): keep those two headings.

**Going live, after Zan's yes:** run `konten.sql` on xnk-prod, deploy the engine from main, settle the address, set `KONTEN_PAGE` = `1`, run the xnkcoach workflow, add the first posts.

## Start prompt

> Build T-3553 from docs/apps/T-3553-content-social.md on a branch from `claude/six-apps`. Read docs/apps/README.md, docs/platform/HQ2.md and
> docs/brand/README.md first.

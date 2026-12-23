# T-3553 Content Manager, part 1: XNK's own social media

**Model:** Opus 5.6, high · Decisions O7, O8, O9

## Build

1. **Own page** next to HQ, on its own address (proposal: `xnkcoach.id/konten`), same engine, own login role. It never loads HQ data.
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

Ask Zan at the start: which networks, and Post 4 plus the existing plan, to import as the first entries.

## Done when

- [ ] Tests: a helper token is refused by every HQ function and by content approval; the owner can do everything.
- [ ] Phone and laptop pass, light and dark. The reminder arrives once, at the planned time in Zan's time zone.

## Start prompt

> Build T-3553 from docs/apps/T-3553-content-social.md on a branch from `claude/six-apps`. Read docs/apps/README.md, docs/platform/HQ2.md and
> docs/brand/README.md first.

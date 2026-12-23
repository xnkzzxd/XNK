# T-3554 Content Manager, part 2: content inside the apps

**Model:** Opus 5.6, high · **Depends on:** T-3553 · Decisions O7, O10

## Today

Tips, announcements and videos are per coach (sheet `Content`). The exercise library, its videos and the Template XNK programs are files in
the repo, built by tools; changing them needs a release.

## Build

1. **XNK tips and news:** written once in Content Manager, stored once, read by every coach and every client at once (O10), next to
   the coach's own content in Info & Tips, and marked "Dari XNK" so nobody thinks the coach wrote it. An audience choice per item (coaches
   / clients / both) keeps news about XNK plans and prices away from clients. A client whose coach locked Info & Tips doesn't see them.
   Because it reaches everyone, publishing asks once more and shows the preview and the number of coaches. "Tarik" takes it back at once.
   Health and nutrition tips need a source field (house rule).
2. **Exercise videos and notes:** a layer on top of the library: replace a video, fix a name or cue, hide an exercise. IDs never change, so
   programs and history stay valid. Videos are re-encoded to the library's format and size before they go live.
3. **Program templates:** edit and add in Content Manager, with the same checks as `tools/build-templates.js` (every exercise must exist).
   The built-in 30 remain the fallback.
4. Everything has Draf / Terbit, a preview as coach and as client, and one-tap "Kembalikan versi sebelumnya".
5. Apps get the layer through the shared cache, with no extra call when a screen opens. If it fails to load, the built-in content shows.

Start with a one-page design note for points 2 and 3 (size, cache, offline) before writing code.

## Done when

- [x] Tests: unpublished content never reaches a coach or client; a broken layer falls back; a coach's own content is untouched.
- [x] Opening the portal and the panel makes the same number of calls as before.

## As built (2026-12-23, live 2026-12-24)

| Part | Where |
| --- | --- |
| Design note (exercises, templates) | [T-3554-design.md](T-3554-design.md) |
| Content Manager, tab **Aplikasi** | `apps-script/platform/konten/isi.js` (built into konten.js by `tools/build-konten.js`) |
| Content Manager server | `adapters/konten-app.js`, tables in `adapters/konten-app.sql` |
| Engine: the live layer | `adapters/layer.js` → `XnkLayer` in `adapters/engine.js` |
| Rules and merging, one place | `pt-scheduler/src/LapisanXnk.gs` |
| Coach and client apps | `parts/app/45-lapisan-xnk.part`, `parts/theme/32-lapisan-xnk.part` |
| Tests | `pt-scheduler/tests/lapisan-xnk.test.js`, `platform/tests/konten-app.test.js` |
| Browser checks (in CI) | `platform/tools/konten-isi-check.js`, `pt-scheduler/tools/lapisan-check.js` |
| Try it | demo `?xnk` (add `&klien` for the client); `konten-dev.js` for the Content Manager |

- **Coaches** see a tip in the bell and on their Konten page; **clients** in Info & Tips. Topics there are now one dropdown, not a row of chips.
- **On a phone** Setelan moved from the tab bar to the gear at the top, because Aplikasi took its place. The laptop sidebar shows all five.
- **Own exercises in a template** are picked by name. Built-in rows show the first choice of their slot; the preview shows what each kind of equipment gets.
- **Not proven yet:** turning a real clip into the library format needs a browser with an H.264 encoder (Chrome, Edge, Safari). The test browser has
  none, so that one step is faked in the check. Try one clip on xnk-test before going live.

**Going live, after Zan's yes (together with T-3553):** run `konten-app.sql` and the changed bucket lines of `storage.sql` (public folder also takes
MP4) on xnk-prod, deploy the engine with the rebuilt `out/` bundles, let the sites rebuild from main, build the Content Manager page. Without the
tables the engine simply has no layer. **Way back:** `update hq_content_live set v = v + 1, data = '{}'` empties the layer at once for every app.

## Start prompt

> Build T-3554 from docs/apps/T-3554-content-in-app.md on a branch from `claude/six-apps`, after T-3553. Read docs/apps/README.md first. Write the
> design note for points 2 and 3 before any code.

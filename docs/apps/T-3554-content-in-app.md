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

- [ ] Tests: unpublished content never reaches a coach or client; a broken layer falls back; a coach's own content is untouched.
- [ ] Opening the portal and the panel makes the same number of calls as before.

## Start prompt

> Build T-3554 from docs/apps/T-3554-content-in-app.md on a branch from `claude/six-apps`, after T-3553. Read docs/apps/README.md first. Write the
> design note for points 2 and 3 before any code.

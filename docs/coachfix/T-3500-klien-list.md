# T-3500 Klien list

> **Changed 2026-12-23 (T-3506):** the owner rejected the new look this file describes and asked for the original UI with less text, clean dividers and more contrast. The functions stay; what is live is described in [Agent.md §7](../Agent.md).

**Model:** Sonnet 5.6, high · **Server change:** none · Decisions N3, N4, N5, N7

## Problem (Zan's screenshot, 2026-12-23, 68 clients)

- "58 perlu perhatian" out of 68: the warning says nothing. Finished clients are mixed with current ones.
- `4/4` is sessions left, but reads as sessions used.
- Cards repeat the coach's full name and leave their bottom empty. "PR 7" and "Belum pernah latihan" are pills.

## Build

1. **Groups.** New pure helper `clientGroup(m, hasUpcoming)`: `aktif` when sessions left > 0, or a booking is ahead, or the quota is
   unlimited (empty total), or the client is on hold; otherwise `selesai`. A new client with no session yet is `aktif`.
2. **Default filter** "Klien aktif" replaces "Semua" as the first choice. Below the list, a closed row "Selesai (N)" opens the rest in
   place. Search always looks through both groups and the package history.
3. **Filter select** (stays one dropdown): Klien aktif · Hampir habis · Perlu perhatian · Ditahan · Selesai · Semua · Tanpa coach (owner) ·
   Riwayat paket. `setClientFilter` values used elsewhere (`low`, `empty`, `active`, `all`…) keep working.
4. **Default order** "Sesi berikutnya": soonest booking first, then clients without a booking, fewest sessions left first.
   A sort the coach saved earlier (`xnk_client_sort`) is kept.
5. **Counter in the header:** "10 klien aktif · 3 hampir habis". "Perlu perhatian" counts only the `aktif` group.
6. **Row (start view):** photo, name, next session ("Jum 25 Des · 07.00" or "Belum ada jadwal"), sessions left as words
   (number + bar, "4/4"; Zan 23 Dec on the finished screens: keep the number and progress bar, not a sentence, with the new contrast). On laptops also coach (first name, only with 2+ coaches) and last training. One line on a laptop, two on a phone.
   Min height 56 px, with a visible line between rows.
7. **Card view:** same content in the same order, equal heights, no empty bottom, no badges. The PR count becomes "7 PR" as plain text.
8. **View preference:** new key `xnk_client_view2`, default `list`. The old key is ignored once, so everyone starts on rows (N5).

## Files

`parts/app/05-form-jadwal-booking-ubah-reschedule.part` (`clientState`, `loadClientPrefs`, `CL_FILTERS_ALL`, `CL_SORTS`, `clientCounts`,
`renderClients`, `renderClientList`, `clientRow`), `parts/theme/09-klien-ac.part`, wide-list rules in `parts/theme/03-…part`.
Then `node apps-script/pt-scheduler/tools/build-parts.js`.

## Done when

- [x] Unit tests for `clientGroup`: 0 left + booking, unlimited, on hold, brand-new, expired.
- [x] Browser check: opens on rows, closed "Selesai", search finds a finished client, filter and sort survive a reload.
- [x] At 1366 × 768 at least 9 rows fit without scrolling; at 390 × 844 at least 8.
- [x] Contrast rules measured in both themes. Keyboard ↑/↓ between clients still works, and so does the side panel at ≥ 1200 px.
- [x] The Dashboard tiles still open the right filter, and the Dashboard itself is unchanged pixel by pixel.

Built 2026-12-23. Before/after screenshots: project files `coachfix/T-3500/` (approval at T-3506). Notes:

- Flags (days without training, late PR, renewal request, low rating) stay on the row as plain text, so "Perlu perhatian" still says why.
- A dashboard jump (`setClientFilter`) is not saved; only the coach's own choice in the dropdown is.
- The Dashboard "Klien aktif" tile still counts clients with sessions left, so it can differ a little from the Klien header.

## Start prompt

> Build T-3500 from docs/coachfix/T-3500-klien-list.md on a branch from `claude/coach-fixes`. Read docs/coachfix/README.md first. Take the
> before screenshots, build, test, take the after screenshots, open a pull request into `claude/coach-fixes`.

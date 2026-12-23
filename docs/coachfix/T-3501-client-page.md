# T-3501 Client page: five tabs, each one shorter

> **Changed 2026-12-23 (T-3506):** the owner rejected the new look this file describes and asked for the original UI with less text, clean dividers and more contrast. The functions stay; what is live is described in [Agent.md §7](../Agent.md).

**Model:** Sonnet 5.6, high · **Server change:** none · Decisions N6, N7

## Problem

- Zan's screenshot of **Data** in a half window (about 716 px): "bad arrangement and layout". Cause: an old rule in
  `parts/theme/03-lapisan-sheet-modal-konfirmasi-toast.part` (`#app.detail-wide #profile-care-wrap`, two columns from a 600 px container)
  still splits the pane, so "Data klien" fills the left half and the six cards are squeezed into the right one. Titles spill out of the
  cards, words break, and the birth date shows as `1985-03-16` next to `31/7/2026`.
- Latihan runs several screens deep. Every tab shows everything at once.

## Build

1. **Data:** remove that two-column rule for `#profile-care-wrap`. Title on top, then the same six cards over the full width: 2 per row
   under 560 px, 3 per row from there, equal heights, no word broken in the middle, no text outside a card. "Cuti & status" stays below.
2. **Dates:** one helper for every date on the page, "16 Mar 1985" (English build: device format, as today).
3. **Shorter tabs.** Order = what a coach needs during a session, first. Nothing is removed; the rest is one tap away:

| Tab | Open | Closed, one line with its key number |
| --- | --- | --- |
| Ringkasan | next session, Tugas coach, PR of the week | past sessions, older notes |
| Progres | latest weight and waist with change, one chart | all measures, tests, photos, moments |
| Latihan | program with the next day marked, last workout | heatmap, strength, volume and balance, older workouts |
| Gizi | advice waiting, today against the target | 7 days, food diary, base data |
| Data | the six cards, Cuti & status | — |

   Closed sections use the existing fold and remember their state per coach device.
4. **Contrast** as in the README; the tab bar shows the open tab with more than an underline.
5. **Width audit:** check every tab at 390, 600, 716, 900, 1200, 1366 and 1920 px for leftover two-column rules (`@container` blocks in
   theme parts 03 and 09).

## Files

`parts/app/05-…part` (the `cp-pane` markup), `09-pengaturan-latihan-…part` (`careInner`), `06-fase-q-…part`, `20-halaman-klien-fase-ac.part`,
`parts/theme/03-…part`, `09-klien-ac.part`. Rules on where buttons live: [clientpage/Design.md](../clientpage/Design.md).

## Done when

- [x] Browser check walks five tabs × seven widths × two themes: no text outside its card, no sideways scroll, no column under 40 % filled
      next to a full one.
- [x] Each tab opens at most 2 phone screens tall (390 × 844) for the demo client, folds closed.
- [x] Every action from before is still reachable (list them in the pull request). Opening a client still makes one call.

Built 2026-12-23. Before/after screenshots: project files `coachfix/T-3501/` (approval at T-3506). Notes:

- Progres has no sub-tabs any more: rapor and one chart are open; "Semua ukuran", "Tes kebugaran", "Foto progres" and "Momen" are closed lines.
- Ringkasan keeps "Minggu ini", PR and the coming sessions open; past sessions and session notes are closed lines.
- Latihan is one full-width column at every size (two columns left one side mostly empty once the folds are closed).
- The full date ("16 Mar 1985") replaces the raw dates (join, birth, assessment, ratings). Short day labels such as "23 Des" or "Rab, 23 Des" stay.
- The open/closed state is kept in `localStorage xnk_cp_folds` on the coach's device.
- The 2-screen limit is checked on the demo and test clients; a client with many coming sessions or PRs can be longer on Ringkasan.

## Start prompt

> Build T-3501 from docs/coachfix/T-3501-client-page.md on a branch from `claude/coach-fixes`, after T-3500 is merged there. Read
> docs/coachfix/README.md first. Pull request into `claude/coach-fixes`.

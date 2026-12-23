# T-3505 Posters: more choice, and free slots for any day, week or month

> **Changed 2026-12-23 (T-3506):** the owner rejected the new look this file describes and asked for the original UI with less text, clean dividers and more contrast. The functions stay; what is live is described in [Agent.md §7](../Agent.md).

**Model:** Sonnet 5.6, high · **Depends on:** T-3503 (slot times) · Decisions N9, N10, N11

## Today

`getPosterData` sends 7 days of slots (`POSTER_LIMITS.slotsDays`), the poster is always "Slot minggu ini", and there are few design choices.

## Build: free slots

1. **Period:** a select Hari / Minggu / Bulan, then ‹ › to move. Hari picks up to 3 dates, Minggu one week (Mon–Sun), Bulan one month.
   From today to the end of the third month ahead; past days are left out.
2. **Server:** new read `getPosterSlots(token, { from, to })`, at most 31 days a call, own coach only, dates and hours only. It uses
   `_openSlotsCached_`, joins `READ_OK`, `COACH_FNS` and `tests/api-lists.js`.
3. **Day and week poster:** exact dates and hours. **Month poster:** the weekly pattern, "Senin 08.00, 09.00, 16.00". An hour counts for a
   weekday when it is free on every remaining date of that weekday; free on only some dates = shown with `*` and one note line,
   "* tidak setiap minggu". Pure function `_posterPattern_`, with tests.
4. **Pick by hand:** tap an hour or a day to hide it. The title follows the period ("Slot kosong Januari 2027") and stays editable.
5. Too many hours to fit: smaller type down to a readable minimum, then ranges ("08.00–11.00"), and only then "+N".

## Build: design choices (all poster types)

- **Designs:** at least 5 (today's looks plus new ones), previewed on the coach's own poster.
- **Colour:** the accent colours and one own colour. Text switches to black or white by itself so it stays readable (≥ 4.5:1).
- **Photo:** profile photo or one from the device, with move and zoom. **Logo:** the coach's own, or none.
- **Show / hide:** photo, logo, price, place, phone, QR, call to action. Text size: normal / large.
- **Saved** on the device per poster type; "Kembali ke awal" resets it.
- Hours are drawn as plain text in a grid, not pills.

Photos and logos stay on the device and are never uploaded. The "Didukung XNK" corner stays as it is.

## Files

`src/PosterData.gs`, `src/Lingkup.gs`, `parts/app/27-poster.part`, `parts/theme/16-poster.part`, `tests/poster.test.js`, `tools/poster-check.js`,
[poster/Design.md](../poster/Design.md) (update it).

## Done when

- [x] `poster-check` covers every type × design × 9:16 and 4:5, with the longest names, a full month and a 45-minute coach.
- [x] A next-month poster works on the last day of a month and across a year end.
- [x] No client name or number appears in `getPosterSlots` (test).

## Start prompt

> Build T-3505 from docs/coachfix/T-3505-posters.md on a branch from `claude/coach-fixes`, after T-3503 is merged there. Read
> docs/coachfix/README.md first. Pull request into `claude/coach-fixes`.

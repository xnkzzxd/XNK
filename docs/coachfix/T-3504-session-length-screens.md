# T-3504 Session length and break per coach: screens

**Model:** Sonnet 5.6, high · **Depends on:** T-3503 · Decision N8

## Build

1. **Coach → Jam kerja & cuti:** two selects above the week, "Lama sesi" and "Jeda antar sesi", with a live line below:
   "Senin 08.00–11.00 = 4 sesi: 08.00, 08.45, 09.30, 10.15". The "+ rentang jam" button gets a clear label, so split hours are easy to find.
   When upcoming sessions sit off the new grid: "3 sesi yang sudah dibooking tetap di jam lama."
2. **Panel booking form** (`#edit-sch-duration`): 30, 45, 60, 75, 90, 120. It starts on the coach's own length. A stored length outside the
   list (old data) is shown as its own option, never silently changed.
3. **Portal booking** (`#bk-screen`): slots show their start time from `t`, and the summary shows the length ("08.45–09.30, 45 menit").
4. **Maps keyed by hour** (`applyOpenSlots`, `openSlotsByCoachMap`, `localSlotFree`, `bkMap`, `bkCoachWeek`, `slotChipLabel`,
   part 13 line 103) become keyed by start time (`"08:45"`), with `"08:00"` for hourly coaches.
5. **Landing and public pages:** show `t` when present.
6. Panel calendar and timeline: 30- and 45-minute sessions stay readable (time and name on one line).

## Files

`parts/app/03-navigasi.part` (505–545), `04-…part` (556–585), `05-…part` (24–33, 206–314, 462–568), `13-…part`, `16-portal-x.part`
(379–383, 523), `src/Index.html:679`, `src/LandingScript.html:871`, hub `info.html`.

## Done when

- [ ] Browser check: set 45/0, book 08.45 as a client, see it in the panel, move it to 10.15, get a soft conflict with 45-minute choices.
- [ ] An hourly coach's portal, panel and landing look the same as before (pixel comparison).

## Start prompt

> Build T-3504 from docs/coachfix/T-3504-session-length-screens.md on a branch from `claude/coach-fixes`, after T-3503 is merged there. Read
> docs/coachfix/README.md first. Pull request into `claude/coach-fixes`.

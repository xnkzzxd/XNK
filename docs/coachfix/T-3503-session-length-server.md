# T-3503 Session length and break per coach: server

**Model:** Opus 5.6, high (booking engine: a mistake double-books clients) · **Server change:** yes · Decision N8

## Today

- A coach can already have up to 3 work ranges a day (`saveCoachAvailabilityImpl_`), so 08.00–11.00 and 16.00–18.00 works now. Tell Coach 2.
- Free slots are whole hours everywhere: `_freeSlots_` loops by hour, `_snapSlot_` moves a client's booking to the hour, `_ownOverlap_`,
  `_slotAlternatives_` and the coach checks near `Kode.gs:6333` and `:6359` step by hour.

## Build

1. **Storage:** append `Durasi Sesi` and `Jeda` (minutes) to `Coaches`. Empty = 60 and 0 = today. Allowed: length 30, 45, 60, 75, 90, 120;
   break 0, 5, 10, 15, 30. Saved with `saveCoachAvailability` (new optional argument), same permissions.
2. **Start times** (pure `_slotStarts_(ranges, dur, gap)`): from the start of each work range, every length + break, while the session still
   ends inside the range. 08.00–11.00 with 45/0 gives 08.00, 08.45, 09.30, 10.15. 16.00–18.00 gives 16.00 and 16.45.
   A coach without own hours uses the studio hours as the range.
3. **Free or taken:** a start is free when `[start, end + break)` touches no booking's real span (+ break). A panel session off the grid
   closes every start it touches. Hour-long coaches keep today's flooring rule exactly.
4. **Answer shape:** hourly coaches get the same JSON as now, byte for byte. For others each slot adds `t: "08:45"` and `dur: 45`, and
   `hour` stays the hour it starts in. The day carries `step: true`, so a reader keyed by hour knows it must use `t`.
5. **Booking:** `clientBookSchedule`, `clientRescheduleSchedule`, `clientBookRecurring` and `_seriesCoach_` snap to the coach's grid, and
   take the length from the server, never from the browser. The soft conflict offers starts from the same grid.
6. **Several coaches:** per-coach answers use each coach's own grid. The combined answer (no coach chosen) lists all starts, sorted.
7. **Old copies of the app** send whole hours. For a 45-minute coach they get the normal soft conflict with free times, never a wrong booking.
8. Changing the setting never moves booked sessions. The save answers how many upcoming sessions sit off the new grid.
9. Cache: `_bustSlots_()` after the write, and the length and break join the `getOpenSlots` cache key.

## Check every reader of slots

Portal, landing (`LandingScript.html:871`), `getPortalBootstrap`, `_nearestFreeSlots_` (reminder "booking-minggu"), posters, hub info page
(`hub-site/info.html`), xnkcoach.id coach pages, `Cuti.gs`, classes (`_classKey_`), time-off by hour (`_timeOffClashes_`).

## Done when

- [x] Golden test: for every existing fixture, `getOpenSlots` and booking answers are identical to `main` when no coach has a length set.
- [x] New tests: 45/0, 45/15, 90/0, split ranges, off-grid panel session, class at the same start, two coaches with different lengths,
      time-off, coach time zone with a half-hour offset, two clients racing for overlapping starts (one wins).
- [x] Whole suite green on the new engine too (CI job "platform").

## As built (what T-3504 and T-3505 can rely on)

Code: `src/DurasiSesi.gs` (pure functions and the grid engine `_freeSteps_`); `_freeSlots_` picks it only when the coach in question has a
length or break of their own, otherwise the old hourly code runs untouched (`_freeHours_`).

- **Save:** `saveCoachAvailability(token, coachId, week, { dur, gap })`. Without the 4th argument the setting is left alone. With it the answer
  adds `sesi: { dur, gap }` and `offGrid` (upcoming sessions whose start or length does not fit the new grid; none is moved).
- **Read:** `getCoachAvailability().sesi = { dur, gap }`. The panel's coach objects carry `dur` and `gap`; the public ones do not (slots carry `dur`).
- **Slots:** `{ hour, free, off, past, leave?, t: "08:45", dur: 45 }` on a day with `step: true`. Only real start times are listed, so hours outside
  the work range do not appear, and a day without a work range is `closed: true` with no hours. Combined answer: one entry per start time;
  `free` = coaches who can start then, `dur` = the shortest among them.
- **Booking:** send the exact start. The end is ignored for a grid coach. A start that is not on the grid is **not moved**: it answers
  `conflict` / `unavailable` with free times (point 5 said "snap"; moving 09.00 to 08.45 silently would be the wrong booking point 7 forbids).
  Hourly coaches still round down to the hour. Rescheduling gives the session the coach's current length.
- **Alternatives** carry `t` and `dur` for a grid coach.
- **Class sessions** that already exist can be joined at their own start and length, also off the grid.
- **Panel sessions** may start at any minute. The warning looks at real overlap and work hours, not at the grid or the break.
- **Poster:** a step day has `times: ["08:00", "08:45"]`; `hours` keeps only the whole-hour starts, so the current poster never prints a wrong hour.

## Start prompt

> Build T-3503 from docs/coachfix/T-3503-session-length-server.md on a branch from `claude/coach-fixes`. Read docs/coachfix/README.md first. Write
> the golden test before changing `_freeSlots_`. Pull request into `claude/coach-fixes`.

# T-3507 Studio breaks and closed days

Asked by Zan on 2026-12-23. **Not part of the T-3506 release**: its own pull request into `main` after that release, with its own
screenshot approval.

## What it does

- **Pengaturan → Jam Operasional:** each day has an open switch (off = tutup seharian), its opening and closing hour, and **+** for a break
  (whole hours, up to 2 a day). A new break starts with the same hours as the other breaks in the form.
- Break hours and closed days are not offered anywhere: portal, landing, coach info page, posters, reminder texts, suggested hours.
  A client booking that touches a break is refused. The panel can still book there and shows the usual warning.
- **Session lengths** (T-3503) restart after the break: 45 minutes with a 12–14 break gives … 11.15, 14.00, 14.45.
- **Jam kerja** may run across a studio break; the break is taken out. Hours saved for a day the studio closes are kept, unused, until it
  opens again. Opening and closing hour stay the outer limit.
- Sessions already booked are never moved. Saving says how many now fall outside the opening hours.

**Look (Zan, 2026-12-23: keep the original UI):** same card, row height and boxes as the original Jam Operasional; only the switch, **+** and
the break rows are new. No column headings or extra sentences; the help sits behind the **?** next to the title (every Pengaturan section now shows ? instead of (i)). Day dividers and boxes use `--border-strong`.

## Data

`BUSINESS_HOURS_JSON`, one entry per day (0 = Minggu):

| Value | Meaning |
| --- | --- |
| `[6, 21]` | open 06–21, as before |
| `[6, 21, [[12, 14]]]` | open 06–21 with a break 12–14 |
| `[0, 0]` | closed all day |

The first two numbers stay opening and closing hour, so old settings are valid as they are and an app copy that has not updated yet still
reads them (it shows the break hours as full). Read a day through `_studioRanges_` / `_studioOpenAt_` (server) or `studioRanges` /
`studioOpen` (browser), never through `day[0]` and `day[1]` alone.

**Way back:** the old server does not know breaks or closed days; if one is saved, it falls back to the default hours for the whole week.
Before reverting, set every day back to plain hours.

## Checks

`tests/studio-breaks.test.js`, browser-check section "Jam operasional", demo `?istirahat` (break 12–14 on weekdays, Minggu closed).
Screenshots: project folder `coachfix/T-3507/`.

# T-3507 Studio breaks and closed days

Asked by Zan on 2026-12-23. **Not part of the T-3506 release**: its own pull request into `main` after that release, with its own
screenshot approval.

## What it does

- **Pengaturan → Jam Operasional:** one row per day (`06–12, 14–21`); tapping it opens dropdowns for the opening hours ("Tutup seharian" is one
  of the choices) and up to 2 breaks ("Tidak ada" removes one). Only hours that still fit are offered. A new break ends at the same hour as
  another day's break with the same start.
- Break hours and closed days are not offered anywhere: portal, landing, coach info page, posters, reminder texts, suggested hours.
  A client booking that touches a break is refused. The panel can still book there and shows the usual warning.
- **Session lengths** (T-3503) restart after the break: 45 minutes with a 12–14 break gives … 11.15, 14.00, 14.45.
- **Coach → Jam kerja** uses the same rows and dropdowns (`jamBoxHtml` in app part 02, `jamPick` / `jamToggle`), up to 3 ranges a day.
- **Jam kerja** may run across a studio break; the break is taken out. Hours saved for a day the studio closes are kept, unused, until it
  opens again. Opening and closing hour stay the outer limit.
- Sessions already booked are never moved. Saving says how many now fall outside the opening hours.

**Look (Zan, 2026-12-23):** no typed hour boxes and no + buttons, everything is a dropdown. No extra sentences; the help sits behind the **?**
next to the title (every Pengaturan section now shows ? instead of (i)). Day dividers use `--border-strong`.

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

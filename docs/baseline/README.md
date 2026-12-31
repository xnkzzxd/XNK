# Phase AU: client baseline report and body composition (T-3900…T-3904)

Status: **built** (2026-12-31), waiting for Zan's approval of the screens. Not yet tried: sending the PDF from a real Android phone and iPhone.

**Laporan awal** is a PDF of a client's *first* data: where they start, what the numbers mean, the target and the first steps. The progress report
(`Laporan.gs`) stays as it is and compares periods. **Komposisi tubuh** adds five body scale numbers and estimates for clients without a scale.

## Decisions (Zan, 2026-12-30)

| # | Decision |
| --- | --- |
| 1 | The reader is the client; the coach sends it. Private notes, the coach's caution tags and the phone number are never in it. |
| 2 | Every coach, every plan. Free and Starter get goal, weight, measurements and program; health, tests, calories and body composition start at Pro 30. One line on the coach's screen says so, never the client's report. |
| 3 | Health: everything the client filled in, also diseases, medicine and the safety answers. |
| 4 | It ends with one line of meaning per number, targets, calories, training plan and the next measuring date. |
| 5 | Baseline = the first value of each item. The coach can pick another start date. |
| 6 | PDF sent by the coach (share sheet or wa.me), and in the client's app only after **Tampilkan di aplikasi klien**. |
| 7 | First photos: off, switched on per report. |
| 8 | One summary page, then about two detail pages. |
| B1 | No scale number: show an estimate, marked ± / "perkiraan". A typed number always wins. Visceral fat is never estimated. |
| B2 | Coach, dietitian and client may type scale numbers; each row says who did. Clients delete only their own. |
| B3 | Shown in the report and on Progres → Ukuran (coach and client), with history and chart. |
| B4 | Only body fat % typed by a coach or dietitian may change the calorie target. Estimates and client numbers never do. |
| B5 | Pro 30 and up (plan feature `care`). |
| B6 | The scale type is chosen when typing. Two scale types are never joined in one line or compared as progress. |

## Data

- Sheet `KomposisiTubuh` (`src/Komposisi.gs`): one row per client, day, scale type and side (client or staff). Body fat may be typed in % or kg; the other one follows from the weight of that day.
- Older body fat numbers (Assessments, dietitian form) are read as well, without a scale type.
- Sheet `LaporanAwal` (`src/LaporanAwal.gs`): one row per client with the coach's choices only (start date, message, photos, shared). The report itself is computed from the data at each opening; the PDF is drawn on the device and never uploaded.
- Both sheets are in `HAPUS_PLAN`, so they go when a client's account is deleted.
- Functions: `getMemberBaseline`, `saveMemberBaseline` (staff), `getMyBaseline` (client, refused until shared), `deleteMemberComposition`, `deleteMyComposition`. Scale numbers are saved with a measurement (`komposisi` in `saveMemberMeasurement` / `saveMyMeasurement`).
- Browser: part `62-komposisi-dan-laporan-awal.part` (closes the App IIFE), theme `44-komposisi-dan-laporan-awal.part` (closes `</style>`).

## Rules for the numbers

Health limits below apply to adults without a caution tag from the coach. Everyone else gets the numbers without a category or a target.

| What | Rule | Source |
| --- | --- | --- |
| BMI | Healthy range for Asian adults 18.5–22.9 | [nutrition/Rules.md](../nutrition/Rules.md) |
| Waist | Below half of the height | [Browning 2010](https://doi.org/10.1017/S0954422410000144) |
| First weight target | 5 % below the starting weight, never under the healthy range, only for a fat-loss goal and BMI ≥ 23 | [ACSM 2009](https://doi.org/10.1249/MSS.0b013e3181949333) |
| Targets set by staff | Win over the calculated ones (`RencanaGizi`) | |
| Body fat % estimate | RFM: 64 − 20 × height / waist, + 12 for women | [Woolcott 2018](https://doi.org/10.1038/s41598-018-29362-1); in Koreans about as good as BMI, [2019](https://doi.org/10.1507/endocrj.EJ19-0064) |
| Muscle kg estimate | Lee equation from weight, height, age, sex; error about 2.8 kg; only for BMI under 30 | [Lee 2000](https://doi.org/10.1093/ajcn/72.3.796) |
| Body water % estimate | Watson equation | [Watson 1980](https://doi.org/10.1093/ajcn/33.1.27) |
| Visceral fat | Typed only. Limits: Tanita 1–59, Omron 1–30. InBody and other scales use their own scale, up to 400 | Makers' manuals; the InBody range is not confirmed |
| Measure again | Every 14 days from the starting date, never a date in the past | [nutrition/Rules.md](../nutrition/Rules.md) |

Estimates are shown today but **not drawn in charts**: the muscle estimate rises when someone only gains fat, so it would look like progress.

## Tasks

- [x] T-3900 Body composition: sheet, estimates, plan and calorie rules
- [x] T-3901 Report server: first values, meanings, targets, privacy
- [x] T-3902 Screens: measuring sheet, Progres card, coach sheet, client tile
- [x] T-3903 PDF pages and `tools/baseline-check.js`
- [x] T-3904 Approval by Zan (2026-12-31), release, line in "Yang baru", answer in Bantuan

Checks: `tests/baseline.test.js`, `tools/baseline-check.js` (demo build). Demo: `?awal`, `?awal&dietisien` (Bima has every field), `?klien&awal`.

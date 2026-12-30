# Phase AT: dietitians (T-3820…T-3829, waves 2–6 get T-3840+)

A dietitian works next to the client's coach: own login, only the clients the owner assigns. Decided with Zan on 2026-12-30 (three interviews).
**Only for the owner's own account.** Off everywhere until Script Property `DIETISIEN_ENABLED` is `true` (no switch in Pengaturan). A separate app for
nutritionists may be split off later, so dietitian code stays in its own files and its own sheets.

| Wave | What | Status |
| --- | --- | --- |
| 1 | Login, assigning clients, consent, assessment form with food frequency | built, waiting for the owner's OK on the screenshots |
| 2 | Nutrition diagnosis, calculation method per client, targets, slides for a video call | planned |
| 3 | Meal plan editor (1–7 days), fibre / sodium / sugar, shopping list, PDF | planned; the food source has no sugar values yet |
| 4 | Own foods and recipes, exchange units, swaps with feedback, WhatsApp button for meal photos | planned |
| 5 | Up to 3 goals, check-in form, progress against targets | planned |
| 6 | Nutrition packages, bundles, booking a consultation, the dietitian's pay | planned |

## Who may do what

| | Owner | Dietitian | Client's coach | Client |
| --- | --- | --- | --- | --- |
| Clients | all | assigned only | own only | self |
| Assessment | reads, writes (also without a dietitian) | reads, writes | reads everything, also labs and private notes | fills in the basics after consent |
| Measurements, nutrition, food log | writes | writes | as before | as before |
| Program, workouts | writes | reads | as before | as before |
| Schedule, packages, money, settings | writes | no | as before | as before |

## Tasks (wave 1)

- [x] **T-3820** `src/AhliGizi.gs`: sheet `Dietisien` (own IDs `GIZI-…`, not in `Coaches`), PIN through `setCoachPin`, `me.role = 'gizi'`.
- [x] **T-3821** Gate: `GIZI_FNS` is the whole list of functions a dietitian may call (deny by default, on top of the rules in `src/Lingkup.gs`).
- [x] **T-3822** `src/AsesmenGizi.gs`: sheet `AsesmenGizi`, form definition, consent, prefill, copies to Progress and the nutrition profile.
- [x] **T-3823** Screens: part `59-dietisien.part`, theme `41-dietisien.part`, sheets `#sheet-gz`, `#sheet-gzpick`, `#sheet-agv`, `#sheet-ag`.
  Look (Zan, 30 Dec 2026, after rejecting a plain form): **fill in with a guided full screen** (`#sheet-ag`, one topic per screen: body figure with a tape line, big numbers, picture tiles, tap bars for food frequency, timeline for 24 hours) and **read as a client record** (`#sheet-agv`, black summary on top, one card per part, Ubah opens only that part: `agEdit(id, false, '<section>')`). From 1024 px the form is a window with a black step rail. A new field needs an icon in `AG_ICON`. "Tidak ada" (`AG_NONE`) means asked and none; empty means not asked; it never reaches the nutrition profile.
- [x] **T-3824** Client: a row "Isi asesmen gizi" in Tugas hari ini while an assessment waits for them.
- [ ] **T-3825** Owner's OK on the screenshots, engine deploy, switch on for the owner's account (ask first).

## Rules for the code

- `AsesmenGizi` is **append-only**: every save adds a row with the same `Asesmen ID`; the newest row counts, the first row is the baseline
  (the client baseline report reads it). Never overwrite or delete a row, except through account deletion.
- A new question = one line in `AG_FIELDS`; the column is added by itself. Questions marked `staff` are never sent to the client.
- `Catatan Privat` never goes to the client. Health answers never go to push, Telegram, the bell or `xnk_admin_cache`.
- No save without consent: the client ticks it, or staff tick that the client agreed (`Persetujuan Cara` = `lisan`).
- Height, sex, birth date and allergies also go to the nutrition profile; weight and waist to Progress. Arm size stays in the assessment.
- A new function for dietitians joins `GIZI_FNS` and gets a case in `tests/dietisien.test.js`.
- `window.dietitians === null` means the feature is off: draw nothing.

Tests: `tests/dietisien.test.js`, browser-check section "Dietisien dan asesmen gizi".
Demo: `?dietisien` (owner), `?dietisienlogin` (dietitian), `?klien&dietisien` (client with a waiting form).

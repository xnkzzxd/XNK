# Phase AT: dietitians (T-3820…T-3829, waves 2–6 get T-3840+)

A dietitian works next to the client's coach: own login, only the clients the owner assigns. Decided with Zan on 2026-12-30 (three interviews).
**Only for the owner's own account.** Off everywhere until Script Property `DIETISIEN_ENABLED` is `true` (no switch in Pengaturan). A separate app for
nutritionists may be split off later, so dietitian code stays in its own files and its own sheets.

| Wave | What | Status |
| --- | --- | --- |
| 1 | Login, assigning clients, consent, assessment form with food frequency | live for the owner's account since 2026-12-30 (PR 450) |
| 2 | Nutrition diagnosis, calculation method per client, targets, slides for a video call | live for the owner's account since 2026-12-30 (PR 453) |
| 3 | Meal plan editor (1–7 days), fibre / sodium / sugar, shopping list, PDF | live for the owner's account since 2026-12-31 (PR 455) |
| 4 | Own foods and recipes, swaps with feedback, menu rules, WhatsApp button for meal photos | live for the owner's account since 2026-12-31 (PR 459) |
| 5 | Up to 3 goals, check-in form, progress against targets | live for the owner's account since 2026-12-31 (PR 460) |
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
- [x] **T-3825** Owner's OK on the screenshots, engine deploy, switched on for the owner's account only.

## Tasks (wave 2)

- [x] **T-3840** `src/RencanaGizi.gs`: sheet `RencanaGizi`, append-only, one row per saved part (`hitung`, `sasaran`, `diagnosis`, `temuan`, `bagi-hasil`, `bagi-rencana`); the newest row of a part counts, an empty one clears it.
- [x] **T-3841** Calculation per client: formula, activity, stress, calorie change, macros ([../nutrition/Rules.md](../nutrition/Rules.md) rows 18–24). A missing setting stays automatic, so a client without settings gets exactly today's target (tested). A new weight never moves an own target; it gives a suggestion that staff accept or dismiss.
- [x] **T-3842** Diagnosis (problem, cause, signs, written sentence, plain sentence for the client), body targets with date, up to five key findings.
- [x] **T-3843** Screens: part `60-rencana-gizi.part`, theme `42-rencana-gizi.part`, sheets `#sheet-rgv` (plan), `#sheet-rgc` (calculation), `#sheet-rgd` (diagnosis), `#sheet-rge` (targets, findings), `#sheet-rgs` (slides). Opened from the Gizi tab.
- [x] **T-3844** Slides "Hasil asesmen" and "Rencana diet": full screen, arrow keys, swipe, "Ubah angka" during the call. Slides without data are left out. Sharing stores a snapshot; the client opens it from the Makan tab.
- [x] **T-3845** Owner's OK on the screenshots, merge, engine deploy: live 2026-12-30 (PR 453, engine v68; way back 590e351).

## Tasks (wave 3)

- [x] **T-3846** Food data: total sugar `gu`, added sugar `gt`, and fibre / sodium where TKPI has none, from USDA FoodData Central (SR Legacy, public domain). `tools/foods-gizi.json` → `tools/build-mikro.js` → `foods/foods.min.json` v4 (device key `xnk_foods_v4`). Unknown stays `null`, never 0; fields filled from USDA are listed in `mi`.
- [x] **T-3847** `src/MenuGizi.gs`: written plan of 1–7 repeating days, 1–8 meals with own name, time and calories, alternatives, notes. Stored as parts `menu` (draft) and `menu-kirim` (what the client sees) in sheet `RencanaGizi`. `previewNutMenu` drafts from the targets; templates in their own sheet, without client data.
- [x] **T-3848** Editor: part `61-rencana-makan.part`, theme `43-rencana-makan.part`, sheets `#sheet-mge` (editor), `#sheet-mgp` (food picker), `#sheet-mgx` (small steps). Prefix `mg`.
- [x] **T-3849** Client: the sent plan replaces the automatic menu in Makan and Rencana makan (alternatives, log, shopping list), with the writer's name. Withdrawing it brings the automatic menu back. PDF with shopping list, drawn on the device.
- [x] **T-3850** Owner's OK on the screenshots (31 Dec 2026), merge (PR 455), engine deploy (v69).

## Tasks (pages of the dietitian login)

- [x] **T-3851** Dashboard, Klien, Menu, Profil (Zan, 31 Dec 2026: the login had only Klien). Dashboard = who needs something (check the form, start an assessment, make the plan, send the draft, decide a calorie suggestion, targets past their date) and seven days of logged calories per client; each row opens the right screen. Menu = meal plan templates (view, use for a client, delete own) and the food list. Jadwal and Keuangan join in wave 6. Part `63-halaman-dietisien.part`, theme `45-halaman-dietisien.part`, server `_giziHub_` in `src/AhliGizi.gs`. Second look the same day after Zan's feedback ("more icon", "make it for dietisien, not for a coach"): icons and rings instead of text, client list with a three-step track, and a client page of its own (Gizi first; no package or session data).
- [x] **T-3852** Owner's OK on the screenshots (31 Dec 2026, second look: icons, own UX), merged (PR 457), engine v71.

## Tasks (wave 4)

- [x] **T-3860** `src/MakananGizi.gs`: own foods (`MB-…`) and recipes (`MR-…`) in sheet `MakananGizi`, shared by the whole account. Owner and dietitians write, only the owner changes someone else's; deleting only hides a food, so plans that use it keep their numbers. Allergens of a recipe come from its ingredients.
- [x] **T-3861** No exchange units: built first, then dropped by the owner on 31 Dec 2026 ("Pake nama makanannya aja"). A plan always names a real food; the client swaps it for any food of the same kind with the same calories (`_mfKind_`: carbohydrate, animal, plant, vegetable, fruit, milk, oil).
- [x] **T-3862** Menu rules per client (`RM_DEF`: fried, coconut milk, salty, same main dish, same menu), part `aturan` in `RencanaGizi`; used by app drafts and swap suggestions.
- [x] **T-3863** Swaps: sheet `TukarMenu`, for one day only. The dietitian's alternatives need no answer; a swap suggested by the app counts at once and waits for the dietitian (OK or a short message, shown to the client).
- [x] **T-3864** Meal photos go through WhatsApp: a camera button per meal in the food diary opens the dietitian's chat with a ready sentence. The app stores no photo.
- [x] **T-3865** Screens: part `64-makanan-sendiri-dan-tukaran.part`, theme `46-makanan-sendiri-dan-tukaran.part`, sheet `#sheet-mfe` (food and recipe editor), prefix `mf`.
- [x] **T-3866** Owner's OK on the screenshots, merge (PR 459), engine v72 (31 Dec 2026, owner's account only).

## Tasks (wave 5)

- [x] **T-3870** `src/PantauGizi.gs`: up to three daily goals (`PTG_TUJUAN` with icon and number, or an own text) as part `tujuan` in `RencanaGizi`; the client's ticks in sheet `TujuanHarian`.
- [x] **T-3871** Check-ins: off until staff turn them on for a client (every 1, 2 or 4 weeks, first date), part `cek` in `RencanaGizi`. The client sends weight, waist, how often the plan was followed, what was hard and a note (sheet `CekGizi`); the numbers also go to Progress. Staff can record one during a call.
- [x] **T-3872** A due check-in stays in Tugas hari ini until it is sent, plus **one** push on the due day (`makan-cek-rutin`; not for held, locked or switched-off clients). The dietitian answers in the app (OK or a short message), the client gets a push (`makan-balas`) and reads it under Makan.
- [x] **T-3873** Progress next to the targets (`maju`): the bar is the way from the first value to the target, the line on it is where the client should be today.
- [x] **T-3874** Screens: part `65-tujuan-dan-cek-rutin.part`, theme `47-tujuan-dan-cek-rutin.part`, sheet `#sheet-ptf` (check-in form), prefixes `ptg` / `ptf` / `ptt` / `pts`. Client: Hari ini and Makan. Staff: card Pantau in the Gizi tab (dietitian) and in Rencana gizi (owner, coach).
- [x] **T-3875** Owner's OK on the screenshots, merge (PR 460), engine v73 (31 Dec 2026, owner's account only).

## Tasks (wave 6, part 1: packages)

- [x] **T-3880** `src/PaketGizi.gs`: a client can hold a training package and a nutrition package at once. PriceList column `Jenis` (`gizi`), sheet `PaketGizi` (one row per bought package, with dietitian, start, end, consultations). It ends on its end date; the written meal plan stays 7 more days (`tenggang`), then the automatic menu returns. Renewing early starts after the current one.
- [x] **T-3881** Buying: `requestRenewal(…, gizi)` and `registerNewClient({gizi})` take `{packageId, dietitianId}`; the package starts only when the owner approves (`decideRenewal`), the training package is left alone. Nutrition-only clients cannot book training.
- [x] **T-3882** One picker for register, renew and the package page: part `66-pilih-paket.part`, theme `48-pilih-paket.part`, prefix `bp`: Latihan / Gizi, category tabs and cards, coach or dietitian with photo, summary with one total. For every coach; the Gizi choice needs `DIETISIEN_ENABLED`, an active dietitian and an active nutrition package.
- [x] **T-3883** Panel: package kind in Paket & Harga, nutrition block on the client page (`#gzpk`), request card with both packages, photo and short profile per dietitian. Landing (`LandingScript.html`): the same choice in step 2 (`reg…`), tab Gizi in the prices.
- [x] **T-3884** Approved by the owner, merged (PR 464) and live 2026-12-31 (engine v74). The picker is for every coach; Gizi shows only where `DIETISIEN_ENABLED` is on.
- [x] **T-3885** `src/KonsulGizi.gs`: consultations in their own sheet `KonsulGizi`, never in Schedules. Hours, breaks, days off, length (30 / 45 / 60 / 90), break, online / face to face, Meet link and place per dietitian (`saveDietitianHours`). Clients book only free hours and only with a consultation left (`bookMyConsult`), can move but not cancel (`moveMyConsult`); the dietitian or the owner may also use any other time (`saveConsult`). `setConsultStatus('selesai')` counts it in the package. Push: the evening before and one hour before, to both.
- [x] **T-3886** Screens: part `67-konsultasi.part`, theme `49-konsultasi.part`, prefix `kg` (`kga` = hours). Dietitian page Jadwal (week, on wide screens an hour grid), one booking sheet `#sheet-kg` for client, dietitian and owner, block on the client page (`kgWrap`), client: card on Hari ini, Jadwal, Paket saya and ＋.
- [x] **T-3887** Owner's OK on the screenshots, merge (PR 467), engine v76 (31 Dec 2026, owner's account only).

## Tasks (wave 6, part 3: the dietitian's pay)

Owner's answers (31 Dec 2026): a fixed rupiah amount per package; it counts in the month the client has paid the bill in full; the owner marks it as paid and that adds an expense; the dietitian sees only their own amount, never the package price.

- [x] **T-3888** Server `src/BagianDietisien.gs` (`getDietitianPay`, `payDietitian`, `setDietitianCut`, `getFinancePage.dietPay`). PriceList columns `Konsultasi` and `Bagian Dietisien`; the amount is copied to the purchase (`PaketGizi` columns `Bagian Dietisien`, `Pengeluaran ID`), so a later price change leaves old purchases alone. Status: `tunggu` (client has not paid in full) → `siap` → `dibayar` (as long as its expense exists). A package of kind `keduanya` holds training and nutrition: one price, one bill, a coach and a dietitian. The trainer's percentage counts from what is left after the dietitian's amount.
- [x] **T-3889** Screens: part `68-bagian-dietisien.part`, theme `50-bagian-dietisien.part`, prefix `gzu`. Owner: job row and report **Bagian dietisien** in Keuangan, sheet with **Sudah dibayar**, amount per package in Paket & Harga. Dietitian: page Keuangan (`gizi-uang`; on phones opened from Profil). Third choice **Keduanya** in register, renew, package page and landing. Demo: `?dietisien`, `?dietisienlogin`.
- [x] **T-3890** Approved by the owner on 2026-12-31 (screenshots 41–43), live with PR 468 for the owner's account only. Wave 6, and with it the whole dietitian plan, is complete.

## Rules for the code

- A nutrition package never goes into MemberData's package columns: code that lists packages for training skips `jenis === 'gizi'`, code that needs the client's nutrition package uses `_pkzOf_` / `member.gizi`.

- Check-in answers and goals are nutrition data: a push only says that a check-in is due, was sent or was answered, never a number or a message text.

- The browser finds every food through `window.foodLibItem(id)` (own foods included), the server through `_nutF_(id)`; never read the library list directly for an ID from a plan.
- Never bring back the word "penukar" or a pill-shaped tag on these screens (owner, 31 Dec 2026).

- A plan can only be written for a client who has a dietitian (`_mgMay_`); the dietitian, the client's coach and the owner may write it. A food the client must not eat needs a tick before sending.
- A day total with a missing value shows `≥`: never count an unknown food as 0.

- `AsesmenGizi` is **append-only**: every save adds a row with the same `Asesmen ID`; the newest row counts, the first row is the baseline
  (the client baseline report reads it). Never overwrite or delete a row, except through account deletion.
- A new question = one line in `AG_FIELDS`; the column is added by itself. Questions marked `staff` are never sent to the client.
- `Catatan Privat` never goes to the client. Health answers never go to push, Telegram, the bell or `xnk_admin_cache`.
- No save without consent: the client ticks it, or staff tick that the client agreed (`Persetujuan Cara` = `lisan`).
- Height, sex, birth date and allergies also go to the nutrition profile; weight and waist to Progress. Arm size stays in the assessment.
- The client's coach may change the calculation and the targets, not the diagnosis, findings or sharing (`saveNutPlan` checks). Everyone who opens the plan may present it.
- Slide data (`_rgSlides_`) is written for the client: no private note, no formal diagnosis sentence. A new slide field must keep to that.
- Nutrition targets go through `_nutTarget_` (with `inp.custom` from `_rgCustomOf_`): never compute a target elsewhere.
- A new function for dietitians joins `GIZI_FNS` and gets a case in `tests/dietisien.test.js`.
- `window.dietitians === null` means the feature is off: draw nothing.

Tests: `tests/dietisien.test.js`, `tests/rencana-gizi.test.js`, `tests/menu-gizi.test.js`, `tests/makanan-gizi.test.js`, `tests/paket-gizi.test.js`, browser-check sections "Dietisien dan asesmen gizi", "Rencana gizi", "Rencana makan" and "Pilih paket".
Demo: `?dietisien` (owner), `?dietisienlogin` (dietitian), `?klien&dietisien` (client with a waiting form).

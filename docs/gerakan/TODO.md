# Phase AI — TODO (T-2900+)

Plan: [PRD.md](PRD.md) (what), [Design.md](Design.md) (how). Build order (owner): 1 → 2 + 7 → 3 → 4 / 5 → 6 → 2a. One PR per release; UI waves send screenshots to the owner before merge.

## Release 1 — sources and docs (no code)
- [x] T-2900 Docs: PRD, Design, this list; docs/README.md row AI; CLAUDE.md line.
- [x] T-2901 [Sumber.md](Sumber.md): verified sources [X]–[AZ] (meta-analysis first, PMID/DOI checked on PubMed); Rules.md updated where a newer meta-analysis changes a number.
- [x] T-2902 [Otot.md](Otot.md): 47 movement patterns with main / helper muscles and sources M1–M37 (EMG / MRI / reviews, checked on PubMed); `tools/exercise-patterns.json` + `tools/exercise-patterns.js` give every library item a pattern (1,277 by rule, 2 by target, 45 target-only); `tests/exercise-patterns.test.js`. Catalog differences (push up + abs, bent-over row + delts / spine, lateral raise + traps, pull up + delts) are applied in T-2913.
- [x] T-2903 [Level.md](Level.md): four levels (new `lanjutan`: 14–20 sets, 4–6 days, RIR 0–2), suggestion rules (up / down, never automatic), entry test (push-up max, 30-s chair stand, plank, lift check; median, capped), special-group flags. Owner approval of the owner-marked borders is listed in Level.md §5 and blocks T-2921b code; approved 2026-12-03 (Level.md §5).
- [x] T-2904 [Template.md](Template.md): 30 templates (3 Starter, 9 Beginner, 8 Intermediate, 4 Advanced, 6 special) built from 39 slots with choices for full gym, dumbbell and bodyweight plus catalog matching; block-1 sets checked against the level ranges (fractional, Pelland), ≤ 6 exercises and ≤ 75 min a session, pull ≥ 0.85 × push; auto-program selection rule for T-2931; 20 XNK items for T-2911; catalog additions and owner checks in §7–8.

## Release 2 + 7 — muscles everywhere, own names get muscles
- [-] T-2910 Names: the bracket rule already holds; the 155 names over 40 characters are rare variants whose details are what tell them apart. Moved to Release 2a, which replaces the base names.
- [x] T-2911 20 XNK items `x001`–`x020` (`tools/exercise-extra.json`: name, pattern, Indonesian words, 3 form cues; no GIF), merged by `enrich` in `tools/exercise-names.js`.
- [x] T-2912 Indonesian search words: per pattern in `tools/exercise-alias-id.json` (JSON top-level `pa`) plus own words (`a`); exercise search and the server matcher use them.
- [x] T-2913 Library v4: `p` + `m` on every item (JSON stores muscles per pattern once in `pm`; `m` only when it differs; the app fills it in `exUnpack`); `mmLevels` reads it through `window.exItem` and `MM_BY_EX` is gone; server `EX_LIB_` carries pattern, main, helper, words; `_exMuscles_`, `_pgMuscleLookup_` uses the library; catalog seed helpers aligned (`_gymSeedV2_`, once, owner edits kept), Seated Leg Curl → `pemula-banget`, 8 new seed rows switched off; device key `xnk_ex_lib_v4`.
- [x] T-2960 `_exMatch_` (`src/LatihanAlias.gs`): each library name scored on its own (word overlap, one-letter typos, Indonesian words and phrases, abbreviations RDL / OHP, equipment agreement, rare equipment last); sure = score ≥ 0.8, gap ≥ 0.12, same equipment (`EX_MATCH`).
- [x] T-2961 `_exResolve_`: exact → alias → sure match merges (`cocok`) → near match fills muscles only (`mirip`) → keyword guess; sheets never rewritten.
- [x] T-2962 Pengaturan → Latihan & Alat "Perlu dipastikan": suggested exercise and muscles per name, **Terima**, **Terima semua yang yakin** (one `saveExerciseAlias` call).
- [x] T-2963 Buat (exercise search): main muscle prefilled from the closest library exercise as the name is typed, editable; stored as the row's target (server keeps a chosen muscle).

## Release 3 — levels and entry test
- [x] T-2920 Level `lanjutan` everywhere levels are listed (PGEN volume 14–20, reps, RIR, splits 5 = Upper/Lower/Full and 6 = PPL ×2; wizard, catalog, hub, sign-up "Lanjutan"). 5–6 days only from Menengah (`PG_DAYS_HIGH_MIN`).
- [x] T-2921 Level suggestion `_levelCheck_` (`src/LevelLatihan.gs`, pure; checked at the 04:00 review, stored in MemberData column 51 `Saran Level`, hub events `saran-naik` / `saran-turun`); never changes by itself: client `answerLevelSuggestion`, coach `decideLevelSuggestion`; card with Terima / Nanti in the portal and on the panel Program section.
- [x] T-2921b Entry test server (push-up max, 30-s chair stand, plank, lift check): `_levelFromTest_` (median, ≥ 2 items, lift check never alone, caps for training age, 60+ and light mode), `saveMyLevelTest` / `saveLevelTest` write `FitnessTests` and set the level; a coach result within 30 days (`LV.coachWinsDays`) wins. UI is T-2941b.
- [x] T-2922 Special groups as flags: `rumahan` (client or coach) and `lansia` (coach, 60–65) stored in MemberData column 50 `Flag Latihan`; `remaja`, `hamil`, `lansia` 65+ come from age / nutrition tags (`_lvFlags_`). Their effect on the program comes with the templates (Release 4).

## Release 4 / 5 — templates
- [x] T-2930 `src/TemplateXnk.gs` + generated `src/TemplateData.gs` (`tools/program-templates.json` → `tools/build-templates.js`, IDs checked); admin `getXnkTemplates` (list + preview per equipment profile), `applyXnkTemplate` (Sumber `tpl:<id>`, replaces a program only with `replace`), `copyXnkTemplate`, `saveXnkTemplateSettings` (`TPL_XNK_EQUIP`, `TPL_XNK_EXPLORE` off by default); Jelajahi through `_programFor_().explore` (`xnk` id, client level and groups); `tests/xnk-templates.test.js` runs every check in Template.md §6.
- [x] T-2931 The auto program picks a template (`auto:2`, `_tplPick_`: groups → level → goal → days ≤ wanted → focus → fewest exercises; Minimal Dose only for sessions ≤ 30 min; at home = `badan` profile); Rule 5 tops up, Rule 14 trims isolation; `PROGRAM_TPL_ENABLED=false` brings back the old split. `PG_DAYS` 5–6 from Menengah (Release 3).
- [x] T-2940 Panel: Atur program → **Pakai Template XNK** (level chips, equipment, preview with days, weekly sets, sources, Pakai untuk klien / Salin ke template saya), **Tes level**, **Kelompok khusus** (di rumah, lansia); Pengaturan → Latihan & Alat card (equipment default, Jelajahi switch, list). Part `29-template-xnk.part`.
- [x] T-2941 Portal Jelajahi (Galeri): XNK templates with level, goal, note and sources; copy → Rutinitas saya (`copyRoutineToMine({xnk})`). Wizard: "Latihan di rumah".
- [x] T-2941b Entry test UI: one form sheet (push-up + knee option, chair stand, plank, lift check hidden in light mode) from the portal program card and the coach's Atur program.
- [x] T-2942 `#sheet-gerak`: muscles from `m`, source line, Indonesian words, cues for XNK items (built with Release 2).
- [x] T-2943 READMEs, Agent.md §7, check-compat; `window.xtLabel()` = "Template <brand>" through one TEXT_SWAP.

## Release 6 — swaps
- [x] T-2950 Ranker `_exSubstitutes_` (`src/GerakanTukar.gs`): active catalog lifts first (the gym has them), then library items with the same pattern, then the same main muscles; equipment per profile (`TUKAR_PROFILE_EQUIP`), avoid tags, rare / skill names ranked down, top 5 with an English reason line.
- [x] T-2951 Reason chips: *Tidak suka*, *Sakit / nyeri* (no pattern on the same joint, the joint joins Pantangan Gerakan until the coach removes it), *Alat dipakai / tidak ada* (logger defaults to "Hari ini saja"), *Terlalu sulit* (machines and cables first).
- [x] T-2952 MemberData column 52 `Tukar Klien` (JSON list + coach locks; see Design.md note); member `getMySwapOptions` / `swapMyExercise`; options travel in `program.swaps` (part of `getPortalMore`), so the logger swaps without signal; auto-program swaps are re-applied at every rebuild (`_tukarApplyAuto_`).
- [x] T-2953 Coach: hub event "Menukar gerakan", client page Program section "Tukar dari klien" (bundle part `swaps`), **Kembalikan** (`undoClientSwap`), **Kunci gerakan ini** (`setExerciseSwapLock`).
- [x] T-2954 UI: ⇄ in routine detail (own routines and auto programs), logger ⋯ **Ganti gerakan** (Hari ini saja / Seterusnya); part `30-tukar-gerakan.part`; browser-check "Tukar gerakan".

## Release 2a — Hevy-based library (built 2026-12-04; Hevy's permission, owner paid)
- [x] T-2905 `tools/hevy-extract.js` → `tools/vendor/hevy/templates.json` (455 exercises, our columns only; no raw bundle in the repo).
- [x] T-2906 `tools/hevy-media.js`: our own `exercises/media/<key>.mp4` (480 px) + `.jpg` poster; `--check` in tests.
- [x] T-2907 `tools/exercise-hevy.js` merged by `exercise-names.js`: Hevy titles on matching IDs, new items (4-digit Gym visual IDs and `hv…`), old same-name items and 5 XNK items become hidden duplicates, muscles stay from our pattern table, steps in `exercises/howto.min.json`; library v5.
- [x] T-2908 App: poster thumbnails, video in the exercise sheet (on screen only, reduced-motion play button), steps loaded on open; worker caches posters (not video); hub copies media to `/_lib/exercises/media/`.
- [x] T-2909 Tests (`exercise-library-v5.test.js`) and docs.

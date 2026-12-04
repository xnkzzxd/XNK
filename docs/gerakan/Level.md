# Phase AI — training levels, level suggestion and entry test (T-2903)

Rules for Release 3 (T-2920, T-2921, T-2921b, T-2922). Sources: [Sumber.md](Sumber.md) [X]–[AZ] and [program/Rules.md](../program/Rules.md) [A]–[W]. A number marked **owner** is *keputusan owner*: no meta-analysis or position stand gives it, so it was chosen inside the evidence and the owner approves it.

## 1. Four levels
Owner decision (2026-12-03): the client picks the level, the app suggests a change, and an optional entry test **sets** it when taken. A coach's result wins over the client's. The coach can always change the level by hand.

| Level | Who (training age) | Weekly sets per muscle | Days | Compound reps | Isolation reps | RIR | Sources |
|---|---|---|---|---|---|---|---|
| `pemula-banget` | < 3 months of resistance training, or back after ≥ 6 months off | 6–8 | 2–3 | 8–12 | 10–15 | 2–3 | [A], [B], [D], [H] (as today) |
| `pemula` | 3–12 months | 8–12 | 2–4 | 6–12 | 10–20 | 1–3 | [A], [L], [D] (as today) |
| `menengah` | 1–3 years of consistent training | 12–20 | 3–5 | 6–12 (strength goal 3–6) | 10–20 | 0–2 on isolation, 1–2 on compounds | [R], [L], [Y], [Z] (as today) |
| **`lanjutan`** (new) | > 3 years consistent, and passes the level rules below | 14–20 | 4–6 | 4–12 (strength goal 1–5 on main lifts; the generator uses 3–5, see note) | 10–20 | 0–1 on isolation, 1–2 on compounds | [R], [L], [AD], [Y], [Z], [X], [AE] |

Note (Release 3, T-2920): `PGEN.reps.kekuatanLanjutan` is 3–5, not 1–5. Sets of 1–2 reps need a spotter and a coach watching; the auto program is used alone, so its floor stays at 3. A coach can still write 1–2 rep sets by hand.

Notes:
- **Training-age borders** (3 months, 1 year, 3 years) are owner choices. ACSM [A] defines novice / intermediate / advanced only in words: untrained, about 6 months consistent, years of experience.
- **`lanjutan` volume 14–20.** Baz-Valle [R] finds 12–20 sets optimal in trained people, with nothing better above 20 for quads and biceps. Pelland [L] shows smaller returns per added set. Starting at 14 = owner.
- **`lanjutan` days 4–6.** Frequency only spreads volume ([L], [AC] volume-equated). Trained people gain more from more sessions [AD].
- **`lanjutan` RIR.** Hypertrophy improves closer to failure [Y]. Failure gives trained people a small hypertrophy edge [Z]. Strength does not need failure [Y], [Z]. So compounds stay at RIR 1–2, and isolation work may reach 0–1.
- **`lanjutan` strength goal.** Higher loads maximise strength [X], [AD]. Daily undulating loads (heavy / moderate days) beat linear only in trained people [AE], so only `lanjutan` strength templates use them.
- **No fixed deload** at any level [AF].
- Light mode (Rules 1 and 19: PAR-Q "yes", injury, medication, pregnancy, age < 18 or > 65, health form missing) still forces `pemula-banget` with RIR ≥ 4. The level then shows as "ringan". The test never lifts a client out of light mode.

Registration (`PG_EXPERIENCE_LEVEL`, `src/LatihanProfil.gs`): the sign-up answer *Lanjutan* maps to `lanjutan` **for new sign-ups only** (today it maps to `menengah`). Stored levels are never rewritten.

## 2. Level suggestion (`_levelCheck_`, T-2921)
Pure function that runs at the daily program review. Its output is a **suggestion** with one sentence and its source, shown to the client ("Siap naik ke Pemula?") and to the coach. It never changes the level by itself; accepting it is one tap.

**Up one level** when every condition holds:
1. Logged volume sits at the **top of the current level's range** for most trained muscles during the last full 4-week block, and at least one main lift had a load increase with Form OK. This is today's Rule 9 and 9a [A], [L].
2. **Consistency**: training was logged in at least 6 of the last 8 weeks (owner).
3. **Training age** has reached the next level's lower border: profile start plus logged history (owner borders from §1).
4. If an entry test exists from the last 6 months, its result is not below the current level.

**Down one level** (suggested only, never automatic):
- No logged training for **≥ 26 weeks**. Older adults showed no significant muscle-size loss after 12–24 weeks off, and a clear loss after 31–52 weeks [AV]; Rules 22 already handles shorter breaks [S], [T]. The 26-week border = owner.
- A coach marks repeated form problems ("Ragu" on most lifts for 4 weeks), with the same Form OK gate as Rule 9a.

**Never**: a suggestion in light mode, a suggestion during a client hold (`_holdMapToday_`), or more than one suggestion per 4-week block.

## 3. Entry test ("Tes level", T-2921b)
Optional. Run by the coach (client page → Progres → Tes) or by the client alone (portal, with step-by-step screens and a timer). Each item gives a **level score** 0–3 (0 = `pemula-banget`, 1 = `pemula`, 2 = `menengah`, 3 = `lanjutan`).

**Result** = the **median** of the item scores taken, rounded down. A missing item is skipped, but at least 2 items are needed. The result is then capped:
- at **training-age level + 1** (a strong newcomer can start one level up, not two; owner);
- at `pemula-banget` in light mode (and the lift check is skipped);
- at `pemula` for ages 60+ (§3b: the chair stand now scores 0 or 1 by the cut-offs; no higher).

Taking the test **sets** the level (owner). A coach result overrides a client result from the same 30 days.

Storage: the existing `FitnessTests` sheet (one row per test and day, columns unchanged). New test ids `pushup-max`, `kursi-30`, `angkat-<gym id>`; `plank` is reused. The existing `pushup` / `squat` tests (count per 1 minute) stay as they are and are **not** used for the level.

### 3a. Items and bands
| Item | How | Score 0 | 1 | 2 | 3 | Source |
|---|---|---|---|---|---|---|
| Push-up max (`pushup-max`) | Full push ups to form failure, no rest. Knee push ups are allowed, but then the score is capped at 1. | < 10 | 10–20 | 21–40 | > 40 | Yang [AY]: > 40 vs < 10 = much lower CVD risk (men). Middle borders = owner. |
| Push-up max, women | Same test | < 3 | 3–10 | 11–20 | > 20 | **owner** (no open norm found, see Sumber.md) |
| 30-s chair stand (`kursi-30`), under 60 | Stands from a ~43 cm chair, arms crossed, 30 s | < 22 | 22–32 | 33–38 | ≥ 39 | Lein [AW]: young adults 33 ± 5.4. Borders at −2 SD, mean and +1 SD = owner. |
| Plank (`plank`) | Forearm plank, hold until form breaks | < 30 s | 30–59 s | 60–119 s | ≥ 120 s | Liu [AZ] (reference only); borders = **owner** |
| Lift check (`angkat-<gym id>`) | 2–3 catalog lifts. Work up to a weight done for 3–8 good reps at RIR ≈ 1; e1RM by Epley (as `_workoutStats_`) ÷ body weight from Progress. | see §3c | | | | **owner** (no strength standards exist, Sumber.md "Not found") |

### 3b. Ages 60+
- Chair-stand cut-offs for 60+ are the Rikli & Jones [AX] "below average" scores, as printed in the CDC STEADI 30-second chair stand sheet [BA] (checked 2026-12-04). Below the cut-off = score 0, at or above = score 1. No sourced upper bands exist, so the score never goes above 1 (the cap stays on purpose). Age 95+ uses the 90–94 row.

| Age | Men: below | Women: below |
|---|---|---|
| 60–64 | < 14 | < 12 |
| 65–69 | < 12 | < 11 |
| 70–74 | < 12 | < 10 |
| 75–79 | < 11 | < 10 |
| 80–84 | < 10 | < 9 |
| 85–89 | < 8 | < 8 |
| 90–94 | < 7 | < 4 |

  Code: `LV.kursiSenior`, `_lvKursiSenior_`. Note: this is the 1999 normative lower band that CDC uses for fall risk, not the 2013 criterion standard (those tables could not be opened); a score at or above it is a floor of normal, not a mark of strength.
- Over 65 is light mode (Rule 1), so the test only records results and never raises the level.

### 3c. Lift check bands (owner proposal — needs approval before code)
Ratio = e1RM ÷ body weight. Machines differ between gyms, so the lift check only counts when the catalog lift is active at that gym, and it is never the only item.

| Lift (catalog) | Score 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Lat Pulldown (Cable) `gym:lat-pulldown` | < 0.5 | 0.5–0.79 | 0.8–0.99 | ≥ 1.0 |
| Bench Press (Dumbbell) `gym:db-bench-press`, per dumbbell | < 0.15 | 0.15–0.29 | 0.3–0.39 | ≥ 0.4 |
| Goblet Squat (Dumbbell) `gym:goblet-squat` | < 0.25 | 0.25–0.39 | 0.4–0.59 | ≥ 0.6 |

Women's lift bands = 0.7 × the above (owner).

## 4. Special groups (flags, not levels; T-2922)
| Flag | When | What changes | Sources |
|---|---|---|---|
| `lansia` | Age > 65 (light mode), or 60–65 when the coach sets it | Machine lifts with "lift as fast as you safely can, lower slowly" [AR]; a balance / function slot in every session (sit to stand, step up, single-leg stand) [AS]; intervals only outside light mode [AP] | [AQ] ⚠, [AR], [AS], [AP], [P] |
| `remaja` | Age < 18 | Light mode, technique first, "diawasi coach" note | [AT], [F] |
| `hamil` | Gizi tag `hamil` | Light mode + pregnancy rules (talk test, no long supine work after trimester 1, no fall or impact risk). Banner "konsultasikan dengan dokter / bidan". | [U] ⚠, [AU] ⚠ |
| `rumahan` | The client picks "di rumah" | Bodyweight / band template variants; bands count as load [AJ] | [AJ] |

## 5. Owner decisions (2026-12-03)
- [x] Training-age borders 3 months / 1 year / 3 years (§1).
- [x] Push-up, chair-stand and plank bands as written (§3a).
- [x] Lift-check table as written, women 0.7 × (§3c).
- [x] Level-down suggestion after 26 weeks without logged training (§2).
- [x] Ages 60+: chair-stand score capped at 1 (Beginner) until the Rikli & Jones table is copied into §3b.
- [x] Pregnancy: the `hamil` template is shown now with the doctor / midwife banner (see Template.md §8).
- [x] Rikli & Jones 60+ chair-stand cut-offs written into §3b from the CDC sheet [BA] and built (2026-12-04, owner: "do what you have to do"). The cap at 1 stays: no sourced upper bands.

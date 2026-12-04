# Phase AI — XNK templates (T-2904)

The built-in program templates for Release 4 / 5 (T-2930, T-2931, T-2940, T-2941). Sources: [Sumber.md](Sumber.md) [X]–[AZ], [program/Rules.md](../program/Rules.md) [A]–[W], muscles and EMG codes M1–M37 in [Otot.md](Otot.md), levels in [Level.md](Level.md). A number marked **owner** is *keputusan owner*: no meta-analysis or position stand gives it.

30 templates: 3 Starter, 9 Beginner, 8 Intermediate, 4 Advanced, 6 for special groups. Titles are English (owner). Coaches see them first; clients see them in Jelajahi only when the coach turns it on. On hub coaches they are called "Template <brand>".

## 1. Rules every template follows
- **Multi-set, 2–3 days per muscle as the base.** Every prescription beats none; several sets win; 2×/week for muscle and 3×/week for strength ranked best [X]. Frequency mainly spreads the weekly volume [AC], [L]; trained people gain a little more from more sessions [AD].
- **Weekly sets per muscle** (fractional: a muscle's own exercise = 1 set, a helper muscle = 0.5 [L]) start at the **bottom of the level range** in block 1 and rise one set per block to the top (Rule 5 and 9). Ranges from Level.md: Starter 6–8, Beginner 8–12, Intermediate 12–20, Advanced 14–20.
- **Reps, rest and RIR are not stored** in a template. `_pgenDose_` gives them from the level and goal (Rules 6, 7, 15), so the numbers live once in `PGEN`. Strength slots (`SQs`, `HPs`, `DL`, `FSQ` in a strength template) use the strength reps.
- **4-week blocks**, progression reps → sets → load with the Form OK gate (Rule 9a). **No fixed deload** [AF].
- **Full range of motion** cue on every lift [AG]; no "lengthened partials" rule [AH].
- **No warm-up or cool-down written** (Rule 17, owner). Strength work itself improves range of motion [AK].
- **At most 6 exercises a session** (`PGEN.maxExercisesPerSession`), cardio not counted. **At most 10 direct sets per muscle in one session** (`PGEN.maxDirectSetsPerMusclePerSession`). Sessions stay under 75 min (Rule 14).
- **Pull sets ≥ 0.85 × push sets** in every template (owner). All 30 pass (lowest: Minimal Dose 0.86).
- **Strength templates** are not offered for bodyweight only: heavy loads drive strength [X], [AD], and bands or bodyweight cannot reach 3–6-rep loads.
- **Light mode** (Rules 1 and 19) always uses the Starter range, whatever the template says. The special-group templates are built for it.

## 2. Slot model
A template = `id`, English title, level, goal (`otot | kekuatan | fatloss | bugar`, `PG_GOALS`), days per week, flags, focus, equipment limits, sources, and **days → slots**.

A **slot** = a code from §4 plus a set count for block 1 (cardio: minutes). The slot code fixes:
- the **coarse pattern** the catalog and `_pgenPick_` already use (`lutut / pinggul / dorong-h / dorong-v / tarik-h / tarik-v / isolasi / kardio / keseimbangan`);
- the **fine pattern** from T-2902 (`squat`, `hinge`, `hip-thrust`, … in `tools/exercise-patterns.json`), which gives the muscles;
- the **role** (`compound / isolasi / core / kardio / keseimbangan`);
- an **ordered list of choices per equipment profile**. A choice may carry a minimum level (`≥menengah`): a Beginner never gets the barbell bench, they get the dumbbell bench.

**Equipment profiles** (owner: all four):
| Profile | What it means | How a slot resolves |
|---|---|---|
| `full` | Full gym | First choice in the `full` list the client's level allows. |
| `katalog` | The coach's gym: active `GymExercises` rows | A catalog row named in the slot (by `gym:` ID or library ID), else a row whose library ID has the slot's fine pattern, else (compound slots only) a row with the same coarse pattern. Level and `Hindari Bila` filters as `_pgenEligible_`. |
| `dumbbell` | Dumbbells, a bench and a band at home | First choice in the `dumbbell` list. |
| `badan` | Bodyweight and bands | First choice in the `badan` list. Bands count as load [AJ]. |

A slot with no choice left is **dropped and listed** on the preview ("Tidak ada alat untuk: …"). A later choice may have a neighbouring fine pattern inside the same coarse group (for example a single-leg deadlift for a leg curl at home); its own muscles are counted, not the slot's.

## 3. How a template is used
- **Coach applies it** (T-2930): pick template + equipment profile → preview with the resolved exercises, dose, weekly sets and sources → write the client program through the normal program writer, `Sumber = tpl:<id>`. A coach program is never overwritten without a confirm.
- **Coach copies it** to their own templates: a normal editable template, no link back.
- **Client copies it** from Jelajahi into Rutinitas saya (only when the coach turned XNK templates on).
- **Auto program picks one** (T-2931, `auto:2`). Selection, in order:
  1. Level = the client's level (light mode → Starter). Flags must match: `lansia`, `remaja`, `hamil` from `_pgenSafety_`, `rumahan` when the client trains at home.
  2. Equipment profile is allowed by the template.
  3. Goal equal; else `otot` for `kekuatan` / `fatloss` (lifting is the same core), else `bugar`.
  4. Days equal; else the nearest template with fewer days.
  5. Focus muscles: a focus template wins when one of its focus muscles is the client's focus.
  6. Ties → the template with fewer exercises per session.
  Then the existing generator runs on it: Rule 5 tops up any muscle still under target (this covers the gaps of a coach's catalog listed under each template), Rule 9a progresses, Rule 14 trims isolation slots first when the client's session length is shorter. The `why` list gets one line: "Template: <title> — <one reason> [source]".
- **Built (T-2931):** the wizard offers 5 and 6 days to Intermediate and Advanced only (`PG_DAYS_HIGH_MIN`). Two details decided while building: the Minimal Dose template is picked only when the client's session is ≤ 30 min, and an at-home client (`rumahan`) gets the `badan` profile. Coach apply writes Sumber `tpl:<id>`, which the auto program never overwrites.

## 4. Slots
Library IDs are from `exercises/exercises.min.json`; `gym:` IDs are catalog rows (`src/LatihanKatalog.gs`); `x:` IDs are XNK items that T-2911 adds (§7).

| Slot | Coarse | Fine pattern | Role | full | dumbbell | badan |
|---|---|---|---|---|---|---|
| **SQ** | lutut | squat | compound | Squat (Barbell) `0043` ≥menengah; `gym:squat-machine` Squat (Machine); Hack Squat (Machine) `0743`; Leg Press (45°) `0739`; Goblet Squat (Dumbbell) `1760` | Goblet Squat (Dumbbell) `1760`; Squat (Dumbbell) `0413` | Squat (Band) `1004`; `x:bodyweight-squat` Bodyweight Squat |
| **SQs** | lutut | squat | compound | Squat (Barbell) `0043` ≥pemula; Hack Squat (Machine) `0743`; Leg Press (45°) `0739` | Goblet Squat (Dumbbell) `1760` | Squat (Band) `1004`; `x:bodyweight-squat` Bodyweight Squat |
| **FSQ** | lutut | squat | compound | Front Squat (Barbell) `0042` ≥lanjutan; Hack Squat (Machine) `0743`; Leg Press (45°) `0739` | Goblet Squat (Dumbbell) `1760` | Squat (Band) `1004`; `x:bodyweight-squat` Bodyweight Squat |
| **LP** | lutut | leg-press | compound | Leg Press (45°) `0739`; Hack Squat (Machine) `0743`; Goblet Squat (Dumbbell) `1760` | Goblet Squat (Dumbbell) `1760`; Reverse Lunge (Dumbbell) `0381` | `x:bodyweight-squat` Bodyweight Squat; Split Squat `2368` |
| **SL** | lutut | lunge | compound | `x:bulgarian-split-squat` Bulgarian Split Squat (Dumbbell) ≥menengah; Reverse Lunge (Dumbbell) `0381`; Step Up (Dumbbell) `0431` | `x:bulgarian-split-squat` Bulgarian Split Squat (Dumbbell) ≥menengah; Reverse Lunge (Dumbbell) `0381`; Step Up (Dumbbell) `0431` | Split Squat `2368`; Walking Lunge `1460` ≥pemula; `x:step-up-bodyweight` Step Up |
| **KE** | isolasi | knee-ext | isolasi | Leg Extension (Machine) `0585` | Leg Extension (Band) `3007`; Reverse Lunge (Dumbbell) `0381` | Leg Extension (Band) `3007` |
| **HI** | pinggul | hinge | compound | Romanian Deadlift (Barbell) `0085` ≥menengah; Romanian Deadlift (Dumbbell) `1459` | Romanian Deadlift (Dumbbell) `1459` | `x:single-leg-rdl` Single Leg Romanian Deadlift (Bodyweight); `x:glute-bridge` Glute Bridge |
| **DL** | pinggul | deadlift | compound | Deadlift (Barbell) `0032` ≥menengah; Deadlift (Trap Bar) `0811` ≥menengah; Romanian Deadlift (Dumbbell) `1459` | Deadlift (Dumbbell) `0300`; Romanian Deadlift (Dumbbell) `1459` | `x:glute-bridge` Glute Bridge |
| **HT** | pinggul | hip-thrust | compound | `x:hip-thrust-barbell` Hip Thrust (Barbell) ≥pemula; `gym:hip-thrust-machine` Hip Thrust (Machine); Glute Bridge (Barbell) `1409` | `x:hip-thrust-dumbbell` Hip Thrust (Dumbbell) | Hip Thrust - On Knees (Band) `3236`; `x:glute-bridge` Glute Bridge |
| **LC** | isolasi | leg-curl | isolasi | Lying Leg Curl (Machine) `0586`; Seated Leg Curl (Machine) `0599` | Single Leg Deadlift (Dumbbell) `1757` | Self Assisted Inverse Leg Curl `0697` ≥menengah; `x:single-leg-rdl` Single Leg Romanian Deadlift (Bodyweight) |
| **ABD** | isolasi | hip-abd | isolasi | Hip Abduction (Machine) `0597` | Seated Hip Abduction (Band) `3006`; `x:side-lying-hip-abduction` Side Lying Hip Abduction | Seated Hip Abduction (Band) `3006`; `x:side-lying-hip-abduction` Side Lying Hip Abduction |
| **CF** | isolasi | calf | isolasi | Standing Calf Raise (Machine) `0605`; Seated Calf Raise (Machine) `0594` | Standing Calf Raise (Dumbbell) `0417` | Calf Raise `1373` |
| **HP** | dorong-h | h-press | compound | Bench Press (Barbell) `0025` ≥menengah; Bench Press (Dumbbell) `0289`; `gym:chest-press-machine` Chest Press (Machine) | Bench Press (Dumbbell) `0289` | Push Up `0662` ≥pemula; Incline Push Up `0493` |
| **HPs** | dorong-h | h-press | compound | Bench Press (Barbell) `0025` ≥pemula; Bench Press (Dumbbell) `0289` | Bench Press (Dumbbell) `0289` | Push Up `0662` ≥pemula; Incline Push Up `0493` |
| **HPb** | dorong-h | h-press | compound | `gym:chest-press-machine` Chest Press (Machine); Bench Press (Dumbbell) `0289`; Incline Push Up `0493` | Bench Press (Dumbbell) `0289` | Incline Push Up `0493`; `x:wall-push-up` Wall Push Up |
| **IP** | dorong-h | incline-press | compound | Incline Bench Press (Dumbbell) `0314`; Incline Bench Press (Barbell) `0047` ≥menengah | Incline Bench Press (Dumbbell) `0314` | Decline Push Up `0279` ≥menengah; Push Up `0662` |
| **VP** | dorong-v | v-press | compound | Overhead Press (Barbell) `1457` ≥menengah; Shoulder Press (Dumbbell) `0405`; `gym:shoulder-press-machine` Shoulder Press (Machine) | Shoulder Press (Dumbbell) `0405` | Shoulder Press (Band) `0997`; `x:pike-push-up` Pike Push Up ≥menengah |
| **VPb** | dorong-v | v-press | compound | `gym:shoulder-press-machine` Shoulder Press (Machine); Shoulder Press (Dumbbell) `0405` | Shoulder Press (Dumbbell) `0405` | Shoulder Press (Band) `0997` |
| **DIP** | dorong-h | dip | compound | Triceps Dip `0814` ≥menengah; Chest Dip - Kneeling (Machine) `0009` | Bench Dip - Knees Bent `0129` | Bench Dip - Knees Bent `0129` |
| **FLY** | isolasi | fly | isolasi | Chest Fly (Machine) `0596`; Standing Up Straight Crossovers (Cable) `1269` | Chest Fly (Dumbbell) `0308` | Decline Push Up `0279` ≥menengah; Push Up `0662` |
| **LAT** | isolasi | lateral-raise | isolasi | Lateral Raise (Cable) `0178`; Lateral Raise (Dumbbell) `0334` | Lateral Raise (Dumbbell) `0334` | `x:band-lateral-raise` Lateral Raise (Band) |
| **TRI** | isolasi | triceps-ext | isolasi | Triceps Pushdown (Cable) `0201`; Overhead Triceps Extension - Rope (Cable) `0194` | Skullcrusher (Dumbbell) `0351`; Triceps Kickback (Dumbbell) `0333` | Side Triceps Extension (Band) `0998`; Diamond Push Up `0283` ≥menengah |
| **VL** | tarik-v | v-pull | compound | Lat Pulldown (Cable) `2330`; Pull Up (Machine) `0017` | Underhand Pulldown (Band) `1013`; One Arm Row (Dumbbell) `0292` | Underhand Pulldown (Band) `1013`; Assisted Pull Up (Band) `0970` |
| **PU** | tarik-v | v-pull | compound | Pull Up `0652` ≥menengah; Pull Up (Machine) `0017`; Lat Pulldown (Cable) `2330` | Pull Up `0652` ≥menengah; Underhand Pulldown (Band) `1013`; One Arm Row (Dumbbell) `0292` | Pull Up `0652` ≥menengah; Assisted Pull Up (Band) `0970`; Underhand Pulldown (Band) `1013` |
| **HR** | tarik-h | h-pull | compound | Seated Cable Row `0861`; Seated Row (Machine) `1350`; Chest Supported Incline Row (Dumbbell) `0327` | Chest Supported Incline Row (Dumbbell) `0327`; One Arm Row (Dumbbell) `0292` | Seated Straight Back Row (Band) `3144`; Inverted Row `0499` ≥pemula |
| **BR** | tarik-h | bent-row | compound | Bent Over Row (Barbell) `0027` ≥menengah; Bent Over Row (Dumbbell) `0293` | Bent Over Row (Dumbbell) `0293` | Inverted Row `0499` ≥pemula; Seated Straight Back Row (Band) `3144` |
| **RD** | isolasi | rear-delt | isolasi | `x:face-pull` Face Pull (Cable); Rear Delt Fly (Machine) `0602`; Reverse Fly (Dumbbell) `0383` | Reverse Fly (Dumbbell) `0383` | Reverse Fly (Band) `0993`; `x:band-pull-apart` Band Pull Apart |
| **CU** | isolasi | curl | isolasi | Bicep Curl (Cable) `0868`; Bicep Curl (Dumbbell) `0294` | Bicep Curl (Dumbbell) `0294` | Alternating Bicep Curl (Band) `0968` |
| **HC** | isolasi | hammer-curl | isolasi | Hammer Curl (Dumbbell) `0313`; Hammer Curl - Rope (Cable) `0165` | Hammer Curl (Dumbbell) `0313` | Alternating Bicep Curl (Band) `0968` |
| **HPp** | dorong-h | h-press | compound | Chest Press (Machine) `0577`; Incline Push Up `0493` | Incline Push Up `0493` | Incline Push Up `0493`; `x:wall-push-up` Wall Push Up |
| **LCp** | isolasi | leg-curl | isolasi | Seated Leg Curl (Machine) `0599` | — | — |
| **CO** | isolasi | anti-ext | core | Dead Bug `0276`; `x:plank` Plank | Dead Bug `0276`; `x:plank` Plank | Dead Bug `0276`; `x:plank` Plank |
| **COr** | isolasi | rotation | core | `x:pallof-press-cable` Pallof Press (Cable); Horizontal Pallof Press (Band) `0979`; `x:side-plank` Side Plank | `x:side-plank` Side Plank | Horizontal Pallof Press (Band) `0979`; `x:side-plank` Side Plank |
| **COc** | isolasi | crunch | core | Cable Crunch `0175`; Hanging Leg Raise `0472` ≥menengah | Crunch `0274` | Crunch `0274` |
| **CAR** | isolasi | carry | core | Farmer's Walk (Dumbbell) `2133` | Farmer's Walk (Dumbbell) `2133` | — |
| **BAL** | keseimbangan | skill | keseimbangan | `x:sit-to-stand` Sit to Stand; `x:step-up-bodyweight` Step Up; `x:single-leg-stand` Single Leg Stand | `x:sit-to-stand` Sit to Stand; `x:step-up-bodyweight` Step Up | `x:sit-to-stand` Sit to Stand; `x:step-up-bodyweight` Step Up; `x:single-leg-stand` Single Leg Stand |
| **BALs** | keseimbangan | skill | keseimbangan | `x:single-leg-stand` Single Leg Stand | `x:single-leg-stand` Single Leg Stand | `x:single-leg-stand` Single Leg Stand |
| **Z2** | kardio | cardio | kardio (steady) | `gym:stationary-bike` Stationary Bike; `gym:treadmill` Treadmill; Walk Elliptical Cross Trainer `2141`; `x:rower` Rowing Machine | `x:brisk-walk` Brisk Walk | `x:brisk-walk` Brisk Walk |
| **INT** | kardio | cardio | kardio (interval) | `gym:stationary-bike` Stationary Bike; `x:rower` Rowing Machine; `gym:treadmill` Treadmill | Jump Rope `2612`; `x:brisk-walk` Brisk Walk | Jump Rope `2612`; `x:brisk-walk` Brisk Walk |


**Cardio blocks**
- `Z2` **steady** (Zone 2, "you can still talk"): minutes after lifting, toward 150–300 min of moderate activity a week [E]. For muscle and strength goals the bike comes first, because running showed a small hypertrophy interference and cycling did not [AO]. The template gives block-1 minutes; Rule 18 adds 5 min per block up to 30.
- `INT` **intervals**: only from Beginner up and **never in light mode**. Block = 15 min: 3 min easy, then 6 × (1 min hard, 1 min easy) (**owner**, inside [AM]). HIIT and steady cardio give similar fat loss, and HIIT takes less time [AL], [AM]. This low-volume format improves fitness but does not by itself change fat mass [AN], so the screen says "for fitness"; fat loss comes from the whole week plus food.
- Older adults: intervals are allowed outside light mode [AP]; their templates use steady walking and the bike because they always start in light mode.

**Core and balance**: `CO` anti-extension (dead bug, plank) and `COr` anti-rotation (Pallof press, side plank) [M31], [M32]; `COc` crunch and `CAR` carry are available for coach edits. `BAL` = sit to stand / step up (counts as quad work) and `BALs` = single-leg stand (no volume), for older adults in every session [AS].

## 5. Templates
Each template: slot list with block-1 sets, the exercises a full gym gets at that level, weekly sets for the seven big muscles as fractional / direct (full gym, or the template's first profile), cardio minutes, and about how long a session takes (Rule 14 estimate: 3 s per rep plus rest). "Owner's gym" lists what the current catalog cannot fill.

### 5a. Starter (pemula-banget)

#### 1. Full Body 2-Day — Starter `fb2-starter`
Starter (pemula-banget) · muscle · 2 days · sources [A][B][D][AB]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Full Body A | LP 3 · HT 2 · LC 2 · HPb 3 · VL 4 · CO 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Dead Bug |
| Full Body B | SQ 3 · HT 2 · LC 2 · HPb 3 · HR 4 · VPb 2 | Squat (Machine) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Shoulder Press (Dumbbell) |

Weekly sets (full, fractional / direct): quads 6/6, glutes 7/4, hamstrings 6/4, pectorals 6/6, lats 6/4, upper back 6/4, delts 9/2; about 39 min a session.
Owner's gym (katalog): no match for LC, CO, VPb.

#### 2. Full Body 3-Day — Starter `fb3-starter`
Starter (pemula-banget) · muscle · 3 days · sources [A][B][D][AC]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Full Body A | LP 2 · HT 2 · LC 2 · HPb 2 · VL 2 · CO 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Dead Bug |
| Full Body B | SQ 2 · HT 2 · HPb 2 · HR 3 · VPb 2 · COr 2 | Squat (Machine) · Hip Thrust (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Shoulder Press (Dumbbell) · Pallof Press (Cable) |
| Full Body C | LP 2 · HT 2 · LC 2 · HPb 2 · VL 2 · HR 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row |

Weekly sets (full, fractional / direct): quads 6/6, glutes 9/6, hamstrings 7/4, pectorals 6/6, lats 6.5/4, upper back 7/5, delts 9.5/2; about 29–32 min a session.
Owner's gym (katalog): no match for LC, CO, VPb, COr.

#### 3. General Fitness 3-Day — Starter `fit3-starter`
Starter (pemula-banget) · fitness · 3 days · sources [A][E][I][AO]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | LP 2 · HT 2 · LC 2 · HPb 2 · VL 2 · Z2 10 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Stationary Bike |
| Day B | SQ 2 · HT 2 · HPb 2 · HR 3 · VPb 2 · Z2 10 | Squat (Machine) · Hip Thrust (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Shoulder Press (Dumbbell) · Stationary Bike |
| Day C | LP 2 · HT 2 · LC 2 · HPb 2 · VL 2 · HR 2 · Z2 10 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row · Stationary Bike |

Weekly sets (full, fractional / direct): quads 6/6, glutes 9/6, hamstrings 7/4, pectorals 6/6, lats 6.5/4, upper back 7/5, delts 9.5/2; cardio 30 min; about 34–39 min a session.
Owner's gym (katalog): no match for LC, VPb.

### 5b. Beginner (pemula)

#### 4. Full Body 3-Day — Beginner `fb3-beginner`
Beginner (pemula) · muscle · 3 days · sources [A][L][AC][X]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Full Body A | SQ 3 · HI 4 · HP 3 · VL 3 · LAT 2 · CO 2 | Squat (Machine) · Romanian Deadlift (Dumbbell) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Lateral Raise (Cable) · Dead Bug |
| Full Body B | LP 3 · HT 3 · VP 3 · HR 3 · IP 3 · CU 2 | Leg Press (45°) · Hip Thrust (Barbell) · Shoulder Press (Dumbbell) · Seated Cable Row · Incline Bench Press (Dumbbell) · Bicep Curl (Cable) |
| Full Body C | SL 3 · LC 3 · HP 3 · VL 3 · HR 2 · TRI 2 | Reverse Lunge (Dumbbell) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row · Triceps Pushdown (Cable) |

Weekly sets (full, fractional / direct): quads 9/9, glutes 11/6, hamstrings 8.5/7, pectorals 9/9, lats 8.5/6, upper back 8/5, delts 15/5; about 38–41 min a session.

#### 5. Full Body 2-Day — Beginner `fb2-beginner`
Beginner (pemula) · muscle · 2 days · sources [A][L][AC]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Full Body A | SQ 4 · HI 4 · HP 4 · VL 4 · HR 3 · VP 3 | Squat (Machine) · Romanian Deadlift (Dumbbell) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row · Shoulder Press (Dumbbell) |
| Full Body B | LP 4 · HT 4 · LC 3 · IP 4 · VL 4 · HR 3 | Leg Press (45°) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Incline Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row |

Weekly sets (full, fractional / direct): quads 8/8, glutes 10/4, hamstrings 9/7, pectorals 8/8, lats 11/8, upper back 10/6, delts 14/3; about 53–54 min a session.

#### 6. Upper/Lower 4-Day — Beginner `ul4-beginner`
Beginner (pemula) · muscle · 4 days · sources [A][L][AC]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 3 · VL 3 · VP 2 · HR 3 · TRI 2 | Bench Press (Dumbbell) · Lat Pulldown (Cable) · Shoulder Press (Dumbbell) · Seated Cable Row · Triceps Pushdown (Cable) |
| Lower A | SQ 3 · HI 3 · LC 2 · CF 2 · CO 2 | Squat (Machine) · Romanian Deadlift (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Dead Bug |
| Upper B | IP 3 · HR 3 · HP 2 · VL 3 · LAT 2 · CU 2 | Incline Bench Press (Dumbbell) · Seated Cable Row · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Lateral Raise (Cable) · Bicep Curl (Cable) |
| Lower B | LP 3 · HT 3 · SL 2 · LC 2 · COr 2 | Leg Press (45°) · Hip Thrust (Barbell) · Reverse Lunge (Dumbbell) · Lying Leg Curl (Machine) · Pallof Press (Cable) |

Weekly sets (full, fractional / direct): quads 8/8, glutes 9.5/5, hamstrings 8.5/7, pectorals 8/8, lats 9/6, upper back 9/6, delts 14/4; about 27–35 min a session.
Owner's gym (katalog): no match for COr.

#### 7. Push Pull Legs 3-Day `ppl3-beginner`
Beginner (pemula) · muscle · 3 days · sources [A][L][AC]

Each muscle once a week, so sets per session are high (max 10 per muscle). For 12+ sets a week pick Upper/Lower or PPL 6-Day.

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Push | HP 4 · IP 4 · VP 3 · LAT 2 · TRI 3 | Bench Press (Dumbbell) · Incline Bench Press (Dumbbell) · Shoulder Press (Dumbbell) · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Pull | VL 3 · PU 3 · HR 4 · RD 2 · CU 2 | Lat Pulldown (Cable) · Pull Up (Machine) · Seated Cable Row · Face Pull (Cable) · Bicep Curl (Cable) |
| Legs | SQ 4 · HI 4 · LP 4 · HT 3 · LC 3 · CF 2 | Squat (Machine) · Romanian Deadlift (Dumbbell) · Leg Press (45°) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) |

Weekly sets (full, fractional / direct): quads 8/8, glutes 9/3, hamstrings 8.5/7, pectorals 8/8, lats 8/6, upper back 8/4, delts 16/7; about 33–47 min a session.
Owner's gym (katalog): no match for RD; short upper back 7<8 → topped up by Rule 5.
Gym only (`full`, `katalog`; T-2930): with dumbbells or bodyweight one push or pull exercise would fill two slots and the week falls under 8 sets.

#### 8. Minimal Dose 2-Day `min2`
Beginner (pemula) · muscle · 2 days · flags: minimal · sources [AB][A][L]

For busy weeks, about 35 min. Few hard sets keep strength and muscle [AB]; checked against its own floor of 4 sets.

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 3 · HP 3 · VL 3 · HT 2 | Squat (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Hip Thrust (Barbell) |
| Day B | HI 3 · VP 2 · HR 3 · LP 2 · IP 2 | Romanian Deadlift (Dumbbell) · Shoulder Press (Dumbbell) · Seated Cable Row · Leg Press (45°) · Incline Bench Press (Dumbbell) |

Weekly sets (full, fractional / direct): quads 5/5, glutes 6/2, hamstrings 4/3, pectorals 5/5, lats 4.5/3, upper back 4.5/3, delts 7.5/2; about 27–29 min a session.

#### 9. Strength 3-Day — Beginner `str3-beginner`
Beginner (pemula) · strength · 3 days · equipment: full, katalog, dumbbell only · sources [X][AD][H][J]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQs 3 · HPs 3 · HR 3 · HI 3 · CO 2 | Squat (Barbell) · Bench Press (Barbell) · Seated Cable Row · Romanian Deadlift (Dumbbell) · Dead Bug |
| Day B | DL 3 · VP 3 · VL 3 · SL 2 · IP 2 | Romanian Deadlift (Dumbbell) · Shoulder Press (Dumbbell) · Lat Pulldown (Cable) · Reverse Lunge (Dumbbell) · Incline Bench Press (Dumbbell) |
| Day C | SQs 3 · HPs 3 · VL 3 · HT 2 · HR 2 · LC 3 | Squat (Barbell) · Bench Press (Barbell) · Lat Pulldown (Cable) · Hip Thrust (Barbell) · Seated Cable Row · Lying Leg Curl (Machine) |

Weekly sets (full, fractional / direct): quads 8/8, glutes 10/4, hamstrings 10/9, pectorals 8/8, lats 8.5/6, upper back 8/5, delts 12.5/3; about 32–43 min a session.

#### 10. Fat Loss 3-Day — Beginner `fl3-beginner`
Beginner (pemula) · fat loss · 3 days · sources [I][AL][AM][E][A]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 3 · HP 3 · VL 3 · HT 2 · LC 2 · Z2 20 | Squat (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Stationary Bike |
| Day B | HI 3 · VP 3 · HR 3 · SL 2 · IP 2 · INT 15 | Romanian Deadlift (Dumbbell) · Shoulder Press (Dumbbell) · Seated Cable Row · Reverse Lunge (Dumbbell) · Incline Bench Press (Dumbbell) · Stationary Bike |
| Day C | LP 3 · HP 3 · HR 3 · VL 2 · LC 2 · Z2 20 | Leg Press (45°) · Bench Press (Dumbbell) · Seated Cable Row · Lat Pulldown (Cable) · Lying Leg Curl (Machine) · Stationary Bike |

Weekly sets (full, fractional / direct): quads 8/8, glutes 8.5/4, hamstrings 8/7, pectorals 8/8, lats 8/5, upper back 8.5/6, delts 12.5/3; cardio 55 min; about 47–51 min a session.
Owner's gym (katalog): short glutes 7.5<8 → topped up by Rule 5.

#### 11. Fitness + Intervals 3-Day `fit3-intervals`
Beginner (pemula) · fitness · 3 days · sources [AM][AN][AO][E][A]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 3 · HP 3 · VL 3 · HT 2 · LC 2 · INT 15 | Squat (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Stationary Bike |
| Day B | HI 3 · VP 3 · HR 3 · SL 2 · IP 2 · Z2 25 | Romanian Deadlift (Dumbbell) · Shoulder Press (Dumbbell) · Seated Cable Row · Reverse Lunge (Dumbbell) · Incline Bench Press (Dumbbell) · Stationary Bike |
| Day C | LP 3 · HP 3 · HR 3 · VL 2 · LC 2 · INT 15 | Leg Press (45°) · Bench Press (Dumbbell) · Seated Cable Row · Lat Pulldown (Cable) · Lying Leg Curl (Machine) · Stationary Bike |

Weekly sets (full, fractional / direct): quads 8/8, glutes 8.5/4, hamstrings 8/7, pectorals 8/8, lats 8/5, upper back 8.5/6, delts 12.5/3; cardio 55 min; about 46–57 min a session.
Owner's gym (katalog): short glutes 7.5<8 → topped up by Rule 5.

#### 12. Glutes & Legs Focus 3-Day `glute3-beginner`
Beginner (pemula) · muscle · 3 days · focus: glutes, quads, hamstrings · sources [A][L][M4][M8][M11]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Lower A | HT 4 · SQ 4 · LC 3 · KE 2 · ABD 2 · VL 3 | Hip Thrust (Barbell) · Squat (Machine) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Hip Abduction (Machine) · Lat Pulldown (Cable) |
| Upper | HP 4 · IP 4 · VL 3 · HR 4 · VP 3 · LAT 2 | Bench Press (Dumbbell) · Incline Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row · Shoulder Press (Dumbbell) · Lateral Raise (Cable) |
| Lower B | HI 4 · SL 3 · HT 3 · LP 3 · LC 2 · HR 3 | Romanian Deadlift (Dumbbell) · Reverse Lunge (Dumbbell) · Hip Thrust (Barbell) · Leg Press (45°) · Lying Leg Curl (Machine) · Seated Cable Row |

Weekly sets (full, fractional / direct): quads 12/12, glutes 16.5/10, hamstrings 12.5/9, pectorals 8/8, lats 9.5/6, upper back 10/7, delts 15.5/5; about 42–48 min a session.

### 5c. Intermediate (menengah)

#### 13. Full Body 3-Day — Intermediate `fb3-int`
Intermediate (menengah) · muscle · 3 days · sources [R][L][AC][AD]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Full Body A | SQ 4 · HI 4 · HP 4 · VL 5 · HR 3 · LAT 3 | Squat (Barbell) · Romanian Deadlift (Barbell) · Bench Press (Barbell) · Lat Pulldown (Cable) · Seated Cable Row · Lateral Raise (Cable) |
| Full Body B | HT 4 · SL 3 · LC 3 · IP 4 · HR 4 · VP 3 | Hip Thrust (Barbell) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Incline Bench Press (Dumbbell) · Seated Cable Row · Overhead Press (Barbell) |
| Full Body C | LP 5 · LC 4 · HP 4 · PU 4 · RD 3 · CU 3 | Leg Press (45°) · Lying Leg Curl (Machine) · Bench Press (Barbell) · Pull Up · Face Pull (Cable) · Bicep Curl (Cable) |

Weekly sets (full, fractional / direct): quads 12/12, glutes 13.5/7, hamstrings 13/11, pectorals 12/12, lats 12.5/9, upper back 13/7, delts 23/9; about 50–55 min a session.
Owner's gym (katalog): no match for RD; short upper back 11.5<12 → topped up by Rule 5.

#### 14. Upper/Lower 4-Day — Intermediate `ul4-int`
Intermediate (menengah) · muscle · 4 days · sources [R][L][AC]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 4 · VL 5 · VP 3 · HR 3 · LAT 3 · TRI 3 | Bench Press (Barbell) · Lat Pulldown (Cable) · Overhead Press (Barbell) · Seated Cable Row · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Lower A | SQ 4 · HI 4 · LC 3 · KE 3 · CF 3 · CO 2 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Standing Calf Raise (Machine) · Dead Bug |
| Upper B | IP 4 · HR 4 · PU 4 · FLY 4 · RD 3 · CU 3 | Incline Bench Press (Dumbbell) · Seated Cable Row · Pull Up · Chest Fly (Machine) · Face Pull (Cable) · Bicep Curl (Cable) |
| Lower B | HT 4 · LP 4 · SL 3 · LC 3 · CF 3 · COr 2 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Pallof Press (Cable) |

Weekly sets (full, fractional / direct): quads 14/14, glutes 13/7, hamstrings 12/10, pectorals 12/12, lats 12.5/9, upper back 13/7, delts 23/9; about 43–51 min a session.
Owner's gym (katalog): no match for RD, COr; short glutes 11.5<12, upper back 11.5<12 → topped up by Rule 5.

#### 15. Push Pull Legs 6-Day — Intermediate `ppl6-int`
Intermediate (menengah) · muscle · 6 days · sources [R][L][AC][AD]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Push A | HP 3 · VP 3 · IP 3 · LAT 3 · TRI 3 | Bench Press (Barbell) · Overhead Press (Barbell) · Incline Bench Press (Dumbbell) · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Pull A | VL 4 · HR 4 · RD 3 · CU 3 | Lat Pulldown (Cable) · Seated Cable Row · Face Pull (Cable) · Bicep Curl (Cable) |
| Legs A | SQ 4 · HI 4 · LC 3 · KE 2 · CF 3 · CO 2 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Standing Calf Raise (Machine) · Dead Bug |
| Push B | IP 3 · DIP 3 · VP 2 · FLY 2 · LAT 2 | Incline Bench Press (Dumbbell) · Triceps Dip · Overhead Press (Barbell) · Chest Fly (Machine) · Lateral Raise (Cable) |
| Pull B | PU 4 · BR 4 · RD 2 · HC 3 | Pull Up · Bent Over Row (Barbell) · Face Pull (Cable) · Hammer Curl (Dumbbell) |
| Legs B | LP 4 · HT 4 · SL 3 · LC 3 · CF 2 · COr 2 | Leg Press (45°) · Hip Thrust (Barbell) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Pallof Press (Cable) |

Weekly sets (full, fractional / direct): quads 13/13, glutes 13/7, hamstrings 12/10, pectorals 14/14, lats 12/8, upper back 14.5/8, delts 30/15; about 28–42 min a session.
Owner's gym (katalog): no match for RD, HC, COr; short glutes 11.5<12 → topped up by Rule 5.

#### 16. Upper/Lower/Full 5-Day `ulf5-int`
Intermediate (menengah) · muscle · 5 days · sources [R][L][AC][AD]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 3 · VL 3 · VP 3 · HR 3 · TRI 2 | Bench Press (Barbell) · Lat Pulldown (Cable) · Overhead Press (Barbell) · Seated Cable Row · Triceps Pushdown (Cable) |
| Lower A | SQ 3 · HI 4 · LC 3 · CF 3 · CO 2 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Dead Bug |
| Upper B | IP 3 · HR 3 · PU 3 · FLY 3 · LAT 3 · CU 2 | Incline Bench Press (Dumbbell) · Seated Cable Row · Pull Up · Chest Fly (Machine) · Lateral Raise (Cable) · Bicep Curl (Cable) |
| Lower B | HT 3 · LP 3 · SL 3 · LC 3 · CF 2 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) |
| Full Body | SQ 3 · HP 3 · VL 3 · HT 2 · HR 2 · RD 2 | Squat (Barbell) · Bench Press (Barbell) · Lat Pulldown (Cable) · Hip Thrust (Barbell) · Seated Cable Row · Face Pull (Cable) |

Weekly sets (full, fractional / direct): quads 12/12, glutes 14.5/8, hamstrings 12.5/10, pectorals 12/12, lats 13/9, upper back 13.5/8, delts 22.5/8; about 33–39 min a session.
Owner's gym (katalog): no match for RD.

#### 17. Strength Upper/Lower 4-Day `str-ul4-int`
Intermediate (menengah) · strength · 4 days · equipment: full, katalog, dumbbell only · sources [X][AD][R][K]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper Heavy | HPs 5 · BR 4 · VP 3 · VL 4 · TRI 2 | Bench Press (Barbell) · Bent Over Row (Barbell) · Overhead Press (Barbell) · Lat Pulldown (Cable) · Triceps Pushdown (Cable) |
| Lower Heavy | SQs 4 · DL 3 · SL 3 · LC 3 · CO 2 | Squat (Barbell) · Deadlift (Barbell) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Dead Bug |
| Upper Volume | IP 4 · DIP 3 · HR 4 · PU 4 · VP 3 · RD 2 | Incline Bench Press (Dumbbell) · Triceps Dip · Seated Cable Row · Pull Up · Overhead Press (Barbell) · Face Pull (Cable) |
| Lower Volume | FSQ 4 · HI 3 · HT 3 · LC 2 · CF 3 | Hack Squat (Machine) · Romanian Deadlift (Barbell) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) |

Weekly sets (full, fractional / direct): quads 12.5/11, glutes 14.5/9, hamstrings 12.5/11, pectorals 12/12, lats 12/8, upper back 13/8, delts 22/8; about 35–48 min a session.
Owner's gym (katalog): no match for RD; short quads 11<12, glutes 11.5<12 → topped up by Rule 5.

#### 18. Fat Loss Upper/Lower 4-Day `fl-ul4-int`
Intermediate (menengah) · fat loss · 4 days · sources [I][AL][AM][E][R]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 4 · VL 5 · VP 3 · HR 3 · LAT 3 · Z2 25 | Bench Press (Barbell) · Lat Pulldown (Cable) · Overhead Press (Barbell) · Seated Cable Row · Lateral Raise (Cable) · Stationary Bike |
| Lower A | SQ 4 · HI 4 · LC 3 · KE 3 · CO 2 · INT 15 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Dead Bug · Stationary Bike |
| Upper B | IP 4 · HR 4 · PU 4 · FLY 4 · RD 3 · Z2 25 | Incline Bench Press (Dumbbell) · Seated Cable Row · Pull Up · Chest Fly (Machine) · Face Pull (Cable) · Stationary Bike |
| Lower B | HT 4 · LP 4 · SL 3 · LC 3 · INT 15 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Stationary Bike |

Weekly sets (full, fractional / direct): quads 14/14, glutes 13/7, hamstrings 12/10, pectorals 12/12, lats 12.5/9, upper back 13/7, delts 23/9; cardio 80 min; about 48–69 min a session.
Owner's gym (katalog): no match for RD; short glutes 11.5<12, upper back 11.5<12 → topped up by Rule 5.

#### 19. Lower Body Focus 4-Day `lower4-int`
Intermediate (menengah) · muscle · 4 days · focus: glutes, quads, hamstrings · sources [R][L][M4][M8][M11]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Lower A | SQ 4 · HT 4 · LC 3 · ABD 3 · CF 3 | Squat (Barbell) · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Hip Abduction (Machine) · Standing Calf Raise (Machine) |
| Upper A | HP 4 · IP 2 · VL 5 · HR 3 · VP 3 · LAT 2 | Bench Press (Barbell) · Incline Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row · Overhead Press (Barbell) · Lateral Raise (Cable) |
| Lower B | HI 4 · SL 3 · LP 3 · KE 3 · LC 3 · ABD 2 | Romanian Deadlift (Barbell) · Bulgarian Split Squat (Dumbbell) · Leg Press (45°) · Leg Extension (Machine) · Lying Leg Curl (Machine) · Hip Abduction (Machine) |
| Upper B | IP 4 · FLY 2 · HR 4 · PU 4 · RD 2 · CU 2 | Incline Bench Press (Dumbbell) · Chest Fly (Machine) · Seated Cable Row · Pull Up · Face Pull (Cable) · Bicep Curl (Cable) |

Weekly sets (full, fractional / direct): quads 13/13, glutes 15/7, hamstrings 12/10, pectorals 12/12, lats 12.5/9, upper back 12.5/7, delts 21/7; about 39–46 min a session.
Owner's gym (katalog): no match for RD; short upper back 11.5<12 → topped up by Rule 5.

#### 20. Upper Body Focus 4-Day `upper4-int`
Intermediate (menengah) · muscle · 4 days · focus: pectorals, delts, lats, upper back · sources [R][L][AC]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 5 · VL 5 · VP 3 · HR 3 · LAT 3 · TRI 3 | Bench Press (Barbell) · Lat Pulldown (Cable) · Overhead Press (Barbell) · Seated Cable Row · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Lower A | SQ 4 · HI 4 · LC 3 · CO 2 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Dead Bug |
| Upper B | IP 5 · HR 4 · PU 5 · FLY 4 · RD 3 · CU 3 | Incline Bench Press (Dumbbell) · Seated Cable Row · Pull Up · Chest Fly (Machine) · Face Pull (Cable) · Bicep Curl (Cable) |
| Lower B | HT 4 · LP 5 · SL 3 · LC 3 · CF 3 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) |

Weekly sets (full, fractional / direct): quads 12/12, glutes 13.5/7, hamstrings 12/10, pectorals 14/14, lats 13.5/10, upper back 13.5/7, delts 24.5/9; about 30–56 min a session.
Owner's gym (katalog): no match for RD.

### 5d. Advanced (lanjutan)

#### 21. Upper/Lower 4-Day — Advanced `ul4-adv`
Advanced (lanjutan) · muscle · 4 days · sources [R][L][AC][Y][Z]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Upper A | HP 5 · VL 5 · VP 3 · HR 4 · LAT 4 · TRI 3 | Bench Press (Barbell) · Lat Pulldown (Cable) · Overhead Press (Barbell) · Seated Cable Row · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Lower A | SQ 5 · HI 5 · LC 4 · KE 3 · CF 4 · CO 2 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Standing Calf Raise (Machine) · Dead Bug |
| Upper B | IP 5 · BR 4 · PU 5 · FLY 4 · RD 3 · CU 4 | Incline Bench Press (Dumbbell) · Bent Over Row (Barbell) · Pull Up · Chest Fly (Machine) · Face Pull (Cable) · Bicep Curl (Cable) |
| Lower B | HT 5 · LP 5 · SL 4 · LC 4 · CF 3 · COr 2 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Pallof Press (Cable) |

Weekly sets (full, fractional / direct): quads 17/17, glutes 16.5/9, hamstrings 15.5/13, pectorals 14/14, lats 14/10, upper back 14.5/8, delts 26/10; about 52–57 min a session.
Owner's gym (katalog): no match for RD, COr; short upper back 13<14 → topped up by Rule 5.

#### 22. Push Pull Legs 6-Day — Advanced `ppl6-adv`
Advanced (lanjutan) · muscle · 6 days · sources [R][L][AC][AD][Y]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Push A | HP 4 · VP 3 · IP 3 · LAT 3 · TRI 3 | Bench Press (Barbell) · Overhead Press (Barbell) · Incline Bench Press (Dumbbell) · Lateral Raise (Cable) · Triceps Pushdown (Cable) |
| Pull A | VL 4 · HR 4 · RD 3 · CU 3 · HC 2 | Lat Pulldown (Cable) · Seated Cable Row · Face Pull (Cable) · Bicep Curl (Cable) · Hammer Curl (Dumbbell) |
| Legs A | SQ 4 · HI 5 · LC 4 · KE 3 · CF 3 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Standing Calf Raise (Machine) |
| Push B | IP 4 · DIP 3 · VP 3 · FLY 3 · LAT 3 | Incline Bench Press (Dumbbell) · Triceps Dip · Overhead Press (Barbell) · Chest Fly (Machine) · Lateral Raise (Cable) |
| Pull B | PU 4 · BR 4 · VL 3 · RD 3 · CU 3 | Pull Up · Bent Over Row (Barbell) · Lat Pulldown (Cable) · Face Pull (Cable) · Bicep Curl (Cable) |
| Legs B | HT 4 · LP 4 · SL 4 · LC 3 · CF 3 · COr 2 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Pallof Press (Cable) |

Weekly sets (full, fractional / direct): quads 15/15, glutes 14.5/8, hamstrings 14/12, pectorals 17/17, lats 15/11, upper back 16.5/8, delts 36/18; about 36–46 min a session.
Owner's gym (katalog): no match for RD, HC, COr; short glutes 12.5<14, upper back 13.5<14 → topped up by Rule 5.

#### 23. 5-Day Split — Advanced `split5-adv`
Advanced (lanjutan) · muscle · 5 days · sources [R][L][AC][AD]

Chest & Back / Legs / Shoulders & Arms / Upper / Lower: every main muscle at least twice a week [AC][AD].

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Chest & Back | HP 4 · VL 5 · IP 3 · HR 4 · FLY 3 | Bench Press (Barbell) · Lat Pulldown (Cable) · Incline Bench Press (Dumbbell) · Seated Cable Row · Chest Fly (Machine) |
| Legs | SQ 5 · HI 5 · LC 4 · KE 3 · CF 3 | Squat (Barbell) · Romanian Deadlift (Barbell) · Lying Leg Curl (Machine) · Leg Extension (Machine) · Standing Calf Raise (Machine) |
| Shoulders & Arms | VP 4 · LAT 4 · RD 3 · CU 3 · TRI 3 · HC 2 | Overhead Press (Barbell) · Lateral Raise (Cable) · Face Pull (Cable) · Bicep Curl (Cable) · Triceps Pushdown (Cable) · Hammer Curl (Dumbbell) |
| Upper | IP 3 · PU 5 · DIP 3 · BR 4 · LAT 2 | Incline Bench Press (Dumbbell) · Pull Up · Triceps Dip · Bent Over Row (Barbell) · Lateral Raise (Cable) |
| Lower | HT 5 · LP 4 · SL 4 · LC 3 · CF 3 · CO 2 | Hip Thrust (Barbell) · Leg Press (45°) · Bulgarian Split Squat (Dumbbell) · Lying Leg Curl (Machine) · Standing Calf Raise (Machine) · Dead Bug |

Weekly sets (full, fractional / direct): quads 16/16, glutes 16/9, hamstrings 14.5/12, pectorals 16/16, lats 14/10, upper back 14.5/8, delts 30/13; about 40–48 min a session.
Owner's gym (katalog): no match for RD, HC; short upper back 13<14 → topped up by Rule 5.

#### 24. Strength 4-Day — Daily Undulating `str4-adv`
Advanced (lanjutan) · strength · 4 days · equipment: full, katalog, dumbbell only · sources [AE][X][AD][K][Y]

Heavy days 3–5 reps with 3 min rest; volume days 6–10 reps. Undulating loads only for advanced lifters [AE].

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Squat & Bench — Heavy | SQs 4 · HPs 5 · BR 4 · SL 3 · TRI 2 | Squat (Barbell) · Bench Press (Barbell) · Bent Over Row (Barbell) · Bulgarian Split Squat (Dumbbell) · Triceps Pushdown (Cable) |
| Deadlift & Press — Volume | DL 3 · VP 4 · PU 5 · HT 3 · LC 4 · CU 2 | Deadlift (Barbell) · Overhead Press (Barbell) · Pull Up · Hip Thrust (Barbell) · Lying Leg Curl (Machine) · Bicep Curl (Cable) |
| Squat & Bench — Volume | FSQ 4 · IP 5 · HR 4 · LC 3 · LAT 3 | Front Squat (Barbell) · Incline Bench Press (Dumbbell) · Seated Cable Row · Lying Leg Curl (Machine) · Lateral Raise (Cable) |
| Deadlift & Press — Heavy | DL 3 · VP 4 · VL 5 · HPs 4 · RD 3 · CO 2 | Deadlift (Barbell) · Overhead Press (Barbell) · Lat Pulldown (Cable) · Bench Press (Barbell) · Face Pull (Cable) · Dead Bug |

Weekly sets (full, fractional / direct): quads 14/11, glutes 16/12, hamstrings 14.5/13, pectorals 14/14, lats 14/10, upper back 14.5/8, delts 30/14; about 44–52 min a session.
Owner's gym (katalog): no match for RD; short quads 11<14, glutes 11.5<14, upper back 13<14 → topped up by Rule 5.

### 5e. Special groups (always light mode, so the Starter range 6–8)

#### 25. Older Adults 2-Day `senior2`
Starter (pemula-banget) · fitness · 2 days · flags: lansia · sources [AQ][AR][AS][P][E]

Lift as fast as you safely can, lower slowly [AR]. Balance work every session [AS]. Walk on other days toward 150 min a week [E].

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | LP 3 · HT 2 · LC 2 · HPb 3 · VL 4 · BAL 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Sit to Stand |
| Day B | SQ 3 · HT 2 · LC 2 · HPb 3 · HR 4 · BALs 2 | Squat (Machine) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Single Leg Stand |

Weekly sets (full, fractional / direct): quads 8/8, glutes 8/4, hamstrings 6/4, pectorals 6/6, lats 6/4, upper back 6/4, delts 7/0; about 39 min a session.
Owner's gym (katalog): no match for LC, BAL, BALs.

#### 26. Older Adults 3-Day `senior3`
Starter (pemula-banget) · fitness · 3 days · flags: lansia · sources [AQ][AR][AS][P][E]

Lift as fast as you safely can, lower slowly [AR]. Balance work every session [AS].

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | LP 2 · HT 2 · LC 2 · HPb 2 · VL 3 · BAL 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Sit to Stand |
| Day B | SQ 2 · HT 2 · HPb 2 · HR 3 · VPb 2 · BALs 2 | Squat (Machine) · Hip Thrust (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Shoulder Press (Dumbbell) · Single Leg Stand |
| Day C | LP 2 · HT 2 · LC 2 · HPb 2 · HR 3 · BALs 2 | Leg Press (45°) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Single Leg Stand |

Weekly sets (full, fractional / direct): quads 8/8, glutes 10/6, hamstrings 7/4, pectorals 6/6, lats 6/3, upper back 7.5/6, delts 9.5/2; about 31–32 min a session.
Owner's gym (katalog): no match for LC, BAL, VPb, BALs.

#### 27. Teen Starter 3-Day `teen3`
Starter (pemula-banget) · fitness · 3 days · flags: remaja · sources [AT][F][A]

Technique first, always with a coach watching [AT].

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 2 · HT 2 · LC 2 · HPb 2 · VL 2 · CO 2 | Squat (Machine) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Dead Bug |
| Day B | LP 2 · HT 2 · HPb 2 · HR 3 · VPb 2 · COr 2 | Leg Press (45°) · Hip Thrust (Machine) · Bench Press (Dumbbell) · Seated Cable Row · Shoulder Press (Dumbbell) · Pallof Press (Cable) |
| Day C | SQ 2 · HT 2 · LC 2 · HPb 2 · VL 2 · HR 2 | Squat (Machine) · Hip Thrust (Machine) · Lying Leg Curl (Machine) · Bench Press (Dumbbell) · Lat Pulldown (Cable) · Seated Cable Row |

Weekly sets (full, fractional / direct): quads 6/6, glutes 9/6, hamstrings 7/4, pectorals 6/6, lats 6.5/4, upper back 7/5, delts 9.5/2; about 29–32 min a session.
Owner's gym (katalog): no match for LC, CO, VPb, COr.

#### 28. Home 3-Day — Starter `home3-starter`
Starter (pemula-banget) · fitness · 3 days · flags: rumahan · equipment: badan only · sources [AJ][A][B][E]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 2 · HPb 2 · VL 2 · HT 2 · LC 2 · CO 2 · Z2 10 | Squat (Band) · Incline Push Up · Underhand Pulldown (Band) · Hip Thrust - On Knees (Band) · Single Leg Romanian Deadlift (Bodyweight) · Dead Bug · Brisk Walk |
| Day B | SL 2 · VPb 2 · HR 3 · HT 2 · HPb 2 · Z2 10 | Split Squat · Shoulder Press (Band) · Seated Straight Back Row (Band) · Hip Thrust - On Knees (Band) · Incline Push Up · Brisk Walk |
| Day C | SQ 2 · HPb 2 · VL 2 · HT 2 · LC 2 · HR 2 · Z2 10 | Squat (Band) · Incline Push Up · Underhand Pulldown (Band) · Hip Thrust - On Knees (Band) · Single Leg Romanian Deadlift (Bodyweight) · Seated Straight Back Row (Band) · Brisk Walk |

Weekly sets (badan, fractional / direct): quads 6/6, glutes 12/8, hamstrings 7/4, pectorals 6/6, lats 6.5/4, upper back 7/5, delts 9.5/2; cardio 30 min; about 38–39 min a session.

#### 29. Home 3-Day — Beginner `home3-beginner`
Beginner (pemula) · muscle · 3 days · flags: rumahan · equipment: dumbbell, badan only · sources [AJ][A][L]

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | SQ 3 · HP 3 · VL 3 · HI 4 · LAT 2 · CO 2 | Goblet Squat (Dumbbell) · Bench Press (Dumbbell) · Underhand Pulldown (Band) · Romanian Deadlift (Dumbbell) · Lateral Raise (Dumbbell) · Dead Bug |
| Day B | SL 3 · VP 3 · HR 3 · HT 3 · IP 2 · CU 2 | Reverse Lunge (Dumbbell) · Shoulder Press (Dumbbell) · Chest Supported Incline Row (Dumbbell) · Hip Thrust (Dumbbell) · Incline Bench Press (Dumbbell) · Bicep Curl (Dumbbell) |
| Day C | LP 3 · HP 3 · VL 3 · LC 3 · HR 2 · TRI 2 | Goblet Squat (Dumbbell) · Bench Press (Dumbbell) · Underhand Pulldown (Band) · Single Leg Deadlift (Dumbbell) · Chest Supported Incline Row (Dumbbell) · Skullcrusher (Dumbbell) |

Weekly sets (dumbbell, fractional / direct): quads 9/9, glutes 12.5/6, hamstrings 8.5/7, pectorals 8/8, lats 8.5/6, upper back 8/5, delts 14.5/5; about 38–40 min a session.

#### 30. Pregnancy 2-Day — Light `preg2`
Starter (pemula-banget) · fitness · 2 days · flags: hamil · sources [U][AU]

Shown with the "konsultasikan dengan dokter / bidan" banner (owner, 2026-12-03). Talk test, no long lying on the back after the first trimester (seated or incline presses only), no fall or impact risk [U][AU]. Hip thrust, RDL and dead bug are already blocked for "hamil" in the catalog.

| Day | Slots (sets; cardio = minutes) | Full gym example |
|---|---|---|
| Day A | LP 3 · LCp 3 · HPp 3 · VL 4 · VPb 2 · ABD 2 · Z2 15 | Leg Press (45°) · Seated Leg Curl (Machine) · Chest Press (Machine) · Lat Pulldown (Cable) · Shoulder Press (Dumbbell) · Hip Abduction (Machine) · Stationary Bike |
| Day B | SQ 3 · LCp 3 · HPp 3 · HR 4 · SL 2 · Z2 15 | Squat (Machine) · Seated Leg Curl (Machine) · Chest Press (Machine) · Seated Cable Row · Reverse Lunge (Dumbbell) · Stationary Bike |

Weekly sets (full, fractional / direct): quads 8/8, glutes 6/2, hamstrings 6/6, pectorals 6/6, lats 6/4, upper back 6/4, delts 9/2; cardio 30 min; about 51–56 min a session.
Owner's gym (katalog): no match for LCp, VPb, ABD.

## 6. Checks for T-2930 (`tests/xnk-templates.test.js`)
Run with the muscles from `tools/exercise-patterns.js` and the catalog seed. The draft numbers above already pass them.
1. Every template resolves for each allowed profile (`full`, `katalog`, `dumbbell`, `badan`, or its `equip` list) with at least one exercise per compound slot in `full`, `dumbbell` and `badan`.
2. For `full`, `dumbbell` and `badan`: every big muscle (quads, glutes, hamstrings, pectorals, lats, upper back, delts) that has a main exercise in the resolved template reaches the **bottom** of the level range in block 1; Minimal Dose uses its own floor of 4 [AB]. Direct sets per muscle stay **at or under the top** of the range (helper sets are not capped: the fractional count already discounts them [L]).
3. `katalog`: only reported. Each shortfall must be ≤ 3 sets, because Rule 5 tops it up.
4. ≤ 6 exercises per session, ≤ 10 direct sets per muscle per session, ≤ 75 min per session at the level's dose.
5. Pull sets ≥ 0.85 × push sets.
6. Every source code exists in Sumber.md, Rules.md or Otot.md; every `x:` ID exists in the library after T-2911; every `gym:` ID exists in `GYM_SEED_`.
7. Light mode: special-group templates never contain `INT`; `hamil` never resolves an exercise whose catalog row has `hamil` in `Hindari Bila`.

## 7. XNK items the templates need (T-2911)
These have no library entry today. T-2911 adds them as `x…` items (muscle map + 3 form cues, no GIF), with the fine pattern that gives their muscles.

| ID | Name | Fine pattern | Equipment |
|---|---|---|---|
| `x:bodyweight-squat` | Bodyweight Squat | squat | body weight |
| `x:hip-thrust-barbell` | Hip Thrust (Barbell) | hip-thrust | barbell |
| `x:hip-thrust-dumbbell` | Hip Thrust (Dumbbell) | hip-thrust | dumbbell |
| `x:glute-bridge` | Glute Bridge | hip-thrust | body weight |
| `x:single-leg-rdl` | Single Leg Romanian Deadlift (Bodyweight) | hinge | body weight |
| `x:wall-push-up` | Wall Push Up | push-up | body weight |
| `x:plank` | Plank | anti-ext | body weight |
| `x:pallof-press-cable` | Pallof Press (Cable) | rotation | cable |
| `x:side-plank` | Side Plank | rotation | body weight |
| `x:rower` | Rowing Machine | cardio | rowing machine |
| `x:brisk-walk` | Brisk Walk | cardio | body weight |
| `x:band-lateral-raise` | Lateral Raise (Band) | lateral-raise | band |
| `x:pike-push-up` | Pike Push Up | v-press | body weight |
| `x:bulgarian-split-squat` | Bulgarian Split Squat (Dumbbell) | lunge | dumbbell |
| `x:step-up-bodyweight` | Step Up | lunge | body weight |
| `x:face-pull` | Face Pull (Cable) | rear-delt | cable |
| `x:band-pull-apart` | Band Pull Apart | rear-delt | band |
| `x:side-lying-hip-abduction` | Side Lying Hip Abduction | hip-abd | body weight |
| `x:sit-to-stand` | Sit to Stand | squat | body weight |
| `x:single-leg-stand` | Single Leg Stand | skill | body weight |

**Catalog additions** (seed rows, **off by default**, rule 5): the owner's gym cannot fill rear-delt, lunge, deadlift, Pallof and leg-curl slots at Starter level, and Starter has no vertical press (the shoulder press machine is off). Proposed rows: Face Pull (Cable), Rear Delt Fly (Machine) `0602`, Reverse Lunge (Dumbbell) `0381`, Bulgarian Split Squat (Dumbbell), Pallof Press (Cable), Plank, Rowing Machine, Elliptical `2141`; and Seated Leg Curl at `pemula-banget` (owner decides).

## 8. Owner decisions (2026-12-03)
- [x] All 30 templates and their English titles approved.
- [x] Pull sets ≥ 0.85 × push sets.
- [x] Interval block: 15 min = 3 min easy + 6 × (1 min hard, 1 min easy).
- [x] The wizard offers 5 and 6 days to Intermediate and Advanced clients only (`PG_DAYS` per level, T-2931); Starter and Beginner keep 2–4.
- [x] Catalog additions from §7 join the seed **switched off**; the coach turns on what the gym has.
- [x] Seated Leg Curl (Machine) moves to `pemula-banget`, so Starter templates train hamstrings directly.
- [x] Pregnancy template is **built and shown now**, with the "konsultasikan dengan dokter / bidan" banner, light mode and the rules in its note. A midwife check of [U] / [AU] stays welcome but does not block it.
- [x] NSCA older-adult numbers [AQ] read from the position statement's Table 1 (2026-12-04, owner: "do what you have to do"). General recommendations for healthy older adults: 1–3 sets per exercise (1 set for beginners and frail adults, progressing to 2–3), 8–12 or 10–15 reps (10–15 at lower relative resistance for beginners; 6–12 for strength), 70–85 % of 1RM reached by periodization with lighter loads for beginners / frail / cardiovascular disease / osteoporosis and no going to failure, 8–10 exercises on the major muscle groups, machines for beginners and frail adults, 2–3 non-consecutive days a week per muscle group, power work at 40–60 % of 1RM with fast concentric reps, plus functional / balance movements. **Check of the older-adult templates (`senior2`, `senior3`):** frequency 2–3 days, 2–4 sets per slot, machine-first, light mode and balance slots all agree. Two differences are kept on purpose and recorded: they have 6 slots, not 8–10 (a 39-minute session for people starting cold), and the templates do not prescribe a % of 1RM or power work (the app has no 1RM for them; light mode uses the Starter rep range with RIR). No template change.

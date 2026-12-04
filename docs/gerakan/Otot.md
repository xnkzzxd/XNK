# Phase AI — main and helper muscles per movement pattern (T-2902)

Extends [program/Otot.md](../program/Otot.md), which keeps its 8 gym exercises. Here every library exercise gets main muscles (volume counted as 1 set) and helper muscles (counted as 0.5 set, Pelland 2026 [L]) **through its movement pattern**.

- Data: `apps-script/pt-scheduler/tools/exercise-patterns.json`. **Change it together with this file.**
- Matcher: `tools/exercise-patterns.js` (`patternOf`, `musclesOf`). It is pure and tested (`tests/exercise-patterns.test.js`). Run `node tools/exercise-patterns.js --list` to print the items that fall back to their target.
- Muscle names are the library targets (`t`): abs, pectorals, biceps, glutes, delts, triceps, upper back, lats, calves, quads, forearms, hamstrings, spine, traps, adductors, abductors, serratus anterior, levator scapulae, cardiovascular system.
- Every source was found on PubMed on 2026-12-03 and its abstract was read. **Basis**: `mri` / `emg` = a study of that movement; `ulasan` = a review; `pola` = the same movement as a sourced pattern (named in the row); `dataset` = the library's own target only, with no study (no helpers are given); `pedoman` = a guideline. Codes D, E and AK are explained under the source list.

## How an exercise gets its pattern
1. `ganti`: a fixed pattern per Exercise ID (empty for now; for a wrong match).
2. `rules`: the first rule that matches, using a regex on the display name + raw name, and the target where a rule names one.
3. `byTarget`: only where the target alone says the pattern (calves → calf, forearms → wrist, adductors / abductors, serratus, neck, cardio).
4. Else `lain`: the target is the only main muscle, with no helpers (basis `dataset`).

Coverage on the current library (1,324 items): 1,277 by rule, 2 by target, **45 `lain`** (odd calisthenics, yoga and balance items; listed by `--list`). Stretch / mobility (63) and cardio (33) items count **no volume** (`noVolume`).

## Patterns
| Pattern | Main | Helper | Basis | Sources |
|---|---|---|---|---|
| squat | quads | glutes, adductors | mri | M1 |
| leg-press | quads | glutes, adductors | mri | M2 |
| lunge (lunge, split squat, step up, pistol) | quads, glutes | — | emg | M3, M4 |
| knee-ext (leg extension, sissy squat) | quads | — | mri | M2 |
| hinge (RDL, stiff / straight leg, good morning, pull through) | hamstrings | glutes, spine | emg | M5, M6 |
| deadlift (conventional, sumo, rack pull) | glutes, hamstrings, spine | quads, adductors, traps, forearms | emg | M5 |
| swing | glutes | hamstrings, spine | emg | M7 |
| hip-thrust (thrust, bridge, hip extension, kickback) | glutes | hamstrings | emg | M4, M8 |
| back-ext (back extension, reverse hyper) | spine | glutes, hamstrings | emg | M9 |
| leg-curl | hamstrings | — | mri | M10 |
| hip-abd | abductors | glutes | emg | M11 |
| hip-add (incl. Copenhagen) | adductors | — | emg | M12 |
| calf | calves | — | mri | M13 |
| push-up | pectorals | triceps, delts, abs | emg | M15, M37 |
| h-press (bench, chest press, floor press) | pectorals | triceps, delts | emg | M14, M15 |
| incline-press | pectorals | delts, triceps | emg | M14, M16 |
| close-press (close grip, diamond) | triceps, pectorals | delts | emg | M14, M15 |
| dip | pectorals, triceps | delts | emg | M17 |
| fly | pectorals | delts | emg | M18 |
| v-press (overhead / shoulder press) | delts | triceps | emg | M19 |
| lateral-raise | delts | traps | emg | M20 |
| front-raise | delts | pectorals | emg | M20 |
| upright-row | delts, traps | biceps | pola (lateral raise with internal rotation, M20) | M20 |
| rear-delt (reverse fly, face pull) | delts | upper back, traps | emg | M21 |
| bent-row (free-weight bent-over row) | upper back | lats, biceps, delts, spine | emg | M23 |
| h-pull (seated / cable / machine / one-arm row) | upper back | lats, biceps, delts | emg | M22, M23 |
| v-pull (pulldown, pull up, chin up, muscle up) | lats | upper back, biceps, delts | emg | M24, M25 |
| pullover (incl. straight-arm pulldown) | pectorals | lats | ulasan | M26 |
| shrug | traps | — | emg | M27 |
| curl | biceps | forearms | emg | M28 |
| hammer-curl (hammer, reverse, Zottman) | biceps, forearms | — | emg | M28 |
| triceps-ext (pushdown, overhead, skullcrusher, kickback) | triceps | — | mri | M29, M30 |
| wrist | forearms | — | dataset | D |
| crunch (crunch, sit up, V-up) | abs | — | emg | M31, M32 |
| leg-raise (leg / knee raise, hanging) | abs | — | emg | M32, M33 |
| anti-ext (plank, rollout, dead bug, inchworm) | abs | — | emg | M31, M32 |
| rotation (twist, side bend, woodchop, Pallof, side plank) | abs | — | emg | M31 |
| carry | forearms, traps | abs | emg | M34 |
| olympic (clean, snatch, jerk, high pull) | glutes, quads | hamstrings, traps, delts | pola (squat M1 + deadlift M5; trapezius M35) | M35, M5 |
| jump (plyometrics, burpee) | quads, glutes | calves | ulasan | M36 |
| serratus (scapula push up, shoulder raise) | serratus anterior | — | emg | M27 |
| skill (planche, lever, flag, handstand) | target | — | dataset | D |
| power (throws, slams, ropes, boxing) | target | — | dataset | D |
| neck | levator scapulae | — | dataset | D |
| cardio | cardiovascular system (no volume) | — | pedoman | E |
| stretch (stretch, pose, mobility; no volume) | target | — | — | AK |
| lain | target | — | dataset | D |

What changes against the 33-row gym catalog (`GYM_SEED_`): push ups gain abs as a helper (M37, already in program/Otot.md); the dumbbell bent-over row gains delts and spine (M23); the lateral raise gains traps (M20); the pull up gains delts (M24, M25). T-2913 updates the catalog's `Otot Pendukung` to these values, and a test keeps the catalog and the table equal.

## Sources (PubMed, checked 2026-12-03)
- **M1** Kubo dkk. Squat depth and lower-limb muscle volumes (MRI, 10 weeks). Eur J Appl Physiol 2019;119:1933 — PMID 31230110, doi:10.1007/s00421-019-04181-y. Knee extensors, adductors and gluteus maximus grew; rectus femoris and hamstrings did not.
- **M2** Kinoshita dkk. Single- vs multi-joint: knee extension vs leg press (MRI). Med Sci Sports Exerc 2026;58:1566 — PMID 41630124, doi:10.1249/MSS.0000000000003957. Leg press: vasti, gluteus maximus, adductor magnus grew; knee extension also grew rectus femoris.
- **M3** Muyor dkk. EMG in monopodal squat, forward lunge, lateral step-up. PLoS One 2020;15:e0230841 — PMID 32236133, doi:10.1371/journal.pone.0230841. Vastus lateralis / medialis highest, then gluteus medius and maximus.
- **M4** Neto dkk. Gluteus maximus activation in common exercises: systematic review. J Sports Sci Med 2020;19:195 — PMID 32132843. Step up, hip thrust and their variants among the highest.
- **M5** Martín-Fuentes dkk. EMG in the deadlift and its variants: systematic review. PLoS One 2020;15:e0229507 — PMID 32107499, doi:10.1371/journal.pone.0229507. Erector spinae and quadriceps more active than gluteus maximus and biceps femoris; semitendinosus > biceps femoris.
- **M6** McAllister dkk. Muscle activation in hamstring exercises (incl. good morning, RDL). J Strength Cond Res 2014;28:1573 — PMID 24149748, doi:10.1519/JSC.0000000000000302.
- **M7** McGill & Marshall. Kettlebell swing, snatch, bottoms-up carry. J Strength Cond Res 2012;26:16 — PMID 21997449, doi:10.1519/JSC.0b013e31823a4063. Swing: ~80 % MVC gluteals, ~50 % low-back extensors.
- **M8** Contreras dkk. Gluteus maximus, biceps femoris, vastus lateralis in back squat vs hip thrust. J Appl Biomech 2015;31:452 — PMID 26214739, doi:10.1123/jab.2014-0301 (hip thrust: more glute and biceps femoris). Kennedy dkk. 2024, Sports Biomech 23:2935 — PMID 35586943 (glute bridge: even more glute).
- **M9** Andersen dkk. Three single-joint hip-extension exercises in trained women. J Sports Sci Med 2021;20:181 — PMID 33948095, doi:10.52082/jssm.2021.181. Roman chair back extension: high gluteus maximus and biceps femoris; erector spinae equal across exercises.
- **M10** Maeo dkk. Seated vs prone leg curl (MRI). Med Sci Sports Exerc 2021;53:825 — PMID 33009197, doi:10.1249/MSS.0000000000002523.
- **M11** Ebert dkk. Exercises that load the gluteus medius: systematic review. J Sport Rehabil 2017;26:418 — PMID 27632888, doi:10.1123/jsr.2016-0088. Also Macadam dkk. 2015, Int J Sports Phys Ther 10:573 — PMID 26491608 (systematic review: gluteal activity in hip abduction).
- **M12** Serner dkk. EMG of hip adduction exercises. Br J Sports Med 2014;48:1108 — PMID 23511698, doi:10.1136/bjsports-2012-091746. Adductor longus 14–108 % nEMG; Copenhagen and band adduction highest; gluteals and abdominals low.
- **M13** Kinoshita dkk. Standing vs seated calf raise (MRI). Front Physiol 2023;14:1272106 — PMID 38156065, doi:10.3389/fphys.2023.1272106 (standing grew the gastrocnemius far more; soleus similar). Kassiano dkk. 2023 (ROM), PMID 37015016.
- **M14** Stastny dkk. Surface EMG of the bench press: systematic review. PLoS One 2017;12:e0171632 — PMID 28170449, doi:10.1371/journal.pone.0171632. Pectoralis major and triceps dominant, anterior deltoid lower.
- **M15** Gottschall dkk. Push up vs bench press muscle activity. J Appl Biomech 2018;34:442 — PMID 29809073, doi:10.1123/jab.2017-0063. Same pattern for the prime movers; more core activity in the push up; narrow hands → higher activation.
- **M16** Coratella dkk. Bench press variations and chest press machine in bodybuilders. Eur J Sport Sci 2020;20:571 — PMID 31397215, doi:10.1080/17461391.2019.1655101. Also Trebs dkk. 2010, J Strength Cond Res 24:1925 — PMID 20512064 (bench angle).
- **M17** McKenzie dkk. Bar dip kinematics and muscle activation. Int J Environ Res Public Health 2022;19:14390 — PMID 36361276, doi:10.3390/ijerph192114390. The dip targets pectoralis major and triceps.
- **M18** Solstad dkk. 2020 (fly vs bench), PMID 33239937, as in program/Otot.md.
- **M19** Saeterbakken & Fimland. Body position and load in shoulder presses. J Strength Cond Res 2013;27:1824 — PMID 23096062, doi:10.1519/JSC.0b013e318276b873. Deltoids, triceps.
- **M20** Coratella dkk. Lateral raise variations and front raise in bodybuilders. Int J Environ Res Public Health 2020;17:6015 — PMID 32824894, doi:10.3390/ijerph17176015. Lateral raise: upper trapezius active, more with internal rotation; front raise: more pectoralis major.
- **M21** Escamilla dkk. Shoulder muscle activity in common shoulder exercises (review). Sports Med 2009;39:663 — PMID 19769415, doi:10.2165/00007256-200939080-00004. Prone horizontal abduction: high posterior deltoid and scapular muscles.
- **M22** Fujita dkk. 2020 (seated row), PMID 32448047, as in program/Otot.md; Di Fonza dkk. 2026 (row grip, M26).
- **M23** Fenwick dkk. Rowing exercises: trunk activation and spine load. J Strength Cond Res 2009;23:350 — PMID 19197209, doi:10.1519/JSC.0b013e3181942019. Standing bent-over row: large activation across the back and the largest lumbar load.
- **M24** Lusk dkk. 2010 (lat pulldown), PMID 20543740, as in program/Otot.md.
- **M25** Youdas dkk. Surface EMG in pull up, chin up and a rotational pull up. J Strength Cond Res 2010;24:3404 — PMID 21068680, doi:10.1519/JSC.0b013e3181f1598c.
- **M26** Di Fonza dkk. Latissimus dorsi EMG in common exercises: narrative review. J Funct Morphol Kinesiol 2026;11:315 — PMID 42647355, doi:10.3390/jfmk11030315. The pullover activates pectoralis major more than the lats; anterior pulldown and narrow-grip row favour the lats.
- **M27** Ekstrom dkk. EMG of exercises for trapezius and serratus anterior. J Orthop Sports Phys Ther 2003;33:247 — PMID 12774999, doi:10.2519/jospt.2003.33.5.247. Shrug: highest upper trapezius; serratus: exercises with upward rotation.
- **M28** Coratella dkk. Biceps brachii and brachioradialis in curls with different grips. Sports (Basel) 2023;11:64 — PMID 36976950, doi:10.3390/sports11030064.
- **M29** Maeo dkk. 2023 (overhead vs neutral elbow extension, MRI), PMID 35819335, as in program/Gerak.md.
- **M30** Hussain dkk. Fatigue in the three triceps heads during the pushdown. Front Physiol 2020;11:112 — PMID 32153422, doi:10.3389/fphys.2020.00112.
- **M31** Oliva-Lozano & Muyor. Core muscle activity in fitness exercises: systematic review. Int J Environ Res Public Health 2020;17:4306 — PMID 32560185, doi:10.3390/ijerph17124306.
- **M32** Escamilla dkk. EMG of traditional and non-traditional abdominal exercises. Phys Ther 2006;86:656 — PMID 16649890. Rollout, hanging knee-up, reverse crunch: highest rectus abdominis and obliques.
- **M33** Kim dkk. Sit up vs leg raise muscle activity. J Phys Ther Sci 2016;28:491 — PMID 27065536, doi:10.1589/jpts.28.491.
- **M34** McGill dkk. Strongman events: trunk activation and spine load. J Strength Cond Res 2009;23:1148 — PMID 19528856, doi:10.1519/JSC.0b013e318198f8f7 (carries: high torso co-contraction).
- **M35** Nagao dkk. Shrug motion and trapezius activity in the power clean. J Strength Cond Res 2021;35:3288 — PMID 31453932, doi:10.1519/JSC.0000000000003355.
- **M36** Arntz dkk. Plyometric jump training and muscle hypertrophy: systematic review with multilevel meta-analysis. Front Physiol 2022;13:888464 — PMID 35832484, doi:10.3389/fphys.2022.888464.
- **M37** Calatayud dkk. 2014 (push up vs bench press, core), PMID 25419894, as in program/Otot.md.
- **D** No study. The library's own target (`t`, Exercises Dataset) is the only main muscle, with no helpers.
- **E** WHO 2020 guidelines (Rules.md [E]).
- **AK** Alizadeh 2023 ([Sumber.md](Sumber.md) [AK]): stretching adds nothing on top of loaded training, so stretches count no volume.

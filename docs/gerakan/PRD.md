# Phase AI: evidence-based exercise library, levels, templates and substitutes (PRD)

How: [Design.md](Design.md). Tasks: [TODO.md](TODO.md) (T-2900+). Sources: [Sumber.md](Sumber.md) (T-2901).

## Why
The owner wants the workout side of xnk.my.id, the hub coaches on xnk.web.id and XNK Coach done properly. The problems today:
- Exercise names come from an old dataset. They were cleaned (T-1634…T-1639), but common lifts are missing (Face Pull, Hip Thrust (Barbell), Bulgarian Split Squat …).
- Only 8 exercises have sourced main and helper muscles ([program/Otot.md](../program/Otot.md)). Every other exercise has one target muscle and a generic guess.
- Names that coaches and clients type themselves often show **no muscles** in the log, stats, muscle map and share cards.
- Fitness level is only self-reported months of training, and there is no advanced level.
- There are no ready-made programs. Coaches write every template themselves.
- A client who dislikes a movement cannot swap it like a meal in Gizi, except inside the auto program.

The "redo" freeze in [workout/](../workout/) is for XNK Fit, not for this phase (owner, 2026-12-03).

## Owner decisions (2026-12-03)
| Topic | Decision |
|---|---|
| Scope | Muscles + sources, own names get muscles, names + missing lifts, levels + entry test, built-in templates, exercise substitutes. The logger changes only for swapping. |
| Evidence | **Meta-analysis first**: meta-analyses / systematic reviews from 2018 on, then position stands (ACSM, NSCA, WHO, ACOG), then a single RCT / EMG / MRI study only to fill a gap. Every number has a code and a PMID/DOI checked on PubMed; a number without a source is written as *keputusan owner*. |
| Build order | 1 sources → 2 muscles + 7 own names → 3 levels + test → 4/5 templates → 6 swaps → 2a new library (after Hevy answers). One PR per release; UI waves get owner screenshots before merge. |
| Plans | Every coach plan gets all of it. Nothing joins `PLAN_FN` / `PLAN_PARTS`. |
| Muscles | Whole library, mapped by movement pattern + equipment and sourced per pattern. |
| Own names | Smart match + confirm: a sure match merges (history, PR, muscles), an unsure one gets muscles at once and waits in "Perlu dipastikan" (one tap or accept all). Tuned on the real WorkoutLog names. A new custom exercise gets muscles prefilled, and its creator can change them. |
| Names | English, Hevy style: common name + equipment in brackets (`Lat Pulldown (Cable)`, rule T-1636). Indonesian words are search words only and show small in the exercise sheet. |
| Lifts without GIF | Muscle map + 3 short sourced form cues. Our capsule figure only where a pattern exists. |
| Level | The client picks it, the app suggests a change, and an optional entry test sets it when taken (a coach's result wins). Test items: push-up max, 30-s chair stand, plank hold, lift check (e1RM). The coach or the client runs it. |
| Levels | Four: `pemula-banget`, `pemula`, `menengah`, **`lanjutan`** (new). |
| Templates | About 30, English titles ("Full Body A/B — Beginner", "Push Pull Legs 6-Day"). Four equipment setups: full gym, owner's gym (active catalog), dumbbell only, bodyweight / home. Each runs in 4-week blocks with the auto program's progression (rep → set → load, Form OK gate), no fixed deload. Coaches first; clients see them in Jelajahi only after the coach turns it on (rule 5). Shown as "Template XNK", or "Template <brand>" on hub coaches. |
| Auto program | Picks the best template for level × goal × days × equipment, then applies the volume, dose and progression rules. |
| Warm-up | Rule 17 stays: no warm-up or cool-down written in programs. |
| Cardio / conditioning | Zone 2 / steady (treadmill, bike, rower, elliptical, walking), intervals (HIIT/SIT) for fat-loss / fitness goals from `pemula` on and never in light mode, and core & mobility finishers. |
| Swaps | Where: auto program, XNK templates, and in the live logger ("Hari ini saja" / "Seterusnya"). Ranking: same pattern, then most muscle overlap, level ≤ client, equipment available, no avoid tag; top 5 with a reason. Optional reason chips (Tidak suka · Sakit / nyeri · Alat dipakai / tidak ada · Terlalu sulit). In a coach's program the swap applies and the coach is told, with **Kembalikan** and **Kunci gerakan ini**. |
| Template and level numbers | Approved 2026-12-03: all 30 templates, pull ≥ 0.85 × push, intervals 3 min easy + 6 × 1/1 min, 5–6 days in the wizard for Intermediate and Advanced only, catalog additions off by default, Seated Leg Curl at Starter, level borders 3 mo / 1 yr / 3 yr, entry-test and lift-check bands as written, level-down after 26 weeks, 60+ chair stand capped at Beginner until the table is copied, pregnancy template shown now with a banner. Details: [Template.md](Template.md) §8, [Level.md](Level.md) §5. |
| New library | The current dataset's names are too old. **Hevy agreed (2026-12-04, paid by the owner)**: we may read Hevy's public website and its library, download the media and make our own library (public; Hevy may use ours later); no raw file, no credit needed. Base = Hevy + the current GIF dataset; every old ID stays valid; Hevy titles as names; our own re-encoded videos and posters; muscles stay from our sourced pattern table. Built in Release 2a. |

## Hevy (public facts, 2026-12-03)
About 400 curated exercises with titles `Name (Equipment)` (*Leg Press (Machine)*, *Bicep Curl (Barbell)*, *Bench Press (Barbell)*). Equipment set: none, barbell, dumbbell, kettlebell, machine, plate, resistance_band, suspension, other. Each exercise has a primary and secondary muscle groups. Media are Hevy's own looping videos. The public API `exercise_templates` (Pro key) returns titles and muscles but no media. If Hevy agrees, it becomes the top layer (title, muscles and video for the common lifts). Sources: help.hevyapp.com article 35688251991575, apis.io Hevy Exercise Templates API, docs.tryterra.co exercise reference.

## Out of scope
- Writing warm-ups into programs (rule 17).
- Hevy's app or private API: we use only its public website, under the owner's agreement with Hevy (2026-12-04).
- Phase V (Supabase), still paused.

# Phase AP: send a client their program (T-3600…T-3603)

Status: **built** (2026-12-24). Not yet tried: sending from a real Android phone and iPhone.

A coach sends a client their training program as a PDF or as pictures. The client can also download it from the app.
The file is drawn on the device, like the progress report and the invoice. Nothing is uploaded and nothing is sent by itself.

## Decisions (Zan, 2026-12-24)

| # | Decision |
| --- | --- |
| P1 | It is for **the client the program was made for**. No public link, no sharing between coaches, no social media version. |
| P2 | PDF or picture; the person picks. |
| P3 | Each exercise shows a picture, the numbers and how-to steps. |
| P4 | Steps are **3 short Indonesian lines** per exercise. English accounts keep English. |
| P5 | Opens on the whole program; a dropdown picks a single day. |
| P6 | Coach **and** client can make the file. |
| P7 | Coach programs and automatic programs. Routines the client built are left out. |
| P8 | **Pro 30 and up**, like the progress report. |
| P9 | Same look as the PDF report: white page, black band on top, prints cleanly. |
| P10 | On for all Pro coaches at once, after Zan approves the screens, with a line in "Yang baru". |

## What exists (checked in the code, 2026-12-24)

- A program can be copied to another client or saved as a template, only inside one coach's account. There is no way to send it out.
- PDF writer (`pdfFromJpegs`) and page drawing: part 24. Share-sheet and WhatsApp fallback: `fdWa` / `fdShare` in part 37.
- The program is already on the device: panel `progAdmin[id].days`, portal `window.myProgram.data.days`.
- Library: 1,486 visible exercises. 439 had steps before this phase, all in English, about 6 lines each (433 in `exercises/howto.min.json`, 6 in the
  library itself). 448 have our own picture. Of the 106 exercises used by the templates and the gym catalogue, 85 have steps and 80 a picture.

## The file

- **Page:** A4, white, black band with the client's first name, the coach's name, "Program latihan" and the date it was made.
  The logo follows the report. Each day starts on a new page, titled with the day name and the number of exercises.
- **Exercise row:** picture left; right the name, then sets × reps, weight and rest in large type, the coach's note, and 3 numbered steps.
  Empty values are left out, never shown as "0" or "–". Supersets carry a label; per-set schemes are one line ("12 × 20 kg · 10 × 25 kg"), warm-up sets on their own line.
- **Missing picture:** our own figure if the exercise has one, otherwise the muscle map. The GIFs from the old dataset are never put in
  the file, because we may only show those unmodified. **Steps:** every library exercise has them ([Langkah.md](Langkah.md)); a coach's own exercise without steps shows name and numbers only.
- **Automatic program:** a small line "Bisa berubah tiap minggu. Versi terbaru ada di aplikasi."
- **Never in the file:** phone number, health answers, movement restrictions, reasons behind an automatic program, private notes, RPE.
- **Pictures:** the same pages as JPEG, one per page. Text is drawn at 26 px or larger on the 1240 px page.

## Screens

| Who | Where | Behaviour |
| --- | --- | --- |
| Coach | Client page → Latihan → **Atur program** → row **Kirim program** | Hidden without a program. Locked row on Free and Starter (opens the usual plan sheet). |
| Client | Latihan → heading "Dari coach" → download icon; also in the desktop view | Hidden without a program, when the coach's plan lacks it, and when the coach locked Latihan. |

Both open one sheet: preview, one dropdown (Semua hari / one day), a two-way switch PDF | Gambar, one main button. The coach's main button is
**Kirim WhatsApp**, the client's is **Simpan / Bagikan**. No chips, no pills, no explanation text on the sheet.

**Kirim WhatsApp:** phones open the share sheet with the file and the message, and the coach picks the chat. Computers save the file and open
`wa.me` with the message, and the coach attaches the file, because WhatsApp links can't carry a file. No phone number: save the file and say so.

Message: "Halo Kak {nama}, ini program latihan dari saya. Silakan disimpan, ya. Kalau ada gerakan yang terasa kurang nyaman, kabari saya."
Unsaved edits in the editor are not included: the file always shows the saved program.

## Tasks

- [x] **T-3600 Steps.** `exercises/langkah.min.json`: 3 Indonesian and 3 English lines per exercise, shortened from our existing steps and
  adding no new claims. First **10 samples to Zan**, then the rest. A test checks: every ID exists, exactly 3 lines, at most 90 characters each.
  A cue changed in XNK Konten wins over this file. Loaded only when the sheet opens. (Opus 5.6, medium)
  The other 1,048 were written from their animations on 2026-12-24 (PR 413), so all 1,486 have steps: [Langkah.md](Langkah.md).
- [x] **T-3601 The file.** New part `48-kirim-program.part`: page drawing and PDF / JPEG output, reusing part 24 and moving shared drawing
  helpers there instead of copying them. `tools/program-file-check.js` in CI: long names, 7 days × 12 exercises, missing picture,
  superset, lb, English, no overlap and nothing cut off. (Opus 5.6, high)
- [x] **T-3602 Screens and plan.** The sheet, both entry points, offline (saved program works; pictures that are not cached fall back),
  plan feature `report`. The portal needs one server flag, `programFile`, in `_programFor_`, so the engine is redeployed. The data itself is
  already on the device, so the plan limit is a limit on the button, not a security wall. Android app: check share and save through
  `XNKFiles`. (Opus 5.6, medium)
- [x] **T-3603 Release.** Screenshots of the file and both screens to Zan (phone and laptop, light and dark), then merge, "Yang baru" line,
  a Bantuan answer, English catalog, docs. (Sonnet 5.6, medium)

T-3600 and T-3601 can run side by side. One thread can do all four.

## Done when

- [ ] A coach sends a whole program from an Android phone, an iPhone and a laptop, and the client opens it in WhatsApp.
- [ ] A 4-day program is ready in under 5 seconds on a mid-range phone.
- [x] Free and Starter see the locked row; their clients see no button.
- [x] No new call when the client page or the portal opens.
- [x] Zan approved the 10 sample steps and the screenshots.

## Not in this phase

Public link, saving a program into another coach's account, social media design, boxes to write in, own routines, showing the Indonesian steps
in the exercise sheet of the app.

## Research (2026-12-24)

- Hevy: a routine is shared by link and can be saved by the receiver
  ([help](https://help.hevyapp.com/hc/en-us/articles/34953501503895-How-to-Share-Workouts-and-Routines-Step-by-Step)).
- ABC Trainerize: programs can't move between accounts; coaches print them to PDF
  ([help](https://help.trainerize.com/hc/en-us/articles/115003166383-How-to-Save-a-Workout-as-a-PDF)).
- Everfit: programs are shared inside one team
  ([help](https://help.everfit.io/en/articles/3179394-public-private-and-collaborative-workouts)).

These were read as search summaries, not tested in the apps.

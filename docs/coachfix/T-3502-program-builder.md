# T-3502 Program builder: the whole week on one screen

> **Changed 2026-12-23 (T-3506):** the owner rejected the new look this file describes and asked for the original UI with less text, clean dividers and more contrast. The functions stay; what is live is described in [Agent.md §7](../Agent.md).

**Model:** Opus 5.6, high · **Server change:** none expected (`saveMemberProgram` already takes all days at once) · Decision N2

## Problem

Coach 1: building a program is confusing and has to be done one day at a time. Today `#modal-program` is a sheet with days stacked in a
long form. Exercises can only be added to one day at a time, every added exercise opens its own form, and there is no way to copy a day
or reuse another client's program.

## Build

1. **Full screen**, not a sheet. Top bar: client name, "Tersimpan di perangkat" state, **Simpan**.
2. **All days visible.** Laptop: one column per day, side by side, up to 7 (the board scrolls inside itself when they don't fit). Phone:
   days stacked as short lists; a bar with A · B · C jumps to a day.
3. **One line per exercise:** name and "3 × 8–12 · 60 kg". Tap to edit sets, reps, kg and rest in place. Rare fields stay under "Lainnya".
4. **Add many at once:** the search sheet already allows several picks. New: a choice of day(s) at the bottom ("Tambah 5 ke Hari A, C"),
   and new lines stay closed.
5. **Good start values:** the coach's last sets, reps and rest for that exercise with this client, else 3 × 8–12, 90 s.
6. **Copy:** a day to another day · a day duplicated · the whole program from another client of this coach · a program to another client
   (asks before replacing) · a template (own or Template XNK).
   Since 2026-12-25 **Template** is its own button in the tool row, and the list has a search box (all levels and equipment).
7. **Change several lines:** "Terapkan ke semua" for sets, reps or rest within a day.
8. **Move** an exercise by drag inside or between days; ↑/↓ and "Pindah ke hari…" for touch and keyboard.
9. **Undo** for delete, copy and replace (10 steps). A draft per client is kept on the device (`xnk_prog_draft:<id>`), cleared on save and logout.

Copying from another client copies exercises, sets, reps, rest and notes. It never copies weights, logs or health tags, and a warning
shows when a movement is on the receiving client's avoid list.

## Keep

Limits (7 days, 12 exercises a day), superset, set schemes, Exercise IDs, `Sumber` rules (a coach save clears `auto:` / `tpl:`), templates,
the client's own routines (same editor, `pf.mode === 'own'`: keep it working, one day).

## Files

`parts/app/07-beranda-coach-…part` (`pf*`, `exSearchOpen`), new part `43-susun-program.part` (closes the App IIFE; move the closing lines
out of part 42), new theme part `31-susun-program.part`, `src/Index.html` (`#modal-program`, `#ex-search`), `src/Kode.gs`
(`getMemberProgram`, `saveMemberProgram`, `_parseProgramDays_`, read only). A copy source must pass the coach gate in `src/Lingkup.gs`.

## Done when

- [x] Browser check: a 4-day, 20-exercise program is built in **≤ 40 taps** (measure today's number first and report both). **Measured 23 Dec: old editor 79 taps
  (39 without rest times), new builder 36.**
- [x] Copy day, copy from client, undo, draft after reload, drag and keyboard move are covered.
- [x] A coach login cannot copy from another coach's client (test in `tests/coach-scope.test.js`).
- [x] An unchanged program saves back byte for byte the same rows.

## Start prompt

> Build T-3502 from docs/coachfix/T-3502-program-builder.md on a branch from `claude/coach-fixes`. Read docs/coachfix/README.md first. Measure
> today's tap count before you change anything. Pull request into `claude/coach-fixes`.

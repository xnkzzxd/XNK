# Phase AN: coach fixes (T-3500…T-3506)

Status: **built and live** (2026-12-23 19:23 WIB, PR 377, engine pinned to `01bb33d`). Way back: revert PR 377 and pin the engine to `e064b88`; the appended columns can stay. Next: [Phase AO, the apps](../apps/README.md).

Two coaches gave feedback, and Zan added three points of their own. Everything here ships together, on one day, to every coach.

## Decisions (Zan, 2026-12-23)

| # | Decision |
| --- | --- |
| N1 | Order: coach fixes → apps → pick-who-stays (T-3180) → worldwide (Phase AM Wave 6+). |
| N2 | Program builder: the whole week on one screen, many exercises picked at once, copy a day, a whole program or another client's program. |
| N3 | "Client tab" = the coach's Klien list **and** the page of one client. |
| N4 | Klien list opens on clients with sessions left or booked, in one list (active + almost finished). Finished clients sit in a closed "Selesai" group below and stay searchable. Almost finished is an optional filter. |
| N5 | Keep both views (Kartu / Daftar). Slim rows are the start view. |
| N6 | Client page keeps its five tabs; each one gets shorter. On the Data tab the cards **stay cards**. |
| N7 | More contrast on every screen redesigned here, light and dark, "so coaches doesnt get dizzy". |
| N8 | Each coach sets a session length and a break. A coach who changes nothing keeps hourly slots. |
| N9 | Posters: ready designs plus simple controls, no free editor. Free slots by day, week or month, next month included. |
| N10 | A whole-month poster shows the weekly pattern of free hours. Day and week posters show exact dates and hours. |
| N11 | Coach 2's "next month can't be prepared" was the free-slot poster (7-day limit), not the calendar. |
| N12 | No mockups. Zan approves all finished screens at once, from one set of before/after screenshots. |
| N13 | Release to every coach at once, on by default. |
| N14 | Coaches get a one-time "Yang baru" note in the app. Zan sends a prepared WhatsApp text to the two feedback coaches. |
| N15 | The Dashboard does not change (Claude's reading of Zan's screenshot, told to Zan). |

**Changed while reviewing the screens (Zan, 2026-12-23), these win over the table:** N5's slim rows were rejected, the Klien list keeps the original cards; every screen keeps the original look (less text, clean dividers, more contrast, no new layout) and all its graphics; explanations sit behind a "?"; body progress is a spider chart; the program profile on the Latihan tab is four small tiles.

Coach 1 also said the schedule and the remaining sessions help most: keep both easy to see on every screen touched here.

## Tasks

| Task | File | Depends on | Claude model | Effort |
| --- | --- | --- | --- | --- |
| T-3500 Klien list | [T-3500-klien-list.md](T-3500-klien-list.md) | — | Sonnet 5.6 | high |
| T-3501 Client page | [T-3501-client-page.md](T-3501-client-page.md) | T-3500 (shared contrast rules) | Sonnet 5.6 | high |
| T-3502 Program builder | [T-3502-program-builder.md](T-3502-program-builder.md) | — | Opus 5.6 | high |
| T-3503 Session length, server | [T-3503-session-length-server.md](T-3503-session-length-server.md) | — | Opus 5.6 | high |
| T-3504 Session length, screens | [T-3504-session-length-screens.md](T-3504-session-length-screens.md) | T-3503 | Sonnet 5.6 | high |
| T-3505 Posters | [T-3505-posters.md](T-3505-posters.md) | T-3503 | Sonnet 5.6 | high |
| T-3506 Release | [T-3506-release.md](T-3506-release.md) | all | Opus 5.6 | medium |
| T-3507 Studio breaks and closed days (after the release) | [T-3507-studio-breaks.md](T-3507-studio-breaks.md) | T-3506 | Opus 5.6 | medium |

Why these models: Opus where a mistake costs bookings or needs design judgement, Sonnet where the file already says what to build.
Haiku 5.5 is for bulk text only (the English catalog lines in T-3506). Move a task to Fable 5.2 only when Opus has failed the same
problem twice.

## How to work (keeps every session short)

1. **One task = one new thread**, started with the "Start prompt" at the bottom of its file. Set the model before the first message.
2. The thread reads only `CLAUDE.md`, this README, its task file and the files named there.
3. Tasks collect on the release branch `claude/coach-fixes` (pull requests into that branch, not into `main`). `main` stays releasable.
4. While fixing, re-run only the failing test. The full suite runs once per task, in CI.
5. Take the "before" screenshots first: phone 390 × 844, half window 716 × 767, laptop 1366 × 768, light and dark. Save them with the
   "after" set in `/mnt/project-files/coachfix/<task>/`. They are **not** sent to Zan one by one (N12); T-3506 sends one set.
6. Tick the task here in the same commit.

- [x] T-3500 · [x] T-3501 · [x] T-3502 · [x] T-3503 · [x] T-3504 · [x] T-3505 · [x] T-3506 · [x] T-3507 · [x] [T-3508](T-3508-own-reminder-message.md)

## Rules for every screen here

- Contrast: normal text ≥ 7:1 on its background, small secondary text ≥ 4.5:1 and never under 13 px, card and row edges ≥ 3:1 where the
  edge is what separates items. Measure it in the browser check, both themes.
- One strong thing per row (name, next session, sessions left). Red only when the coach must act.
- No pills, no chip rows, no empty halves. A badge becomes plain text or a select.
- Touch targets ≥ 44 px, no sideways page scroll, inputs 16 px.
- No server call is added to opening a screen.

## Keeps everything working

- Sheets only gain columns. Old rows, old app copies and the offline screen keep working.
- Existing tests may change only where this plan changes the behaviour, and the pull request says which and why.
- Way back: revert the release pull request and pin the engine to the previous commit. T-3506 rehearses this on `xnk-test`.

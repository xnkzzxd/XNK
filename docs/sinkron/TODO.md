# Phase AJ — Sinkron latihan coach ↔ klien (T-3000+)

**Why (2026-12-05).** Coaches complained:
1. they could not open a client's logged workout (tapping a day opened the editor);
2. a session that was already done or logged still said "Catat latihan";
3. a coach's save did not reach the client's open app.

The owner also found that a share card kept the old numbers after an edit: 4 sets edited to 2 still shared 4.

**Owner decisions (2026-12-05)**
- **Done and logged:** the session shows the workout, with **Detail latihan**. **Edit** is inside the view.
- **Done, nothing logged:** "Latihan belum dicatat" + **Catat latihan**.
- **Logged, not marked done:** the summary, with **Tandai selesai** still there.
- **Client's own log:** the same view, labelled "Dicatat klien". This session's note is shown under the workout.
- **"Mulai latihan" on the client page when today is logged:** today's view first, with **Lanjutkan latihan**.
- **Latest save wins:** whoever saves last replaces that day's sets for the exercises sent, coach or client. The logger always loads the day's sets first (`wlBuild`), so nothing disappears unseen.
- **Sync:** an open screen asks for the data version every 60 s and when the user comes back to the app. It reloads only when the version or the WIB day changed.
- **Look (owner review of the screenshots, 2026-12-05):** no empty space and the app's own components. Hevy-style view: a black hero (`.card-ink`: date, title, feeling, big numbers Gerakan · Set · Volume · Durasi · Rekor, muscle map from `mmLevels` + `mmFigSvg` with the main muscles, the client note), then one card per exercise with its picture (`exThumbBtn`), main muscle and a full-width zebra set table (SET | Beban × rep) where a single best working set gets "Terbaik"; wider sheet and two exercise columns from 1000 px; the session block shows title, one stats line and exercise rows with pictures; the footer buttons share the width.
- **Refresh everywhere:** every workout change refreshes the share card, history, the session view, stats and the offline copy.

## Tasks
- [x] T-3000 Server: member `getMyDataVer`, admin `getMemberDataVer` (`src/SinkronData.gs`, READ_OK, COACH_FNS `['m']`).
- [x] T-3001 `getSessionBriefing` adds `workout` (client + WIB date of the session, from `_sessionWorkout_`) and `note` (this session's own note).
  - Panel session detail: block `#detail-workout` (`sessWorkoutHtml`, part 31).
  - `workoutOpenAdmin` opens the view when the day is already logged, unless a logger draft exists.
- [x] T-3002 `_workoutSave_`: latest save wins (a client save also replaces coach rows of the exercises it sends).
  - `_workoutSessionUpsert_` matches the date with `_isoDateCell_`, so no second session row is made.
- [x] T-3003 Live sync:
  - portal `portalVerCheck` (part 03);
  - panel `panelVerCheck` for the open client page or session (part 31);
  - standalone `app/app.js` `verCheck`.
  - Each runs every 60 s while visible and on `visibilitychange` / `focus` / `pageshow` (15 s gap). It skips offline and while writes are in the lane.
- [x] T-3004 `wkChanged(memberId|'')`: one hook after every workout change (wraps `wkSetAdmin` and `patchPortalMore('workout')`, and runs on new `getPortalMore` data).
  - Clears that member's `shareCache` periods and redraws an open share editor (`window.shareDataChanged`, `src.reload`).
  - Redraws history, the session block and the view.
  - Calls `offlineSnapSoon`.
- [x] T-3005 View sheet `#sheet-wkday` (prefix `wd-`, `wkDayOpen`, `wkDayHtml`):
  - history rows (panel client page and portal) open it;
  - a failed workout load shows "Riwayat latihan belum termuat" + **Coba lagi** instead of an empty history.

## Notes
- **Cost:** one light call per open screen per minute. It does cache reads plus the member lookup of `requireMember_`, and no sheet read for admins.
- **Tests:**
  - `tests/live-sync.test.js`;
  - `tests/coach-scope.test.js` (own client workout, session workout, version);
  - `tests/workout.test.js` (latest save wins);
  - browser-check section "Lihat latihan".

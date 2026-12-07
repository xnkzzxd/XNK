# Phase V · speed of every API function on the new engine (T-3124)

Made by `apps-script/platform/tools/measure.js` on the demo sample data. Time = one whole engine request (load, run, save) in milliseconds: the first (cold) run, and the median of 5 warm runs. Warm runs often hit the server's own result cache (versioned keys), as a second open does in real use; the cold run is what a screen costs after its data changed. Sorted by the larger of the two. Edge Functions allow 2,000 ms of CPU per request; above 300 ms is marked slow. Live numbers from the test project are in STATUS.md.

## Real data: Apps Script vs Supabase (T-3186, 2026-12-07)

Measured from the owner's own Chrome (Indonesia), same admin account, same read-only calls, one after another, 4 rounds (round 1 = first open). xnk.my.id = today's Apps Script; xnkcoach.id/xnk = xnk-prod engine with the copy of the same data (65 clients, ~495 sessions; answers checked to be the same size). Time = whole call seen by the browser, in ms.

| Call (screen) | Apps Script first | Apps Script median | Supabase first | Supabase median |
| --- | ---: | ---: | ---: | ---: |
| `getAdminBootstrap` (panel open, Jadwal) | 7,052 | 8,356 | 581 | 108 |
| `getAdminMore` (Dashboard extras) | 3,756 | 3,623 | 160 | 91 |
| `getSettingsBundle` (Pengaturan) | 8,401 | 9,712 (one run 42,756) | 88 | 97 |
| `getClientBundle` (client page, 3 clients) | 15,587–24,672 | 3,471 | 129–164 | 86 |

**Result (D115, at least 30 % faster): passes for every measured call, by more than 90 %.** Saves were timed on the Supabase copy only (owner's OK; live Apps Script data was not written), 3 rounds of book → Selesai → session note → delete: `addSchedule` 150–156 ms, `completeSession` 169–190 ms (first 674), `saveSessionNote` 146–158 ms, `deleteSchedule` 142–177 ms. Apps Script, same steps on the owner's debug client (owner's OK, booking deleted again): `addSchedule` 10,331–11,071 ms, `completeSession` 6,032–7,347 ms, `saveSessionNote` 4,264–8,691 ms, `deleteSchedule` 6,774–8,005 ms, so saves are also more than 90 % faster on Supabase (the screen already shows saves at once through the sync queue; this is the server time behind it). Side effect on the copy only: the first client's used-session count may be up to 3 higher until the move night copies fresh data. Client portal (owner's test client, read only, 4 rounds): Apps Script login 3,410 ms, `getPortalBootstrap` 6,504–8,264 ms, `getPortalMore` 3,853–12,687 ms; Supabase login 164 ms, `getPortalBootstrap` 106–169 ms, `getPortalMore` 99–535 ms. Passes too. Worth a look in Wave 6: `getPortalBootstrap` answers about 220 KB for one client (free-hours grid), the panel bootstrap about 205 KB. Server log of the morning test: 113 panel calls, median 196 ms, 90 % under 800 ms, slowest 2,352 ms. The 5-minute `_tick` takes 2–6 s wall time (median 2.2 s); wall time, not CPU, but worth watching in Wave 6.

## Live on the test project (`xnk-test`, demo data, 2026-12-06)

Six screen calls sent at the same moment (as a panel and a portal opening together), engine time from the `server-timing` header:

| Call | First open (ms) | Second open (ms) |
| --- | ---: | ---: |
| `getAdminBootstrap` | 19 | 120 |
| `getAdminMore` | 491 (first-day setup saved, ran again under the lock) | 105 |
| `getClientBundle` | 401 | 112 |
| `getPortalBootstrap` | 297 | 120 |
| `getPortalMore` | 670 (first-day setup saved, ran again under the lock) | 30 |
| `getMyWorkout` | 372 | 101 |

Login 214 ms (admin) and 448 ms (client) right after a cold start (1.0 s to fetch and load the code). One function instance runs requests one after another, so calls sent together wait for each other; the second-open numbers include that wait.

**Result: nothing is near the 2 s limit, and no function is slow on demo data.** The real check is on the owner's data during the copy (T-3125 `verify-tenant`) and the speed work in Wave 6. Things to watch there: the first open after data changes (`getPortalMore`, `getAdminMore`, `getClientBundle`), workout and program reads (`getMyProgram`, `getMyWorkout`, `getWorkoutLog`), which grow with history.

## Memory store (code time only)

Timed 98 functions; 0 slow (≥ 300 ms); slowest getPortalMore 66 ms.

| Function | Kind | Warm ms | Cold ms | Note |
| --- | --- | ---: | ---: | --- |
| `getPortalMore` | baca | 2 | 66 |  |
| `getMyProgramProfile` | baca | 33 | 46 |  |
| `getWorkoutLog` | baca | 32 | 45 |  |
| `logMyWorkout` | tulis | 44 | 44 |  |
| `getMyReport` | baca | 36 | 43 |  |
| `saveMyMeasurement` | tulis | 42 | 42 |  |
| `getWorkoutExerciseHistory` | baca | 27 | 41 |  |
| `getMyProgram` | baca | 36 | 34 |  |
| `getMemberReport` | baca | 30 | 36 |  |
| `getMyShareData` | baca | 33 | 34 |  |
| `getProgramGenPreview` | baca | 34 | 34 |  |
| `getMyProgress` | baca | 33 | 33 |  |
| `getPosterData` | baca | 33 | 33 |  |
| `getMyWorkout` | baca | 32 | 30 |  |
| `getMemberShareData` | baca | 31 | 30 |  |
| `getPosterResults` | baca | 30 | 30 |  |
| `saveMemberMeasurement` | tulis | 29 | 29 |  |
| `getMemberProgram` | baca | 29 | 29 |  |
| `getManualExercises` | baca | 26 | 26 |  |
| `getAdminMore` | baca | 2 | 12 |  |
| `getMySwapOptions` | baca | 10 | 12 |  |
| `getMyNutrition` | baca | 6 | 9 |  |
| `clientBookSchedule` | tulis | 9 | 9 |  |
| `getMyShopping` | baca | 5 | 6 |  |
| `getCoachHub` | baca | 2 | 5 |  |
| `getClientBundle` | baca | 3 | 4 |  |
| `getRevenueSummary` | baca | 1 | 3 |  |
| `getMyFoodLog` | baca | 1 | 3 |  |
| `getPortalBootstrap` | baca | 2 | 3 |  |
| `getOpenSlots` | baca | 1 | 3 |  |
| `getAdminExtras` | baca | 2 | 2 |  |
| `logMyFood` | tulis | 2 | 2 |  |
| `getTasksForMember` | baca | 1 | 2 |  |
| `getAdminBootstrap` | baca | 2 | 2 |  |
| `getAppSettings` | baca | 1 | 2 |  |
| `getSettingsBundle` | baca | 1 | 2 |  |
| `getGymCatalog` | baca | 1 | 2 |  |
| `getMemberSessions` | baca | 1 | 2 |  |
| `getMyMealToday` | baca | 1 | 2 |  |
| `getClientNutrition` | baca | 1 | 2 |  |
| `previewCoachProfile` | baca | 1 | 1 |  |
| `getMyCoach` | baca | 1 | 1 |  |
| `getMyDataVer` | baca | 1 | 1 |  |
| `getFinancePage` | baca | 1 | 1 |  |
| `getProgramTemplates` | baca | 1 | 1 |  |
| `getXnkTemplates` | baca | 1 | 1 |  |
| `requestRenewal` | tulis | 1 | 1 |  |
| `getClientFoodLog` | baca | 1 | 1 |  |
| `addTask` | tulis | 1 | 1 |  |
| `getMemberProgress` | baca | 1 | 1 |  |
| `getCoachStatus` | baca | 1 | 1 |  |
| `getMyClassGroup` | baca | 1 | 1 |  |
| `adminLogin` | baca | 1 | 1 |  |
| `getCoachAvailability` | baca | 1 | 1 |  |
| `getMyRenewal` | baca | 1 | 1 |  |
| `getPriceListAdmin` | baca | 1 | 1 |  |
| `getPeakHourData` | baca | 1 | 1 |  |
| `getPriceList` | baca | 1 | 1 |  |
| `getReminderLog` | baca | 1 | 1 |  |
| `checkAdminSession` | baca | 1 | 1 |  |
| `getMyBills` | baca | 1 | 1 |  |
| `getContentAdmin` | baca | 1 | 1 |  |
| `memberLoginByKey` | baca | 1 | 1 |  |
| `getTaskTemplates` | baca | 1 | 1 |  |
| `getMyPackageEval` | baca | 1 | 1 |  |
| `getAdminPushStatus` | baca | 1 | 1 |  |
| `getMyContent` | baca | 1 | 1 |  |
| `getClientCare` | baca | 1 | 1 |  |
| `getMemberDataVer` | baca | 1 | 1 |  |
| `getRenewalRequests` | baca | 1 | 1 |  |
| `getCoachMonthlyStats` | baca | 1 | 1 |  |
| `getReminderStatus` | baca | 1 | 1 |  |
| `getClassGroups` | baca | 1 | 1 |  |
| `getPublicSchedules` | baca | 0 | 1 |  |
| `getCoaches` | baca | 0 | 1 |  |
| `getMemberProfile` | baca | 1 | 1 |  |
| `getMyAssessment` | baca | 1 | 1 |  |
| `getMyHealthForm` | baca | 1 | 1 |  |
| `getTaskSummary` | baca | 1 | 1 |  |
| `getBills` | baca | 1 | 1 |  |
| `getPublicAvailability` | baca | 0 | 1 |  |
| `getMyTasks` | baca | 1 | 1 |  |
| `getCoachesAdmin` | baca | 1 | 1 |  |
| `exportMyData` | baca | 1 | 1 |  |
| `getSchedules` | baca | 1 | 1 |  |
| `getSessionBriefing` | baca | 0 | 1 |  |
| `getMembers` | baca | 1 | 1 |  |
| `getFinanceOverview` | baca | 1 | 1 |  |
| `getMyPushStatus` | baca | 1 | 1 |  |
| `getPackageTrendStats` | baca | 0 | 1 |  |
| `getMemberTransactionLog` | baca | 1 | 1 |  |
| `getFinanceCategories` | baca | 0 | 1 |  |
| `getPriceListPublic` | baca | 0 | 1 |  |
| `getServerInfo` | baca | 0 | 1 |  |
| `getExpenses` | baca | 0 | 1 |  |
| `getLandingStats` | baca | 0 | 1 |  |
| `getPublicTestimonials` | baca | 0 | 0 |  |
| `getBusinessHours` | baca | 0 | 0 |  |

Not timed (need special input): `getWorkoutSummaryMessage`, `getTestResultMessage`, `getSessionNote`, `previewReminderText`, `getPosterStory`, `getMemberProgressPhoto`, `getBillDetail`, `getFinanceProof`, `exportFinanceCsv`, `getMyProgressPhoto`.

## Postgres store (with database reads and saves)

Timed 98 functions; 0 slow (≥ 300 ms); slowest getPortalMore 81 ms.

| Function | Kind | Warm ms | Cold ms | Note |
| --- | --- | ---: | ---: | --- |
| `getPortalMore` | baca | 3 | 81 |  |
| `getProgramGenPreview` | baca | 49 | 64 |  |
| `logMyWorkout` | tulis | 56 | 56 |  |
| `getMyProgramProfile` | baca | 39 | 53 |  |
| `getMemberShareData` | baca | 33 | 51 |  |
| `getMyProgram` | baca | 40 | 50 |  |
| `getWorkoutLog` | baca | 36 | 49 |  |
| `getMyReport` | baca | 48 | 49 |  |
| `saveMemberMeasurement` | tulis | 48 | 48 |  |
| `saveMyMeasurement` | tulis | 47 | 47 |  |
| `getMyShareData` | baca | 42 | 37 |  |
| `getPosterResults` | baca | 38 | 34 |  |
| `getWorkoutExerciseHistory` | baca | 36 | 30 |  |
| `getMyWorkout` | baca | 35 | 35 |  |
| `getMyProgress` | baca | 33 | 33 |  |
| `getMemberReport` | baca | 31 | 33 |  |
| `getMemberProgram` | baca | 31 | 32 |  |
| `getPosterData` | baca | 30 | 30 |  |
| `getManualExercises` | baca | 30 | 29 |  |
| `clientBookSchedule` | tulis | 29 | 29 |  |
| `getMySwapOptions` | baca | 13 | 15 |  |
| `getAdminMore` | baca | 2 | 11 |  |
| `getGymCatalog` | baca | 2 | 9 |  |
| `getMyNutrition` | baca | 6 | 9 |  |
| `getMyShopping` | baca | 6 | 9 |  |
| `requestRenewal` | tulis | 7 | 7 |  |
| `logMyFood` | tulis | 6 | 6 |  |
| `addTask` | tulis | 6 | 6 |  |
| `getMyClassGroup` | baca | 2 | 5 |  |
| `getPortalBootstrap` | baca | 2 | 5 |  |
| `getCoachHub` | baca | 3 | 4 |  |
| `getMyMealToday` | baca | 2 | 4 |  |
| `getClassGroups` | baca | 1 | 4 |  |
| `getMyFoodLog` | baca | 2 | 3 |  |
| `getTasksForMember` | baca | 1 | 3 |  |
| `getClientBundle` | baca | 2 | 3 |  |
| `getMyDataVer` | baca | 2 | 3 |  |
| `getAdminExtras` | baca | 1 | 3 |  |
| `getOpenSlots` | baca | 1 | 3 |  |
| `getPriceListAdmin` | baca | 1 | 3 |  |
| `getTaskTemplates` | baca | 1 | 3 |  |
| `getReminderLog` | baca | 1 | 2 |  |
| `getFinancePage` | baca | 2 | 2 |  |
| `getMemberProgress` | baca | 2 | 2 |  |
| `getAdminBootstrap` | baca | 2 | 2 |  |
| `previewCoachProfile` | baca | 2 | 2 |  |
| `getClientNutrition` | baca | 1 | 2 |  |
| `getAppSettings` | baca | 1 | 2 |  |
| `getMyCoach` | baca | 2 | 2 |  |
| `getProgramTemplates` | baca | 1 | 2 |  |
| `getSettingsBundle` | baca | 2 | 2 |  |
| `getCoachAvailability` | baca | 2 | 2 |  |
| `getMyBills` | baca | 2 | 2 |  |
| `getClientFoodLog` | baca | 1 | 2 |  |
| `getMyRenewal` | baca | 1 | 2 |  |
| `getCoaches` | baca | 1 | 2 |  |
| `getMyPackageEval` | baca | 1 | 2 |  |
| `getPriceListPublic` | baca | 1 | 2 |  |
| `getXnkTemplates` | baca | 1 | 2 |  |
| `getPeakHourData` | baca | 1 | 2 |  |
| `adminLogin` | baca | 1 | 1 |  |
| `getCoachStatus` | baca | 1 | 1 |  |
| `getMyContent` | baca | 1 | 1 |  |
| `getBills` | baca | 1 | 1 |  |
| `getMemberDataVer` | baca | 1 | 1 |  |
| `getExpenses` | baca | 1 | 1 |  |
| `getRevenueSummary` | baca | 1 | 1 |  |
| `getMyHealthForm` | baca | 1 | 1 |  |
| `getContentAdmin` | baca | 1 | 1 |  |
| `getMyAssessment` | baca | 1 | 1 |  |
| `getCoachMonthlyStats` | baca | 1 | 1 |  |
| `getCoachesAdmin` | baca | 1 | 1 |  |
| `getPriceList` | baca | 1 | 1 |  |
| `getPublicTestimonials` | baca | 1 | 1 |  |
| `getClientCare` | baca | 1 | 1 |  |
| `getFinanceCategories` | baca | 1 | 1 |  |
| `getMemberSessions` | baca | 1 | 1 |  |
| `getSchedules` | baca | 1 | 1 |  |
| `getFinanceOverview` | baca | 1 | 1 |  |
| `getMemberProfile` | baca | 1 | 1 |  |
| `getPackageTrendStats` | baca | 1 | 1 |  |
| `getMyTasks` | baca | 1 | 1 |  |
| `exportMyData` | baca | 1 | 1 |  |
| `getSessionBriefing` | baca | 1 | 1 |  |
| `getMyPushStatus` | baca | 1 | 1 |  |
| `getMemberTransactionLog` | baca | 1 | 1 |  |
| `getMembers` | baca | 1 | 1 |  |
| `getTaskSummary` | baca | 1 | 1 |  |
| `getPublicSchedules` | baca | 1 | 1 |  |
| `getPublicAvailability` | baca | 1 | 1 |  |
| `checkAdminSession` | baca | 1 | 1 |  |
| `getRenewalRequests` | baca | 1 | 1 |  |
| `getAdminPushStatus` | baca | 1 | 1 |  |
| `getReminderStatus` | baca | 1 | 1 |  |
| `memberLoginByKey` | baca | 1 | 1 |  |
| `getLandingStats` | baca | 1 | 1 |  |
| `getServerInfo` | baca | 1 | 1 |  |
| `getBusinessHours` | baca | 1 | 1 |  |

Not timed (need special input): `getWorkoutSummaryMessage`, `getTestResultMessage`, `getSessionNote`, `previewReminderText`, `getPosterStory`, `getMemberProgressPhoto`, `getBillDetail`, `getFinanceProof`, `exportFinanceCsv`, `getMyProgressPhoto`.


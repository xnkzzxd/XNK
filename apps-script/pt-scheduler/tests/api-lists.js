'use strict';
// Classification of every browser-callable server function (top-level, no
// trailing "_"). One source for tests/security.test.js and for the doPost
// gateway generator (tools/build-api.js, T-1703). Add a new public function
// to exactly one list.
//
//   PUBLIC  - no token needed (login, landing data). Entries in NOT_API are
//             entry points / helpers that must never be reachable through doPost.
//   ADMIN   - first statement is requireAdmin_(token)
//   MEMBER  - reads the member from the token (requireMember_)
//   OWNER   - requireOwner_(): script editor only
//   TRIGGER - time-driven trigger handlers

const PUBLIC = [
  'confirmSessionCode',   // Fase AS: per-session HMAC code instead of a login
  'doGet', 'doPost', 'include', 'adminLogin', 'getPasskeyLogin', 'passkeyLogin', 'memberLoginByPhone', 'memberLoginByKey', 'registerNewClient', 'getPublicSchedules',
  'getPriceList', 'getPriceListPublic', 'getCoaches', 'getLandingStats', 'getPublicTestimonials', 'getPublicAvailability', 'getBusinessHours', 'getOpenSlots', 'getCoachStatus', 'getPortalBootstrap', 'pushRelayPull', 'pushRelayAck', 'getServerInfo', 'hubStatus', 'hubExport', 'moveExport', 'moveFiles', 'setMovePause', 'movePushBack', 'hubPushKey', 'hubSiteUrl', 'hubReadonly', 'hubPlan', 'hubPayProof', 'hubPayDecide', 'hubNotify',
  'getCoachReviews',   // Fase AK: komentar berizin satu coach (publik, nama samar)
  'sanitizeValue', 'escapeHtmlTelegram',
];
const ADMIN = [
  'saveDietitian', 'setDietitianActive', 'setMemberDietitian', 'addGiziPackage', 'updateGiziPackage', 'payDietitian', 'setDietitianCut', 'getDietitianPay', 'requestNutAssessment', 'saveNutAssessment', 'previewNutPlan', 'saveNutPlan', 'shareNutSlides', 'previewNutMenu', 'getNutMenuTemplates', 'saveNutMenuTemplate', 'getNutFoods', 'saveNutFood', 'replyNutSwap', 'saveNutCheckin', 'replyNutCheckin', 'saveDietitianHours', 'getConsultSlots', 'saveConsult', 'setConsultStatus',   // Fase AT
  'setAdminLanguage', 'setCoachCurrency', 'setCoachTimeZone', 'setCoachCountry', 'setCoachOnline',
  'getPasskeys', 'addPasskey', 'removePasskey',   // T-3700
  'getCalendarSync', 'startCalendarSync', 'setCalendarSync', 'stopCalendarSync',   // Fase AY
  'checkAdminSession', 'changeAdminPin', 'getAdminBootstrap', 'getAdminExtras', 'getAdminMore', 'getClientBundle', 'getClientNutrition', 'saveClientNutrition', 'decideNutritionAdvice', 'getClientFoodLog',
  'getMembers', 'getMemberTransactionLog', 'getSchedules', 'exportMyData',
  'addCoach', 'updateCoach', 'deleteCoach', 'uploadCoachPhoto',
  'saveCoach', 'previewCoachProfile', 'getClientCare', 'saveClientNotes', 'getWorkoutLog', 'saveWorkoutLog', 'getWorkoutSummaryMessage', 'snoozeCare', 'saveAssessment', 'saveFitnessTests', 'deleteFitnessTest', 'getTestResultMessage', 'markHealthReviewed', 'getSessionBriefing', 'getMemberDataVer', 'getContentAdmin', 'saveContent', 'deleteContent', 'getMemberProgram', 'saveMemberProgram', 'getManualExercises', 'saveExerciseAlias', 'getGymCatalog', 'saveGymExercise', 'setGymExerciseActive', 'getProgramGenPreview', 'regenerateProgram', 'setClientProgramAuto', 'setFormOk', 'decideLevelSuggestion', 'saveLevelTest', 'getProgramTemplates', 'saveProgramTemplate', 'deleteProgramTemplate', 'applyProgramTemplate', 'setTemplateExplore', 'getXnkTemplates', 'applyXnkTemplate', 'copyXnkTemplate', 'saveXnkTemplateSettings', 'undoClientSwap', 'setExerciseSwapLock', 'saveSessionNote', 'getSessionNote', 'getCoachHub', 'saveCoachTargets', 'getCoachAvailability', 'saveCoachAvailability', 'addCoachTimeOff', 'deleteCoachTimeOff', 'getCoachesAdmin', 'setCoachActive', 'setCoachOrder', 'setSelfCoach', 'assignUnassignedToSelf',
  'addMember', 'updateMemberProfile', 'deleteMember',
  'addSchedule', 'addRecurringSchedule', 'deleteRecurringGroup', 'updateScheduleData', 'updateScheduleCoach',
  'markSchedulesAsRead', 'completeSession', 'deleteSchedule',
  'getPeakHourData', 'getCoachMonthlyStats', 'getPackageTrendStats', 'getRevenueSummary',
  'getAppSettings', 'getSettingsBundle', 'updateAppSettings', 'sendTelegramTest',
  'addTask', 'updateTask', 'deleteTask', 'deleteTaskGroup', 'getTasksForMember', 'getTaskSummary',
  'getTaskTemplates', 'saveTaskTemplate', 'deleteTaskTemplate', 'setMemberMealReminder', 'setMemberLocks', 'applyPackageLocks', 'sendReminderTest',
  'getReminderStatus', 'installReminderTrigger', 'getReminderLog',
  'getAdminPushStatus', 'saveAdminPush', 'removeAdminPush', 'setAdminPushPrefs', 'sendAdminTestPush', 'setNotifQuiet',
  'getNotifCenter', 'markNotifCenterSeen', 'markReminderSent',   // Fase AL Wave 3
  'previewReminderText', 'setMemberReminderPrefs',
  'getRenewalRequests', 'decideRenewal',
  'setClientHold', 'endClientHold', 'deleteClientHold', 'decideHoldRequest', 'savePlanPick', 'saveCoachTour', 'saveDashLayout',
  'previewMemberDeletion', 'confirmMemberDeletion', 'closeDataRequest',   // T-3187 hapus akun / perbaikan data
  'saveExerciseNote', 'deleteWorkoutEntries', 'importHevyWorkouts', 'getWorkoutExerciseHistory', 'logClientFood', 'deleteClientFood', 'saveFoodFeedback', 'getMemberReport', 'getPosterData', 'getPosterResults', 'getPosterStory', 'getPosterSlots',
  'getRatingReport', 'markReviewsSeen', 'setReviewHidden',   // Fase AK
  'getPlanPay', 'getHqInfo', 'requestPlanPay', 'cancelPlanPay',   // T-3176 (+ getHqInfo: XNK HQ Wave 3) bayar paket dari panel
  'getMemberProgress', 'saveMemberMeasurement', 'deleteMemberMeasurement', 'deleteMemberComposition', 'getMemberBaseline', 'saveMemberBaseline', 'getMemberProgressPhoto', 'getMemberShareData',
  'getPriceListAdmin', 'savePackage', 'setPackageActive', 'deletePackage', 'reorderPackages', 'getClassGroups',
  'setCoachPin', 'setCoachEmail', 'setMemberCoach', 'assignClientsToCoach', 'rejectCoachChange',
  'syncFinanceTransactions', 'getBills', 'getBillDetail', 'saveBillAdjust', 'markBillReminded', 'savePayment', 'saveExpense', 'getExpenses', 'getFinanceCategories', 'saveFinanceCategory', 'deleteFinanceCategory', 'archiveFinanceItem', 'restoreFinanceItem', 'saveCoachShare', 'getFinanceOverview', 'getFinancePage', 'uploadFinanceProof', 'getFinanceProof', 'exportFinanceCsv', 'uploadPayQris', 'deletePayQris', 'getPayQris', 'getPayClaimProof', 'decidePayClaim',
  'saveManualBill', 'deleteBill', 'bulkFinanceBills', 'getRecurringExpenses', 'saveRecurringExpense', 'deleteRecurringExpense',
];
const MEMBER = [
  'submitMyNutAssessment',   // Fase AT
  'setMyLanguage',
  'getMemberProfile', 'getMemberSessions', 'getMyPushStatus', 'saveMyPush', 'removeMyPush', 'setMyPushPrefs', 'sendMyTestPush', 'clientBookSchedule', 'clientBookRecurring',
  'clientRescheduleSchedule', 'uploadMemberPhoto', 'updateMemberPhoto', 'confirmMySession', 'getMySessionPicture',
  'getMyTasks', 'completeMyTask', 'getMyMealToday',
  'getMyCoach', 'getPortalMore', 'getMyNutrition', 'saveMyNutritionProfile', 'setMyMenuStyle', 'getMyShopping', 'getMyPlanSwaps', 'swapMyPlanFood', 'tickMyNutGoal', 'submitMyNutCheckin', 'getMyConsultSlots', 'bookMyConsult', 'moveMyConsult', 'swapMyMenuItem', 'swapMyMenuMeal', 'logMyFood', 'deleteMyFood', 'getMyFoodLog', 'copyMyFoodYesterday', 'getMyContent', 'getMyProgram', 'logMyProgramDay', 'getMyProgramProfile', 'saveMyProgramProfile', 'acceptAutoProgram', 'setMyProgramAuto', 'swapMyProgramExercise', 'getMySwapOptions', 'swapMyExercise', 'answerLevelSuggestion', 'saveMyLevelTest', 'saveMyRoutine', 'deleteMyRoutine', 'copyRoutineToMine', 'getMyWorkout', 'getMyDataVer', 'logMyWorkout', 'rateSession', 'getMyPackageEval', 'submitMyPackageEval', 'getMyHealthForm', 'submitMyHealthForm', 'getMyAssessment', 'getMyProgress', 'markBadgesSeen', 'requestRenewal', 'getMyRenewal', 'saveMyMeasurement', 'deleteMyMeasurement', 'deleteMyComposition', 'uploadMyProgressPhoto', 'getMyProgressPhoto', 'deleteMyProgressPhoto', 'getMyShareData', 'createClassGroup', 'joinClassGroup', 'leaveClassGroup', 'getMyClassGroup', 'getMyBills', 'getMyPayInfo', 'submitMyPayProof', 'markGuideSeen', 'saveMyProfileCard', 'markNotifSeen',
  'requestMyHold', 'cancelMyHoldRequest', 'endMyHold', 'requestMyCoachChange', 'cancelMyCoachChange',
  'getMyReport', 'getMyBaseline',   // + Fase AU
  'requestMyDeletion', 'cancelMyDeletion', 'requestMyDataFix', 'exportMyOwnData',   // T-3187
];
const OWNER = [
  'testDriveAccess', 'migrateSplitMembersData', 'pertahankanWABaruMemberData', 'pertahankanWABaru',
  'setupDailyTrigger', 'setupWeeklyReportTrigger', 'testNotif', 'setupReminderTrigger', 'setupPushTrigger', 'setupMoveSecret', 'setupPushBack', 'setupMoveSource', 'repairDateCells', 'rapikanSheet', 'rapikanSheetSekarang',
];
const TRIGGER = ['sendDailyReminderEmail', 'sendWeeklyReportEmail', 'runReminderTick', 'runWarmTick', 'runPushTick', 'runPushBack'];

// In PUBLIC for the completeness test, but not real browser API calls.
const NOT_API = ['doGet', 'doPost', 'include', 'sanitizeValue', 'escapeHtmlTelegram'];
const PUBLIC_API = PUBLIC.filter(n => !NOT_API.includes(n));
// What doPost may dispatch: public API + admin + member. Never OWNER / TRIGGER.
const API_FUNCTIONS = [...PUBLIC_API, ...ADMIN, ...MEMBER];

// T-2251: mode baca saja (langganan coach di hub). Every API function is in exactly one of these two lists
// (tests/readonly.test.js). WRITE is refused while read-only is on (_readonlyGate_ via _apiWrites_ in Api.gs);
// READ_OK keeps working: reads, login, PIN change, device push settings, "seen" markers, tests sends, Pusat/relay calls.
const WRITE = [
  'saveDietitian', 'setDietitianActive', 'setMemberDietitian', 'addGiziPackage', 'updateGiziPackage', 'payDietitian', 'setDietitianCut', 'requestNutAssessment', 'saveNutAssessment', 'submitMyNutAssessment', 'saveNutPlan', 'shareNutSlides', 'saveNutMenuTemplate', 'saveNutFood', 'replyNutSwap', 'saveNutCheckin', 'replyNutCheckin', 'saveDietitianHours', 'saveConsult', 'setConsultStatus', 'bookMyConsult', 'moveMyConsult',   // Fase AT
  'setCoachCurrency', 'setCoachTimeZone', 'setCoachCountry', 'setCoachOnline', 'setAdminLanguage', 'setMyLanguage',
  'setCoachPin', 'setCoachEmail', 'setMemberCoach', 'assignClientsToCoach', 'rejectCoachChange',
  // public
  'registerNewClient',
  // admin
  'setNotifQuiet', 'markReminderSent',
  'saveClientNutrition', 'decideNutritionAdvice', 'addCoach', 'updateCoach', 'deleteCoach', 'uploadCoachPhoto', 'saveCoach',
  'saveClientNotes', 'saveWorkoutLog', 'snoozeCare', 'saveAssessment', 'saveFitnessTests', 'deleteFitnessTest', 'markHealthReviewed',
  'saveContent', 'deleteContent', 'saveMemberProgram', 'saveExerciseAlias', 'saveGymExercise', 'setGymExerciseActive',
  'regenerateProgram', 'setClientProgramAuto', 'setFormOk', 'decideLevelSuggestion', 'saveLevelTest', 'saveProgramTemplate', 'deleteProgramTemplate', 'applyProgramTemplate',
  'setTemplateExplore', 'applyXnkTemplate', 'copyXnkTemplate', 'saveXnkTemplateSettings', 'undoClientSwap', 'setExerciseSwapLock', 'saveSessionNote', 'saveCoachTargets', 'saveCoachAvailability', 'addCoachTimeOff', 'deleteCoachTimeOff',
  'setCoachActive', 'setCoachOrder', 'setSelfCoach', 'assignUnassignedToSelf', 'addMember', 'updateMemberProfile', 'deleteMember',
  'addSchedule', 'addRecurringSchedule', 'deleteRecurringGroup', 'updateScheduleData', 'updateScheduleCoach', 'completeSession', 'deleteSchedule',
  'updateAppSettings', 'addTask', 'updateTask', 'deleteTask', 'deleteTaskGroup', 'saveTaskTemplate', 'deleteTaskTemplate',
  'setMemberMealReminder', 'setMemberLocks', 'applyPackageLocks', 'setMemberReminderPrefs', 'decideRenewal', 'saveMemberMeasurement', 'deleteMemberMeasurement', 'deleteMemberComposition', 'saveMemberBaseline',
  'setClientHold', 'endClientHold', 'deleteClientHold', 'decideHoldRequest', 'savePlanPick', 'saveCoachTour', 'saveDashLayout',
  'saveExerciseNote', 'deleteWorkoutEntries', 'importHevyWorkouts', 'logClientFood', 'deleteClientFood', 'saveFoodFeedback', 'setReviewHidden',
  'savePackage', 'setPackageActive', 'deletePackage', 'reorderPackages',
  'syncFinanceTransactions', 'saveBillAdjust', 'markBillReminded', 'savePayment', 'decidePayClaim', 'submitMyPayProof', 'saveExpense', 'saveFinanceCategory', 'deleteFinanceCategory',
  'archiveFinanceItem', 'restoreFinanceItem', 'saveCoachShare', 'uploadFinanceProof', 'uploadPayQris', 'deletePayQris',
  'saveManualBill', 'deleteBill', 'bulkFinanceBills', 'saveRecurringExpense', 'deleteRecurringExpense',
  'confirmSessionCode',   // Fase AS: button on the notification, guarded by a per-session code
  // member
  'confirmMySession', 'clientBookSchedule', 'clientBookRecurring', 'clientRescheduleSchedule', 'uploadMemberPhoto', 'updateMemberPhoto', 'completeMyTask',
  'saveMyNutritionProfile', 'setMyMenuStyle', 'swapMyPlanFood', 'tickMyNutGoal', 'submitMyNutCheckin', 'swapMyMenuItem', 'swapMyMenuMeal', 'logMyFood', 'deleteMyFood', 'copyMyFoodYesterday',
  'logMyProgramDay', 'saveMyProgramProfile', 'acceptAutoProgram', 'setMyProgramAuto', 'swapMyProgramExercise', 'swapMyExercise', 'answerLevelSuggestion', 'saveMyLevelTest', 'saveMyRoutine',
  'deleteMyRoutine', 'copyRoutineToMine', 'logMyWorkout', 'rateSession', 'submitMyPackageEval', 'submitMyHealthForm', 'requestRenewal',
  'saveMyMeasurement', 'deleteMyMeasurement', 'deleteMyComposition', 'uploadMyProgressPhoto', 'deleteMyProgressPhoto', 'createClassGroup', 'joinClassGroup',
  'leaveClassGroup', 'saveMyProfileCard', 'requestMyHold', 'cancelMyHoldRequest', 'endMyHold', 'requestMyCoachChange', 'cancelMyCoachChange',
  'requestMyDeletion', 'cancelMyDeletion', 'requestMyDataFix', 'confirmMemberDeletion', 'closeDataRequest',   // T-3187
  'startCalendarSync', 'setCalendarSync',   // Fase AY
  'requestPlanPay', 'cancelPlanPay',   // T-3176 (Langganan.gs lets them through in read-only mode: PLAN_PAY_FNS)
];
const READ_OK = [
  'getCalendarSync', 'stopCalendarSync',   // Fase AY: disconnecting Google must work in read-only mode too
  'getDietitianPay',
  'previewNutPlan', 'previewNutMenu', 'getNutMenuTemplates', 'getNutFoods', 'getMyPlanSwaps', 'getConsultSlots', 'getMyConsultSlots',   // Fase AT: menghitung tanpa menyimpan
  'getMySessionPicture',   // Fase AS
  'exportMyData',   // T-2255: read-only export, allowed in read-only mode
  'exportMyOwnData',   // T-3187: client's own copy (read only)
  'getPasskeyLogin', 'passkeyLogin', 'getPasskeys', 'addPasskey', 'removePasskey',   // T-3700: like the PIN, also in read-only mode
  'adminLogin', 'memberLoginByPhone', 'memberLoginByKey', 'getPublicSchedules', 'getPriceList', 'getPriceListPublic',
  'getCoaches', 'getLandingStats', 'getPublicTestimonials', 'getPublicAvailability', 'getBusinessHours', 'getOpenSlots',
  'getCoachStatus', 'getPortalBootstrap', 'pushRelayPull', 'pushRelayAck', 'getServerInfo', 'hubStatus', 'hubExport', 'moveExport', 'moveFiles', 'setMovePause' /* T-3133: must work while frozen */, 'movePushBack',
  'hubPushKey', 'hubSiteUrl', 'hubReadonly', 'hubPlan', 'hubPayProof', 'hubPayDecide', 'hubNotify', 'getPlanPay', 'getHqInfo', 'checkAdminSession', 'changeAdminPin', 'getAdminBootstrap', 'getAdminExtras',
  'getAdminMore', 'getClientBundle', 'getClientNutrition', 'getClientFoodLog', 'getMembers', 'getMemberTransactionLog',
  'getSchedules', 'previewCoachProfile', 'getClientCare', 'getWorkoutLog', 'getWorkoutSummaryMessage', 'getTestResultMessage',
  'getSessionBriefing', 'getMemberDataVer', 'getContentAdmin', 'getMemberProgram', 'getManualExercises', 'getGymCatalog', 'getProgramGenPreview',
  'getProgramTemplates', 'getXnkTemplates', 'getSessionNote', 'getCoachHub', 'getCoachAvailability', 'getCoachesAdmin', 'markSchedulesAsRead',
  'getPeakHourData', 'getCoachMonthlyStats', 'getPackageTrendStats', 'getRevenueSummary', 'getAppSettings', 'getSettingsBundle', 'sendTelegramTest',
  'getTasksForMember', 'getTaskSummary', 'getTaskTemplates', 'sendReminderTest', 'getReminderStatus', 'installReminderTrigger',
  'getReminderLog', 'getAdminPushStatus', 'saveAdminPush', 'removeAdminPush', 'setAdminPushPrefs', 'sendAdminTestPush', 'sendMyTestPush', 'previewReminderText',
  'getRenewalRequests', 'getMemberProgress', 'getMemberProgressPhoto', 'getMemberShareData', 'getPriceListAdmin',
  'getClassGroups', 'getBills', 'getBillDetail', 'getExpenses', 'getFinanceCategories', 'getFinanceOverview', 'getFinancePage', 'getFinanceProof', 'getPayQris', 'getPayClaimProof', 'getMyPayInfo', 'getRecurringExpenses',
  'exportFinanceCsv', 'getMemberProfile', 'getMemberSessions', 'getMyPushStatus', 'saveMyPush', 'removeMyPush', 'setMyPushPrefs',
  'getMyTasks', 'getMyMealToday', 'getMyCoach', 'getPortalMore', 'getMyNutrition', 'getMyShopping', 'getMyFoodLog',
  'getMyContent', 'getMyProgram', 'getMyProgramProfile', 'getMySwapOptions', 'getMyWorkout', 'getMyDataVer', 'getMyPackageEval', 'getMyHealthForm',
  'getMyAssessment', 'getMyProgress', 'markBadgesSeen', 'getMyRenewal', 'getMyProgressPhoto', 'getMyShareData',
  'getMyClassGroup', 'getMyBills', 'markGuideSeen', 'markNotifSeen', 'getWorkoutExerciseHistory', 'getMyReport', 'getMemberReport', 'previewMemberDeletion',
  'getPosterData', 'getPosterResults', 'getPosterStory', 'getPosterSlots',
  'getMemberBaseline', 'getMyBaseline',   // Fase AU
  'getCoachReviews', 'getRatingReport', 'markReviewsSeen',   // Fase AK
  'getNotifCenter', 'markNotifCenterSeen',   // Fase AL Wave 3
];

module.exports = { WRITE, READ_OK, PUBLIC, ADMIN, MEMBER, OWNER, TRIGGER, NOT_API, PUBLIC_API, API_FUNCTIONS };

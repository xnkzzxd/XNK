# Phase AH — Feature lock (Design)

Plan and reasons: [PRD.md](PRD.md). Tasks: [TODO.md](TODO.md).

## Data
- Lock keys `LOCK_FEATURES = ['makan','latihan','progres','booking','info']`.
- MemberData column **49** "Fitur Terkunci" (48 is `Gaya Menu`): comma list of locked keys. A client created while the switch is on starts with the marker `k1` (`k1,makan`; `k1` alone = nothing locked). Empty = open and no expired lock (old client). Added lazily by `_ensureLockColumn_` like `_ensureNutritionColumns_`.
- PriceList column "Fitur Terkunci" (appended, read by header name like the class columns; `PRICELIST_HEADERS` / `_priceListNamedColumns_` / `_readPackages_` / `_validatePackage_` / `_writePackageRow_` / `_adminPackage_`). Empty = nothing locked, so current packages and prices are unchanged.
- Script Property `CLIENT_LOCK_ENABLED`; code default `LOCK_DEFAULT_ON = false` (`pt-scheduler/src`), swapped to `true` in the Library build by a `TEXT_SWAPS` entry in `build-lib.js` (`check-compat.js` `EXPECTED` entry for the one difference).

## Server (`src/KunciKlien.gs`, pure functions first)
- `_lockEnabled_()`: explicit property wins, else `LOCK_DEFAULT_ON`.
- `_lockEffective_(row, hasUpcoming, onHold)` → `{keys, expired}`: stored keys; plus `makan`, `latihan`, `progres`, `info` when marker `k1` is present, total > 0, used ≥ total, no upcoming booking and no hold. Used by every reader below.
- `LOCK_FN` (function → key): reuse the `PLAN_FN` member lists, plus `logMyWorkout`, `getMyWorkout`, `getMyProgram`, `logMyProgramDay`, `saveMyRoutine`, `deleteMyRoutine`, `copyRoutineToMine`, `uploadMemberPhoto`, `clientBookSchedule`, `clientRescheduleSchedule`, `clientBookRecurring`, `getMyContent`, `getMyClassGroup`, `leaveClassGroup`, `getMyMealToday`. Measurement functions and renewal / hold / profile functions are never listed.
- `_lockGate_(fn, args)`: in `doPost` right after `_planGate_` and in `XNK.run` (`xnk-library/lib-extra/LibApi.gs`). Switch off or not a member token → return. Else read the member from the token, compute effective locks, throw `_planError_`-style `Error('Fitur ini dikunci oleh coach.')` with `code:'locked'` (reason `expired` → "Paket habis. Perpanjang untuk membuka lagi."). `doPost` passes `code` through like `plan`.
- `getPortalMore` `part()` (has `row`): locked part → null (`nutrition` → `{enabled:false}`) through `LOCK_PARTS` (nutrition, foodLog, share, content, programGen, program, workout, classGroup, assessment-photos …). `getPortalBootstrap`: `shareEnabled`, `feedbackEnabled`, `info.latestAt` follow the locks; free-hours data omitted when `booking` is locked; `lockOn` and `profile.locks = {keys, expired}`. `getClientBundle` is **not** nulled (coach keeps access).
- Stamping: only the new-client branch of `_addMemberInternal_` (covers `addMember` and `registerNewClient`) writes column 49 (preset snapshot from the package). The renew branch never does.
- `_rmdIsOff_` / push: skip kinds of a locked feature (`makan-*` → `makan`; `pr` stays unless `latihan`).
- Admin: `setMemberLocks(token, memberId, list)` (write, `_bumpMember_`), `applyPackageLocks(token, packageId, memberIds, dry)` (owner-only bulk, dry run returns names). `savePackage` carries the field. `getAdminBootstrap.lockOn`. Lists: `tests/api-lists.js` (ADMIN + WRITE), `tools/build-api.js`, `COACH_FNS` `setMemberLocks: ['m','x']` only.
- Public `getPriceList` adds `locked: [...]` per package (labels only) when the switch is on.

## UI (real components only)
Reuse existing pieces; no new visual language.
- **Portal** `parts/app/28-kunci-klien.part`, theme `17-kunci-klien.part`: `window.myLocks`, `lockedOn(key)`. Locked tab / tile / FAB row stay in place with `.is-locked` (muted, small lock `icon('lock')`); the tap is intercepted and opens `#sheet-lock` (prefix `lk-`: title "<Fitur> dikunci", one line, **Hubungi coach** `wa.me` button, Tutup). Hooks: `pubTabs`, `buildChrome`, `navigate` (deep link opens the sheet), `clientPlus`, Saya tiles, `deskSayaHtml`, `shareOn`, `myFeedback.enabled`, `nutTabOn`. A server `locked` answer opens the same sheet. Expired shows a card on Hari ini with **Perpanjang** (opens `#sheet-renew`). `app/app.js` honours `more.nutrition.enabled` / `profile.locks`.
- **Panel:** client page Data tab card "Fitur klien" (rows like `reminderPrefsHtml`: `.kv` + `.toggle`, `optimistic({q:{mode:'admin', fn:'setMemberLocks'}})`, undo); ⋯ sheet row jumps to it; package sheet `#sheet-package` gets the "Kunci untuk klien baru" group; add-member sheet shows the package's locks; Klien list multi-select + "Terapkan kunci paket" (owner, confirmation with count and names); Pengaturan → Tampilan switch "Kunci fitur klien". Everything is hidden when `lockOn` is false or missing (older Library).
- Colours: `--danger` only for "Tidak termasuk" and "Paket habis". Text Indonesian, neutral.

## Safety
- No lock → old code path, unchanged output (tested with the harness and with the Library `check-compat`).
- Locks never reach Telegram, public answers other than the package labels, or `xnk_admin_cache`.
- Offline queue items rejected with `locked` follow the existing "rejected" path (badge, no retry loop).

## Findings from the real-UI prototype (2026-12-01, throwaway copy, not in the repo)
1. **Cache:** the Klien list and client card need each client's locks. Locks are not care data, so `getMembers` (via `_memberPublicProfile_`) may carry the **stored** keys and the admin cache may hold them; `expired` is computed only in the portal bootstrap and `getClientBundle`. (This replaces "never in `xnk_admin_cache`" above for the stored keys only.)
2. **Toggle polarity:** one convention everywhere: **on = the client has the feature**. The package sheet group is therefore "Fitur untuk klien baru" with the same on = open; stored value is still the locked list.
3. `profile.locks` = stored keys; the portal bootstrap's top-level `locks` = effective keys + `expired` (needs upcoming bookings and hold, which `_memberPublicProfile_` does not have).
4. Portal hooks: the prototype covered the screens with one scan by `data-view` / `onclick` plus wrappers on `navigate` and `handleFabClick`; the real build should prefer that over editing every builder, and keep server gating as the real protection.
5. The Pengaturan master switch sits near the top of Tampilan.

## Built (2026-12-01): deviations from the plan
- **Reschedule is part of `booking`.** The PRD said "cancel / reschedule" are never lockable, the Design listed `clientRescheduleSchedule` in `LOCK_FN`. The build follows the Design (the free hours are not sent while booking is locked, so rescheduling could not work anyway); the PRD line was corrected. The client still sees their own sessions in Jadwal and can contact the coach.
- **`uploadMemberPhoto` (profile photo) is not in `LOCK_FN`**: profile functions are never lockable.
- **`getPortalMore.lock`** (effective keys + `expired`) is added only when something is locked, so the standalone `app/app.js` can show a lock card; nothing changes for clients without locks.
- `getPortalBootstrap` always carries `lockOn` (false when off) so the browser can clear a stale `window.lockOn`; `locks`, `profile.locks` and `getMembers[].locks` exist only while the switch is on.
- The Klien-list bulk apply lives in the package sheet ("Terapkan ke klien lama…" → `#sheet-lockapply`: pick, dry run with count and names, confirm). The Klien list itself has no multi-select.
- The Kartu saya row disappears (not greyed) when `progres` is locked, because `shareEnabled` follows the lock.
- The `google.script.run` rollback path has no gate (like `_planGate_`); only `doPost` / `XNK.run` enforce. The static pages use `doPost`.
- Demo (2026-12-02): the switch is on by default in `demo-runtime.js` (fake Script Properties only; `LOCK_DEFAULT_ON` in `src` stays false). Default seed: Sari open (marker only), Dewi `makan`, Raka expired. `?kunci` = Sari without Makan and Latihan, `?habis` = Sari's package used up, `?semua` = the old demo with no locks.

## Cache (T-2808, T-2809)
- `getPortalMore` is cached as `pm:<id>:<day>:<ver>` plus a lock signature (`makan,latihan!` = effective keys, `!` = expired) that is empty for a client without locks, so their key is unchanged. `_lockState_` is computed before the key; it reads Schedules and holds only when `_lockMaybeExpired_` (marker `k1`, total > 0, used >= total), so "Paket habis", which changes with the clock and not with a write, never serves a stale part. `getClientBundle` (`cb:`) carries nothing that depends on locks (coach keeps every part), so its key is unchanged.
- `updateAppSettings` calls `_bumpMember_('*')` after the write only when `_lockEnabled_()` really changed (flush, then bump, like `hubPlan`); every client's cached parts are then recomputed.
- Parts of a locked feature are not built (`part()` returns null / `{enabled:false}`). Only `workout` and `program` are still computed when locked (`LOCK_PARTS_HIDE`), because the insight and the athlete card read them; the answer carries null for them.
- Cost of the gate: switch off = no read; switch on and no `k1` marker = one MemberData read through `_findMemberRow_`, no Schedules read; Schedules and holds are read only for a client who may be expired. Checked by `tests/client-lock.test.js`.
- The part-28 `MutationObserver` does nothing for a client without locks; with locks it reacts only to added *elements* (a text-only tick, such as the 1 s clock, no longer wakes it: 4x CPU throttle, 5 idle seconds = 0 paint passes, was 5) and repaints once per animation frame, idempotently. Idle and animation checks for a locked and an expired client are in browser-check section "Kunci klien".

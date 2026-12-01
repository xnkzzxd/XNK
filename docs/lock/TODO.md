# Phase AH — Feature lock (TODO)

Status: `[ ]` not started · `[~]` in progress · `[x]` done · `[-]` deferred or dropped.

- [x] T-2799 Owner approves **screenshots of the real app** (demo build with the change, light and dark, 390 px and desktop). Blocks T-2801 and later.
- [x] T-2800 Docs: this folder, README row, CLAUDE.md and Agent.md bullets (done with the plan; update when built).
- [x] T-2801 Server: `KunciKlien.gs`, column 49, `_lockEffective_`, `LOCK_FN`, gate in `doPost` and `XNK.run`, part nulling, bootstrap fields, reminder / push filter.
- [x] T-2802 Packages: PriceList column, `savePackage` chain, stamp in the new-client branch only, `setMemberLocks`, `applyPackageLocks`, api-lists, `Api.gs`, `COACH_FNS`, public package labels.
- [x] T-2803 Portal UI (+ `app/app.js`): lock look, `#sheet-lock`, expired card.
- [x] T-2804 Panel UI: client Data card, ⋯ row, package sheet, add-member note, bulk apply.
- [x] T-2805 Library and demo: `check-compat.js`, `build-demo.js`, Hub checks.
- [x] T-2806 Master switch `CLIENT_LOCK_ENABLED` (Pengaturan → Tampilan), `LOCK_DEFAULT_ON`, `build-lib.js` swap, tests (switch off = old behaviour; Library default on).
- [x] T-2807 Tests `tests/client-lock.test.js`, `coach-scope`, `cache-version`, browser-check section "Kunci klien".
- [x] T-2808 Cache fixes: `updateAppSettings` bumps every client version (`_bumpMember_('*')`) only when the master switch really changes; the effective-lock signature is part of the `pm:` key; locked parts are not built (tests in `client-lock.test.js`).
- [x] T-2809 Speed checks: gate read-count test, locked and expired idle / animation pass in browser-check, full browser-check and a 4x throttled phone run; note in Design.md.

Built 2026-12-01 on branch `ccr-4fd9b19f-qg05v4`. Browser-check section "Kunci klien" is in `tools/browser-check.js`. Deviations from the plan are listed at the end of [Design.md](Design.md).

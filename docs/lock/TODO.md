# Phase AH — Feature lock (TODO)

Status: `[ ]` not started · `[~]` in progress · `[x]` done · `[-]` deferred or dropped.

- [ ] T-2799 Owner approves **screenshots of the real app** (demo build with the change, light and dark, 390 px and desktop). Blocks T-2801 and later.
- [ ] T-2800 Docs: this folder, README row, CLAUDE.md and Agent.md bullets (done with the plan; update when built).
- [ ] T-2801 Server: `KunciKlien.gs`, column 49, `_lockEffective_`, `LOCK_FN`, gate in `doPost` and `XNK.run`, part nulling, bootstrap fields, reminder / push filter.
- [ ] T-2802 Packages: PriceList column, `savePackage` chain, stamp in the new-client branch only, `setMemberLocks`, `applyPackageLocks`, api-lists, `Api.gs`, `COACH_FNS`, public package labels.
- [ ] T-2803 Portal UI (+ `app/app.js`): lock look, `#sheet-lock`, expired card.
- [ ] T-2804 Panel UI: client Data card, ⋯ row, package sheet, add-member note, bulk apply.
- [ ] T-2805 Library and demo: `check-compat.js`, `build-demo.js`, Hub checks.
- [ ] T-2806 Master switch `CLIENT_LOCK_ENABLED` (Pengaturan → Tampilan), `LOCK_DEFAULT_ON`, `build-lib.js` swap, tests (switch off = old behaviour; Library default on).
- [ ] T-2807 Tests `tests/client-lock.test.js`, `coach-scope`, `cache-version`, browser-check section "Kunci klien".

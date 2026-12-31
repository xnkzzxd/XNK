# Tasks: Phase H (Keuangan)

Work items for [PRD.md](PRD.md), built as described in [Design.md](Design.md). Rules: [../Agent.md](../Agent.md).

- IDs start at **T-400**.
- Size: **S** ≈ under 2 h, **M** ≈ half a day, **L** ≈ a day or more.
- Status: `[ ]` todo · `[~]` in progress · `[x]` done. Tick the box in the same commit that finishes the task.
- One task = one commit (or a few), with tests passing. One sub-phase = one pull request.
- **Every UI task is done only when it also works on a phone:** 360–430 px, both themes, 44 px targets, the right keyboard, back gesture handled (main Design §8, PRD KM-1…KM-3).
- Build order: **H1 → H2 → H3 → H4**. Default = today's behavior: `FIN_ENABLED` and `FIN_PORTAL_VISIBLE` are off, reminder `tagihan` is off.

## H1: Data and server

Requirements: KU-1…4, BY-1…4, PG-1…3, KT-1…3, BH-1…3, MG-1, AR-1.

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-400 | **Schema and settings.** `_ensureFinanceSchema_` (Tagihan, Pembayaran, Pengeluaran, KategoriKeuangan with seeded categories), `_finSchema_` header maps, `FIN_*` properties through `updateAppSettings({finance})` with `_finValidate_` / `_finWrite_`; `getAppSettings` returns `finEnabled`, `finPortalVisible`, `finMethods`. | Kode.gs, tests/finance.test.js (new), tests/settings.test.js | — | M | Reads never create sheets; seeding is idempotent; an empty method list falls back to the default; every admin finance call is refused while off. |
| [x] | T-401 | **Bill on transaction + migration.** `_billFromTransaction_` called from every `Members` log append path (new client, renewal, renewal-request approval) when on; `_migrateFinance_` under the lock (old rows become Lunas, sets `FIN_MIGRATED`). | Kode.gs, tests/finance.test.js | T-400 | M | One transaction = one bill; while off no bill and `_revenueSummary_` unchanged; migration run twice gives `created: 0`. |
| [x] | T-402 | **Payments CRUD and status.** `getBills`, `getBillDetail`, `saveBillAdjust`, `savePayment` (create/update, overpayment refused), `_billTotals_`, status cache rewrite. | Kode.gs, tests/finance.test.js, tests/security.test.js | T-401 | M | Lunas/DP/Belum bayar correct with discount and instalments; `total` change without `alasan` refused; Indonesian errors. |
| [x] | T-403 | **Expenses and categories CRUD.** `saveExpense`, `getExpenses`, `saveFinanceCategory`, `deleteFinanceCategory` (refused when used), "Pemasukan lain" payments without a bill. | Kode.gs, tests/finance.test.js, tests/security.test.js | T-400 | M | Filters by month/category work; inactive categories hidden from editors but kept on old rows. |
| [x] | T-404 | **Archive and restore.** `archiveFinanceItem` / `restoreFinanceItem` for bill, payment and expense (a bill cascades to its payments); archived rows are left out of totals. | Kode.gs, tests/finance.test.js, tests/security.test.js | T-402, T-403 | S | No row is ever deleted; restore brings totals back exactly; who and when are recorded. |
| [x] | T-405 | **Coach share and summary.** `COACH_HEADERS` + `Bagi Hasil Tipe/Nilai` via `_ensureCoachSchema_`, `saveCoachShare`, `_coachShare_` (persen on fully-paid bills, sesi on completed sessions), `_financeSummary_`, `getFinanceOverview` (KPIs, 6-month series). | Kode.gs, tests/finance.test.js, tests/coach.test.js, tests/security.test.js | T-402, T-403 | M | Empty share = persen 65 (today's numbers); month boundaries in WIB; Tunggakan = Σ remaining; sesi count equals `getCoachHub`. |

## H2: Panel UI

Built. Deviations from [Design.md](Design.md): the coach share fields live in **Pengaturan → Keuangan** (per-coach rows), not in the coach profile sheet; the Pengaturan section uses immediate toggles and buttons (no save bar) so it can be reached while the feature is off; payments and expenses are archived from their edit sheet, with **Pulihkan** in the Arsip filter (no undo toast); the proof photo is shown by a **Lihat bukti** button, and the 📎 mark appears in lists.

Requirements: G31, G32, KM-1…3.

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-410 | **Keuangan page and KPIs.** `NAV.admin` entry (when on), `TITLES.finance`, view markup, month stepper, `.kpi-grid`, `.bars`, `.seg` tabs, skeletons, pull to refresh; dashboard `#kpi-revenue-tile` becomes "Keuangan bulan ini" when on. | Index.html, App.html, Theme.html (only if a small layout rule is missing) | T-405 | L | Off = dashboard and nav exactly as today; on a phone the page needs no sideways scroll; first screen is one server call. |
| [x] | T-411 | **Bills list and detail.** Filter chips (Semua/Belum/DP/Lunas/Arsip), search, `.list-item` rows with status pill, `openDetail` with `.timeline`, sticky foot WA Tagih / Lunasi / + Bayar, ⋯ menu. Desktop two-pane. | App.html, Index.html | T-410, T-402 | L | Back gesture: sheet → detail → page; WA text uses the template; status words always visible. |
| [x] | T-412 | **Payment and expense sheets.** `#sheet-payment`, `#sheet-expense`, live thousand separators, method/category chips, date default WIB, inline errors, undo-archive toast; two new tiles in `#sheet-quick`. | Index.html, App.html | T-411, T-403, T-404 | M | Numeric keypad on phones, inputs 16 px, sticky Simpan above the keyboard; a payment from the quick sheet picks the right bill. |
| [x] | T-413 | **Pengaturan → Keuangan.** `SET_SECTIONS` entry, toggles, methods chips, category rows (rename, reorder, active, delete-when-unused), "Sinkronkan transaksi", confirm on first enable showing the migration result. | App.html, Index.html | T-400, T-401, T-403 | M | Per-section save and dirty tracking like other sections; Batal restores; works at 360 px. |
| [x] | T-414 | **Coach share field** in `#sheet-coach-profile` (`.seg` Persen/Per sesi + value), hidden while off. | App.html, Index.html | T-405 | S | Saved value shows again after reload; validation errors inline. |
| [x] | T-415 | **Browser checks for H1–H2**: page, sheets, settings, phone 360/390 in both themes, desktop two-pane. | tools/browser-check.js | T-410…T-414 | S | Passes; the existing checks still pass. |

## H3: Reports, proofs, reminder

Built. The `tagihan` reminder uses a fixed 3-day age and the standard hour/template controls in Pengingat Klien (no separate days setting).

Requirements: LP-1…4, BK-1…2, RM-1.

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-420 | **Laporan tab and CSV.** Arrears list (oldest first), per-category `.hbar`, coach share `.kv`; `exportFinanceCsv` (BOM, `;`, quoting) and a Blob download with a date range. | Kode.gs, App.html, Index.html, tests/finance.test.js, tests/security.test.js | T-411 | M | CSV opens correctly in Indonesian Excel; the arrears sum equals the KPI. |
| [x] | T-421 | **Proof photos.** Private folder "XNK Keuangan" (`FIN_PROOF_FOLDER_ID`), `uploadFinanceProof` (replace and trash the old file), `getFinanceProof` as a data URL; photo field in both sheets; 📎 in the timeline. | Kode.gs, App.html, Index.html, tests/finance.test.js, tests/security.test.js | T-412 | M | No link sharing ever set (test on the fake Drive); a member token is refused. |
| [x] | T-422 | **Reminder `tagihan`.** Job in Reminder.gs (open bills older than N days, one message, `wa.me` button per client, editable template, preview, Kirim tes); row in Pengingat Klien. Off by default. | Reminder.gs, Kode.gs, App.html, tests/reminder.test.js | T-402 | M | Nothing is sent while off; the message has only first name, package and remaining amount; retried on failure like other jobs. |

## H4: Portal

Requirements: PT-1…3.

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-430 | **`getMyBills`.** Member ID from the token only; `[]` while `FIN_PORTAL_VISIBLE` is off; exact key list. | Kode.gs, tests/finance.test.js, tests/security.test.js | T-402 | S | Key-list test passes; another member's ID in the arguments is ignored. |
| [x] | T-431 | **Portal "Tagihan" card** on Beranda (read-only), plus a browser check at 360/390 in both themes. | App.html, Index.html, tools/browser-check.js | T-430 | S | The card is absent when off or empty; there is no button and no proof photo. |

## H5: Speed (2026-11, coaches' complaints)

Complaints: the page is slow to open, the bill detail is slow, Lunasi is slow, and refresh reloads everything. Design §3.2 "Speed".

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-440 | **`getFinancePage`**: one admin read for the whole page, each sheet read once (`_readMemo_`), server cache keyed by the finance version (`_finVer_` / `_bustFin_`). | Keuangan.gs, api-lists.js, Api.gs, tests/finance.test.js | — | M | One call; at most one read per finance sheet; a repeat is a cache hit; every writer moves the version. |
| [x] | T-441 | **Lighter writes**: `_finEnsure_` at most every 6 h, `savePayment` reads once and returns the bill totals, finance writers bump only the bill owner. | Keuangan.gs, tests/finance.test.js | — | S | `savePayment` ≤ 6 reads (was 19); income without a bill bumps no client. |
| [x] | T-442 | **No wipe**: render from memory, quiet stale-while-revalidate, the device copy `xnk_fin_cache` (cleared on logout), `getAdminMore.finVer`. | part 14, part 03, Kode.gs | T-440 | M | `updateUI` never shows skeletons once data exists; reopening shows the copy at once. |
| [x] | T-443 | **Instant detail and payment sheet** from the page data. | part 14, part 01 (`refreshDetail` bill) | T-442 | S | No `getBillDetail` / `getFinanceCategories` call for a bill in the page data. |
| [x] | T-444 | **Instant Lunasi / Bayar / expense / archive** with undo; one quiet reload afterwards. | part 14 | T-442 | M | The bill shows Lunas before a slow server answers. |
| [x] | T-446 | **Prepared in the background + photos without waiting** (owner 2026-11-25): `finPrefetch` after `getAdminMore`; a payment / expense with a proof photo shows at once and the photo uploads after the save (memory only, `beforeunload` warns while one is uploading); `pagehide` releases the tab's sync lease so the first save after reopening does not wait 20 s. | part 14, part 03, part 01, tools/browser-check.js | T-444 | S | The first tap on Keuangan is already filled; an expense with a photo shows at once and the photo arrives. |
| [x] | T-445 | **Refresh scope**: pull to refresh on Keuangan loads Keuangan only; queued finance saves call `finStale`, not a full reload. Browser check "Keuangan cepat". | part 03, part 01, tools/browser-check.js | T-442 | S | No `getAdminBootstrap` / `getAdminMore` on a pull in Keuangan. |

## H6: New Keuangan UI (2026-11, approved by the owner from screenshots)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-450 | **Sections and filters**: Tagihan / Pengeluaran / Laporan as one black segment bar (`.fin-seg`); filters as light text tabs with counts (`.fin-filt`, `finCount`); on desktop the bar and the search box share one row. | part 14, theme 04 | T-442 | S | The owner's circled areas are gone (two pill rows, empty space on the right). |
| [x] | T-451 | **One-tap Lunasi with a confirmation** (`#sheet-fin-lunas`, `finLunas` / `finLunasGo`): amount = remaining, method must be picked, "Ubah detail" opens the full form; from the detail panel and from each unpaid row. | part 14, Index.html | T-444 | S | "Ya, lunasi" is disabled until a method is picked; the bill shows Lunas at once. |
| [x] | T-452 | **Search and status groups**: name search (every word, any order, focus kept), groups Telat (> 3 days, like the Tagihan reminder) / Belum bayar / DP / Lunas with count and total. | part 14, theme 04 | T-442 | S | Late bills come first; search filters by name. |
| [x] | T-453 | **Compact phone head**: 2×2 KPI tiles without icons; the 6-month chart moves to the Laporan tab on phones (a fold on desktop), so the first bill is visible at 390×844. | part 14, theme 04 | — | S | The first bill is visible without scrolling. |
| [x] | T-454 | **Two panels on desktop (≥ 1024 px)**: the top row opens on the right by itself, ↑/↓ moves between bills. | part 14 | T-443 | S | Browser check "Keuangan · UI gelombang 2". |
| [x] | T-455 | **Client history** in the bill panel (packages, total paid, all remaining, other bills, Halaman klien), **swipe left** on phones (WA tagih / Lunasi), **richer report** (vs last month, payment methods, average days to paid). | part 14, theme 04 | T-442 | M | All from the page data, no new server call. |

## H7: Keuangan upgrade, Wave 1 "new look + base" (2026-12-13, owner's plan, 5 waves)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-460 | **Mac-style page**: sections Ringkasan / Tagihan / Pembayaran / Pengeluaran / Analisis as a grouped sidebar list (`FIN_SECTIONS`, like Pengaturan), one pane with month switcher; phone = list, then sub-page with back (`bkState({xnkFin})`); filters are a select, no chips in the list. | part 14, theme 25 | — | M | Browser check "Keuangan" sections. |
| [x] | T-461 | **Signature dark card** on top (`.card-ink.fin-hero`): Masuk this month, Belum dibayar, Telat, Laba (full plan only), buttons Catat bayar + Tagih. | part 14, theme 25 | T-460 | S | Card shows on phone and desktop, light and dark. |
| [x] | T-462 | **Due date**: Tagihan column Q `Jatuh Tempo` (bill date + `FIN_DUE_DAYS`, default 3, 0–60), editable per bill; `lateDays` replaces "> 3 days old". | Keuangan.gs, part 14 | — | S | `tests/finance.test.js`. |
| [x] | T-463 | **Coach pay details**: bank, number, name (`FIN_PAY_BANK/NO/NAME`) and a private QRIS image (`uploadPayQris` / `deletePayQris` / `getPayQris`, Drive file in the proofs folder, data URL only). Shown to clients in Wave 3. | Keuangan.gs, part 14 | — | S | `tests/finance.test.js`. |
| [x] | T-464 | **Plan gate `financeBasic`** (every tier): bills, payments, pay details; `finance` (Pro 30+) keeps expenses, profit, reports, CSV, proofs. Same rows in `hub-harga.js` and XNK HQ. | Plan.gs, Pusat.gs, hub-harga.js | — | S | `tests/plan.test.js`. |

## H8: Keuangan upgrade, Wave 2 "CRUD" (2026-12-14)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-470 | **Manual bills** (single session, extra, merch): `saveManualBill` (new + full edit; empty Transaksi ID = manual, title in Nama Paket, client only from the caller's own clients), `deleteBill` (manual and no payment at all; else archive). Sheet `#sheet-fin-nb` (prefix `fin-nb-`), **+ Tagihan** in the bill list, ⋯ on a manual bill opens the same sheet. | Keuangan.gs, part 14 | — | M | `tests/finance.test.js`. |
| [x] | T-471 | **Bulk actions**: `bulkFinanceBills(token, 'lunas' \| 'arsip', ids ≤ 50, {method, date})`, one lock, skips paid / archived / other coach's bills. **Pilih** in the bill list → checkboxes + sticky action bar (Tagih, Arsip, Lunasi); Lunasi sekaligus asks one method; Tagih = one wa.me button per client (`#sheet-fin-wa`). | Keuangan.gs, part 14, theme 25 | — | M | finance + coach-scope tests, browser check. |
| [x] | T-472 | **Recurring expenses** (Pro 30+): sheet `PengeluaranRutin`, Pengeluaran columns `Rutin ID` + `Bulan Rutin`; `_finRecurRun_` makes one row per rule and month on its day (1–28, catch up ≤ 3 months, an archived month is never made again), run daily by `runReminderTick` (05:00, `keuangan-rutin`) and once a day from `getFinancePage`; `get/save/deleteRecurringExpense`. UI: "Ulangi tiap bulan" in the expense sheet, list "Rutin tiap bulan" under Pengeluaran, edit sheet `#sheet-fin-rt`. | Keuangan.gs, Reminder.gs, part 14 | — | M | `tests/finance.test.js`. |
| [x] | T-473 | **No chips** in finance sheets: method and category are selects (payment, Lunasi, expense, bulk). | Index.html, part 14 | — | S | browser check. |

## H9: Keuangan upgrade, Wave 3 "client pays" (2026-12-14)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-480 | **Portal shows bills + pay info**: bills go to the portal when `FIN_PORTAL_VISIBLE` **or** the coach's pay info is filled (`_finPortalOn_`); bill view adds `id`, `due`, `lateDays`, `canPay`, `claim`. Member `getMyPayInfo` (bank, number, name, QRIS as a data URL; only with an open bill). | Keuangan.gs | T-463 | S | `tests/finance.test.js`. |
| [x] | T-481 | **Client sends proof**: sheet `BuktiBayar` (status `menunggu` → `diterima` / `ditolak`), member `submitMyPayProof` (own bill, amount ≤ rest, private Drive file, a new proof replaces the waiting one), coach alert type `bayar` (push group `bayar`). A proof alone never changes the bill. | Keuangan.gs, Notif.gs | T-480 | M | `tests/finance.test.js`. |
| [x] | T-482 | **Coach checks**: `getFinancePage.claims`, admin `getPayClaimProof`, `decidePayClaim(token, id, 'terima' \| 'tolak', {method, date, amount, reason})`: Terima = Pembayaran row with the client's photo; Tolak = reason, photo trashed; client push group `tagihan`. Coaches see only their own (`_scopeFinRows_`). | Keuangan.gs, Lingkup.gs, Push.gs | T-481 | M | finance + coach-scope tests. |
| [x] | T-483 | **UI**: portal bill line + **Bayar** in the black package card (Hari ini) and Paket saya rows, sheet `#sheet-kp` (prefix `kp-`, same look as `#sheet-pp`); panel **Perlu dicek** under the dark card + a row in the bill panel, sheet `#sheet-fin-cek` (Terima / Tolak). No Dashboard card (owner's rule). | parts app 35 + theme 26, Index.html | T-482 | M | Screenshots phone + desktop, light + dark. |

## H10: Keuangan upgrade, Wave 4 "invoice, receipt, reminders" (2026-12-15)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-490 | **Invoice number** (owner's choice: `INV-2026-0001`, per account, restarts each year by bill date; receipt `KW-` + same number): Tagihan column R `No Invoice`, given at creation (`_finNextNo_`), old bills numbered once by date (`_finNumberBills_` from `getFinancePage` / `runReminderTick`). | Keuangan.gs, Reminder.gs | — | S | `tests/finance.test.js`. |
| [x] | T-491 | **Invoice + receipt on the device**: A4 canvas (brand, coach, client first name, items, discount, payments, black amount card with status tag, Bayar ke + QRIS on an open invoice), PDF through `pdfFromJpegs`. Coach: row in the bill panel → `#sheet-fd` (Invoice / Kuitansi for a DP bill, PDF, Kirim WA). Client: icon on each Paket saya bill row → Unduh PDF / Bagikan. Full Keuangan only; Free / Starter see a locked Pro row. | part 36, theme 27, Index.html, part 14, part 35 | T-490 | M | Browser check "Keuangan" (invoice), screenshots. |
| [x] | T-492 | **Client push `tagihan`**: `tagihan-baru` 30 min after a bill (still unpaid), `tagihan-ingat` on the due day and every 3 days after (max 3) at the bill reminder hour; skipped for pending proofs, held clients, bill reminders off; Pro 30+ only (`_planPushOk_`). Tap = pay sheet (`?buka=tagihan`). | Keuangan.gs, Push.gs, Plan.gs, part 15, part 03 | — | M | `tests/finance.test.js`. |
| [x] | T-493 | **Coach WhatsApp digest** uses the due date (past due), skips pending proofs and held / switched-off clients. Price row: "Keuangan lengkap: pengeluaran, laba, invoice, laporan, CSV". | Reminder.gs, hub-harga.js | — | S | finance + plan tests. |

## H11: Keuangan upgrade, Wave 5 "Analisis + renewal money" (2026-12-15)

| | ID | Task | Files | Depends | Size | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| [x] | T-495 | **Analysis numbers on the server**: `src/KeuanganAnalisis.gs`, pure `_finAnalysisCalc_` (every number in `FIN_AN`) + `_finAnalysis_` → `getFinancePage.analysis` (null without full Keuangan, `{error}` on failure). Trend = 12 months + same month last year (`partial` for the running month); cash = bills due in 30 days + renewal money − usual costs (avg of 3 full months or active recurring, the larger); client value over 12 months (top 5 + share, top 3 packages, late payers). | KeuanganAnalisis.gs, Keuangan.gs | — | M | `tests/finance-analysis.test.js`. |
| [x] | T-496 | **Renewal money**: active clients (completed session in 60 days or upcoming) of the caller's scope with ≤ 2 sessions left, not on hold, value = current package price; no phone numbers in the answer. | KeuanganAnalisis.gs | T-495 | S | finance-analysis tests. |
| [x] | T-497 | **UI**: part 38 + theme 29: Analisis tab opens with Uang perpanjangan (row = Perpanjang, WA icon = polite renew text), Laba 12 bulan (bars, minus in red), Kas 30 hari, Nilai klien; one sentence each. Ringkasan: top 3 renewal rows; dark card gets **Perpanjangan** (full only). Demo `?keuangan` seeds 12 months. | parts app 38 / 14, theme 29, demo-runtime.js | T-495 | M | Browser check "Keuangan" (Analisis), screenshots. |

The upgrade plan (5 waves) is complete.

## H12: Keuangan ringkas (2026-12-26, tasks T-3800+)

Why (Zan, 26 Dec): "it still feels like we just dump it all here and then expect the user to scroll down into the abyss".
Measured on a phone (390 × 844, 6 sample clients): Ringkasan 2.4 screens, Analisis 4.7; unpaid bills are listed in three places.

Zan's 20 interview answers:

1. Used equally for: who owes me, how much I made, recording money. One short block each.
2. First screen on a phone = **one screen, no scrolling**, however many clients.
3. Dark card: Masuk big, Laba and Belum dibayar small.
4. Under it one row per kind of job (max 4): Cek bukti bayar, Telat, Jatuh tempo minggu ini, Perpanjangan. Count + total; empty rows hide.
5. A job row opens a sheet with only those clients.
6. Three pages: **Tagihan, Transaksi, Laporan**. Transaksi = in and out in one list by date (Semua / Masuk / Keluar).
7. Laporan = profit chart, then rows with one number each; a row opens its own page.
8. Out of Laporan: Daftar tunggakan, Uang perpanjangan, Metode bayar, Sampai lunas (data stays).
9. Tagihan: full-width switch Telat / Belum bayar / Lunas.
10. Unpaid row: WA and Lunasi as two small icons.
11. Card buttons: Uang masuk, Uang keluar.
12. Uang masuk: pick an unpaid client (search) → amount filled in → method → done; Pemasukan lain at the bottom.
13. Uang keluar: amount + category; the rest under Lainnya.
14. Laptop: jobs left, names of the chosen job right, always open. After the first screenshots Zan picked layout A: the 6-month chart under the jobs, the latest transactions under the names.
15. Monthly target as a thin bar on the card, hidden until set.
16. It is separate from the estimate target in Beranda Coach (counts money received).
17. Eye button hides every amount in Keuangan, remembered on the device.
18. Remember the last WA reminder per bill ("Ditagih 3 hari lalu"); not yet reminded first.
19. Bill detail: Sisa big with a paid bar, buttons near the top, other numbers in one line, client history folded.
20. Free / Starter: only what they have + one locked row "Laporan & pengeluaran · Pro".

Defaults chosen by Claude (say so if Zan asks): a bill with a proof waiting is only in Cek bukti bayar, not in Telat; "minggu ini" = due within 7 days; the target shows only to the account owner.

| | ID | Task | Done when |
| --- | --- | --- | --- |
| [x] | T-3800 | **First screen**: part `ringkasan-keuangan`, dark card (3 numbers, eye, target bar, Uang masuk / Uang keluar), job rows, three page tiles on phones; job sheet `#sheet-fin-job`; two panes from 768 px. `FIN_TARGET` (settings `finance.target`, `getFinancePage.target`, owner only). | Fits 390 × 844 with all 4 jobs; Zan approves the screenshots. |
| [x] | T-3801 | **Transaksi**: one list from payments + expenses, by day, switch Semua / Masuk / Keluar, Rutin behind one row, Arsip in the menu. | One page replaces Pembayaran and Pengeluaran. |
| [x] | T-3802 | **Tagihan**: switch Telat / Belum bayar / Lunas, low rows with two icons; search and Pilih stay; Arsip in the menu. | ≥ 8 bills on one phone screen. |
| [x] | T-3803 | **Laporan**: chart + rows, one page per report (sheet on phones), four reports removed. | Fits one phone screen. |
| [x] | T-3804 | **Uang masuk / Uang keluar** short forms. | A payment for an open bill = 3 taps after opening. |
| [x] | T-3805 | **Last reminder**: Tagihan column `Ditagih Pada` (appended), admin `markBillReminded` (write, coach scope), shown on rows, not yet reminded first. | Tests in `finance.test.js`, `coach-scope.test.js`. |
| [x] | T-3806 | **Bill detail** short. | Buttons visible without scrolling on a phone. |
| [x] | T-3807 | Eye button on every Keuangan amount, Free / Starter pass, both languages, browser-check, docs, "Yang baru". | All checks green, Zan approves all screenshots before the merge. |
| [x] | T-3808 | Phones: the title Keuangan has 16 px above the dark card (was 4 px, it looked cut off; owner, 2027-01-01). | Browser check, owner approved the screenshot |

## After H

- Update [../Agent.md](../Agent.md) §7, `apps-script/README.md` (Indonesian) and the root `README.md`, and tick the boxes above.

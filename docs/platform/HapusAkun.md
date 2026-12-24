# Hapus akun, Unduh data saya, Minta perbaikan data (T-3187)

Decisions: D107, D116, D117, D118 in [Open.md](Open.md). Server: `apps-script/pt-scheduler/src/HapusAkun.gs`. Browser: `parts/app/33-permintaan-data.part`, `parts/theme/22-permintaan-data.part`, sheet `#sheet-dq` (prefix `dq-`). Tests: `tests/hapus-akun.test.js`.

## Switches (Script Properties)

| Property | Default | Effect |
| --- | --- | --- |
| `DATA_REQUESTS_ENABLED` | off in the code; **on for every coach on the engine since 2026-12-24**, new sign-ups included | The whole feature. Off = no "Data & privasi" group in Saya, no Dashboard card, every function answers "Fitur ini belum dinyalakan." |
| `HAPUS_AKUN_LIVE` | off | Real deletion. Off = a coach's confirmation marks the request `siap` and day 30 only emails the owner; nothing is deleted. The owner turns it on after approving the first real deletion (D107). |

## Client (portal → Saya → Data & privasi)

- **Unduh data saya**: `exportMyOwnData(memberToken)` (read only, one call, throttle 20 s) returns the client's own rows from every sheet in `HAPUS_PLAN` plus their MemberData row; the browser builds the .xlsx with `window.xlsxBlob` (part 18). Left out: `Kunci Link` (login key), the coach's private working notes (`Catatan Privat`, `Perhatian`, `Perhatian Ditunda`, session `RPE` and `Catatan Pribadi`), Drive file IDs, `PushSubs`, `ClassGroups` (other clients) — see `SALINAN_OMIT` / `SALINAN_SKIP`.
- **Minta perbaikan data**: `requestMyDataFix(text)` (5–500 characters, one open request at a time). The coach has 72 hours. Telegram gets the first name only, never the text.
- **Hapus akun**: the client reads what goes and what stays, types HAPUS, and `requestMyDeletion('HAPUS')` opens a request; `cancelMyDeletion` withdraws it until it runs.

## Coach (panel → Dashboard → Permintaan data)

The card shows only while something waits (`getAdminBootstrap.dataRequests`, never stored in `xnk_admin_cache` because the correction text can hold personal data). A coach sees only their own clients.

- Perbaikan data: read the request, open the client page, fix it, **Sudah diperbaiki** (`closeDataRequest`, queued save).
- Hapus akun: the sheet shows what will go (`previewMemberDeletion`), the coach types HAPUS and confirms (`confirmMemberDeletion`, waits for the server because it cannot be undone).

## What deletion does

Per `HAPUS_PLAN`: the client's rows go from every client sheet (progress, photos, workouts, food, program, notes, tasks, holds, renewals, push devices, **ratings and package evaluations** (D117)); future sessions go; finance rows, the transaction log and past sessions stay with one `HAPUS-…` id and no name, number or notes; class groups drop the member; photos and payment proofs go to the trash (storage trash purged after 30 days, old Drive copies via push-back). The shared cache is busted, so the coach's public rating updates at once. A new sheet with client data must join `HAPUS_PLAN` or `HAPUS_SKIP` (tested).

## Timeline (daily at 04:00 WIB, `runDataRequestJob_`)

Day 7 and day 25: coach reminder (Telegram). Day 28: email to the owner. Day 30: deleted automatically when `HAPUS_AKUN_LIVE` is on, otherwise an email to the owner.

"The owner" above is the coach whose account it is, and a coach on Free gets no email. So since 2026-12-24 XNK HQ also emails the platform owner: its daily check (06:00 WIB, `deletionRemind` in `adapters/hq.js`) lists every coach's deletion requests that are still open on day 28, once per request, with the coach, the date and the request ID but no client name.

## Demo

`xnk.my.id/demo/?datareq` (panel) and `?klien&datareq` (portal) turn the feature on with two waiting requests.

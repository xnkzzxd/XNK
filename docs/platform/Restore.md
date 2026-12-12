# Restore a coach from a nightly backup (T-3134)

Supabase Free has no backups. Every night, after the copy back (T-3126), the coach's old Apps Script project copies its
Sheet into the owner's Drive: `XNK Backup/<coach>/Malam/<coach> <date>` (last 8 kept). Script Properties are not in
the copy; they live in the old project itself (the copy back keeps them current).

## Steps (owner, about 15 minutes)

1. In Drive, open `XNK Backup/<coach>/Malam` and pick the copy to restore. Copy its id from the address bar
   (`https://docs.google.com/spreadsheets/d/<id>/edit`).
2. Open the coach's old Apps Script project → run `setupMoveSource('<id>')`. From now on `moveExport` reads that copy.
3. On the production project, if the coach is live: put the old system in read-only first (Design §5 step 2).
   The engine refuses to replace a live coach (`XNK_LIVE=true`); Claude clears that flag for the restore only.
4. Claude runs the engine's `_import` for that coach with `{"replace": true}` and checks the answer: every sheet
   `same: true`, properties `same: true`.
5. Run `setupMoveSource('')` in the old project, so `moveExport` and the next nightly copy use the coach's own Sheet
   again. Set `XNK_LIVE=true` again and turn read-only off.

## Rehearsal (before the owner's move)

Same steps against `xnk-test` with tenant `restore-test`. Nightly copies start only after a coach's move, so the
rehearsal uses a Drive copy of the owner's live Sheet (File → Make a copy) as the backup. Nothing on the live site or
in production changes. Result goes into STATUS.md.

## Monthly drill (T-3187, D108)

Automatic, on `xnk-test`, nothing to do by hand once set up:

- On days 1–3 of each month pg_cron job `xnk-drill` (`apps-script/platform/adapters/drill.sql`) calls `.../xnk-engine/_drill`
  every 10 minutes. From 09:00 WIB the engine picks the next coach (name order, one per month) among the Vault entries
  `xnk_move_<coach>` of xnk-test, reads that coach's newest copy in `XNK Backup/<coach>/Malam` through `moveExport`
  `{backup: 'latest'}` (the old project's `MOVE_EXPORT_SRC` is not touched), loads it into tenant `restore-test`
  without triggers, compares every sheet (rows + checksum), drops the tenant again and emails the owner (Vault
  `xnk_owner_email`, Resend key of xnk-test): coach, copy name and age, sheets, rows, clients, mismatches.
- It fails (email says GAGAL) when a sheet differs, the copy is older than 2 days (nightly backup stopped), there is
  no copy yet, or the copy does not finish in 30 calls.
- Run one now: `select net.http_post(<engine_url> || '_drill', '{"force": true}'::jsonb, '{}'::jsonb, jsonb_build_object('Content-Type','application/json','x-xnk-cron', <cron secret>))`
  on xnk-test, repeated while it answers `did: "wait"`.
- Setup per project (once): engine deployed with this code, `drill.sql` run, `xnk_move_<coach>` copied into xnk-test
  Vault (same value as on xnk-prod).

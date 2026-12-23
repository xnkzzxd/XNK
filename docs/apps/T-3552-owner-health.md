# T-3552 System health in XNK HQ

**Model:** Sonnet 5.6, high · Decision O6

A page **Kesehatan** in `/adminxnk`, one call `hqHealth(token)`, owner only.

| Card | Shows | Source |
| --- | --- | --- |
| Status | one sentence: all fine, or what needs you | the rows below |
| Errors | last 24 hours and 7 days, by function and coach | `usage_errors` |
| Clock | last run of the 5-minute tick and the daily checks | `pg_cron` run details, `hq_settings` |
| Backups | last good backup and its age per coach | the backup job's own record (find it first; if there is none, add one) |
| Versions | engine commit, site build, app versions, what waits to go live | engine constant, site build stamp, `version.json` |
| Use | requests, storage and database size against the plan limits | `capacity()`, `usage_daily` |
| Notifications | devices, sent, failed | `pushView` |

- Numbers and function names only. No client names, no message text, no secrets.
- Thresholds live in one constant. Red only when action is needed.
- **Alert:** one push or email to Zan when the clock stops for 20 minutes, a backup is older than 48 hours, or errors jump. Off until Zan
  turns it on.

## Done when

- [x] Tests in `platform/tests/hq2.test.js`: owner only, empty database, each red state. `hq-check.js` covers phone and laptop.
- [x] A stopped clock is noticed (tested with a fake time).

## Start prompt

> Build T-3552 from docs/apps/T-3552-owner-health.md on a branch from `claude/six-apps`. Read docs/apps/README.md and docs/platform/HQ2.md first.

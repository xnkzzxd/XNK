# apps-script/platform — the new engine (Phase V)

The same server code as today (`../pt-scheduler/src/*.gs`, never copied or edited here) running on
Supabase Edge Functions, with Postgres in place of Google Sheets. Plan: [docs/platform/](../../docs/platform/README.md).
Rule #1: the screens stay exactly the same. Rule #2: the old Apps Script system keeps running.

| Folder | What | Task |
| --- | --- | --- |
| `spike/` | The first proof: Hari ini on an Edge Function with demo data (throwaway). | T-3110 |
| `adapters/` | `google.js` (Google services over a snapshot), `engine.js` (load → run → save, locks), `memory-store.js`, `pg-store.js`, `schema.sql`, `files.js` (photos and proofs in Supabase Storage), `storage.sql` (its buckets), `cron.js` + `cron.sql` (timed jobs), `push.js` (Web Push), `move.js` (copy a coach in: pull, load, verify), `mail.js` (Resend), `live.js` (Realtime "changed" signals after every save, T-3184). | T-3111, T-3120–T-3123 |
| `tools/` | `gs-source.js` (all `src/*.gs` joined), `pixel-diff.js` (Rule #1: 42 screens old vs new engine; `SELF=1` = old vs old), `build-worker.js` (bundle `src/*.gs` + adapters), `measure.js` (time every API function, T-3124), later the copy tools. | T-3112, T-3124, T-3125 |
| `worker/` | `index.ts` = the Edge Function `xnk-engine` (deploy with the pinned commit of `out/`). | T-3112 |
| `out/` | `worker.js` + `demo-seed.json` from `tools/build-worker.js` (committed so the function can fetch them; rebuild before a deploy). | T-3112 |
| `tests/` | `npm ci` in this folder, then `node --test apps-script/platform/tests/*.test.js`; set `XNK_PG_URL` to also run the Postgres tests (CI job `platform (new engine)` starts Postgres 16). | T-3103+ |

Rules for this folder:
- Edit server behaviour only in `pt-scheduler/src`; this folder only provides the Google services.
- No secrets in code: Supabase keys come from the function's environment, never from files.
- Demo or fake data only until the cutover tasks (Wave 3+).

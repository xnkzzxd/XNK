# apps-script/platform — the new engine (Phase V)

The same server code as today (`../pt-scheduler/src/*.gs`, never copied or edited here) running on
Supabase Edge Functions, with Postgres in place of Google Sheets. Plan: [docs/platform/](../../docs/platform/README.md).
Rule #1: the screens stay exactly the same. Rule #2: the old Apps Script system keeps running.

| Folder | What | Task |
| --- | --- | --- |
| `spike/` | The first proof: Hari ini on an Edge Function with demo data (throwaway). | T-3110 |
| `adapters/` | `SpreadsheetApp`, `PropertiesService`, `CacheService`, `LockService` … on Postgres. | T-3111 |
| `tools/` | `build-worker.js` (bundle `src/*.gs` + adapters), later the copy tools. | T-3112, T-3125 |
| `tests/` | `node --test apps-script/platform/tests/*.test.js`, CI job `platform (new engine)`. | T-3103+ |

Rules for this folder:
- Edit server behaviour only in `pt-scheduler/src`; this folder only provides the Google services.
- No secrets in code: Supabase keys come from the function's environment, never from files.
- Demo or fake data only until the cutover tasks (Wave 3+).

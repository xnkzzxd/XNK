# Phase V spike (T-3110)

The real server code (`pt-scheduler/src/*.gs`) running on a Supabase Edge Function, with the demo data.
Results and numbers: [docs/platform/STATUS.md](../../../docs/platform/STATUS.md).

- `build-spike.js` → `out/bundle.js`: `src/*.gs` + the fake Google services and demo seed from
  `pt-scheduler/tools/demo-runtime.js` (sliced by its section markers, one source).
- `edge/index.ts`: the function `xnk-api` (deployed with `verify_jwt` off, like the public Apps Script `doPost`;
  each function still checks its own token). It fetches `out/bundle.js` from GitHub at a pinned commit
  (`__SHA__` is replaced at deploy) and keeps sheets + Script Properties in `public.spike_state` (RLS on, no policies).
- `site/`: `build-static.js app --exec <function URL>`, the unchanged app pointed at the function.

Demo data only. This is a throwaway proof; T-3111 onwards builds the real adapters in `apps-script/platform/`.

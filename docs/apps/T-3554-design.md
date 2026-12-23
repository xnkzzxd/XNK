# T-3554 design note: exercises and templates as a layer (written before the code)

The apps already ship 1,100+ exercises (`exercises/exercises.min.json`, `EX_LIB_`) and 30 templates (`TPL_XNK_`). Those files stay
as they are. The Content Manager writes a small **layer** on top; without it, or when a piece of it is broken, the built-in content shows.

## Where it lives

| Table (`adapters/konten-app.sql`) | Holds | Who reads it |
| --- | --- | --- |
| `hq_content_app` | one row per tip, changed exercise or template: the draft and which version is live | Content Manager only |
| `hq_content_app_versions` | every published version (last 20) | Content Manager only |
| `hq_content_live` | **one row**: version number + everything that is live, as one JSON | the engine, nothing else |

Publish, Tarik and "Kembalikan versi sebelumnya" rebuild the live row in the same transaction. A coach's or client's request can only
reach the live row, so a draft cannot leak. Only the owner can change what is live; a helper writes drafts.

## How it reaches the apps

1. Each engine request asks `select v, (data when v changed)` next to its normal load. The JSON is kept in memory per server instance,
   so the usual answer is one number. No table, no answer or a broken row = no layer.
2. The server code sees it as `XnkLayer` (`src/LapisanXnk.gs`), like the other injected services. Apps Script, tests and the demo
   have none and behave as today.
3. The layer version joins `_sharedVersion_()`, which every cached answer and every data version already carries. Publishing therefore
   makes each app reload its data the next time it checks (live signal, else within 60 s), with no work per coach.
4. The browser gets it inside answers it already asks for: `getPortalMore.lapis` and `getAdminMore.lapis` (the panel's also carries the tips, for its Konten page). **No new call.**

## Exercises

- `{ "<exercise id>": { n: name, c: [steps], h: 1 (hidden), v: video address, p: picture address } }`, only the changed fields. IDs never change.
- The old name keeps working in search and in old logs; the new one must not belong to another exercise.
- Hidden = gone from search, swap suggestions and template choices. Programs, logs and the coach's own catalogue keep it.
- Muscles are not editable (they come from sourced studies, docs/gerakan/Otot.md).
- Videos: the page turns the file into the library format in the browser (480 px wide, 24 fps, H.264, no sound, at most 15 s) and makes the
  320 px picture. The server refuses anything else, sound included, and anything above 900 KB. They go to the public storage bucket
  under `konten/`, a new address per upload, so caches never show the old one.

## Templates

- Same shape as `TPL_XNK_.templates`. A template with a built-in ID replaces it, a new ID (`t-…`) adds one, a hidden one is left out.
- A row is a built-in slot code or `ex:<exercise id>`. For `ex:` the server builds the slot: that exercise first, then the choices of the
  built-in slot with the same movement pattern, so equipment limits and "Tukar gerakan" keep working. Sets, reps and rest rules stay in `PGEN`.
- The checks of `tools/build-templates.js` run in `_xlTemplate_` before a publish and again when the server reads the layer: known level,
  goal and equipment, days = day layouts, every exercise exists, 1–5 sets (cardio 1–60 minutes). A template that fails is skipped (built-in one shows).

## Size and cache

| | Limit | Typical |
| --- | --- | --- |
| Live tips | 60, title 80, text 2,000 characters | 5 → 3 KB |
| Changed exercises | 300 | 20 → 6 KB |
| Templates | 60 | 5 → 6 KB |
| The live JSON | 400 KB, a publish above it is refused | < 20 KB |

Only the exercise part goes to the browser as a layer (`lapis`); tips arrive in the existing content list and templates are resolved on the server.

## Offline

The browser keeps the exercise layer in `localStorage` (`xnk_ex_lapis`, applied when the library is unpacked). A phone without signal shows the last layer it had;
a phone that never got one shows the built-in names. Pictures are kept by the service worker like library pictures; videos need signal,
as today. The small offline screen and the old standalone app keep the built-in names.

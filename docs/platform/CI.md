# CI and auto-merge (T-1404)

## What runs

| Workflow | When | Jobs |
| --- | --- | --- |
| `.github/workflows/checks.yml` | every pull request (any file, docs too), or by hand | Six jobs. **`checks`** is the one required name: it only collects the others and is green when all five passed. `fast checks`: syntax, `node --test`, site build, share-card check, demo check, `sync-offline.js --check` against `xnkzzxd/BookingPT-Client`, offline check (coach + client wrapper). `browser check (static build)` and `browser check (Apps Script fallback)`: `browser-check.js` (Playwright, phone pass included) against the static build (`PAGES=static`) and against the Apps Script templates (`RPC_MODE=gas`). The two browser jobs run in parallel (about 10 minutes each) instead of one after the other. `platform (new engine)`: `npm ci` in `apps-script/platform`, then `node --test apps-script/platform/tests` with a Postgres 16 service (`XNK_PG_URL`; Phase V, T-3103 / T-3111), then the whole `pt-scheduler/tests` suite on the new engine (`XNK_ENGINE=1`, `TZ=Asia/Jakarta`; T-3113). `browser check (new engine)`: `browser-check.js` with `XNK_ENGINE=1 PAGES=static`, then `apps-script/platform/tools/pixel-diff.js` (42 screens old vs new engine, any differing pixel fails; pictures as artifact `pixel-diff`; T-3114). |
| `.github/workflows/pt-scheduler.yml` | push to `main` touching `apps-script/pt-scheduler/**` (deploy); PRs on the same paths (quick `check`) | `check`, then `deploy` (clasp push + redeploy). Unchanged by T-1404, so docs-only merges never deploy. |

- BookingPT-Client is public, so CI checks it out without a token. It uses the BookingPT-Client branch with the same name as the PR branch when one exists (a change to the shared offline files is pushed to both repos on one branch name), otherwise `main`. If the checkout ever fails, the run shows a warning ("BookingPT-Client tidak terjangkau"), skips the sync check and the client half of the offline check, and still checks the coach wrapper.
- Playwright is pinned in `checks.yml` (`PLAYWRIGHT_VERSION`) and installed outside the repo by the composite action `.github/actions/setup-playwright`; the tools find it through `NODE_PATH`.
- Phase AAA: the same pages run in two modes, and both are required to stay green: `browser-check` against the static build (`PAGES=static`, calls go through `doPost`) and against the Apps Script pages (`RPC_MODE=gas`, the rollback path). `site-check` and `host-check` guard the assembled Pages site and the local host. Landing and portal repos pull their builds from xnk.my.id (see `docs/aaa/Rollback.md`).
- The full run takes about 10 minutes (the browser check alone is about 6).

## 👤 Owner: turn on auto-merge and the required check (once)

Claude's token can't change repository settings, so these steps are yours. Use the GitHub website, signed in as `xnkzzxd`:

1. **Allow auto-merge.** Repo `xnkzzxd/xnk` → **Settings** → **General** → scroll to **Pull Requests** → tick **Allow auto-merge**. (Optional: also tick **Automatically delete head branches**.)
2. **Protect `main`.** **Settings** → **Branches** → **Add branch protection rule** (or **Rules → Rulesets → New branch ruleset**, either works):
   - Branch name pattern: `main`
   - Tick **Require a pull request before merging**. Set the required approvals to **0** so auto-merge can run without you; raise it only if you want to approve each PR yourself.
   - Tick **Require status checks to pass before merging**, search for **`checks`** and add it. The name shows up only after the workflow has run once, so do this after the T-1404 PR's run.
   - Optional: **Require branches to be up to date before merging**. It's safer, but every PR then needs a fresh run after each merge.
   - Leave **Do not allow bypassing** off, so you can still merge by hand in an emergency.
3. Save. From then on, a PR with auto-merge on merges by itself once `checks` is green.

Don't require `check` from PT Scheduler: it runs only for `apps-script/**` PRs, so a docs-only PR would wait for it forever.

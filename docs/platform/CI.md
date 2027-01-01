# CI and auto-merge (T-1404)

## What runs

| Workflow | When | Jobs |
| --- | --- | --- |
| `.github/workflows/checks.yml` | every pull request, or by hand | **`checks`** is the one required name: it only collects the other jobs. `tests`: syntax, `node --test`. `platform (new engine)`: engine tests on Postgres 16, then the `pt-scheduler` suite and the Library build on the new engine. `page checks`: site build, share / demo / report / program / baseline / poster / passkey / host / site checks, `sync-offline.js --check` against `xnkzzxd/BookingPT-Client`, offline check. `browser check (<mode> <part>/2)`: `browser-check.js` in three modes (`static`, `gas` = Apps Script fallback, `engine` = new engine), each split over two machines. `screens`: XNK Konten in the browser and `pixel-diff.js` (42 screens old vs new engine, any differing pixel fails; pictures as artifact `pixel-diff`). |
| `.github/workflows/pt-scheduler.yml` | push to `main` touching `apps-script/pt-scheduler/**` (deploy); PRs on the same paths (quick `check`) | `check`, then `deploy` (clasp push + redeploy). Unchanged by T-1404, so docs-only merges never deploy. |

- BookingPT-Client is public, so CI checks it out without a token. It uses the BookingPT-Client branch with the same name as the PR branch when one exists (a change to the shared offline files is pushed to both repos on one branch name), otherwise `main`. If the checkout ever fails, the run shows a warning ("BookingPT-Client tidak terjangkau"), skips the sync check and the client half of the offline check, and still checks the coach wrapper.
- Playwright is pinned in `checks.yml` (`PLAYWRIGHT_VERSION`) and installed outside the repo by the composite action `.github/actions/setup-playwright`; the tools find it through `NODE_PATH`. Chromium and the Ubuntu packages it needs come from GitHub's cache; the first run on a new runner image downloads them again.
- Phase AAA: the same pages run in two modes, and both are required to stay green: `browser-check` against the static build (`PAGES=static`, calls go through `doPost`) and against the Apps Script pages (`RPC_MODE=gas`, the rollback path). `site-check` and `host-check` guard the assembled Pages site and the local host. Landing and portal repos pull their builds from xnk.my.id (see `docs/aaa/Rollback.md`).
- **Speed (2027-01-01):** the jobs run side by side, so a run takes as long as the slowest job (it was 42 minutes). `browser-check.js` is a list of independent sections; `SHARD=1/2` runs one part of the list and `WORKERS=4` runs that part in four processes. Locally: `PAGES=static WORKERS=4 node apps-script/pt-scheduler/tools/browser-check.js` (about 9 minutes instead of 32). A new section starts with `if (mine('Name', seconds)) await (async () => {` and uses only its own data (`seededEnv()` / `richEnv()`) and its own page, never something left by another section.
- **Docs-only pull requests** (only `docs/**` and `*.md`) run `tests` and the engine tests (some read `docs/`) and skip every browser job. One other changed file brings the full run back.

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

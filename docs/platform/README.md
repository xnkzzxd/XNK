# Phase V: move XNK Coach to Supabase + Cloudflare

Status: **the move is finished** (checked 2026-12-24 against the code, `xnk-prod` and the live sites). Every coach runs on the Supabase engine: the owner since 2026-12-09, Claudia and Vinna since 2026-12-13, and everyone who signed up since. The old Apps Script projects stay as a read-only backup with a nightly copy (D15).

Do not plan new work from this folder. New work has its own phase, see the [docs index](../README.md).

## Left over

| Task | What is left | State |
| --- | --- | --- |
| T-3187 | Hapus akun: requests are on for the owner's clients only, real deletion is off for everyone, but the published Privacy text promises both | **to do** |
| T-3135 | xnk.my.id/app/ still calls the old, read-only system | **to do** |
| T-3180 | Pick who stays on a smaller plan; invite rewards | in progress (own threads) |
| T-3150 | Rewrite busy reads in SQL | not built, waits for the owner: keep or drop |
| T-3174, T-3175 (rest) | Page editor with sections, change of address and closing the account from the panel (`coach_public`) | not built, waits for the owner: keep or drop |
| T-3178 | Freeze Free accounts after 90 days without a login | not built, waits for the owner: keep or drop |
| T-3181 (rest) | Guided tour for coaches (built 2026-12-24, off until Vault `xnk_tour_on` = `on`), switch for client self-registration, Bantuan page (Syarat and Privasi are live) | not built, waits for the owner: keep or drop |
| T-3182 | Coach name and logo on the installed client app, search order by rating, waitlist at 90 % of a Free limit | not built, waits for the owner: keep or drop |
| T-3184 (rest) | Coach sees a client's sets while they train (D98) | not built, waits for the owner: keep or drop |

## Still in use

| File | What |
| --- | --- |
| [HQ2.md](HQ2.md), [HQ.md](HQ.md) | XNK HQ: how it works |
| [Restore.md](Restore.md) | Backups and restoring a coach |
| [HapusAkun.md](HapusAkun.md), [Kebocoran.md](Kebocoran.md) | Deleting a client's data; what to do after a data breach |
| [Parity.md](Parity.md) | Generated: how each function runs on the engine |
| [CI.md](CI.md) | The checks on every pull request |
| [Brand.md](Brand.md), [IA.md](IA.md) | Brand check, screen map |

## History

[PRD.md](PRD.md), [Design.md](Design.md) (how the engine is built), [Open.md](Open.md) (sign-up and plans, decisions D57–D118), [Risks.md](Risks.md), [HubMove.md](HubMove.md), [Speed.md](Speed.md), [TODO.md](TODO.md), [STATUS.md](STATUS.md), and the first plan in [archive-2026-10/](archive-2026-10/).

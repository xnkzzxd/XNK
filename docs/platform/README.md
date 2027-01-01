# Phase V: move XNK Coach to Supabase + Cloudflare

Status: **the move is finished** (checked 2026-12-24 against the code, `xnk-prod` and the live sites). Every coach runs on the Supabase engine: the owner since 2026-12-09, Claudia and Vinna since 2026-12-13, and everyone who signed up since. The old Apps Script projects stay as a read-only backup with a nightly copy (D15).

Do not plan new work from this folder. New work has its own phase, see the [docs index](../README.md).

## Left over

| Task | What is left | State |
| --- | --- | --- |
| T-3187 | Hapus akun: requests are on for every coach since 2026-12-24. Real deletion (`HAPUS_AKUN_LIVE`) stays off until the owner approves the first one; the Privacy text promises it on day 30 | open |
| T-3181 (rest) | Guided tour for new coaches (built 2026-12-24, off until Vault `xnk_tour_on` = `on`) | built, waits for the owner to turn it on (Bantuan is live) |

**Dropped by the owner on 2026-12-24** (don't plan them again without asking): rewriting reads in SQL (T-3150), the coach page editor with change of address and closing the account from the panel (T-3174, rest of T-3175), freezing unused Free accounts (T-3178), the waitlist, coach search by rating and the coach's own name and logo on the installed client app (T-3182), the switch for client self-registration (T-3181), and watching a client's sets live (rest of T-3184, D98).

## Still in use

| File | What |
| --- | --- |
| [HQ2.md](HQ2.md), [HQ.md](HQ.md) | XNK HQ: how it works |
| [Restore.md](Restore.md) | Backups and restoring a coach |
| [HapusAkun.md](HapusAkun.md), [Kebocoran.md](Kebocoran.md) | Deleting a client's data; what to do after a data breach |
| [Parity.md](Parity.md) | Generated: how each function runs on the engine |
| [SEO.md](SEO.md) | Search, AI answers and share images of xnkcoach.id |
| [CI.md](CI.md) | The checks on every pull request |
| [Brand.md](Brand.md), [IA.md](IA.md) | Brand check, screen map |

## History

[PRD.md](PRD.md), [Design.md](Design.md) (how the engine is built), [Open.md](Open.md) (sign-up and plans, decisions D57–D118), [Risks.md](Risks.md), [HubMove.md](HubMove.md), [Speed.md](Speed.md), [TODO.md](TODO.md), [STATUS.md](STATUS.md), and the first plan in [archive-2026-10/](archive-2026-10/).

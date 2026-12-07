# Phase V: move XNK Coach to Supabase + Cloudflare (rewritten 2026-12-05)

Status: **planned, approved by the owner 2026-12-05** (54 decisions). T-3110 spike done and approved (go on Edge Functions), T-3103, T-3111 (adapters on real tables) T-3112 (engine live on the test project) T-3113 (whole test suite green on it) and T-3114 (browser check + 42 screens pixel-identical) done: Wave 1 complete.

| File | What |
| --- | --- |
| [PRD.md](PRD.md) | What and why: goals, the owner's rules, decisions |
| [Design.md](Design.md) | How: architecture, data, cutover, way back |
| [Open.md](Open.md) | Wave 8 plan: open XNK Coach to every coach (addresses, sign-up, Free plan, coach pages, XNK HQ); decisions D57–D115 answered 2026-12-07 |
| [Risks.md](Risks.md) | What can go wrong and what we do about it |
| [TODO.md](TODO.md) | Tasks T-3100+, in waves |
| [STATUS.md](STATUS.md) | Log, newest first |
| [Brand.md](Brand.md), [IA.md](IA.md), [CI.md](CI.md) | Kept from the first plan: brand check (XNK Coach), screen map, CI |
| [archive-2026-10/](archive-2026-10/) | The first Phase V plan (history only) |

The short version: **the screens stay byte for byte the same; only the engine behind `window.XNK_CONFIG.exec` changes.** The old Apps Script system keeps running until the new one has proven itself, coach by coach.

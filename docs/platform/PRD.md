# Phase V PRD: XNK Coach on Supabase + Cloudflare

Status: **planned** (rewritten from zero 2026-12-05). How: [Design.md](Design.md). Tasks: [TODO.md](TODO.md) (T-3000+). Risks: [Risks.md](Risks.md).

## Why

Today every coach runs on Google Apps Script + Google Sheets:
- xnk.my.id (the owner) is one Apps Script deployment with one spreadsheet.
- Every hub coach on xnk.web.id has their own Apps Script project, spreadsheet and Library version (Phase AB), watched by XNK HQ.
- About 22,000 lines of server code in `apps-script/pt-scheduler/src/*.gs`, 256 API functions, ~45 sheets, 5 time triggers.

Limits we keep hitting:
- **Slow:** every call costs 1–3 s, even with the caches of Phase W.
- **One lock per coach:** writes wait in line (`LockService`), so busy hours feel stuck.
- **Google quotas:** email 100 a day, trigger minutes, UrlFetch; push needs a GitHub Actions relay because Apps Script cannot sign it.
- **Each new coach = a new Google project** to set up, update and watch.

## Goal

Move **every coach** (the owner on xnk.my.id and every hub coach) to one system on **Supabase (database, storage, server code, cron) + Cloudflare Pages (the static sites)**, so every call is fast, writes don't wait in line, and adding a coach is a row, not a project.

## The owner's rules (these win over everything else)

| # | Rule |
| --- | --- |
| **R1** | **The UI stays exactly the same.** Same screens, text, buttons, layout and behaviour, on phone and desktop, light and dark. Only the technology behind it changes. Proven by pixel-diff screenshots: any difference blocks the change. |
| **R2** | **The old system keeps running.** Apps Script + Sheets stay live for everyone until the new system has proven itself. Coaches move one at a time, and each move can be undone. |

## Decisions (2026-12-05, owner)

| # | Decision |
| --- | --- |
| D1 | Database: **Supabase** (Postgres + Storage), region Singapore. |
| D2 | Pages: **Cloudflare Pages**. Server code: **Supabase Edge Functions** while testing (free); Cloudflare Workers Paid (USD 5/month) only if the measurements in Wave 1 show Edge Functions are too small, asked again with numbers (owner, 2026-12-05). |
| D3 | **Every coach moves**: the owner and all hub coaches, and XNK HQ with them. |
| D4 | Order: **a test coach with fake data first** (about 2 weeks), then the owner's xnk.my.id, then hub coaches one by one. |
| D5 | **Login exactly as now**: coach PIN, client WhatsApp-number login, owner PIN. No Google sign-in. Existing logins keep working. |
| D6 | Switch-over: **a short night pause per coach** (about 30 minutes): the coach goes read-only, data is copied, counts are checked, the site points to the new system. No live two-way sync. |
| D7 | After a coach moves, Supabase holds the real data and **a read-only copy goes back to the coach's Google Sheet every night** (backup and quick way back). |
| D8 | **New domain: `xnkcoach.id`** (owner's pick 2026-12-05, see [Brand.md](Brand.md); the owner buys it at the cutover task). Old addresses redirect, and logins are carried over so people don't have to log in again. |
| D9 | Cost: **free Supabase projects while testing**, Supabase Pro (~USD 25/month) from the night the owner's real data moves. No Cloudflare cost while testing (D2). |
| D10 | **English** is a separate phase **after** the migration (it would break the R1 pixel check). |
| D11 | Not part of this phase: Play Store app (**no**), invoices with QRIS (later), Health Connect (later), a bigger marketplace (later). The hub's existing "Cari coach" (name, place, city) moves as it is. |
| D12 | No WhatsApp API or gateway, client data never in public answers, no secrets in the repo: unchanged. |
| D13 | **Telegram is dropped** for moved coaches: the daily reminder lists with `wa.me` buttons come by **email** (the existing email digest, same texts and buttons), short alerts (renewal request, low rating, hold request) by **web push**. |
| D14 | Hub coaches learn about their move night from an **in-app banner** two days before; no personal message. |
| D15 | **The old Apps Script system is never switched off.** It stays installed, read-only, and keeps receiving the nightly copy as a backup and a way back. |

## What "done" means

1. Every coach runs on the new system; the old Apps Script projects only receive the nightly copy.
2. Every screen passes the pixel diff against the old system, and every existing test passes against the new engine.
3. Speed on a phone over 4G in Indonesia: a typical call under 300 ms (p95), a screen opens under 1 s from the device copy and under 2 s cold.
4. Adding a coach takes minutes from XNK HQ, with no Google project.
5. Nothing was lost: row counts and checksums match for every coach at their cutover.

## Not goals

- No redesign, no new features during the move (they wait until after, so the pixel check stays meaningful).
- No change to what clients or coaches see, except the new address in the browser bar.

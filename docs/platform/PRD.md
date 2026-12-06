# Phase V PRD: XNK Coach on Supabase + Cloudflare

Status: **planned** (rewritten from zero 2026-12-05). How: [Design.md](Design.md). Tasks: [TODO.md](TODO.md) (T-3100+). Risks: [Risks.md](Risks.md).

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
| D4 | Order (changed 2026-12-06, D56): **a private rehearsal with the owner's own real data**, then the owner's xnk.my.id moves to xnkcoach.id/xnk as soon as the steps it needs are built, then speed work, then hub coaches one by one, then English. |
| D5 | **Login exactly as now**: coach PIN, client WhatsApp-number login, owner PIN. No Google sign-in. Existing logins keep working. |
| D6 | Switch-over: **a short night pause per coach** (about 30 minutes): the coach goes read-only, data is copied, counts are checked, the site points to the new system. No live two-way sync. |
| D7 | After a coach moves, Supabase holds the real data and **a read-only copy goes back to the coach's Google Sheet every night** (backup and quick way back). |
| D8 | **New domain: `xnkcoach.id`** (owner's pick 2026-12-05, see [Brand.md](Brand.md); the owner buys it at the cutover task). Old addresses redirect, and logins are carried over so people don't have to log in again. |
| D9 | Cost: **Supabase stays on the Free plan, also after the owner's real data moves** (owner, 2026-12-06; replaces "Pro from the owner's move"). No Cloudflare cost while testing (D2). What Free changes: D55. |
| D10 | **English** is a separate phase **after** the migration (it would break the R1 pixel check). |
| D11 | Not part of this phase: Play Store app (**no**), invoices with QRIS (later), Health Connect (later), a bigger marketplace (later). The hub's existing "Cari coach" (name, place, city) moves as it is. |
| D12 | No WhatsApp API or gateway, client data never in public answers, no secrets in the repo: unchanged. |
| D13 | **Telegram is dropped** for moved coaches: the daily reminder lists with `wa.me` buttons come by **email** (the existing email digest, same texts and buttons), short alerts (renewal request, low rating, hold request) by **web push**. |
| D14 | Hub coaches learn about their move night from an **in-app banner** two days before; no personal message. |
| D15 | **The old Apps Script system is never switched off.** It stays installed, read-only, and keeps receiving the nightly copy as a backup and a way back. |

## Decisions, round 3 (2026-12-05, owner)

| # | Decision |
| --- | --- |
| D16 | Progress photos and payment proofs move to **Supabase private storage** (still served only as data URLs after a token check). |
| D17 | **All history since day one** moves. |
| D18 | New coaches still need **the owner's approval** (no self-signup). |
| D19 | The owner's own panel and portal live at **xnkcoach.id/xnk**, set up like every other coach. |
| D20 | **Free-plan coaches move too.** |
| D21 | **Coach plan prices stay unchanged**; the owner absorbs the hosting cost for now. |
| D22 | **Telegram is dropped for hub coaches too** (same as D13). |
| D23 | The owner's move night: **Sunday 23:00 WIB** (never the 1st–3rd of a month). |
| D24 | Backups: **a full copy to the owner's Google Drive** (`XNK Backup`), nightly per D47, plus the nightly copy back into each coach's Sheet (D7). Supabase Free has no daily backups (D55). |
| D25 | **Coach push alerts are on by default** after a coach moves (they replace Telegram; an agreed exception to "new features off"). |
| D26 | **Speed work starts right after the owner's move**, not after every coach. |
| D27 | Hub order: **smallest coach first, one a week**, two or three a week after three smooth moves. |
| D28 | If something breaks after a move, **the owner gets an alert and decides**; no automatic switch back. |
| D29 | Monthly hosting **cost alert above Rp 750rb**. |
| D30 | The sideloaded **iPhone app is dropped** (iPhone users keep the Home Screen web app). |
| D31 | **One app version for every coach** (per-coach Library versions end for moved coaches). |
| D32 | Coaches may use **their own domain later**, after the migration (not built now). |
| D33 | System emails come from **notif@xnkcoach.id**. |
| D34 | **Android and desktop apps are rebuilt** for the new domain. |
| D35 | The offline app **`/app/` moves** to the new domain. |
| D36 | The **demo moves to xnkcoach.id/demo**. |
| D37 | The rehearsal is tested by **the owner on a phone plus Claude's automatic checks** (D56 replaced the 2-week fake test coach). |
| D38 | **First phase after the move: English.** |

## Decisions, round 4 (2026-12-05, owner)

| # | Decision |
| --- | --- |
| D39 | The client **"Hapus akun" button comes after the migration** (R1); until then the coach deletes on request. |
| D40 | Email service: **Resend** (owner's pick), sending as notif@xnkcoach.id. |
| D41 | **Warm cache ("Siapkan data di latar") is turned off** for moved coaches once measurements prove the new system fast without it. |
| D42 | **No public status page** for now; the owner gets alerts privately. |
| D43 | The big **UI tidy-up comes later**, only with before/after screenshots the owner approves. |
| D44 | **A coach leaving works as now**: read-only, .xlsx export, final backup, 30 days, then deleted by hand. |
| D45 | **Old addresses redirect forever**: keep renewing xnk.my.id, xnk.web.id, xnkbooking.my.id. |
| D46 | **The free test Supabase project stays after go-live**; every change is tried there on fake data first. |

## Decisions, round 5 (2026-12-05, owner)

| # | Decision |
| --- | --- |
| D47 | The Drive backup runs **every night at 02:00 WIB** (replaces "weekly" in D24); Drive keeps the last 8 copies per coach. |
| D48 | System error alerts are **grouped, at most one every 30 minutes**; urgent ones (site down, cutover failed, backup failed) come at once. |
| D49 | The quick **way back is guaranteed for 30 days** after a coach's move; after that it stays possible through the nightly copy, on purpose only. |
| D50 | **Clients also get a short in-app banner** (existing Info card) the day before their coach's move. |
| D51 | Reminder emails arrive **at the same hours as the Telegram messages today**. |
| D52 | XNK HQ lives at **xnkcoach.id/adminxnk**. |
| D53 | Health and nutrition data: **Supabase's standard encryption + no database key in any browser**; no extra per-field encryption for now. |
| D54 | Logins are **carried over automatically** from the old addresses (Design §6). |

## Decisions, round 6 (2026-12-06, owner)

| # | Decision |
| --- | --- |
| D55 | **No Supabase Pro.** Production runs on the Free plan. Free limits (Supabase pricing page, 2026-12): database 500 MB, file storage 1 GB (50 MB per file), egress 5 GB + 5 GB cached a month, 500,000 Edge Function calls a month, 2 active projects (xnk-test + production), shared CPU with 500 MB RAM, no automatic backups, logs kept 1 day, a project pauses after 7 days without use. How we live with that: Design §8b. When a limit gets close, the owner gets an alert with the numbers and decides; nothing upgrades by itself. |

| D56 | **No 2-week fake test coach.** After Wave 2: (1) a rehearsal with a private copy of the owner's real data in the production project (the live site keeps running on Apps Script and nobody else sees the copy); `verify-tenant` compares answers and the owner clicks through on a phone for 2–3 days; (2) the owner's move to xnkcoach.id/xnk as soon as the steps it needs are built and the rehearsal is clean; (3) speed work; (4) hub coaches, smallest first, one a week; (5) English. The old system stays as the way back (D15, D49). |

## Decisions, round 7 (2026-12-07, owner): opening to every coach

D57–D66 are in [Open.md §9](Open.md#9-decisions-round-7-answered-by-the-owner-2026-12-07): app on app.xnkcoach.id/&lt;slug&gt;, anyone signs up on Free (3 clients, push only; replaces D18), template coach pages with sections, QRIS/transfer confirmed by the owner, freeze inactive Free accounts after 90 days, no new Apps Script coaches, full XNK HQ at launch, owner's move first.

## What "done" means

1. Every coach runs on the new system; the old Apps Script projects only receive the nightly copy.
2. Every screen passes the pixel diff against the old system, and every existing test passes against the new engine.
3. Speed on a phone over 4G in Indonesia: a typical call under 300 ms (p95), a screen opens under 1 s from the device copy and under 2 s cold.
4. Adding a coach takes minutes from XNK HQ, with no Google project.
5. Nothing was lost: row counts and checksums match for every coach at their cutover.

## Not goals

- No redesign, no new features during the move (they wait until after, so the pixel check stays meaningful).
- No change to what clients or coaches see, except the new address in the browser bar.

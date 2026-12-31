# Wave 8: XNK Coach for every coach (plan, 2026-12-07, decisions D57–D115 answered by the owner)

The owner's brief (2026-12-07, project chat): move **everything** (clients, coaches, XNK HQ) to Supabase with every Apps Script feature still working, upgrade where it is worth it, keep xnk.web.id working, and open the app to **any coach** through a free tier (limited clients and features). Coaches set up their own page and settings, so they do not depend on the owner. XNK HQ needs an upgrade for that.

This file is the plan. The owner answered the decisions in §9 on 2026-12-07 (one question at a time); building starts after the owner's move night. The owner's move (Wave 4, T-3127 → T-3133) goes on unchanged next to it.

## 1. Where clients are now, and after the move

| | Today | After the owner's move night (T-3133) | After Wave 8 |
| --- | --- | --- | --- |
| Owner's panel | xnk.my.id (Apps Script) · test copy at xnkcoach.id/xnk (Supabase) | xnkcoach.id/xnk (Supabase) | **coach.xnkcoach.id/xnk** (2026-12-16) |
| Owner's clients | book.xnkbooking.my.id (Apps Script) | xnkcoach.id/xnk/klien (Supabase) | **app.xnkcoach.id/xnk/klien** |
| Owner's landing | xnkbooking.my.id | unchanged (booking buttons point to the new portal) | unchanged |
| Hub coaches | xnk.web.id/&lt;slug&gt;/ and /klien/ (Apps Script) | unchanged until each one's move (Wave 5) | panel coach.xnkcoach.id/&lt;slug&gt;/, portal app.xnkcoach.id/&lt;slug&gt;/klien/ |

Clients keep their WhatsApp-number login. On their coach's move night the old address becomes a redirect that carries the login over (D54), so a client just opens the same bookmark or home-screen icon and lands in the same portal. Nothing for the client to do.

The owner's clients stay on book.xnkbooking.my.id (Apps Script) until the owner's move night; the test copy at xnkcoach.id/xnk is the owner's only.

## 2. Addresses (routing)

One rule: **xnkcoach.id is public** (anyone, search engines), **app.xnkcoach.id is the app** (logged-in people, installable).

| Address | What | Built from |
| --- | --- | --- |
| `xnkcoach.id/` | XNK Coach landing (today's hub landing, already live) | static, Worker `xnkcoach` |
| `xnkcoach.id/cari` (+ `/kota/<city>`) | Coach market: the hub's coach search by name, place, city (D7) | static page + public coach list |
| `xnkcoach.id/daftar` | Coach sign-up (§3) | static page → engine |
| `xnkcoach.id/<slug>` | Each coach's own public page (§5): photo, bio, prices, free hours, reviews, Maps, WhatsApp, "Masuk sebagai klien" | one template page + the coach's public data |
| `xnkcoach.id/adminxnk` | XNK HQ (D52) | static, owner PIN |
| `app.xnkcoach.id/` | App start: "Saya coach / Saya klien", remembers the last choice and opens it | static, Worker `xnkcoach-app` |
| `app.xnkcoach.id/<slug>/` | That coach's client portal (redirect to `/klien/`, owner 2026-12-31; the panel is `coach.xnkcoach.id/<slug>/`) | `_redirects` |
| `app.xnkcoach.id/<slug>/klien/` | That coach's client portal (same screens as today) | same static app |
| `xnk.web.id/<slug>/…` | Hub coaches on Apps Script until their move; after it a redirect to app.xnkcoach.id forever (D45) | hub repo, unchanged |
| `xnk.my.id`, `book.xnkbooking.my.id` | Owner's old addresses; redirects after the move night (T-3131) | unchanged until then |

Why a sub-domain for the app: the installed app (Android, Windows, Mac, and "Add to Home Screen") gets its own clean scope and storage, separate from the public pages, and search engines index xnkcoach.id only. All coaches sharing app.xnkcoach.id is already solved: the hub's per-slug storage prefix and service-worker cache names (Phase AB) carry over as they are.

Cost: both are Workers with static assets, and requests to static assets are free and unlimited on Cloudflare ([Cloudflare docs](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations)). The coach page and the market read public data from the engine, cached at Cloudflare's edge for 60 s, so a busy page does not cost Supabase calls.

## 3. Self-serve coach sign-up (`xnkcoach.id/daftar`)

Five short steps, phone first, Indonesian:
1. Name, WhatsApp number, email.
2. Email code (6 digits, sent through Resend), so one person cannot create many accounts with fake emails.
3. Page address `xnkcoach.id/<slug>` (checked live: free, no reserved words, no rude words), training place and city.
4. A 6-digit panel PIN.
5. Done: the account opens on **Free**, with a short welcome checklist in the panel (add your first client, set your hours, fill in your page).

Under the hood the engine creates a row in `tenants` and an empty tenant (the same thing T-3141 does from XNK HQ); no Google project, no hub.json edit, no workflow run. Cloudflare Turnstile (free) on the form and a limit per IP and per email keep bots out.

## 4. Plans: Free added under Starter / Pro / Studio

| | Free (new) | Starter | Pro | Studio |
| --- | --- | --- | --- | --- |
| Active clients | **3** | 10 | 30 / unlimited (Pro 30, Pro Unlimited) | unlimited |
| Coaches | 1 | 1 | 1 | 5 |
| Features | core: schedule, booking, clients, packages, workout logger, measurements, progress, programs, client portal, push | core | + finance, nutrition, care, photos, report, share, content, auto program, templates | + classes, coach share, more coaches |
| Email digests | **no** (push only) | yes | yes | yes |
| "Didukung XNK" mark | yes | yes | yes | yes |
| Own page xnkcoach.id/&lt;slug&gt; | yes, basic template | yes | yes + more sections | yes + more sections |

It reuses Phase AF as it is: `PLAN_TIERS` gets a `free` row and `_planGate_` already blocks the rest, with the same "upgrade" sheet coaches see today. A coach on Free who adds a fourth client gets the existing "plan_clients" answer with an upgrade button.

Why no email on Free: Resend's free plan allows 100 emails a day and 3,000 a month for the whole account ([Resend docs](https://resend.com/docs/knowledge-base/account-quotas-and-limits)). A few dozen free coaches with daily digests would use that up and block the paying coaches' mail. Push costs nothing.

## 5. Coaches run their own account

Everything the owner does for a coach today by hand (hub.json, the Actions form, /adminxnk) moves into the coach's own panel, under **Pengaturan → Halaman & akun** (new section; existing screens are not changed):

- **Halaman saya**: display name, photo, short bio, place and city (Maps link), accent colour, logo, which packages and prices show, WhatsApp and Instagram, "show me in the coach search" on/off, preview button. Saved to a `coach_public` table; xnkcoach.id/&lt;slug&gt; shows it within a minute, with no build.
- **Ganti alamat**: change the slug; the old one keeps redirecting (the hub's alias logic, T-2243).
- **Paket langganan**: current plan, usage (clients 2/3), upgrade request; payment by QRIS or transfer to the owner with a proof upload, confirmed by the owner in XNK HQ (D63; no payment gateway).
- **Unduh data saya** and **Tutup akun** (30 days, like Coach keluar today).

The coach page is one template, simpler than xnkbooking.my.id (D62): the hero (photo, name, WhatsApp button, "Masuk sebagai klien") is fixed, and the coach turns the other sections on or off and puts them in order: about, prices, the next free hours (existing `getOpenSlots`), reviews (Phase AK), place with Maps, gallery, FAQ. Free and Starter get the basic sections (about, prices, hours, place); Pro and Studio get all of them. The layout stays ours, so it always works on phones. Paid plans may get a custom domain later (D32).

## 6. XNK HQ upgrade (`xnkcoach.id/adminxnk`)

At launch the whole list below ships together (D66, owner: full HQ at launch). XNK HQ stops reading Apps Script (`hubStatus`, `HIST_<slug>`) and reads the database directly through owner-only engine routes:

- **Coaches**: everyone who signed up, with plan, active clients, last activity, sign-up date, page link; search and filters (Free, paid, trial, overdue, inactive, blocked).
- **Actions per coach**: change plan, extend, mark paid (proof shown), block / unblock, hide from the coach search, reset PIN, close account. No "log in as coach": the owner never sees a coach's client data (privacy rule).
- **Money**: payments to confirm, paid this month, Free → paid conversions.
- **Growth**: sign-ups per week, active coaches, coaches near their client limit.
- **Capacity**: the usage watch (T-3134) as a page: database MB, storage, function calls, emails vs the Free limits, per coach top 10, alerts at 70 % / 90 %.
- **Banner**: an in-app message to all coaches or one plan (move nights, news), the existing banner mechanism.

## 7. Every Apps Script feature on Supabase

The engine already runs the **same `src/*.gs`** as Apps Script, and the whole test suite and 42 screens pass on it (Wave 1), so features carry over by construction. What still needs work, as a checklist task (T-3170) that goes through every public function in `tests/api-lists.js` and marks it ok / changed / dropped:

| Apps Script piece | On Supabase |
| --- | --- |
| Drive files (progress photos, finance proofs, coach photos) | Storage buckets (T-3125b, before the owner's move night) |
| Telegram alerts and reminder lists | push + email digest (D13); the owner gets the same `wa.me` buttons by email |
| Triggers (reminders, push, warm cache) | one pg_cron tick (T-3121, T-3128) |
| Script Properties, CacheService, LockService | tables `props` / `cache` and row locks (done) |
| Sheets-only helpers (Rapikan sheet, repair date cells, clasp deploy, the editor menu) | not needed; kept only in the old system |
| Google Form ratings (owner only) | copied once at the owner's move, read from the table after |
| Hub workflows (`coach-ops`, `CLASP_<SLUG>`, `hub.json`) | the `tenants` table + sign-up + XNK HQ (§3, §6) |

## 8. Upgrades worth doing (after the owner's move, one PR each)

Rule #1 (screens stay the same) holds for the move itself. These come after it and are new screens or speed only:
1. **One app for everyone** at app.xnkcoach.id, installable on Android, Windows, Mac (rebuilt shells, D34) and iPhone Home Screen.
2. **Instant coach pages** (§5) instead of builds.
3. **Faster reads** in SQL for the busiest screens (Wave 6, already planned).
4. **Self-serve sign-up and plans** (§3, §4, §5).
5. Later, each its own decision: live updates through Supabase Realtime instead of the 60 s check, English (D38, first phase after the move).

## 9. Decisions (round 7, answered by the owner 2026-12-07)

| # | Question | Owner's answer |
| --- | --- | --- |
| D57 | Where the app lives | **app.xnkcoach.id/&lt;slug&gt;/** (panel) and **/&lt;slug&gt;/klien/** (clients); public pages on xnkcoach.id (§2). |
| D58 | Owner's move night | Unchanged: xnk.my.id → xnkcoach.id/xnk on the night; xnkcoach.id/xnk moves to app.xnkcoach.id/xnk with a redirect when Wave 8 ships. |
| D59 | Who can sign up | **Anyone, opens on Free at once**; the owner can block. Replaces D18. |
| D60 | Free plan | **3 active clients**, 1 coach, core features, **push only, no email**, "Didukung XNK" mark. |
| D61 | Inactive Free accounts | **Freeze after 90 days** without a login: a push reminder, then 30 days later read-only and hidden from the coach search; data kept; a login unfreezes it. |
| D62 | Coach page | **Template + pick sections**: fixed hero, the coach turns sections on/off and orders them; paid plans get more sections (§5). |
| D63 | Plan payments | **QRIS / transfer with proof, the owner confirms in XNK HQ.** No payment gateway. |
| D64 | New coaches on Apps Script | **Stop** once sign-up is live; existing xnk.web.id coaches keep working until their move night, then redirect forever. |
| D65 | Order | **Owner's move first, then Wave 8, then hub coaches** straight into app.xnkcoach.id. |
| D66 | XNK HQ at launch | **Full HQ at launch** (all of §6). |
| D67 | Code after the move | **Same code, rewrite hot spots**: Supabase keeps running the same `src/*.gs` as Apps Script (every feature works, Apps Script stays a working backup); only slow, busy reads get SQL versions, one per PR, each proven equal (Wave 6). New Wave 8 data (`tenants`, `coach_public`, payments) uses real tables. The owner weighed a full rewrite and chose this. |
| D68 | Trial | New coaches get a **14-day Pro trial**, then drop to Free unless they pay; data stays. |
| D69 | How clients join a coach | **The coach chooses**: a "Klien daftar sendiri" switch in Halaman saya (on by default); self-registered clients appear in the panel with a push to the coach. |
| D70 | App name and icon on clients' phones | **Coach brand on paid plans only**: Free coaches' clients install "XNK Coach"; Starter and up get the coach's own name and logo. |
| D71 | Coach search order | **Best match, then rating** (and how complete the page is); paid coaches get a small badge only, no paid ranking. |
| D72 | Help for coaches | **Bantuan page with guides for everyone; a "Chat XNK" WhatsApp button only for paid coaches.** |
| D73 | Terms and Privacy Policy | **Claude drafts Syarat & Kebijakan Privasi in Indonesian (UU PDP 27/2022: coach = data controller, XNK = processor, health data as specific personal data); the owner reads and approves.** No lawyer review (owner's choice). Coaches accept both at sign-up. |
| D74 | Trial or plan ends with more clients than the new limit | **The coach picks which clients stay active** (3 on Free); the others go on hold (data kept, no booking) until the coach upgrades. |
| D75 | Client with two coaches | **Separate login per coach** (as today); each coach's data stays apart. |
| D76 | Verified badge | **None for now**; ratings and reviews are the trust signal. |
| D77 | Referral | Each coach gets an invite link; **one free month for the inviter per invited coach who pays** their first month; tracked in XNK HQ. Without a paid plan: one month of Pro (Zan, 24 Dec 2026). |
| D78 | Owner's landing xnkbooking.my.id | **Redirects to xnkcoach.id/xnk** once coach pages exist (Wave 8); the owner's page becomes the same template as other coaches. |
| D79 | What a Free coach's clients see | **The same portal with paid parts hidden**; no locked items, no XNK ads. |
| D80 | Coach onboarding | **A guided tour** after sign-up, like the client guide (dark screen, one step at a time). |
| D81 | Launch | **Public launch at once** when Wave 8 is built (Instagram + landing); no soft launch. |
| D82 | Plan limits | ~~replaced by D94~~ **Starter stays at 15 clients** (prices: D89): Free 3 → Starter 15 → Pro / Studio unlimited. |
| D83 | Supabase Free filling up | At **90 % of any Free limit, new Free sign-ups go to a waitlist** automatically; paid sign-ups and existing coaches keep working; the owner gets an alert. |
| D84 | Gyms and studios | **The gym owner signs up, chooses Studio, and adds coaches** with their own PIN (Phase AE logins); one page xnkcoach.id/&lt;gym&gt; lists its coaches. |

### Pricing (round 7c, owner, 2026-12-07)

| # | Question | Owner's answer |
| --- | --- | --- |
| D85 | Setup fees | **Setup Standar (Rp 400rb) is dropped**: self sign-up replaces it. **Setup Custom (Rp 2,1jt) stays** as an optional paid service (history import, training, tailoring). |
| D86 | Coaches who already paid for setup | **Free months as a thank-you**: Standar payers get 2 free months, Custom payers 6 free months of their plan, added in XNK HQ; no cash back. Their setup keeps working and their move to Supabase is free. |
| D87 | Lifetime plans | **Keep selling Lifetime.** |
| D88 | "First month free" | **Replaced by the 14-day Pro trial** (D68); paying starts the day a coach picks a plan. |
| D89 | Monthly prices | ~~replaced by D94~~ **Lower: Starter Rp 99rb, Pro Rp 199rb, Studio Rp 499rb** a month (was 149 / 249 / 549rb; replaces D21); existing coaches move to the lower price too. |
| D90 | Yearly and Lifetime | **Yearly = 10 × monthly** (Rp 990rb / 1,99jt / 4,99jt, 2 months free); **Lifetime = 36 × monthly** (Rp 3,564jt / 7,164jt / 17,964jt). |
| D91 | When new prices start | **At the Wave 8 public launch**; existing coaches' first bill after launch uses the lower price; xnk.web.id and XNK HQ keep today's prices until then. |
| D92 | Studio above 5 coaches | ~~replaced by D94~~ **Rp 79rb a month per extra coach**, set in XNK HQ. |
| D93 | Unpaid after the 7-day grace | **The coach drops to Free** (picks 3 active clients, the rest on hold, paid features hidden); paying restores everything. Replaces the read-only rule (T-2251) for Supabase coaches. |
| D94 | Price model (after the competitor review, [pricing review doc](https://claude.ai/artifact/PvCQ6EwTTEUSGdeG2ViMRh)) | **Price grows with the coach's clients.** Free: 3 clients, core, push only · **Starter Rp 99rb**: up to 10 clients, core · **Pro 30 Rp 249rb**: up to 30 clients, every feature · **Pro Unlimited Rp 399rb**: unlimited clients, every feature · **Studio Rp 699rb**: 5 coaches, unlimited clients, + classes and coach share, **+Rp 99rb per extra coach**. Yearly = 10 × monthly, Lifetime = 36 × monthly (D90). **Replaces D82, D89 and D92.** |

### Tech, race conditions, realtime, notifications (round 7d, owner, 2026-12-07)

Project rule from the owner the same day: **no assumptions** — facts are checked before they are stated, and anything unclear is asked with options.

| # | Question | Owner's answer |
| --- | --- | --- |
| D95 | Saves at the same time | **Keep one save at a time per coach** (the engine's coach lock, like Apps Script's script lock: no double bookings, no lost saves). Finer locks per client or schedule **only when a coach's saves are measured waiting too long**, inside the hot-spot rewrite (D67). |
| D96 | Live updates | **Supabase Realtime for a few screens only**; everything else keeps the 60-second version check (Phase AJ). Free plan Realtime limit: 200 concurrent connections ([Supabase docs](https://supabase.com/docs/guides/realtime/limits)). |
| D97 | Which screens first | **Jadwal / Hari ini** (new bookings, reschedules, cancels) and the **live workout** (coach sees a client's sets as they are logged, and the other way). |
| D98 | Saving sets during a workout | **Only while the coach is watching** that client: the sets stream then; otherwise one save at Selesai, as today. |
| D99 | What travels over Realtime | **Only a "changed" signal** (no client data); the app then fetches through the engine with its normal login checks. Channel names are unguessable per coach. The owner first chose "the data itself", then switched after hearing it needs per-user Supabase tokens and new access rules (D53). |
| D100 | Clients without push | **They appear in the coach's wa.me reminder list** (as today; no WhatsApp API). |
| D101 | Where Free coaches see that list | **On Hari ini ("Kirim pengingat") plus a push to the coach** at reminder time; paid coaches also get the email digest. Hari ini is panel UI: before/after screenshots go to the owner first. |
| D102 | Which steps wait for the owner's OK | **Live-affecting steps only**: move nights, deleting data, production database changes, new paid services, secrets, anything sent to clients or coaches, look changes. Docs, code PRs (merge when green), tests, the test project and engine deploys after green CI go ahead. |
| D103 | A call near the 2 s CPU limit of Edge Functions | **Split the work first** (steps like the staged import, or SQL); stays free. The only CPU figures so far are from the demo-data spike (2–96 ms); real-data numbers are measured on xnkcoach.id/xnk before the move night. |
| D104 | Coach and client edit the same workout day | **Latest save wins** (as built in Phase AJ). Known gap, accepted: an offline save that arrives later can replace a newer edit. |
| D105 | iPhone push needs a Home Screen install | **A gentle "Tambah ke Layar Utama" card** on Hari ini for iPhone clients until they install or close it twice. |

### Security and data (round 7e)

| # | Question | Owner's answer |
| --- | --- | --- |
| D106 | Client login | **WhatsApp number only, as today** (no code or password). Accepted risk: someone who knows a client's number can open that client's portal; the guard stays 30 unknown numbers per 10 minutes per site (`MEMBER_LOGIN_MAX_FAILS`). The privacy policy says this plainly. |
| D107 | Deleting a client's data (UU PDP) | **Client taps "Hapus akun" in Saya → a request to the coach**, who confirms within 30 days. Then the client's data and photos are removed; finance totals stay without the name. The owner approves the first real deletion. |
| D108 | Restore drills | **Monthly**: one coach's nightly Drive copy is restored into the test project (xnk-test), counts are checked and the owner gets the result. Live data is never touched. |
| D109 | Someone keeps guessing a coach's PIN | **Same lock as today** (10 wrong PINs → 10-minute lock, `LOGIN_MAX_FAILS` / `LOGIN_LOCK_SECONDS`) **plus one email to the coach** when the lock happens. |
| D110 | Fake or bot sign-ups | **Cloudflare Turnstile** (free, usually invisible; [Cloudflare](https://blog.cloudflare.com/turnstile-ga/)) **plus an email link** the coach taps before the account opens. |
| D111 | Updates on a move night | **Live checklist in Claude's thread, no stop**: every step is ticked as it runs and the site is repointed automatically when every check passes (counts, logins, screens); the owner is pinged only on a failure. The date of each move night still needs the owner's OK (D102). |
| D112 | Health report after the move | **Daily email at 07:00 WIB for 2 weeks, then a Monday email**: errors, slowest calls, Free-plan usage, backup result. Error emails and 70/90 % usage alerts keep coming at once. |
| D113 | UI rules: no pill-shaped buttons, no wasted empty space | **New screens only.** Existing screens keep their look (and the move stays pixel-identical). Every UI change still needs before/after screenshots and the owner's OK before it merges. |
| D114 | New Wave 8 screens (sign-up, coach search, HQ) | **Build first, then screenshots** (phone and desktop, light and dark) for the owner's OK before merging; no separate mockup step. |
| D115 | Passing the speed check before the owner's move night (T-3186) | **Clearly faster than today**: each main screen (panel open, Jadwal, client page, portal Hari ini, booking, logger save) opens **at least 30 % faster** on Supabase than on today's Apps Script, measured the same way on both. If not, the date is held (the speed work comes first) and the owner gets the numbers. |
| D116 | Coach never confirms a deletion within 30 days | **Deleted on day 30 by itself.** The coach gets a reminder on day 7 and day 25, the owner an email on day 28. Keeps the 30-day promise in the Privacy text. Until the owner approves the first real deletion (`HAPUS_AKUN_LIVE`), day 30 only emails the owner. |
| D117 | A deleted client's session ratings and reviews | **Removed entirely** (stars and comments). The coach's star average and review count can drop. |
| D118 | Copy and correction of a client's data (UU PDP Pasal 7, 30/32) | **Next to Hapus akun in Saya:** "Unduh data saya" (instant .xlsx copy of the client's own rows) and "Minta perbaikan data" (request to the coach, 3×24 h countdown on the Dashboard). Breach steps are a written runbook: [Kebocoran.md](Kebocoran.md). |

## 10. Capacity on the Supabase Free plan (D55)

Measured: about 460 bytes per stored row. A Free coach with 3 clients writes roughly 1 MB a year; 200 Free coaches ≈ 300 MB a year of the 500 MB database. Function calls: a coach with a handful of active clients uses a few thousand calls a month; the 500,000 a month limit fits a few hundred active coaches, helped by the device copies and the edge cache for public pages. Photos are a paid feature, so Free coaches add nothing to the 1 GB file storage. The usage watch alerts the owner at 70 % and 90 %; nothing upgrades by itself (D55). When paying coaches make it worth it, the owner decides on Supabase Pro with the numbers in front of them.

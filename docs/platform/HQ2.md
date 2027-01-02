# New XNK HQ (2026-12-16)

The owner's new `/adminxnk` on xnkcoach.id, rebuilt clean on the `hq_*` tables. Plan: 4 waves, one PR each
(1 server, 2 page, 3 coach side, 4 switch). Waves 1 (server) and 2 (page) are built.

## Where things are

| What | Where |
| --- | --- |
| Tables | `apps-script/platform/adapters/hq.sql` (bottom part): `hq_perks`, `hq_codes`, `hq_code_uses`, `hq_referrals`, `hq_banners`, `hq_log`; new columns `hq_coaches.inactive / hidden`, `hq_plans.custom`, `hq_payments.method / code / disc_src`; `tenants.hidden` in `schema.sql` |
| Server | `apps-script/platform/adapters/hq2.js` (`createHq2`, pure `rules(P)`) |
| Route | same as the old HQ: `POST …/xnk-engine/hq`, `{fn, args}` → `{ok, data}`. `hq*` names go to hq2.js, `pusat*` to hq.js (`worker/index.ts`, `hqGet`). Same PIN (`pusatLogin`) and token |
| Bundle | `out/worker-hq.js` now carries hq.js + hq2.js (`tools/build-worker.js`) |
| Tests | `apps-script/platform/tests/hq2.test.js` (own Postgres schema `hq2t`), `pt-scheduler/tests/readonly.test.js` (panel-only read-only) |

## Rules (owner decisions)

- **Custom plan**: one-off per coach (`hq_plans.custom` = name, clients, coaches, price, features). `hq_subs.tier = 'lain'`.
  The coach gets base `pro` (1 coach) or `studio` (2+) with that feature list and limits.
- **Free access**: plan + length (or a date, or forever) + what happens after, chosen each time: back to Free, bill the
  same plan, or bill another plan. The after-state is written to `hq_subs` at once (due = day after the free period), so
  due-day emails and the old daily check already know it. The coach gets `trialUntil` + `after`, so it drops by itself
  even if HQ is late; the 06:00 tick ends the perk and sends the real plan.
- **Discount and promo code stack** (Zan, 16 Dec): coach discount first, then the code on what is left, never below
  Rp 0. A bill records what it used (`hq_payments.disc_src` = `perk:<id>,code:<id>`); a discount for N bills ends after N.
  Codes: % / Rp per bill (N bills or every bill) or free months (moves the due day); use limit, plan list, end date,
  once per coach. A used code is switched off, never deleted.
- **Nonaktif** = coach panel read-only, clients keep working: `hubReadonly(secret, true, note, false, true)` sets
  `XNK_READONLY_SCOPE=panel`; `_readonlyGate_` then refuses only admin functions (`_apiAdmin_` in Api.gs).
- **Tell the coach**: a switch on each save (`notify` argument). Email now; push through `o.notifyPush` (wave 3).
- **Referral** (D77): `refRecord(invited, inviter)` (sign-up `?ajak=`, wave 3). When the invited coach pays the first
  bill, the inviter gets 1 free month on the daily tick (`rewardOf` in hq2.js):
  - paid plan → due day + 1 month (a plan past its grace days: one month from today);
  - no paid plan → one month of **Pro**, then Free again (Zan, 24 Dec 2026). A running trial or free access ends first; a second
    paying invite adds a month. Stored as free access with reason `Bonus undangan`;
  - lifetime, complimentary or free forever → nothing, and the panel does not promise it (`invite.reward = ''`).
- **Change log**: every change in `hq_log` (when, coach, what, owner / sistem, told yes / no).

## One source for what the coach gets

hq2.js never talks to coaches itself. After a change it calls `legacy.syncCoach(slug)`, which runs the old HQ's
`subSync` + `planSync`. Those now read the same perks and custom plan through `rules(P)` (passed to `createHq` as
`o.rules`), so the old daily check and the new HQ always send the same thing.

## Daily tick

`hq2.tick()` runs from the engine's 5-minute tick after the old HQ tick, once a day from 06:00 WIB, **only when
`hq_settings.HQ2_LIVE = "1"`** (set in wave 4). It ends free access and used-up discounts, clears finished trials, turns
off old codes and banners, gives referral months, sends the plans and writes the log.

## Functions (all `fn(token, …)`)

Read: `hqHome`, `hqCoaches`, `hqCoach(slug)`, `hqMoney`, `hqSystem` (capacity, banner, pay info), `hqLog(slug, n)`,
`hqCodes`, `hqQuote(slug, tier, cycle, code)`.
Coach: `hqCoachAdd({name, slug, email, start})` (same account as a sign-up, PIN emailed), `hqCoachEdit(slug, {name,
email})`, `hqHidden(slug, on)`, `hqActive(slug, on, notify)`, `hqExtend(slug, notify)`, `hqResetPin(slug)`,
`hqClose(slug, confirm)`.
Plan: `hqPlanSave(slug, {tier, cycle, price, due, custom}, notify)`, `hqFreeSave(slug, {tier, months|until, after,
afterTier, reason, custom}, notify)`, `hqFreeStop`, `hqDiscSave(slug, {kind, value, bills}, notify)`, `hqDiscStop`,
`hqTrialSave(slug, {add|until|end}, notify)`.
Money: `hqPaySave(slug, {at?, amount, date, method, note, code, kind}, notify)`, `hqPayDelete(slug, at)`,
`hqProof(slug)`, `hqProofDecide(slug, id, ok, note, notify)` (bookkeeping stays in hq.js).
Codes, banner: `hqCodeSave`, `hqCodeDelete`, `hqCodeApply(slug, code, notify)`, `hqBannerSave({text, target, until})`,
`hqBannerStop(id)`.
For wave 3 (engine-internal, not on the route): `quote`, `useCode(slug, code)`, `bannerFor(slug)`, `refRecord`.

## Nothing deployed

Wave 1 changes no live behaviour until the engine is deployed (wave 4): the SQL is additive, the old page keeps its
`pusat*` calls, the new tick is off until `HQ2_LIVE`.

## Wave 2: the page

| What | Where |
| --- | --- |
| Source | `apps-script/platform/hq/` (`index.html`, `hq.css`, `hq.js`): four tabs Beranda · Coach · Uang · Sistem, coach detail, bottom sheets (dialogs on PC) for every write |
| Build | `apps-script/platform/tools/build-hq.js` → `adminxnk/index.html`, `hq.css`, `hq.js`; plans and prices written in from `Pusat.gs`; strict CSP (`connect-src` = engine only, no inline script) |
| Site | `build-xnkcoach.js --hq` adds `/adminxnk/`; the xnkcoach workflow passes `--hq` only when repo variable `HQ2_PAGE` = `1` (set in wave 4). Robots disallow `/adminxnk/` |
| Local | `XNK_PG_URL=… node apps-script/platform/tools/hq-dev.js 8790` (real hq.js + hq2.js on schema `hqdev`, fake coach engines, 7 sample coaches, PIN 123456; `HQ_DEV_SLOW=ms` delays answers) |
| Check | `tools/hq-check.js` (Playwright, phone 390 + PC 1440, light + dark, no sideways scroll, no errors; shots in `dist/hq-shots`, `DPR=2` for the owner); `tests/hq-page.test.js` |

Saves are optimistic: the sheet closes and the screen changes at once; a refusal puts the old state back, reopens the
sheet and shows the reason. Token in `localStorage` (`xnkhq:token`): one login per device, 90 days from the last visit; the
server sends a renewed token next to `data` at most once a day. Sistem → **Keluar di semua perangkat** (`hqLogoutAll`)
replaces `SESSION_SECRET`, which ends every HQ and Konten login. Rekening & QRIS still saves through
`pusatPayInfoSave`. The old page at xnk.web.id/adminxnk stays until wave 4.

## Wave 3: the coach side

| What | Where |
| --- | --- |
| Bridge | `worker/index.ts` `hqBridge`: two coach calls are answered with HQ data. `getHqInfo` (new stub in `BayarPaket.gs`, only checks the admin token) and `requestPlanPay` (the browser's `quoted` is dropped and replaced by HQ's quote; a bad code answers "Kode promo tidak valid."). Apps Script never calls HQ |
| Quote | `hq2.js` `coachInfo(slug, {quotes, code})`: per tier and cycle `{normal, price, months, code}`, the code check, the coach's free access / discount, the invite link, one banner. It never records a code use (that happens when the bill is paid). Discounts stack: coach discount first, then the code, never below Rp 0 |
| Panel | `parts/app/34-bayar-paket.part`: promo code box, strike-through normal price, "Gratis sampai …", "Ajak coach" row, also in Coach → Profil (opens a sheet: counts, WhatsApp / share, copy link; the light `getHqInfo` answer carries `invite`), banner `#hq-band` at the top (closable per message, `xnk_hq_bn`, checked at most every 10 min, owner only) |
| Referral | `xnkcoach.id/daftar?ajak=<slug>` → `signup.js` `refer` → `hq2.refRecord`; the inviter's free month: see Rules above |
| Notice | "Beri tahu coach": `hubNotify(HUB_SECRET, {title, body})` in `BayarPaket.gs` makes one coach push, group `paket` (on by default, quiet hours apply). Email is sent by the engine the same way as the other HQ mails |
| Off | Everything is inert until `hq_settings.HQ2_LIVE = '1'` (wave 4); before that the panel shows the old price list and no banner |
| Demo | `demo/?bayarhq`: fake HQ answer (20 % coach discount, code `HEMAT50`, a banner, invite link) |

Nothing is deployed in wave 3.

## Kesehatan (T-3552)

Sistem → **Kesehatan** (also first in Beranda "Hari ini" when something is wrong). Code: `adapters/health.js`;
calls `hqHealth(token)` (one call for the whole page) and `hqHealthAlert(token, on)`, both owner only. Numbers, coach
names and function names only.

| Card | Source |
| --- | --- |
| Kesalahan | `usage_errors` (kept 7 days): server crashes, by function and coach. A request the app refuses with a message is not counted |
| Cadangan | when each coach's data last left the engine: `usage_state` `export:<t>` (`full` = last complete pull) or `backup:<t>`. The Drive copy itself is checked by the job that makes it (it emails when it fails) |
| Tugas otomatis | the 5-minute tick's own record (`usage_state` `tick`), `DAILY_DAY`, `HQ2_DAY`, the usage check |
| Versi | engine `XNK_SHA` against `main` (GitHub compare), `version.json` of both sites (`build-app.js`) and of release `app-latest` (`apps.yml`); cached 10 minutes |
| Pakai | `capacity()` and `usage_daily` |
| Notifikasi | `pushView` |

Thresholds are in `HEALTH` in `health.js`: tick stopped 20 minutes, backup older than 48 hours, 10+ errors in an hour
(and 3× the usual), 90 % of a Free limit, 10+ failed pushes (more than were sent).

**Email peringatan** is off until the owner turns it on (`hq_settings` `HEALTH_ALERT`). It covers a stopped tick, an old
backup and an error jump: one email per incident to `PUSAT_EMAIL`. A stopped tick is noticed by ordinary requests. If the
whole server or database is down, nothing inside it can send an email.

Going live needs the engine redeployed (rebuilt `out/` bundles) and the xnkcoach site rebuilt. No database change.
Local: `HQ_DEV_SICK=1` seeds a problem state for `tools/hq-dev.js`.

## Chat with coaches (T-3670)

Zan, 25 Dec 2026: contact coaches from HQ with chat templates. HQ only fills the text and opens a `wa.me` link in a new
tab; **the owner sends it in WhatsApp**. No WhatsApp API or gateway, nothing is sent by the server.

- Where: **Chat** on the coach page, a chat button beside each "Hari ini" row (matching template picked), and
  **＋ → Chat banyak coach** (template, group, then one tap per coach, because WhatsApp opens one chat at a time).
- Templates: nine built in (`CHAT_TPL` in `adapters/hq2.js`), changed or added in Sistem → Template chat
  (`hq_chat_templates`; deleting a changed built-in one brings its first text back). Tone: "Coach" + "saya", friendly.
- Placeholders: `CHAT_FIELDS`. The page fills them per coach (`fillTpl`); a line with a value the coach does not have is
  left out, and a text that still has `{…}` cannot be opened. The date in "Trial atau gratis habis" is never a bill date.
- Contact: name and number from the coach's own profile (sheet `Coaches`, "Ini saya" first), else the sign-up number.
- Opening a chat writes "Chat WhatsApp: <template>" in the coach's Riwayat. It says opened, not sent.
- Functions: `hqChatSave(token, {key, name, text})`, `hqChatDelete(token, key)`, `hqChatLog(token, slug, name)`;
  `hqCoaches` also returns `chat` (templates) and each coach's `chat` (contact).

**Terakhir aktif** now comes from `hq_use`: answered panel calls per coach, WIB day and function name (`useName`,
`useSeen` in `adapters/usage.js`, called by the worker). Before, it read `tenant_state.updated_at`, which background jobs
also change, so every coach looked active. Names and counts only, never arguments; client calls are one line `~klien`;
rows older than 400 days are removed. It starts empty: "-" until a coach opens the panel.

Going live, in this order: the bottom part of `hq.sql` on xnk-prod, the engine (rebuilt `out/`), then the page.

## Follow-up (T-3671)

Private notes per coach (`hq_notes`; functions `hqNoteSave(token, slug, {id, text, follow})`, `hqNoteDone`, `hqNoteDelete`),
card **Catatan** on the coach page. The coach never sees them. "Hari ini" gets three more rows (now part of `nexts`, [hq/](../hq/README.md), in
`hq2.js`, numbers in `FOLLOW`, Zan 25 Dec 2026):

| Row | When |
| --- | --- |
| Tindak lanjut | the note's day has come; stays until **Selesai** or a new day |
| Belum ada klien | 3 days after sign-up and still no client |
| Lama tidak aktif | 7 days without opening the panel (`quiet`, from `hq_use`; a coach never seen counts from the day counting started) |

The last two rest for 7 days after a chat was opened, and while the coach has an open follow-up day. A trial shows from 3
days before its end (was 7); bills stay at 7.

## Uang → Grafik (T-3672)

`hqMoney().stats` (`moneyStats` in `hq2.js`, read-only, no new tables): payments per month for 12 months (tap a bar for
the amount), bills that fall in the next calendar month, monthly value per plan now (a yearly price counts a twelfth), and
who stopped paying (paid before and now on Free, inactive or gone, or past the grace days). Late coaches count in none of
the next-month and per-plan numbers. Dollars are shown apart, never converted.

## Pemakaian (T-3673)

On the coach page, `hqCoach().act` (`activity` in `hq2.js`): completed sessions, workouts logged (one per client and day)
and active clients for eight 7-day blocks ending today, counted in SQL from the coach's own `Schedules` and `WorkoutLog`;
and on how many of the last 30 days each feature was used (`USE_FEATURES`, from `hq_use`). **Numbers only: no client name
or ID leaves the query** (Zan, 25 Dec 2026; tested). A feature counts only calls that need a tap; pages the panel loads
ahead by itself, such as `getFinancePage`, are not in the list. Until 30 days have been counted the heading says "sejak".

**QR payments (T-4207, 2027-01-02):** `adapters/hq-pay.js`, see [hq/README.md](../hq/README.md) §5. A code is recorded as used when the QR payment comes in.

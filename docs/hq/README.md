# Phase AZ: XNK HQ that says what to do next (T-4200+)

**Status: plan approved by Zan 2027-01-02. Release 1 (T-4200, T-4201, T-4202, T-4210) live since 2027-01-02:** `xnk-engine` v88, commit `aaaf4be`, no database change. Way back: pin the engine to `516f0457527944c714abb91980515556a6118048` (v87) and revert the merge of PR 491. How HQ works today: [platform/HQ2.md](../platform/HQ2.md).

Most coaches are on Free today, so this phase is about coaches who start and then pay, not about more income charts.
This repository is public: no real coach, client or income numbers in these files.

## Zan's choices (2027-01-02)

| # | Choice |
| --- | --- |
| Z1 | Goals: Free to paying, keep coaches active, less manual work, help coaches faster. |
| Z2 | The problems now: "I don't know what to do next" and "too many taps". The look itself is fine and stays. |
| Z3 | Mostly used on the phone. One tap away: chat, change plan or give free access, see how a coach is doing. |
| Z4 | First screen = "next step first": small black card, one list in order of importance, path counts below. |
| Z5 | Coach page = short page + closed rows + **Lainnya**. |
| Z6 | A coach has **started** with 3 clients added and 3 sessions completed. |
| Z7 | A started Free coach: Zan gets an alert and decides about a chat or discount. Nothing goes to the coach by itself. |
| Z8 | Automatic tips by email and push, each with its own switch. WhatsApp stays by hand. |
| Z9 | Payment with Zan's DANA QR, matched by the HQ app on Zan's Android phone (DANA is on the same phone). An exact match turns the plan on at once, with undo. |
| Z10 | Push to Zan: payment or proof, new coach, ready to pay. No morning summary. |
| Z11 | A coach who stops paying is asked why, one tap. No automatic offer. |
| Z12 | Open a coach's panel, view only. The coach is told and it is recorded. |
| Z13 | **No AI.** The summary and the chat builder follow fixed rules. |

Not in this phase: a helper login, a payment company (Midtrans, Xendit), BOQris (not found, never checked), health scores, cohort charts.

## 1. First screen (T-4200, T-4201)

```
| MASUK JANUARI     Rp 249rb   |
 Hari ini · 3
| Coach A                      |
| 3 klien, 5 sesi. Siap bayar  |
| [Chat]  [Beri diskon]        |
 Daftar 4 > Mulai 2 > Bayar 1
```

- **One row per coach.** When several things apply, the most important one shows, the rest as "+1" on the coach page.
- The order, top first. Every row says why and has Chat plus one fitting button (or only the one button where a chat makes no sense):

| Row | When | Button |
| --- | --- | --- |
| System problem | Kesehatan reports one | Lihat |
| Proof or unmatched money | waiting | Periksa |
| Late | past the due day | Catat bayar |
| Ready to pay | started (Z6), on Free or in the trial | Beri diskon |
| Full | client limit reached, not started | Ubah paket |
| Trial or free access ends | 3 days or less | Tambah hari |
| Own follow-up | the note's day has come | Selesai |
| No client yet | 3 days after sign-up | Lihat |
| No session yet | has a client, 7 days without a completed session | Lihat |
| Quiet | 7 days without opening the panel | Lihat |
| Due soon | 7 days or less | Lihat |

- The existing rests stay: 7 days after a chat, and while a follow-up day is set. A row can also be put away for 7 days (**Nanti**, in the row's menu).
- More than 5 rows: the first 5 and "Lihat semua".
- Path counts: **Daftar → Ada klien → Mulai → Bayar**, each coach counted once, at the furthest step. Tap = the coach list with that filter.
  Left out: Zan's own account, coaches who left. Free of charge (Komplimen, free access) is not "Bayar".
- Capacity, latest payments and promo codes leave the phone's first screen; they stay in Sistem and Uang. The PC keeps them in the side columns.

Server (changed while building: **no new table**, so nothing to change in the production database): `snapshot` in `adapters/hq2.js` counts
clients and completed sessions from the coach's own sheets each time, with the day the 3rd client and 3rd session came. **Only counts and days
leave the query, never a client name or ID** (tested). `nexts` picks one line per coach in the order of `NEXT`; "Nanti" is kept in
`hq_settings` `LATER` and hides that reason and everything less important. The alert "ready to pay" (T-4203) keeps its own list of who was already told.

## 2. Coach page (T-4202)

- Top card: name, plan, due day, the path with the current step, then **Chat · Paket** (**Lihat** joins with section 6).
- "Langkah berikutnya": the same sentence and button as on the first screen.
- One line of numbers: clients, sessions, last active.
- Closed rows with a count: Catatan, Pemakaian, Pembayaran, Undangan, Riwayat, **Lainnya**. Each opens in place and remembers nothing.
- **Paket** is one sheet: change plan, free access, discount, promo code, trial, extend.
- **Lainnya**: hide from search, account active, reset PIN, change details, close account (still red, still typed to confirm).
- PC: left column = the above, right column = notes and usage already open.

Chat is 1 tap from a line in "Hari ini"; change plan and free access are 2 (**⋯**, then the row), checked in `hq-check.js`. From the coach page they are 2 taps (**Paket**, then the row).

## 3. Alerts on Zan's phone (T-4203)

- HQ has no push of its own today. The HQ Android app already has the parts (`XNKPush`, its own Firebase id).
- New table `hq_devices`; Sistem → **Notifikasi** with one switch per type and "Kirim tes".
- Types: payment or proof, new coach, ready to pay (once per coach, ever). Tap opens that coach or proof.
- Quiet 21:00–06:00 WIB except a payment. Text: coach name, plan and amount; never client data.

## 4. Automatic tips and "why did you stop" (T-4204, T-4205)

| Tip (email + push) | When | Not sent when |
| --- | --- | --- |
| Add your first client | day 1, again day 3 | a client exists |
| Book and finish a session | 3 days after the first client | a session is done |
| Send the client app to your client | first session done, no client has logged in | a client logged in |
| We miss you | 7 days without opening the panel, at most once in 30 days | the coach came back |

- The welcome, trial and bill messages exist already and are not sent twice.
- At most one tip in 3 days; none within 3 days after Zan chatted; none to a coach who left. Sent 09:00–18:00 in the coach's own time zone and language.
- **All switches start off.** Zan reads the texts and turns them on. Only steps reached after that day count, so old coaches do not get a pile of messages.
- Every email has "Stop these tips". Sistem → **Pesan otomatis**: switch, text, sent, and how many took the step within 7 days.
- Every tip is a line in the coach's Riwayat.

**Why did you stop** (T-4205): once, in the panel, for the account owner, when a paid plan has dropped to Free. Five answers: too expensive,
few clients, hard to use, a feature is missing, other (free text, 200 characters). Can be closed. Shown in Uang → Grafik next to "who stopped".

## 5. Pay with the DANA QR (T-4206…T-4208)

How it goes for the coach:
1. Bayar → plan and cycle → **QR with the exact amount**, for example Rp 248.963 in place of Rp 249.000. The last digits are unique to this
   payment and always a little lower, never higher.
2. The coach scans with any bank or e-wallet and pays.
3. Zan's phone gets the DANA notification. The HQ app reads the amount and sends it to HQ.
4. Exactly one open payment has that amount: the plan turns on, the coach gets a receipt, Zan gets an alert with **Batalkan**.

Rules:
- An open payment is valid for 24 hours; its amount is not given out again for 7 days.
- No match, late, or two candidates: nothing turns on. It waits in Uang → Tunggu as "Uang masuk belum cocok", with one tap to choose the coach.
- **Batalkan** puts the earlier plan, due day and used promo code back, for 7 days.
- The proof photo stays as the second way, for bank transfer, for dollars, and when the phone is off. After 10 minutes without a match the coach
  is offered "Kirim bukti".
- Zan's DANA QR is pasted once in Rekening & QRIS. HQ writes the amount into a copy (the standard EMV field plus a new checksum), on the server.

Safety:
- The Android permission lets an app read **every** notification. The code drops everything not from the DANA app on its first line, and
  sends only amount, time and a fingerprint. Names and other text never leave the phone. Only the HQ app has this code, not the other apps.
- The phone gets its own key, which can only report a payment and can be withdrawn in Sistem. Each report counts once. Without signal it waits on the phone.
- Sistem shows when the phone last reported in; after 24 hours of silence Zan gets an alert and coaches see the proof photo first.

**T-4206, tested on Zan's phone with real payments (2027-01-02, Samsung SM-G990E, Android 16):** package `id.dana`, title "Pembayaran Masuk", text
"Rp1 diterima di XNK Coach, Komputer.". The exact amount (Rp 1.037, Rp 1.038), no payer name, 0 seconds after posting, with the screen on and off; an empty
group line comes along and is skipped. Installing outside a store did not block the permission. Still open: does it come back by itself after a restart and
after a night (Sistem → Bayar otomatis shows the last report), and Zan asks DANA: may the amount be filled into my own QRIS? The test app is deleted; its way
of reading is now in the HQ app.

**Built (T-4207, T-4208), off until Zan switches it on:**
- `adapters/hq-pay.js`: QRIS text → same QRIS with an amount, orders, matching, Batalkan, the phone's key. Tables `hq_pay_orders`, `hq_pay_in`; settings
  `PAY_AUTO` (switch + QRIS text, never in this repository) and `PAY_READER` (hash of the phone's key, last report).
- **A coach sees the QR only when** the switch is on, a QRIS is saved and the phone reported within 24 hours (`getHqInfo.auto`). Otherwise Bayar is as before.
  A dollar account and prices under Rp 10.000 always use the proof.
- Panel (part 34): `getHqInfo({pay})` makes or returns the order, `getHqInfo({payId})` is asked every 5, later 15 seconds while the QR is on screen. Both are
  answered by the worker (`hqBridge`), owner login only. "Transfer / kirim bukti" is always one tap away and asks for the same amount.
- Another plan picked = a new QR; the old one no longer turns anything on by itself (`ganti`), but is offered in "Mungkin dari". A proof that Zan accepts closes
  the open QR (`bukti`), so late money does not extend twice.
- HQ: Uang → Tunggu (belum cocok, sedang membayar, lunas otomatis with Batalkan), Hari ini "Uang masuk", Sistem → Bayar otomatis. `/adminxnk/#uang` opens Tunggu.
- Android: everything is in `android/app/src/hq/` (`DanaText` reads the amount, `DanaListener`, `DanaBox` = key + queue, `DanaJob` = retry and a sign of life every 6
  hours); every other app gets the empty `src/lain/java/XnkExtra`. Tests: `gradle testDebugUnitTest -PxnkApp=hq`. **When DANA changes its text**, the count
  "Notifikasi DANA tak terbaca" goes up and nothing turns on: fix `DanaText.PAID` and release the app.
- Known gap, from before: a promo code sent together with a **proof photo** is not recorded as used when Zan accepts the proof. With the QR it is.
- Going live, each with Zan's yes: the two tables on xnk-prod → engine and site → HQ app from release app-latest → in Sistem: QRIS, connect the phone, allow, one real payment
  → switch on. Then change the answer "Bagaimana membayar paket?" in `platform/tools/build-bantuan.js`.

## 6. Open a coach's panel (T-4209)

- **Lihat** on the coach page → a reason (short list) → the coach's panel in a new tab, view only, 1 hour, with a band "Dilihat oleh XNK" and **Selesai**.
- The coach gets a push at once: "XNK membuka panel Anda untuk membantu (alasan). Hanya melihat." Every visit is in Riwayat, and the coach sees the list in Pengaturan → Akun.
- The server decides, not the screen: a token of its own kind with an **allow-list** of read functions. A new function is closed until added (test). No saving, no export, no login or PIN functions.
- **Hidden even for Zan:** health form, body measurements, body composition, progress photos, nutrition, private notes, dietitian forms. The
  Privacy Policy promises that only the client and the coach see health data, measurements and photos. Phone numbers are masked.
- The tab never touches a login that is already on the device (kept in the tab only).
- Before it goes live: Terms, Privacy Policy and the English DPA say that XNK may look, view only, to help. Under the DPA, XNK acts only on the
  coach's instruction, so coaches who signed the **English** terms tap **Izinkan** first. Zan approves the texts.

QR facts (2027-01-02): Zan's QR is a normal static QRIS (`01` = `11`, no amount, checksum right, merchant class UMI). HQ makes a **dynamic** copy per
payment: `01` = `12`, amount in tag `54`, new CRC16 in `63`. Same method as [verssache/qris-dinamis](https://github.com/verssache/qris-dinamis) (MIT).
No rule of Bank Indonesia or DANA was found that allows or forbids this; Zan asks DANA. BOQris is not needed. The QR itself never goes into this repository.

## 7. Summary and chat builder, no AI (T-4210)

- **Chat builder:** the chat sheet starts with the template that fits the coach's line; **Tambah kalimat** switches sentences on and off (`CHAT_BITS`: use
  in numbers, features not tried, next plan with its price, discount, invite link, guide, phone call). A sentence shows only when the coach has every value
  in it. It goes in above the last line; typed text stays. Zan reads and sends it in WhatsApp.
- **Ringkasan** on the coach page: three numbers and up to three short sentences (`coachSummary`).
- **Ringkasan 7 hari** on the first screen: sessions, new, started, paid, stopped opening the panel, and who first (`weekReview`).
- Two new templates: Siap bayar, Belum ada sesi.

## Tasks

| Task | Content | Depends on | Model | Effort |
| --- | --- | --- | --- | --- |
| T-4200 | Steps, order of the list, path counts (server, SQL, tests) | — | Opus 5.6 | high |
| T-4201 | First screen | T-4200 | Sonnet 5.6 | high |
| T-4202 | Coach page, Paket sheet, Lainnya | T-4200 | Sonnet 5.6 | high |
| T-4203 | Push to Zan | T-4200 | Opus 5.6 | medium |
| T-4204 | Automatic tips | T-4200 | Opus 5.6 | medium |
| T-4205 | Why did you stop | — | Sonnet 5.6 | medium |
| T-4206 | DANA test on Zan's phone (test app, 1 report) | — | Opus 5.6 | medium |
| T-4207 | Payment orders, QR with amount, matching, undo | T-4206 | Opus 5.6 | high |
| T-4208 | DANA reader in the HQ app, phone status | T-4206, T-4207 | Opus 5.6 | high |
| T-4209 | Open a coach's panel, legal texts | T-4202 | Opus 5.6 | high |
| T-4210 | Summary and chat builder, fixed rules | T-4200 | Opus 5.6 | medium |

- [x] T-4200 · [x] T-4201 · [x] T-4202 · [x] T-4210 · [ ] T-4203 · [ ] T-4204 · [ ] T-4205 · [~] T-4206 (restart, DANA's terms) · [x] T-4207 · [x] T-4208 (live 2027-01-02, switch off) · [ ] T-4209

Releases, each live before the next starts:
1. **Know what to do:** T-4200, T-4201, T-4202, T-4210. Needs a new engine pin and the xnkcoach site; no database change.
2. **Hear it in time:** T-4203, T-4204, T-4205.
3. **Get paid by itself:** T-4206, then T-4207 and T-4208. The test T-4206 can run beside release 1.
4. **Help on the spot:** T-4209.

Every release: screenshots of phone and PC (`hq-check.js`, light and dark) to Zan before it goes live, a new engine pin
([apps/Release.md](../apps/Release.md)), new tables with row level security and no rights for `anon` / `authenticated`, additive SQL only.
Zan approves each change to the production database.

## How we know it worked (look on 1 March 2027)

- New coaches who reach "started" within 14 days: the count before and after. Few coaches, so look at each one, not at percentages.
- Free coaches who became paying.
- Payments that turned on without a tap, and wrong matches (must be 0).

## What Zan does

1. ~~Look at the screenshots of release 1~~ (yes, 2027-01-02).
2. ~~Four small payments with the test app~~ (done, 2027-01-02). One question to DANA: may the amount be filled into my own QRIS?
3. Read the four tip texts and the legal texts before their switches go on.

## Start prompt (one new thread per task)

> Read CLAUDE.md, docs/hq/README.md and docs/platform/HQ2.md. Do task T-42xx only. Keep the current look of HQ. Show me screenshots before anything goes live.

## Sources

Home with "what needs my attention": [Shopify](https://shopify.dev/changelog/the-new-dev-dashboard), [Stripe](https://docs.stripe.com/dashboard/basics). Activation, time to start and stuck share: [Customer.io](https://customer.io/learn/product-led-growth/saas-activation-playbook).
Opening a customer's account with a reason, a time limit and a record: [WorkOS](https://workos.com/blog/support-impersonation-delegated-sessions), [AppMaster](https://appmaster.io/blog/secure-admin-impersonation-guardrails).
QRIS is not in the list for automatic renewal: [Midtrans](https://docs.midtrans.com/reference/create-subscription). Notification access for apps outside a store: [Android Authority](https://androidauthority.com/android-15-restricted-settings-sideloading-3481098).
Developer verification: [Android](https://developer.android.com/developer-verification). Read through search summaries on 2027-01-02, not page by page.

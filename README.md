# XNK Coach

**MADE TO MOVE.** The coaching app behind XNK: a panel for personal trainers and a portal for their clients.

| | |
| --- | --- |
| Website | https://xnkcoach.id |
| App (coach + client) | https://app.xnkcoach.id |
| Founder | Yandura Jizdan, Purwokerto, Indonesia |

**What it does**

- Coach panel: clients, schedule, sessions, programs, nutrition, finance, reports.
- Client portal: booking, workout logger, meal plan, progress, share cards. Works offline.
- XNK HQ: plans, billing and backups for every coach.

**Stack**

- Engine on Supabase (Postgres + Edge Functions), pages on Cloudflare.
- Older coaches ran on Google Apps Script + GitHub Pages; that code still lives here.
- Phone first, light and dark, Indonesian UI.

**Related repos**

- [xnk-template-site](https://github.com/xnkzzxd/xnk-template-site): coach list and hub workflows.
- [BookingPT](https://github.com/xnkzzxd/BookingPT): public site xnkbooking.my.id.
- [BookingPT-Client](https://github.com/xnkzzxd/BookingPT-Client): old client portal book.xnkbooking.my.id.

---

## Developer notes

Rules for agents and developers: [docs/Agent.md](docs/Agent.md). Phase index: [docs/README.md](docs/README.md).

The old panel site **xnk.my.id** (GitHub Pages, `CNAME`) now redirects to https://coach.xnkcoach.id/xnk/. Workflow `xnkcoach.yml` builds xnkcoach.id with `tools/build-xnkcoach.js` and pushes it to branch `site-xnkcoach`, which Cloudflare Pages publishes.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The old page wrapper (booking app in an iframe). Published at `/legacy/` (and at `/` again with the rollback variable `ROOT_LEGACY=true`); the live `/` is the static app built by `tools/build-static.js` (Phase AAA, see `docs/aaa/`). |
| `404.html` | Shown for unknown addresses; sends visitors back to the home page. |
| `manifest.webmanifest` | Name, colors and icons used when the site is installed on a phone. |
| `logo.png` | Original logo (white mark on transparent). Source for all icons. |
| `favicon.ico` | Browser tab icon (16, 32, 48 px). |
| `icon-192.png`, `icon-512.png` | App icons (rounded black square). |
| `icon-maskable-512.png` | Android app icon; the logo is smaller so Android can crop it to any shape. |
| `apple-touch-icon.png` | iPhone/iPad home-screen icon (180 px). |
| `offline.js`, `offline-host.js`, `offline.css`, `sw.js` | The no-signal "Catat offline" screen and the service worker that lets this page open offline. |
| `demo/` | Offline demo with sample data: `demo/` = PT panel (PIN 123456), `demo/?klien` = client portal; the pill at the top switches. Built by `apps-script/pt-scheduler/tools/build-demo.js`; never edit by hand. |
| `robots.txt` | Tells search engines not to crawl the site. |
| `_config.yml` | Keeps `apps-script/`, `docs/`, `CLAUDE.md` and this README off the public website. |
| `docs/` | Upgrade plan: `PRD.md`, `Design.md`, `Task.md`, and `Agent.md` (rules for AI agents and developers). `docs/coach/` has the same four files for the coach phase (`PRD.md`, `Design.md`, `Agent.md`, `TODO.md`); later phases have their own folders (`finance/`, `loop/`, `portal/`, `workout/`). Not published. |
| `CLAUDE.md` | Loads `docs/Agent.md` for Claude Code. Not published. |
| `apps-script/` | Source of the Apps Script apps (PT Scheduler), auto-deployed by GitHub Actions — see [apps-script/README.md](apps-script/README.md). |

**iPhone.** `index.html` measures the iPhone safe area (notch, home bar) and the keyboard height. It passes them to the app as plain numbers, because iOS hides both inside iframes. It also takes the app's theme colour for the Safari bars, and never lets Safari zoom the page out. The app docks its bottom bar on iPhones and suggests "Tambahkan ke Layar Utama" once. Details: [docs/ios/TODO.md](docs/ios/TODO.md).

## Access

PTs log in **inside the app** with the admin PIN. The Apps Script server checks it,
so opening the `/exec` address directly does not get around it. Each phone stays
logged in for 30 days; after 10 wrong PINs in 10 minutes, login locks for 10 minutes
and Telegram gets an alert. These are defaults: the panel's **Pengaturan** page can change
them, plus Telegram, reminders, notification email and business hours. Daily client reminders rotate through texts per day group (Senin, Jumat, Sabtu, Minggu, other weekdays, holidays; sheet `PesanVariasi`), greet clients as "Kak <first name>", and meal reminders follow the client (session day, first 14 days, nutrition goal, pantangan, budget); science-based tips are listed with their sources in [docs/reminder/Sumber.md](docs/reminder/Sumber.md).
Optional **Web Push** (Phase Z, off until installed, [docs/push/Setup.md](docs/push/Setup.md)) sends native notifications to coach and clients: sessions the day before (19:00) and the morning of the day (06:00), PR, meals, and renewal requests. Apps Script plans them; a GitHub Actions workflow sends them.

The PIN is the `ADMIN_PIN` Script Property of the Apps Script project. Changing it logs
every phone out. How to change it (also without opening the editor) is in
[apps-script/README.md](apps-script/README.md).

**New-client guide.** Clients who sign up themselves get a step-by-step guide in the
client portal (dark screen, one highlighted button per step, once per page). Existing
clients, renewals and clients added by the PT don't. It is on by default; switch it off
in **Pengaturan → Tampilan → Panduan klien baru**.

**Client portal for phones (Phase X).** The portal's bottom bar is Hari ini · Latihan · ＋ · Makan · Saya.
Hari ini shows the next session, a server-computed to-do list and the package; booking is a
three-step full-screen flow; a bell collects coach info, reminders and achievements. Saya holds an
athlete card the client customises (nickname, motto, app-wide accent colour, card style, stats,
featured badges) with a level from activity points, stored in the account. An unknown WhatsApp
number can register in five steps from the login screen. See `docs/portal2/`.

**Client portal on tablet, laptop and PC (Phase Y).** From 768 px the portal behaves like a Mac
app: light sidebar (icon rail on portrait tablets), thin title bar with per-page buttons, a ＋ pull-down
menu, a bell popover, right-click menus on routines, sessions, foods and to-dos, details in a
right-hand panel, and booking in one two-pane window. Phones are unchanged. See `docs/desk/`.

**Booking slots.** The landing page and the client portal load the free hours when they
are opened and reuse them for 2 minutes; nothing polls in the background, which keeps the
Apps Script quota low. Every client booking is checked by the server under a lock in the
same call that saves it. If the hour was just taken, the client is not shown an error: the
booking sheet stays open with up to three nearby free times for the same duration. A time
like 07:15 is booked as the whole hour from 07:00.

**Fast reopen and offline logging.** The client portal and the PT's client pages keep the
last data on the device, so workout logs, food logs and progress show at once. The server
gives every client a data version; the heavy data is fetched again only when that version
changed (someone saved something), the day changed or the copy is old. The PT's device keeps
at most 15 recent clients and forgets them on logout. Workout and food logs also work without
signal: they show at once marked "waiting for signal" and are sent automatically, without
duplicates, when the connection is back. Both sites also open with no signal at all: a small
"Catat offline" screen (`offline.js`, `offline-host.js`, `offline.css`, cached by `sw.js`) shows the last copy and
keeps new notes until the app is open again. The same four files are copied to BookingPT-Client with
`apps-script/pt-scheduler/tools/sync-offline.js`.

**Workout logging.** The PT writes each client's program in a form (days, exercises,
sets, rep range or a per-set scheme with warm-ups, target weight, rest, supersets). The
client (portal) and the PT (panel) log a workout on one full-screen page: every set
starts from last time's numbers (or a heavier weight once the top of the rep range was
reached), one tap on ✓ logs it, a rest timer starts by itself, and the screen stays on.
Every tap is kept on the phone, so closing the app loses nothing; the workout is sent
once at the end, and if the signal drops it waits and is sent again later. Past days
(client 7 days, PT 90 days) can be added or edited on the same page.

Since Phase O the client's **Latihan** tab works like Hevy: "Mulai latihan kosong",
one card per routine with "Mulai rutinitas", a routine page with a volume / reps /
duration chart, routines the client builds or copies from the PT's shared templates
(*Jelajahi*), and a logger with a duration / volume / sets bar, a muscle map and one
table per exercise (SET | SEBELUMNYA | KG | REP | ✓). Exercise search filters by
equipment and muscle, picks several at once and can create a custom exercise. Workout
settings (rest, previous values, warm-up and plate calculators, RPE, sound) are kept on
the device.

Since Phase P the same tab has a **Makan** segment: the client fills in height, sex, goal
and food restrictions once (weight comes from Progres), then sees BMI, WHtR, BMR, TDEE
and a daily calorie / macro target (always computed by the server, never typed by the
PT), a one-day menu built from the Indonesian food composition table (TKPI 2020, with
household portions, swaps and a weekly shopping list), and a daily food log. The PT sees
the numbers and the last 7 days of logs on the client page (tab Gizi) and approves or
rejects suggested calorie changes from the dashboard. Everything is estimates, not
medical advice; on by default, switch under Pengaturan → Tampilan.

Since November 2026 the daily menu is made of named **meal packages**: Javanese and
Sundanese home cooking and everyday healthy dishes (garlic fried chicken, poached or
grilled chicken with green sambal, soto, bakso, soups, pepes, pindang), 47 in total.
Twenty home recipes get their numbers computed at build time from their ingredients
(TKPI 2020 plus panganku.org, Kemenkes' online table). The planner keeps coconut-milk
dishes to 1 a day and 3 a week, fried food to 1 a day, and never serves the same main
dish twice in a week. A client can swap a whole meal for another package with the same
calories and protein. See `docs/nutrition/Menu.md`.

## Common changes

**Booking app URL.** It is written once, in the `src` of the `<iframe>` in
`index.html`. Redeploying the
Apps Script with *Manage deployments → Edit → New version* keeps the same URL;
creating a *new* deployment gives a new URL that must be pasted here.

**Brand color.** `#111111` appears in `index.html` (`--brand` and `theme-color`),
`404.html`, `manifest.webmanifest`, and as the background of every icon image.

**Logo or icons.** Keep the same file names and sizes, then replace the images:

| File | Size | Background | Logo width |
| --- | --- | --- | --- |
| `icon-192.png` / `icon-512.png` | 192 / 512 px | `#111111`, corners rounded 22%, transparent outside | ~70% |
| `icon-maskable-512.png` | 512 px | `#111111`, full square | ~50% |
| `apple-touch-icon.png` | 180 px | `#111111`, full square | ~66% |
| `favicon.ico` | 16, 32, 48 px | `#111111`, rounded | ~82% |

## After publishing

In **Settings → Pages**, make sure **Enforce HTTPS** is ticked. The page also
switches `http://` visits to `https://` itself, since the app sends the login PIN.

### Client view upgrade (Phase Q)

Every portal tab and every tab of the client page in the panel opens with a black summary card, and the Klien page gained an "attention" filter, sorting and a card/list switch. `Wawasan.gs` interprets progress, fitness tests, the workout log and the food log (body report, strength and stalls, muscle balance, activity calendar) for three ranges at once, in a client tone and a coach tone. No new sheets or public functions. See `docs/klien/`.

## Automatic training programs (Phase U)

Evidence-based automatic programs built from the gym's own equipment list (Pengaturan → Latihan & Alat), Hevy-style English exercise names, muscles for manually typed lifts, and our own muscle map. On by default; `PROGRAM_AUTO_ENABLED=false` turns it off. Coach programs are never overwritten. Rules and sources: [docs/program/Rules.md](docs/program/Rules.md); plan: [docs/program/PRD.md](docs/program/PRD.md). The 8 beginner gym lifts are drawn with our own animated figure (`figure/rig.min.json`, built by `tools/build-rig.js`, joint angles sourced in [docs/program/Gerak.md](docs/program/Gerak.md)) instead of third-party GIFs. Exercise examples are the library GIFs (hotlinked, © Gym visual) with our own figure as the fallback; tapping a thumbnail opens a large view with muscles and equipment, and viewed GIFs are kept for offline use. Phase AI (docs/gerakan) gives every library exercise sourced main / helper muscles from 47 movement patterns, adds 20 XNK exercises with form cues, Indonesian search words, and a matcher that gives manually typed exercise names their muscles (sure matches join the library history). Release 3 adds the Advanced level (`lanjutan`), 5–6 training days from Intermediate up, a daily level suggestion that the client or coach accepts (never automatic), and an entry test (push-up, chair stand, plank, lift check). Releases 4–5 add 30 built-in XNK templates (`tools/program-templates.json` → `src/TemplateData.gs`) that coaches preview and apply per equipment profile, that clients can copy from the gallery when the owner turns it on, and that the automatic program now starts from (`auto:2`). Release 6 lets clients swap an exercise (routine detail or the live logger, today only or from now on) for one of five ranked substitutes; the coach is told and can undo or lock it. Release 2a (with Hevy's permission) rebuilds the library as v5: about 450 common exercises carry Hevy's names, about 217 are new, and each has our own small re-encoded video and poster (`exercises/media/`, steps in `exercises/howto.min.json`); every old exercise ID still resolves.

## Share cards (Phase T)

**Coach posters (Phase AG).** Coaches make 9:16 and 4:5 promotional posters on the device: package promo, free slots this week, coach profile, a client testimonial (only comments the client allowed), coaching results (numbers only) and a client success story (only for clients who switched on consent in the portal). On coach sites the coach's brand leads with a small "Didukung XNK" mark; on xnk.my.id the owner also gets an XNK Coach poster. Nothing is uploaded. Details: [docs/poster/](docs/poster/PRD.md).

**Client feature lock (Phase AH).** A coach can lock Makan, Latihan, Progres, Booking or Info & Tips per client, with a preset per package that is copied to *new* clients only (old clients and renewals are never changed). Locked features look greyed with a lock; a tap opens a sheet with a WhatsApp button to the coach, and the server refuses the calls itself. New clients whose sessions run out get a computed "package finished" lock until they renew. A master switch (Pengaturan → Tampilan) is off on xnk.my.id and on by default for coaches on xnk.web.id; off means nothing changes. Details: [docs/lock/](docs/lock/PRD.md).

**Client ratings on the coach profile (Phase AK).** Each coach profile shows that coach's own ★ average, review count, star bars, the five package-evaluation aspects and comments clients allowed (masked names, newest first, from 3 reviews), on the portal, the hub info page, booking chips and the landing. Coaches get a Ulasan tab with a monthly chart, warnings, all reviews and hide/show; new reviews send a push. On by default; Settings → Tampilan turns it off. Details: [docs/rating/](docs/rating/README.md).

**Coach kit (Phase AD).** Coaches can put a client on hold (holiday, sick, stopped) so reminders, push, booking, streaks and "needs attention" flags respect it, and clients can ask for a hold from the portal. Every body measure has a "how to measure" guide on our own body figure, and hip is a normal measure. The coach panel gets faster workout logging (finish + complete session, repeat last, machine settings and cues, switching clients), food logging and daily food feedback for clients, and 31-day food views. Clients and coaches can make a PDF progress report on the device with one tap; nothing is stored or uploaded. Details: [docs/coachkit/](docs/coachkit/PRD.md).

**Workout sync (Phase AJ).** A session that is done and logged shows its workout (summary, **Detail latihan**, this session's note) instead of offering to log it again; history rows open a read-only day view with **Edit** inside. The latest save wins for a day's exercise, whether the coach or the client saves it. Open screens (portal, coach client page, session detail, `/app/`) ask for the client's data version every 60 s and when the app comes back to the front (`getMyDataVer` / `getMemberDataVer`, cache reads only) and reload only when it changed; every workout change also refreshes share-card period data, history and the offline copy. Details: [docs/sinkron/](docs/sinkron/TODO.md).

Clients and coaches can create transparent PNG cards (workout, records, progress, nutrition, monthly recap, badges) for Instagram Stories and WhatsApp Status. The images are drawn in the browser (`Bagikan.html`) and shared through the wrapper page's native share sheet; nothing is uploaded. Phase T2 adds body-measurement, badge-collection, consistency and before/after photo cards, a full-screen editor (phone: preview + tabs + swipe; desktop: two columns), templates, per-number on/off and order, EN/ID labels, period and comparison data from `getMyShareData` / `getMemberShareData`, an optional QR code, HQ PNG, a 6-second video and multi-card sharing. Phase T3 adds Anton display numbers, an optional grain + soft-light effect (off by default) and motion-graphics video in two styles (Minimal, Kinetic) at 6/10/15 s with an in-editor preview. On by default; `SHARE_ENABLED=false` turns it off. Check: `tools/share-check.js`.

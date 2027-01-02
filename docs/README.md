# Docs index

One line per phase: letter, topic, folder, task range, status. Status: **built** · **pending** (paused by the owner) · **redo** (plan being rewritten in another session) · **backlog** (not built, not scheduled).
Task status in every `TODO.md`: `[ ]` not started · `[~]` in progress · `[x]` done · `[-]` deferred or dropped by the owner.
Brand story and strategy (meaning of XNK, logo philosophy, history, vision, mission, positioning, voice, content pillars, visual rules): [brand/](brand/README.md).
Every feature, live and coming, in plain words: [Features.md](Features.md).
Rules for agents: [Agent.md](Agent.md). Phase letters and task ranges are unique; never reuse one. The next free letter is **BA**; the next free range is **T-4250** (T-3830 and T-3831 are used by phase S, T-3832 by phase N).

| Phase | Topic | Folder | Tasks | Status |
| --- | --- | --- | --- | --- |
| A–D, F, G | Settings, price list, reminders, progress tracker, landing, classes | [Task.md](Task.md) (PRD, Design) | T-100…T-185, T-250… | built (T-140…T-144 backlog, T-310 in the BookingPT repo) |
| E | Coach hub, profile, client care | [coach/](coach/) | T-200+ | built (T-260…T-285 backlog) |
| H | Keuangan | [finance/](finance/) | T-400+, T-3800…T-3819 | built; short version (H12) live 2026-12-26 |
| I | Coach–client loop | [loop/](loop/) | T-600+ | built |
| J | Client tabs | [portal/](portal/) | T-700+ | built |
| L, M, O | Exercise library, live logger, Latihan ala Hevy | [workout/](workout/) | T-800+, T-840+, T-860+ | built, **redo** |
| N | iPhone / Safari | [ios/](ios/) | T-900+ | built |
| P | Gizi (food, targets, menu, packages) | [nutrition/](nutrition/) | T-1000+ | built, **redo** |
| Q | Klien view and data interpretation | [klien/](klien/) | T-1100+ | built |
| R | Big text, black bands | [ui/](ui/) | T-1200+ | built |
| S | Admin panel UI/UX audit | [panel/](panel/) | S1–S18, T-3830, T-3831 | built |
| T | Share cards | [share/](share/) | T-1300+ | built |
| V | Move every coach to Supabase + Cloudflare, same UI (rewritten 2026-12-05; first plan in `platform/archive-2026-10/`, T-1400+) | [platform/](platform/) | T-3100+ | built: every coach moved by 2026-12-13; leftovers in [platform/README.md](platform/README.md) |
| U | Automatic program, gym catalogue | [program/](program/) | T-1600+ | built |
| AAA | Static frontend on GitHub Pages | [aaa/](aaa/) | T-1700+ | built |
| W | Speed | [speed/](speed/) | T-1800+ | built (W2 deferred) |
| X | New client portal (phones) | [portal2/](portal2/) | T-1900+ | built |
| Y | Client portal desktop shell | [desk/](desk/) | T-2000+ | built |
| Z | Web Push | [push/](push/) | T-2100+ | built (T-2105 is the owner's install step) |
| AB | XNK Library + Template + hub xnk.web.id (multi-coach on Apps Script, production untouched) | [library/](library/) | T-2200+ | built (T-2208, T-2210, T-2214, T-2215 are the owner's install steps); hub upgrade T-2220+ in progress (T-2220…T-2223, T-2230…T-2234 built) |
| AC | Klien list + client profile redesign in the coach panel (portal patterns, one home per action, lean calls) | [clientpage/](clientpage/) | T-2300+ | built (Waves 1–4 approved by the owner, PR #201) |
| AD | Coach kit: client hold (Cuti / Sakit / Berhenti), measurement guide + Pinggul, coach logger upgrade, PDF report on demand | [coachkit/](coachkit/) | T-2400+ | built (2026-11-26; T-2409b dropped) |
| AE | Login per coach: own PIN, own clients, own sessions, own finance; portal picks a coach first | [akses/](akses/) | T-2500+ | built, waves 1–2 (2026-11-27) |
| AF | Coach plans Starter / Pro / Studio: features and limits set in XNK HQ, enforced per coach | [plan/](plan/) | T-2600+ | built (2026-11-28) |
| AG | Coach posters 9:16 / 4:5: promo, free slots, profile, testimonial, coaching results, client story; XNK Coach poster for the owner | [poster/](poster/) | T-2700+ | built (2026-11-28, approved by the owner) |
| AH | Feature lock for clients: package preset + per-client switches, expired lock at 0 sessions, master switch (off on xnk.my.id, on for hub coaches) | [lock/](lock/) | T-2800+ | built (2026-12-01, owner-approved screenshots; off on xnk.my.id until the owner turns it on, on by default in the Library) |
| AI | Evidence-based exercise library: sourced muscles for every exercise, own names get muscles, 4 levels + entry test, ~30 built-in templates (4 equipment setups), exercise swaps; Hevy-based library v5 with our own videos | [gerakan/](gerakan/) | T-2900+ | built 2026-12-04 |
| AJ | Workout sync coach ↔ client: read-only workout view, session shows the logged workout instead of "Catat latihan", latest save wins, 60 s version check, share card follows edits | [sinkron/](sinkron/TODO.md) | T-3000+ | built (2026-12-05) |
| AK | Client ratings on the coach profile (★ average, star bars, aspects, consented comments, all-reviews sheet, hide), chips, hub info page, landing; coach tab Ulasan with report, warnings, push, poster template | [rating/](rating/README.md) | T-3200+ | built (2026-12-06), waiting for the owner's screenshot approval |
| AL | Notifications on Supabase: coach alert types and switches, clean push text, deep links, quiet hours; then rich push, bell list, Android TWA + FCM, bill push | [notif/](notif/README.md) | T-3300+ | in progress (2026-12-13) |
| AM | XNK for coaches worldwide: English build, coach currency and time zone, units per person, international phones, USD plans, GDPR legal pages, xnkcoach.id/en | [world/](world/README.md) | T-3400+ | in progress (2026-12-17) |
| AN | Coach fixes from feedback: Klien list, client page, whole-week program builder, session length per coach, posters for any day / week / month | [coachfix/](coachfix/README.md) | T-3500+ | built, live 2026-12-23 |
| AO | Six apps: missing Android / Windows / Mac builds, iPhone guide, system health in XNK HQ, Content Manager | [apps/](apps/README.md) | T-3550+ | live (2026-12-24) |
| AP | Send a client their program as PDF or pictures (coach sends, client can download) | [programfile/](programfile/README.md) | T-3600+ | built (2026-12-24) |
| AQ | Content Manager v2: posts for XNK Coach and for Zan as a coach, research papers, photos and memes, design rules | [konten/](konten/README.md) | T-3650+ | built, live (2026-12-25) |
| AR | Passkey login for coaches (fingerprint, face or screen lock; PIN stays) | [passkey/](passkey/README.md) | T-3700+ | live 2026-12-26 for every coach |
| AS | Messages from the coach to the client, with pictures and buttons | [kabar/](kabar/README.md) | T-3750+ | live 26 Dec 2026 (`KABAR_KLIEN`) |
| AT | Dietitians: login, assessment form, targets, meal plans (owner's account only) | [dietisien/](dietisien/README.md) | T-3820…T-3829, T-3840+ | waves 1–5 and the dietitian's own pages live for the owner's account (`DIETISIEN_ENABLED`); wave 6 (packages, consultation booking, pay) live too; plan complete |
| AU | Client baseline report, body scale numbers with estimates | [baseline/](baseline/README.md) | T-3900…T-3949 | live 2026-12-31 |
| AV | Content Manager in the owner's own words: library, story, hooks, marked claims, results | [konten/](konten/README.md) | T-3950…T-3999 | waves 1–3 live 2027-01-01; voice test with the owner left |
| AW | Found on Google in Indonesia: name pages, city pages, free and studio pages, coach checklist, articles | [platform/SEO.md](platform/SEO.md) | T-4000…T-4049 | live 2027-01-01, coach checklist included; measuring 29 January and 26 March |
| AX | Content Manager: carousel formulas, idea bank, covers, series, app screens that renew themselves, more papers | [konten/](konten/README.md) | T-4050…T-4099 | first release built 2027-01-01; second release planned (T-4063+) |
| AY | Google Calendar for coaches, both ways | [kalender/](kalender/README.md) | T-4100…T-4199 | T-4100…T-4102 built 2027-01-01, off; needs the owner's Google project |
| AZ | XNK HQ: next step first, alerts, automatic tips, DANA QR payments, open a coach's panel | [hq/](hq/README.md) | T-4200…T-4249 | approved 2027-01-02; release 1 live 2027-01-02; DANA QR payments live 2027-01-02, off until Zan switches them on; the rest planned |
| — | Smart watches and health apps (backlog, postponed by the owner) | [perangkat/](perangkat/README.md) | — | idea only |
| — | Reminder texts: tone rules and sources of the science tips | [reminder/Sumber.md](reminder/Sumber.md) | — | built (2026-11) |

Notes
- Folder names are historical (`portal2` = Phase X, `desk` = Phase Y, `push` = Phase Z, `aaa` = Phase AAA); they stay so that code comments and links keep working.
- Code comments in `Push.gs`, `App.html` and tests still say "Fase X" for Web Push; read them as Phase Z.
- Phase K (portal/panel fast-load) has no folder; it is described in Agent.md §7.

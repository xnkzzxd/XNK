# XNK — project memory

**Asking Zan something (Zan's rule, 2027-01-02, every session):** always ask with the question card (`AskUserQuestion`) and give options to tap, never as a question in plain text. This includes asking for a yes to merge or go live.

The full agent guide is docs/Agent.md, imported below. Plans for the current upgrade:
docs/PRD.md (what), docs/Design.md (how), docs/Task.md (task list, T-100+).
Phase index with status and folders: docs/README.md. Status key: built · planned (plan written, not built) · pending (owner paused) · redo (plan being rewritten in another session).
Phases A–D, F, G (settings, price list, reminders, progress, landing, classes): docs/Task.md (T-100+; Phase D = PRD §10 / Design §10).
Phase E (coach hub, coach profile, client care, built): docs/coach/ (PRD, Design, Agent, TODO; tasks T-200+).
Phase H (Keuangan, built): docs/finance/ (PRD, Design, TODO; tasks T-400+).
Phase I (coach–client loop: session notes, ratings, body measures, calendar, built): docs/loop/ (tasks T-600+).
Phase J (client tabs: Progres, Program, Info & Tips, Lainnya, built): docs/portal/ (tasks T-700+).
Phase L, M, O (exercise library, live logger, Latihan ala Hevy; built, **redo**: the logger plan is being rewritten in another session): docs/workout/ (tasks T-800+, T-840+, T-860+).
Phase N (iPhone / Safari, built): docs/ios/TODO.md (tasks T-900+).
Phase P (Gizi: TKPI, targets, menu, food log, Jawa–Sunda meal packages; built, **redo**: the meal plan is being rewritten in another session): docs/nutrition/ (tasks T-1000+).
Phase Q (Klien view upgrade + data interpretation, built): docs/klien/ (tasks T-1100+).
Phase R (big text, black bands, left–right data, built): docs/ui/ (tasks T-1200+).
Phase S (admin panel UI/UX audit, built; S10–S12 rejected and S15–S16 skipped by the owner): docs/panel/ (tasks S1–S18).
Phase T (share cards, built): docs/share/ (tasks T-1300+).
Phase V (move every coach to Supabase + Cloudflare; **built**, every coach moved by 2026-12-13, the old Apps Script system stays as a read-only backup): docs/platform/ (README lists what is left over; do not plan new work from its TODO; tasks T-3100+).
Phase U (automatic training program, gym catalogue, own muscle map, built): docs/program/ (tasks T-1600+).
Phase AAA (static frontend on GitHub Pages, backend stays Apps Script, cut over 2026-11-07, built): docs/aaa/ (tasks T-1700+).
Phase W (speed: measure, server result cache, sheet-read memo, built; W2 MemberStats deferred): docs/speed/ (tasks T-1800+).
Phase X (new client portal for phones, built): docs/portal2/ (tasks T-1900+).
Phase Y (client portal as a Mac-like app on tablet, laptop, PC, built): docs/desk/ (tasks T-2000+).
Phase Z (Web Push for coach and clients, built; installed by the owner via docs/push/Setup.md; the code still labels it "Fase X"): docs/push/ (tasks T-2100+).
Phase AB (XNK Library + XNK Template + hub xnk.web.id for all coaches + owner dashboard XNK HQ at /adminxnk; production untouched, built): docs/library/ (tasks T-2200+); code in apps-script/xnk-library/.
Phase AC (Klien list + client profile redesign in the coach panel, modelled on the portal; one home per action; writes return their part; built): docs/clientpage/ (tasks T-2300+).
Phase AD (coach kit: client hold, measurement guide + Pinggul, coach logger upgrade on the coach side, PDF report on demand; built 2026-11-26): docs/coachkit/ (PRD, Design, TODO; tasks T-2400+).
Phase AE (login per coach: own PIN, own clients and finance; deny-by-default gate in src/Lingkup.gs; owner moves clients between coaches; built, waves 1–2): docs/akses/ (tasks T-2500+).
Phase AF (coach plans Starter / Pro / Studio from XNK HQ; server gate in src/Plan.gs; built): docs/plan/ (tasks T-2600+).
Phase AG (coach posters 9:16 / 4:5, client consent, XNK Coach poster for the owner; built, approved by the owner): docs/poster/ (tasks T-2700+).
Phase AH (feature lock for clients: package preset + per-client switches, master switch `CLIENT_LOCK_ENABLED`, off on xnk.my.id and on for xnk.web.id coaches; built 2026-12-01): docs/lock/ (PRD, Design, TODO; tasks T-2800+).
Phase AI (evidence-based exercise library: sourced muscles, own names get muscles, levels + entry test, built-in templates, swaps; built 2026-12-04, Release 2a = Hevy-based library v5 with our own videos): docs/gerakan/ (PRD, Design, TODO; tasks T-2900+).
Phase AJ (workout sync coach ↔ client: read-only workout view, session shows the logged workout, latest save wins, 60 s version check, share card follows edits; built 2026-12-05): docs/sinkron/ (TODO; tasks T-3000+).
Phase AK (client ratings on the coach profile + coach rating report, tab Ulasan; built 2026-12-06): docs/rating/ (tasks T-3200+).
Phase AM (XNK for coaches worldwide: English build from a catalog, currency, time zone, units, USD plans, GDPR; in progress): docs/world/ (tasks T-3400+).
Phase AL (notifications on Supabase: alert types, quiet hours, rich push, bell list, Android TWA + FCM; in progress): docs/notif/ (tasks T-3300+).
Phase AN (coach fixes from feedback: Klien list, client page, program builder, session length per coach, posters; built, live 2026-12-23): docs/coachfix/ (tasks T-3500+; one file, one model and one start prompt per task).
Phase AO (six apps: Coach, Client, Owner, Content Manager, Coach Vinna, Vinna Client; live 2026-12-24): docs/apps/ (tasks T-3550+).
Phase AP (send a client their program as PDF or pictures; built 2026-12-24): docs/programfile/ (tasks T-3600+).
Phase AQ (Content Manager v2: two kinds of post, research papers and a paper database, photos and memes, design rules; live 2026-12-25): docs/konten/ (tasks T-3650+).
Phase AR (passkey login for coaches, PIN stays as backup; live 2026-12-26 for every coach; `PASSKEY_ENABLED` per account): docs/passkey/ (tasks T-3700+).
Phase AS (messages from the coach to the client: pictures, Saya datang, receipts; rest timer on the lock screen, coach alerts; live 2026-12-26 for every coach; `KABAR_KLIEN` per account): docs/kabar/ (tasks T-3750+).
Phase AT (dietitians: own login, assigned clients, assessment form; owner's account only, off until `DIETISIEN_ENABLED`; waves 1–5, the dietitian's own pages and wave 6 (packages, consultation booking, pay) live; plan complete): docs/dietisien/ (tasks T-3820+, T-3840+, T-3880+).
Phase AU (client baseline report as PDF, body scale numbers with estimates; live 2026-12-31): docs/baseline/ (tasks T-3900+).
Phase AV (Content Manager in the owner's own words: library Kata-kataku, story, hooks, marked claims, results; waves 1–3 live 2027-01-01, voice test with the owner left): docs/konten/ (tasks T-3950+).
Phase AW (found on Google in Indonesia: name pages, city pages, free and studio pages, coach checklist, articles; built 2027-01-01, measuring left): docs/platform/SEO.md (tasks T-4000+).
Phase AX (Content Manager: carousel formulas, idea bank, covers, series, app screens that renew themselves; first release 2027-01-01, second built): docs/konten/ (tasks T-4050+).
Phase AY (Google Calendar for coaches, both ways; built 2027-01-01, off until `GCAL_ENABLED` and the owner's Google project): docs/kalender/ (tasks T-4100+).
Phase AZ (XNK HQ: next step first, alerts, automatic tips, DANA QR payments, open a coach's panel; approved 2027-01-02; release 1 (first screen, coach page, summary, chat builder, no AI) live 2027-01-02; DANA QR payments live 2027-01-02, off until Zan switches them on): docs/hq/ (tasks T-4200+).

Brand story and strategy (meaning of XNK, logo philosophy, history, vision, mission, positioning, audiences, Kamus XNK, voice, content pillars, colours, type, logo rules, social bios): docs/brand/README.md.

@docs/Agent.md

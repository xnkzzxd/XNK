# Phase AM — XNK for coaches worldwide (T-3400+)

Status: **in progress** (started 2026-12-17). Owner: Zan ("enough, start building", 2026-12-17 08:51 WIB).

Goal: a coach outside Indonesia can sign up on xnkcoach.id/en, pay in USD, and run their whole business in
English (or Indonesian), in their own currency, time zone and units, with clients anywhere.

**Hard rule:** existing Indonesian coaches and clients see **no change** unless they switch language or settings.
The Indonesian build stays byte for byte the same (tested), and every new setting defaults to today's value
(IDR, Asia/Jakarta, kg/cm, Indonesian).

## Owner decisions (interview 2026-12-17)

| # | Decision |
| --- | --- |
| W1 | First target: foreign coaches running their own business on XNK. |
| W2 | Languages: English + Indonesian. Each coach and each client picks their own. |
| W3 | Foreign coaches pay XNK plans manually in USD; Zan confirms by hand like today. 25 Dec: Zan has only BRI (Wise isn't open to Indonesian residents, Zan doesn't want PayPal), so coaches pay by international transfer to BRI with its SWIFT code (HQ field `swift` in `PAY_INFO_USD`; the PayPal / Wise fields stay in code but are hidden in HQ). |
| W4 | Each coach sets currency and time zone once in Pengaturan; all money and times (quiet hours, reminders) follow. |
| W5 | Client messaging: wa.me with any country code (country picker), plus SMS and email buttons. Still no gateway or API. |
| W6 | GDPR-ready from day one: English Terms and Privacy written for GDPR, plus a data processing agreement (DPA) for coaches. |
| W7 | Units: each person (coach and each client) picks kg/lb and cm/in. Stored once in metric, shown converted. |
| W8 | Front door: the same site xnkcoach.id with an EN/ID switch (`/en`, USD prices). No new domain. |
| W9 | USD prices: Free $0, Starter $15, Pro 30 $39, Pro Unlimited $69, Studio $129 a month (Zan 2026-12-17); yearly 10×, lifetime 36×. [Prices.md](Prices.md). |
| W10 | Support abroad: English help pages + a support email, answered within a day. |
| W11 | One Supabase region now; a second region later. |
| W12 | Go-live: open publicly at once when built (no pilot). |
| W13 | Client-facing texts: one built-in polite English set; since T-3508 a coach's own message replaces it. |
| W14 | Nutrition: an open global food database beside the Indonesian list. |
| W15 | No tax handling on invoices. |
| W16 | Clients pay foreign coaches through free-text pay info (bank / PayPal / Revolut …), same proof upload + Terima/Tolak. |
| W17 | Client login stays number-only (any country code). Accepted risk; the English Privacy says so plainly. |
| W18 | Date / time formats and week start follow each phone's own settings (English build). |
| W19 | Coach search: country + city/name, plus an "Online" filter (dropdown, not chips). |
| W20 | Claude writes all English text, including the legal pages; no outside reviewer. |
| W21 | Exercise notes, cues and program templates are translated to English. |
| W22 | ~~XNK Coach on the Play Store in all countries.~~ Dropped by Zan 2026-12-23: direct downloads only ([apps/](../apps/README.md) O3). |

## How it works (design)

### Language: two builds, one code base
The app is ~1.5 MB of browser code and ~1.8 MB of server code with Indonesian text written inline. Rewriting every
string into `t('key')` calls would touch thousands of lines and risk the Indonesian screens. Instead:

- **Catalog** `apps-script/pt-scheduler/i18n/en.json`: Indonesian text → English text, keyed by the exact
  Indonesian string. `tools/i18n-extract.js` finds the visible strings (JavaScript string and template literals
  through the TypeScript parser, HTML text nodes and `placeholder` / `title` / `aria-label` / `alt` attributes) and
  adds missing ones with an empty English value; `--check` reports what is still untranslated.
- **English build** `tools/i18n-build.js`: takes the built page (Index.html with App.html, Theme.html, Scripts.html,
  Bagikan.html inlined) and replaces **only** string tokens and HTML text whose exact value is in the catalog.
  Code (identifiers, class names, ids, keys) is never touched because only tokens listed in the catalog change, and
  strings the code compares against (statuses, error matching) are listed in `i18n/keep.json` and never replaced.
- **Indonesian build unchanged**: the extract and build never write to the Indonesian output; a test compares its
  hash before and after.
- **Picking the language**: the static sites get a second copy at `…/en/` (panel `/<slug>/en/`, portal
  `/<slug>/klien/en/`). The chosen language is stored on the device (`xnk_lang`) and in the account (coach: own
  setting; client: MemberData column `Bahasa`), so it follows the person to a new phone. The Indonesian page jumps to
  `en/` only when `xnk_lang = en`, before anything draws.
- **Dates and numbers** in the English build use the phone's own locale (`Intl` with `undefined`), so formats and
  week start follow the phone (W18).

### Server text
- **Built (wave 3, part 1):** the server keeps answering in Indonesian (one engine for every coach; data, keys and
  comparisons stay the same). The English copy loads `srv-en.<hash>.js` right after config.js and turns server text into
  English at the last moment: in `escapeHtml` / `h()` (every dynamic string passes through it) and in `showToast`. Values in
  memory never change. The table comes from `src/*.gs` (`tools/i18n-server.js`): string literals match exactly, joined
  strings become templates with `{}` per value (`Sisa {} sesi` → `{} sessions left`, `{2}` reorders). Catalog
  `i18n/server-en.json`, kept by `tools/i18n-extract.js`; an empty value = not translated (sheet names, Telegram,
  WhatsApp templates and texts already in English stay empty on purpose).
- **Built (wave 3, part 2): share cards and the PDF report** run their data through `window.trDeep` (part 41) on the
  English copy, so server-made words on them are English too.
- **Built (wave 3, part 3): push in English per device.** PushSubs gained column 12 `Bahasa` (`en` or empty). The page
  sends its language with `saveMyPush` / `saveAdminPush` (4th argument) only when the language picker exists
  (`XNK_CONFIG.langs`), and re-saves by itself after a language switch; pages without the picker send nothing, so the
  column stays untouched for every Indonesian coach. `_pushEnqueue_` writes `_teksEn_(title/body)` (`src/TeksEn.gs`) for
  `en` devices: table `src/TeksEnData.gs` (generated by `tools/i18n-extract.js` from short server labels, the push
  templates and `i18n/push-en.json`; never edited by hand), then day and month names. Unknown text stays Indonesian.
  **A new push title or body needs an English line** (`tests/push-en.test.js` lists what is missing). Client push texts
  follow W13 ("Hi {name}, …").
- Account language on the server (`src/PesanEn.gs`): the picker sends it once per account and language after the data
  loads (part 41, marker `xnk_lang_sent`): a client through member `setMyLanguage` (MemberData column 53 `Bahasa`,
  `en` or empty; the column is made only when someone picks English), the account owner through admin
  `setAdminLanguage` (Script Property `COACH_LANG`; coaches with their own PIN don't send it). Nothing is sent while
  the picker is hidden, so Indonesian coaches see no change.
- WhatsApp texts (W13): `_rmdSendDigest_` swaps the text of each item whose phone belongs to an English client for the
  fixed polite English set `RMD_EN_` (used unless the coach saved an own message for that type, which then goes to everyone as written, T-3508; same tone rules: first name, 2–3 short lines, at most one
  emoji). Items carry `enV` (values such as the session time) and `enJ` (another English key, e.g. `booking-habis`).
  Without English clients the items are untouched. **A new client reminder type needs an `RMD_EN_` line**
  (`tests/wa-en.test.js`).
- Reminder email: when `COACH_LANG` is `en`, `_rmdEmailFromDigest_` builds the English email (`_rmdEmailEn_`:
  subject, title, date, no-number line, footer). The Telegram digest is not used abroad and stays Indonesian.

### Money, time, units, phones
- **Currency** (W4, built in PR 358): coach setting `COACH_CURRENCY` (ISO code, default `IDR`), admin
  `setCoachCurrency` (refused once finance rows exist), list in `CURRENCIES` (`src/Lokal.gs`). **Zan 2026-12-17:
  USD / EUR / … are stored as whole cents** (1250 = $12.50); IDR stays whole rupiah, so no data changes. Server text
  goes through `_money_(n, idrText)` (IDR returns the old text), the browser through `fmtCur` / `fmtCurShort` /
  `moneyIn` / `moneyEdit` (`src/Scripts.html`); bootstraps carry `loc` (null for IDR + Jakarta). Pengaturan →
  Tampilan shows the **Mata uang** select only when English is on or the coach already left IDR. Demo `?usd`.
- **Time zone** (W4, Wave 4b): coach setting `COACH_TZ` (IANA name from `COACH_TZ_LIST`, default `Asia/Jakarta`),
  admin `setCoachTimeZone`. On the engine the coach gets a Date in that zone (daylight saving included;
  `makeLocalDate(Base, zone)` / `zoneOffsetFn` in `platform/adapters/google.js`), `Session.getScriptTimeZone()`
  returns it and `cron.js` runs "at hour" triggers on the coach's clock. Server code that counted WIB itself now
  uses `_tz_()`, `_tzOffMs_(t)`, `_tzAt_(date, time)`, `_tzDay_(t)`, `_tzIso_`, `_hourFloor_` (`src/Lokal.gs`); the
  browser uses `coachTz()`, `tzAt`, `tzDay`, `tzHour`, `tzHourFloor`, `tzLabel()` (' WIB' only in Jakarta) from
  `loc.tz` (`localStorage xnk_tz`). Jakarta keeps the exact old +07:00 path. Known limit: times shown with the
  device's own clock (session cards, the Jadwal calendar) follow the phone's zone, as they did before for a Jakarta
  coach abroad; booking hours, "today", reminders and quiet hours follow the coach zone. Demo `?ny` (with a browser
  in New York time). Tests: `pt-scheduler/tests/timezone.test.js`, `platform/tests/timezone.test.js`.
  **Automatic (Zan 2026-12-17: "automatic too but changeable"):** the account owner's panel reads the device zone
  once (`window.tzAuto` / `tzGuess`, part 41) and calls `setCoachTimeZone(token, zone, {auto:true})` only while
  `COACH_TZ_SET` is empty. Indonesian zones, `UTC` and `Etc/*` are skipped (Indonesian coaches and test machines
  never change); a zone outside the list maps to a city on the same continent with the same January and July offset.
  Any save sets `COACH_TZ_SET` (`auto` / `manual`), so it happens once and the select always wins; `loc.tzSet` tells
  the browser, and the hint says "Diatur otomatis dari perangkat ini."
- **Units** (W7, built in Wave 4c): data stays metric. Each person picks `kg|lb` and `cm|in` on their own device
  (Pengaturan → Tampilan → Satuan, portal Saya; localStorage `xnk_uw` / `xnk_ul`; the card shows only when English is
  on or a non-default unit is set, so Indonesian coaches see no change). Helpers in `Scripts.html`: `wOut` / `wIn` /
  `wU`, `lOut` / `lIn` / `lU`, `mOut` / `mIn` / `mU` (identity in kg / cm). Pounds are saved as **kg with 2 decimals**
  (Zan 2026-12-18: 135 lb → 61.23 kg → shows 135 lb) only when the save carries `u:'lb'` (workout entry, program
  item, measurement); kg saves keep the old 0.5 / 0.1 rounding. Server sentences ("Turun 3,6 kg", moments, insight,
  toasts) are converted in the browser by `unitText` inside `escapeHtml` / `showToast`. Logger plates use 45 lb bars.
  The PDF report (part 24) follows too (`rpVol` / `rpVolD`: tonnes become thousand lb; `wrap` runs `unitText`). Not
  converted on purpose: `offline.js` and `app/app.js`, which serve only the old xnk.my.id / hub pages, not
  app.xnkcoach.id.
- **Phones** (W5, W17; numbers built in Wave 4d): one country per coach account, Script Property `COACH_COUNTRY`
  (ISO code, empty = ID; set once automatically from the owner's device time zone via zone.tab, a hand choice wins,
  `COACH_COUNTRY_SET`), Pengaturan → Tampilan "Negara (kode telepon)" under Zona waktu. `_normalizePhone_` /
  `sanitizePhone`: a number typed with `+` or `00` is international; local numbers get the account's calling code
  (`PHONE_DIAL` / `CC_DIAL`, from libphonenumber); Indonesian accounts keep `0…` / `8…` → `62…`. Non-62 numbers are
  stored with `+` (`_phoneStore_`) so they are never re-read as local; `_phoneOk_` accepts them only with `+` or on a
  non-Indonesian account. The `+62` affix on phone fields shows the account's code and can be tapped to pick another
  country for that number (Zan 18 Dec; `phoneFieldsFix`, `input.dataset.dial`). Browser saves
  send `phoneIn()` (keeps `+`). Demo `?gb`. Still to do: an optional client email and SMS (`sms:`) / email
  (`mailto:`) buttons per client.

### Front door, money, legal
- **Client email + SMS / email buttons (Wave 4d part 2, built):** MemberData column 54 `Email` (optional, `_emailClean_`, made once by `_memberEmailWrite_`), set in Add client / Ubah data and returned only in the coach's `getMembers` (never in the client's own profile, Telegram, push or public answers). The field shows only for accounts outside Indonesia (`window.worldOn()`: English on, non-IDR currency or country ≠ ID) or when the client already has an email. Client ⋯ → **Hubungi**: *Kirim SMS* (`sms:+<number>`, outside Indonesia) and *Kirim email* (`mailto:`, when there is an email), opened by the phone's own apps; no gateway.
- xnkcoach.id/en: English landing, USD prices, sign-up (country, language, currency, time zone), coach search by
  country + city/name with an "Online" filter (dropdown).
- XNK HQ: USD plans; manual PayPal / Wise payment confirmed by Zan like today's bank transfer.
- English Terms, Privacy (GDPR: roles, legal bases, rights, processors, transfers, retention, number-only login
  stated plainly) and a DPA for coaches; English help pages; support email.
- Food (Wave 5, built; Zan 2026-12-18: about 1,500 common foods, fetched by a GitHub workflow): workflow
  `usda-foods.yml` downloads the public-domain USDA FoodData Central SR Legacy CSV and commits
  `tools/vendor/usda/sr-legacy.json` (`tools/usda-extract.js`; it runs when the extractor or the workflow changes on a
  `claude/**` branch). `tools/build-foods-usda.js` picks ~1,530 plain foods (no brands, staples first, caps per USDA
  category) and writes `foods/foods-world.min.json` (browser, ids `U<fdc_id>`, `u: 1`) and `src/NutrisiDunia.gs`
  (`NUT_FOODS_WORLD`, server copy for `_foodLogEntry_`, source `usda`); never edit those two by hand,
  `tests/foods-world.test.js` fails when stale. The app loads the world list only when `window.worldOn()` (stored in
  localStorage `xnk_foods_world_v1`, merged after TKPI); world foods match every typed word in any order and show their
  long names on two lines. Indonesian accounts never download it.
- Exercise notes, cues and XNK templates were already English (Phase AI), so Wave 5 needed no change there.

## Waves and tasks

- [x] **T-3400** Wave 0: this plan, USD prices chosen ([Prices.md](Prices.md)).
- [ ] **T-3401** Wave 1: language foundation — catalog, extractor, English build, `xnk_lang` switch, `Bahasa`
  column, phone-locale dates. Indonesian build byte-identical (test). No visible change for anyone.
- [ ] **T-3402** Wave 2: translate the coach panel and client portal (catalog filled), browser check on the English
  build, screenshots for Zan.
- [ ] **T-3403** Wave 3: server text in English (errors, insights, push, email, reminders, PDF report).
- [ ] **T-3404** Wave 4: coach currency + time zone, units per person, international phones + SMS / email buttons.
- [x] **T-3405** Wave 5: content — exercise notes, cues, templates in English; USDA food list.
- [~] **T-3406** Wave 6: xnkcoach.id/en, English sign-up, coach search, USD plans in HQ, legal pages + DPA, help
  - 6a (built): `xnkcoach.id/en/` from the Indonesian page (`platform/tools/build-en-site.js`, texts in `pt-scheduler/i18n/site-en.json` + `site-keep.json`, USD prices from `hub-harga.js` `render({en:true})`). Only with `build-xnkcoach.js --en-site` / repo variable `XNK_EN_SITE=true`; off until go-live. A new landing text needs a site-en line (`tests/en-site.test.js`).
  - 6b (built): `xnkcoach.id/en/signup/` (`enSignup` in build-en-site.js): country list (starts from the browser's region), every engine call carries `lang: 'en'` → English errors (`signup.js` `EN_MSG` / `enMsg`), English code and ready emails (`readyMail`), numbers read with `waIntl` (`adapters/countries.js` = Lokal.gs PHONE_DIAL), new account gets `COACH_LANG=en`, `COACH_COUNTRY`, `COACH_CURRENCY=USD` (Zan 24 Dec: always US dollars) and English panel / portal links; `_coaches` answers `lang` / `country` from props and build-app builds the English copies for those coaches. Server part goes live only with the next `out/` rebuild + engine deploy (Wave 7).
  - 6c (built): "I also coach online" (Zan 24 Dec: tick on both sign-up forms + switch under Coach → Profil, off by default): prop `COACH_ONLINE=true` (`setCoachOnline`, `_coachOnline_` in Lokal.gs, `loc.online` → `window.XNK_ONLINE`; the panel switch shows only for `worldOn()` accounts or when already on). `_coaches` answers `online` / `country`; build-hub adds `data-cc` / `data-online` to coach cards, an **Online (N)** choice in the city list and a country list once coaches come from 2+ countries (country names follow the page language). Indonesian-only lists build byte for byte the same (`platform/tests/coach-search.test.js`).
  - 6d (built): English Terms (`/en/terms/`), Privacy Policy for the GDPR (`/en/privacy/`: controller/processor, legal bases, Art. 9 health data, the number-only client login stated plainly, Singapore + Standard Contractual Clauses, rights incl. complaint to an authority, 48 h breach notice to coaches) and DPA (`/en/dpa/`, Art. 28), written in English in `platform/site/en-*.html`, built by `legalEnFiles` (build-signup.js) behind `XNK_EN_SITE`. Support email = repo variable `XNK_SUPPORT_EMAIL` (Zan 24 Dec: Zan's own email), never in code; without it the hub contact link. The English help page is the `en` block of the shared `/bantuan/` builder (thread "Build a help page for coaches").
  - 6e (built): USD plan prices. A coach whose currency is not rupiah pays in US cents (`PLAN_PRICES_USD` in src/BayarPaket.gs = hub-harga.js `usd`, tested): Bayar paket shows $, hides the promo box and HQ quotes (they are rupiah) and shows PayPal / Wise from HQ (setting `PAY_INFO_USD`, Sistem → Rekening & QRIS). HQ keeps dollar money apart (Zan 24 Dec: no conversion): `hq_subs.cur` / `hq_payments.cur` (hq.sql; only dollar coaches write them, so rupiah coaches work before the column exists), a "Dolar:" line on Beranda and Uang, `$` in the proof email. The new columns need the hq.sql migration on xnk-prod at go-live (Zan's go).
  - 6f (built): English help page `/en/help/` = the `en` block of `platform/tools/build-bantuan.js` (same question ids, bold names checked against `i18n/en.json`), built only with `XNK_EN_SITE`; a lost PIN goes to `XNK_SUPPORT_EMAIL`. The English panel copy (`XNK_CONFIG.lang = 'en'`) opens it from Settings → Account → Help.
  pages, support email (no Play Store listing, W22).
- [x] **T-3407** Wave 7: go live publicly (W12). Zan said go 24 Dec 21:06 WIB: `hq_subs.cur` / `hq_payments.cur` added on xnk-prod, `out/` rebuilt, engine pinned, `XNK_EN_SITE` defaults to on in xnkcoach.yml (a repo variable `false` turns it off). Support email: default in xnkcoach.yml (Zan 25 Dec; a repo variable `XNK_SUPPORT_EMAIL` overrides it). Left: real PayPal / Wise in HQ.

Every wave that changes a screen ships with before/after screenshots (phone + desktop, light + dark) and waits for
Zan's OK before merge. Database changes on xnk-prod wait for Zan's go.

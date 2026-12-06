# Phase AK — Rating klien di profil coach + laporan rating coach (T-3200+)

**Why (2026-12-06).** Clients already rate every session (`SessionRatings`) and every finished package (`PackageEvaluations`, five aspects) and may allow their comment as a testimonial. The coach profile ignored all of it: its rating came from the old Google Form (one number for every coach), and coaches had only a small 30-day summary.

## Owner decisions (2026-12-06)
**Profile (public)**
- ★ average + count ("★ 4,8 · 23 ulasan"), star bars 5→1, the five aspects, consented comments, **newest first**.
- Average only from **3 reviews** (`COACH_RATING_MIN`, Script Property, default 3). Period: all time.
- Phone order: Hero → Slot kosong → **Rating klien** → Tentang → Sertifikasi → Prestasi → Kata klien.
- Tapping ★ in the hero or **Lihat semua ulasan** opens sheet `#sheet-reviews` (20 per page, loaded on open).
- Shown in: portal coach profile, panel preview, hub info page `/<slug>/info/`, coach chips (landing and portal booking), landing hero on xnkbooking.my.id.
- The old Google Form is merged only into the owner's own profile and the landing hero (production; the Library never reads it).
- The owner and coaches may **hide** a comment (a coach only their own reviews). Its stars still count.
- No coach replies, no new rating prompts. Telegram unchanged.
- **On at release for everyone** (a stated exception to rule 5): Pengaturan → Tampilan → **Rating di profil coach** (`COACH_RATING_PUBLIC=false`) turns it off, and then the old answers come back.

**Coach side**
- Beranda Coach tabs: **Hari ini | Profil | Ulasan**. "Hari ini" shows a rating card that opens Ulasan.
- Ulasan: monthly average chart (12 months), star bars, aspects with the lowest marked plus a tip, drop warning (last 30 days vs the 30 before, ≥ 0,3), all reviews (unconsented too, private) with a star filter, hide / show. The owner with 2+ coaches also gets a comparison table and coach chips.
- A ★ ≤ 3 in the last 14 days is a **Tugas coach** item on the client page: "Tanyakan pengalaman sesi terakhir".
- New reviews: push to the coach (group `ulasan`, first name + stars) and a red dot on the Ulasan tab until opened (`RV_SEEN_<coachId>`).
- Poster editor: template **Rating klien**.

## Privacy
- Public answers carry numbers and consented, not hidden comments with masked names (`_maskNamaTestimoni_`). Never a phone number, member ID or unconsented comment.
- The full list (unconsented comments, full names) is admin-only and scoped to the coach (`COACH_FNS`).
- Public summaries are cached with `_sharedCached_('coachRatings')` / `'coachReviews:<id>:<page>'`; every rating, evaluation and hide calls `_bustShared_()`.

## Code
- Server: `src/RatingCoach.gs` (pure `_coachRatingCalc_`, `_ratingReportCalc_`; `_rvCollect_` attributes a session rating to the session's coach, an evaluation to the client's coach, solo = the one coach; public `getCoachReviews`; admin `getRatingReport`, `markReviewsSeen`, `setReviewHidden`). Column "Disembunyikan" is appended to `SessionRatings` (9) and `PackageEvaluations` (13); hidden form rows live in Script Property `RATING_FORM_HIDDEN`.
- `getCoaches[].rating`, `_coachProfilePage_().rating`, `previewCoachProfile().rating.hidden`, `getLandingStats`, `getCoachHub().reviews`, `_posterData_().rating`.
- Browser: part `32-rating-coach.part` (closes the App IIFE) and theme `21-rating-coach.part` (closes `</style>`); hub `hub-site/info.html` draws the block without inline handlers (CSP).

## Tasks
- [x] T-3200 Server: attribution, summary, public reviews, switch, shared cache, hide column.
- [x] T-3201 Profile card, hero stat, reviews sheet, preview hide / show, chips (landing, portal booking), hub info page, landing hero.
- [x] T-3202 Beranda Coach tab Ulasan + Hari ini card, warnings, owner comparison, red dot, push group `ulasan`.
- [x] T-3203 Tugas coach "Tanyakan pengalaman sesi terakhir".
- [x] T-3204 Poster template Rating klien.
- [x] T-3205 Tests (`tests/coach-rating.test.js`), browser-check section "Rating coach", poster-check, docs.
- [ ] T-3206 Owner approval of the panel screenshots (Ulasan tab, Beranda card).

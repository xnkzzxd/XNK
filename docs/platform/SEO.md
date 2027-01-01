# Search, AI answers and share images (xnkcoach.id)

Zan's choices, 2027-01-01: for coaches **and** clients; coach share image = coach photo (whole, in a frame with two slanted corners), XNK logo without one; five feature pages in Indonesian and English; xnk.web.id stays open but names xnkcoach.id as the real address; XNK icon on every coach page (an own logo wins); Google Search Console and Bing.

| Part | Where |
| --- | --- |
| Coach pages with bio, rating, packages and prices in the HTML (AI crawlers do not run JavaScript) | `platform/tools/coach-data.js` → `coach-data.json` → `infoFill` in `xnk-library/tools/build-hub.js`. The browser still loads the newest data over it. A coach that cannot be read is built as before |
| Feature pages, 404 page | `platform/tools/build-fitur.js` (`TEXT`); pictures from `xnk-library/tools/hub-shots.js` (`SHOT_LANG=en` for `img/en/`) |
| Titles, share tags, structured data, sitemap, robots.txt, llms.txt | `platform/tools/seo-xnkcoach.js` (`seoXnkcoach`, `seoEnglish`) |
| Share images | `xnk-library/tools/build-og.js`: `--static` for the committed ones (`platform/site/og/`), the rest drawn in the workflow |
| www.xnkcoach.id → xnkcoach.id | `platform/www/` (Worker `xnkcoach-www`) |
| City pages, page of the app's maker | `platform/tools/build-kota.js` (the old hub keeps its own city pages) |
| Free page, studio page, articles | `platform/tools/build-halaman.js`: `/aplikasi/gratis/`, `/aplikasi/manajemen-gym/`, `/artikel/` + four. Plan facts from `hub-harga.js`, prices from what coaches publish, a health claim only through `say(text, [source], used)` |
| Nearby towns | `townGroups` in `build-kota.js`: a town from the coach's own list (max 5), only with photo, bio and price, and only names in `kota-id.json` (Indonesian cities and regencies) |
| Old hub xnk.web.id | front and city pages have a canonical to xnkcoach.id and are not in its sitemap |

Facts to keep in mind: Google Search does not use llms.txt (AI assistants may); FAQ rich results ended in May 2026; reviews of a business on its own site do not count for stars in Google, so no rating is in the structured data.

A coach who typed a province as the city ("Tanjung Pinang", "Kepulauan Riau") gets the place name as the city (`cityPlace` in `build-xnkcoach.js`).

Check: `node --test apps-script/platform/tests/seo-pages.test.js` (every address in the sitemap: title, canonical, share image, hreflang both ways).

## Found on Google in Indonesia (Phase AW, T-4000+)

Zan's plan, 2027-01-01: every search word gets one good page that answers it. Each step is tested, shown in pictures, and goes live after Zan's OK.

- [x] **T-4000 Name pages and the pages we have:** xnkbooking.my.id/tentang/ (Zan as trainer, repo BookingPT) and xnkcoach.id/tentang/yandura-jizdan/ (Zan as maker), front page words, feature pages booking and program, city pages with coaches, prices, home visits and questions; Yogyakarta also says Jogja.
- [x] **T-4001 New app pages:** the free app page (3 clients, 14 days of Pro) and the studio page (says plainly: no door access, no cashier).
- [x] **T-4002 Checklist for coaches and nearby towns:** "Halaman Anda 2 dari 6", new fields towns and home visits, "Coach wanita" off by default; then a page per nearby town, max 5 per coach, only when the coach has a photo, a bio and a price.
- [x] **T-4003 Articles:** cost of a trainer, choosing a trainer, becoming a trainer, a beginner gym program with a source for every health claim. Published with Zan's OK of 2027-01-01; Zan reads them afterwards.
- [ ] **T-4004 Measure** in Search Console, 4 and 12 weeks after step 1 went live (2027-01-01): 29 January and 26 March 2027. Zan reads Search Console (the sitemap must be submitted there and in Bing).

The checklist and its fields (T-4002) show only when the server sends `towns` (`pageFields` in part 06). Live since 2027-01-01: `xnk-engine` v79 on xnk-prod (commit `042e883`), and in every later version. Way back: pin `index.ts` and `pin.ts` to an older commit; `c66ea73fbd1ac31ffd9b30129f32f845c0f460e7` (v78) is the last one without it.

Rules: "ke rumah", "online", "lansia" and "wanita" appear only when a coach on that page offers or chose it (`facts` in build-kota.js: the coach's answer "Melatih di rumah klien", or the package names when it is empty; "Coach wanita" is the coach's own switch); a question without an honest answer is left out; no block of keywords, no city without a coach, no ads, no Google Maps profile. The full name of Zan appears once per name page, and only facts already on Zan's own pages are used.

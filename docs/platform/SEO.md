# Search, AI answers and share images (xnkcoach.id)

Zan's choices, 2027-01-01: for coaches **and** clients; coach share image = coach photo (whole, in a frame with two slanted corners), XNK logo without one; five feature pages in Indonesian and English; xnk.web.id stays open but names xnkcoach.id as the real address; XNK icon on every coach page (an own logo wins); Google Search Console and Bing.

| Part | Where |
| --- | --- |
| Coach pages with bio, rating, packages and prices in the HTML (AI crawlers do not run JavaScript) | `platform/tools/coach-data.js` → `coach-data.json` → `infoFill` in `xnk-library/tools/build-hub.js`. The browser still loads the newest data over it. A coach that cannot be read is built as before |
| Feature pages, 404 page | `platform/tools/build-fitur.js` (`TEXT`); pictures from `xnk-library/tools/hub-shots.js` (`SHOT_LANG=en` for `img/en/`) |
| Titles, share tags, structured data, sitemap, robots.txt, llms.txt | `platform/tools/seo-xnkcoach.js` (`seoXnkcoach`, `seoEnglish`) |
| Share images | `xnk-library/tools/build-og.js`: `--static` for the committed ones (`platform/site/og/`), the rest drawn in the workflow |
| www.xnkcoach.id → xnkcoach.id | `platform/www/` (Worker `xnkcoach-www`) |
| Old hub xnk.web.id | front and city pages have a canonical to xnkcoach.id and are not in its sitemap |

Facts to keep in mind: Google Search does not use llms.txt (AI assistants may); FAQ rich results ended in May 2026; reviews of a business on its own site do not count for stars in Google, so no rating is in the structured data.

A coach who typed a province as the city ("Tanjung Pinang", "Kepulauan Riau") gets the place name as the city (`cityPlace` in `build-xnkcoach.js`).

Check: `node --test apps-script/platform/tests/seo-pages.test.js` (every address in the sitemap: title, canonical, share image, hreflang both ways).

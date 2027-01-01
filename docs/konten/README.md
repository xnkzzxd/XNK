# Phase AQ: Content Manager v2 (T-3650…T-3658)

Status: **live on konten.xnkcoach.id since 2026-12-25** (Zan's yes on the designs, the screens and the paper database). The app itself (T-3553): [apps/T-3553-content-social.md](../apps/T-3553-content-social.md).
Example slides made with the rules below: project file `konten-v2/contoh-slide.pdf` (drawing code: `konten-v2/contoh/gambar.html`).

## Decisions (Zan, 2026-12-24)

| # | Decision |
| --- | --- |
| K1 | Two kinds of post on the **same accounts**: XNK Coach (for coaches) and Coach (Zan as a coach). Every post has one kind. |
| K2 | Goal of Coach posts: be known as an expert. For anyone who trains; research explained simply, little selling. |
| K3 | Research = strong sources only: guidelines, position stands, systematic reviews and meta-analyses. No such paper = the AI says so and makes no claim. |
| K4 | Zan's coaching photos show clients who agreed. Each photo carries an "agreed" mark; without it the photo cannot go into a post. |
| K5 | Famous internet memes, uploaded by Zan, in every kind of post (the copyright risk was on the card). No meme picture is ever put in this repo or shipped with the app. |
| K6 | Coach posts say "aku" and "kamu". |
| K7 | One look for both. Coach posts carry **@jiz.dan** where XNK posts have the logo. |
| K8 | Carousels, single pictures, Threads text, and a Story picture for each post. No video scripts. |
| K9 | Three posts a week: two Coach, one XNK Coach. |
| K10 | Personal stories: the AI asks one or two short questions first. Skipped = no personal story. |
| K11 | Free AI keys only. |

## Design rules (T-3650)

One constant (`RULES` in `konten/slides.js`), used by the drawing code and by its tests; the page has no setting for them.

| Rule | Value |
| --- | --- |
| Sizes | Feed 1080 × 1350, Story 1080 × 1920 |
| Margin | 96 px on every side. Only full-bleed photos and the phone may cross it. Instagram's profile grid is 3:4 and cuts about 34 px left and right, so nothing is lost there. |
| Story | Text between 270 px from the top and 384 px from the bottom (where Instagram puts its own buttons) |
| Spacing | Multiples of 8 px |
| Sizes of type | At most three per slide, plus the 30 px foot line. Sentences never below 40 px, source line never below 28 px |
| Fonts | Montserrat 900 titles · Anton numbers · Inter sentences · Kalam one handwritten line. A slide has a handwritten line **or** a sentence, not both |
| Line height | Titles 1.06, sentences 1.38 |
| Words | One message per slide. **Title ≤ 6 words and never more than 2 lines** (Zan, 25 Dec), sentence ≤ 20, handwriting ≤ 5, list line ≤ 4 |
| Alignment | From the left edge, never centred (Zan, 25 Dec). Only the cut-out slide may also stand right or centred (Zan's own old carousels) |
| Line breaks | A title breaks after its comma when it has one, else into two even lines; a number stays with its unit ("60 kg") |
| Colour | Black, white, one grey. Text contrast ≥ 4.5 : 1 ([WCAG 1.4.3](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum)) |
| Text on a photo | At the bottom, on a dark fade ([NN/g](https://www.nngroup.com/articles/text-over-images/)); the crop is moved by hand so no face is covered |
| Picture in a slide | Framed, full width or as a polaroid; title = set-up, handwriting = punchline |
| Order | Hook → meme or problem → facts → how to use it → invitation. Two slides next to each other never have the same look; light and dark take turns |
| Foot | @jiz.dan or the X logo left, "2/6" right |

### Looks

Each kind has two or three looks (`LOOKS` in `konten/slides.js`, stored as `design.look`). `SLIDES.plan` picks them for a whole carousel; in the editor Zan taps another one.

| Kind | Looks |
| --- | --- |
| Potongan (`s-cut`) | Text left · text right · centred: the main look, see below |
| Judul | Two halves · big quiet sign (question mark, weight plate or X) with the last line on black · arrow |
| Angka | One small square per counted thing (4 to 120) · giant figure on black · figure standing on a black floor |
| Daftar (`s-list`) | Numbers · ticked boxes |
| Dua sisi (`s-vs`) | "Mitos: …" crossed out, "Fakta: …" ticked; white or black first |
| Foto | Text on the photo · text below · text on paper strips · capitals |
| Meme | Frame · full width · polaroid |
| Layar HP | Tilted phone · phone from above · upright, text left or right, with a side joke |
| Penutup | Speech bubble · big sign |

### Cut-out slides (T-3657)

Made from 25 of Zan's own old carousels ("that's for sure my type of content", 25 Dec). White page, title in capitals, one written line, a big cut-out picture **without a box**, a side joke of 1–4 words, name and source at the bottom.

- `s-cut` fields: title (a figure such as "5–10 set" is drawn very big), sentence, `joke` ("a | b" = one joke on each side), `points` ("2 set × 2 hari = 4: otot mulai nambah"), `bar` ("4 10* 18 29" = a line of ranges, the marked one black), source.
- The picture is the library's third type `lepas` (**Potongan**): a cut-out on white. `whiten()` in `konten.js` turns a plain or see-through background white at upload; any other background is removed (T-3658, below); the slide multiplies it with the page, so white disappears. It has no "agreed" mark, so **photos of clients belong under Foto, not here**.
- It may be moved freely in the preview; size .4 to 3.
- A carousel written by the AI uses `s-cut` for most slides when there are cut-outs, the capitals look for the photo and the upright phones. The joke is not a fact and is not checked against papers; the sentence is. An XNK post that ends on a cut-out always gets the sign-up address.

### Background remover (T-3658)

"Can we have background remover for the meme too?" (Zan, 25 Dec). **Lepas latar** on an open meme (or a photo marked as agreed) opens the subject on white in **Rapikan**; Simpan stores it as a new cut-out under Potongan and the original stays. A picture put straight into Potongan is cut without that step.

- Free and on the device: `konten/latar.js` runs a small model (U²-Net small, 320 × 320, Apache 2.0) with onnxruntime-web (MIT) in the page. **No picture is sent anywhere for it**, so the rule "photos and memes never go to an AI" (= an outside service) holds. Files in `konten/latar-1/` (licences in `LISENSI.txt`), about 8 MB over the network, fetched at the first use and kept for a year: **new files = a new folder number**. The page's CSP has `'wasm-unsafe-eval'` for it.
- Steps: cut off empty caption bars (`noBars`), try the plain-background way (`whiten`), else model → drop loose pieces under 1/12 of the largest → pull the edge to the picture (guided filter) → crop.
- The model looks four times (also mirrored and with dark parts lifted) and the best guess per point counts. One look missed dark clothes.
- **Rapikan** (Zan, 25 Dec: a cropped jacket, a loose hand): a brush, Hapus or Kembalikan, three sizes, Urungkan (12 steps). Near its rim the brush only takes what looks like its middle, so it can go over an edge. Crumbs and pinholes of a stroke are cleaned up.
- Limits, tried on 16 pictures: a dark jacket in front of a dark wall and things that touch the subject still need the brush; crowded drawings (Batman slapping Robin) need a lot of it. A bigger model (44 MB) was not better on these.
- Check: `tools/konten-check.js` (shots 46 to 50; `SHOW_BUSY=<picture>` uses a real one, `CUT_DO` brushes it).

The AI is told the 6 words. A longer title goes back to it once to be shortened; if it is still too long, the post names it under "Cek gaya". Coach posts (slides, caption, Threads) then go past an editor: every line that states a fact needs words copied from a chosen paper, and the server checks that those words are really there. A line without proof is rewritten, or named under "Cek gaya". The Story shows the first slide as a card.

New slide kinds: `s-photo`, `s-pic` (meme or photo inside a frame). `s-title`, `s-number` get a sentence and a source line. Old designs keep drawing as they were stored (`v: 1`); new ones are `v: 2`.

## Research (T-3651)

Source: [Europe PMC](https://europepmc.org/RestfulWebService) (free, no key; PubMed, Cochrane, ACSM, ISSN, WHO). Checked 2026-12-24: 45 reviews on protein and resistance training, 22 with free full text; for the others only the abstract.

1. The AI turns the idea into two or three English searches.
2. The **server** searches: `PUB_TYPE` meta-analysis, systematic review or practice guideline, **or** "position stand" in the title (ACSM and ISSN file those as "Review"), never a retracted publication.
3. The AI picks at most three that answer the question and copies the exact sentences it relies on.
4. The **server** checks that each sentence is really in the abstract; anything else is dropped.
5. Zan sees the papers with a strength and picks (the best one is already picked).
6. The AI writes with those sentences only. The server checks every number on the slides against them (or against Zan's own idea and notes) and marks the ones without a source.
7. The source is drawn small on the slide, and the full reference with its link goes in the caption.

Strength shown to Zan (our own simple scale, not an official grade):

| Label | Means |
| --- | --- |
| Kuat | Guideline, position stand or Cochrane review; or a review of 10 or more studies |
| Sedang | A review of 5 to 9 studies |
| Lemah | Fewer than 5 studies, a high risk of bias or low certainty named in the abstract, or the number of studies is unknown. Shown, never picked by itself |

Why: the 2025 review on training before breakfast has four studies, three of them with a high risk of bias. "Is a meta-analysis" alone is not enough.


## App facts (T-3659)

Zan, 25 Dec 2026: posts about the app were told to find a paper. Every claim still needs proof, but the right one:

| Line | Proof |
| --- | --- |
| About the body, training results or food | Words of a chosen paper, as before |
| About the app | A line of `adapters/konten-fakta.js`, or Zan's own **Catatan** |

- **The list** holds each feature with its plan and the function or file that makes it true. `tests/konten-fakta.test.js` fails when a function is gone, a plan or a number changed. **A new or changed feature updates this list in the same PR**, or the AI can't write about it.
- **XNK posts** now go past the editor too (writing and "Cek gaya"). "Cek gaya" only names a line, it never changes Zan's own text. Coach posts work as before.
- The AI can't call a body claim an app line: `bodyClaim()` in `konten-write.js` decides ("Program latihan di XNK bikin otot klien tumbuh" needs a paper).
- An idea about a feature skips the paper search.

## Paper database (T-3656)

Zan, 25 Dec 2026: "Lets make journal and article database too"; only for Zan's own content, not for coaches.

- **Table** `hq_content_papers` (adapters/konten.sql): one row per paper with our Indonesian summary, the exact sentences behind it, number of studies, strength and topic (`TOPICS` in konten/rules.js). `gone` = removed by the owner; the starter set and the AI never bring it back, the owner's own link does.
- **Starter set**: `tools/konten-papers-src.txt` → `node tools/konten-papers.js` → `adapters/konten-papers.js` (never edit by hand). The tool reads every abstract at Europe PMC and refuses a sentence or a study count that is not in it. A new version updates only rows with origin `awal`. Put in by the first call that reads the database, no network needed.
- **The AI** looks in the database first (`match` in adapters/konten-riset.js), then at Europe PMC. Papers that come out `kuat` or `sedang` are saved (origin `ai`). When Europe PMC is busy, the database still answers.
- **Adding** (`kontenPaperNew`): a DOI or PubMed link adds that paper, whatever its kind (a plain review or a single study is always `lemah`); anything else is a question for the search, and only strong papers are saved. Only the link or the search words go out.
- **Page** `konten/riset.js`: tab Riset (phone: the book button in the header), search and topic, paper sheet with **Buat post**; in the AI writer **Pilih dari database**. A post holds at most 6 papers, the table 600.

## Kata-kataku (Phase AV, T-3950…T-3952)

The AI learns how Zan talks from Zan's own words. Before this, an empty example box meant it copied the last approved posts, which were mostly written by the AI itself.

Decisions (Zan, 2027-01-01):

| # | Decision |
| --- | --- |
| V1 | A stored library of own words is the core; free keys stay (K11) |
| V2 | Sources: old captions and Threads, WhatsApp (own messages only), interview, dictation with the phone keyboard |
| V3 | Start from a raw take or 3 angles, then a short story to approve, then slides (wave 2) |
| V4 | A body claim without a paper is shown and marked; Zan decides (wave 2) |
| V5 | Hooks: blunt opinion, question people ask, real story; no meme on slide 1 (wave 2) |
| V6 | Zan types the results; no Meta connection (wave 3) |

- **Page:** Setelan → **Kata-kataku** (`konten/suara.js`, owner only): paste many at once (`---` or two empty lines between them), WhatsApp, 12 fixed questions, switch off, delete. "Contoh tulisan" in Gaya tulisan is gone; its text moves in by itself (`moveSamples`).
- **WhatsApp:** `konten/wa.js` reads the exported .txt / .zip or pasted chat **on the device**. Only the messages of the picked name that were switched on are sent to the server. Nothing is switched on by default.
- **Table** `hq_content_voice`: a row with `before = ''` is a sample; with `before` it is a correction (what the AI wrote → what Zan made of it).
- **Choice** (`adapters/konten-suara.js`, pure): at most 5 samples and 2,500 characters per text (right use, same subject, newest, mixed sources), measured habits from 5 samples on, and 6 corrections. They go to the free AI, so no client names.
- **Style only:** a sample is never proof; `judge` and `factCheck` do not read them.
- **Learning:** `hq_content.ai_text` keeps every version the AI wrote. When the owner saves a post as Siap or Terbit, reworded lines become corrections (newest 60). `''` = the owner typed it; a missing part = not known (older posts, or a helper typed in it) and teaches nothing. **Code that lets a helper change a text goes through `save` or `touch`, which forget that part.**
- **Cek gaya** also names AI phrases (`AI_WORDS`) and sentences much longer than usual, never a phrase that Zan really uses.

**Live since 2027-01-01:** PR 470 (merge `c66ea73`), engine v78. The table and `hq_content.ai_text` were added on xnk-prod first (migration `konten_kata_kataku_t3950`, only additions), because every AI step reads the table.
Way back: pin the engine to `ef8bedf51fd1fc1e8c6bf2c1ccfad4ca72ecb463` (v77) and revert the merge on `main`; the table and the column can stay, the old engine ignores them.

## Story, hooks and marked lines (Phase AV wave 2, T-3953…T-3955)

Page: `konten/alur.js`. Prompts and rules: `adapters/konten-write.js`. Steps of `kontenAiWrite`:

| Step | Gives |
| --- | --- |
| `sudut` | 3 angles from the paper database and Zan's interview answers. One about the body without a paper is left out |
| `cerita` | A story of 3 sentences (what people think → what is true → what to do) and up to 3 hooks |
| `bukti` | Papers for one marked line. Proven only when the editor can copy the proof from a strong paper, which then joins the post |
| `alami` | One marked line rewritten as Zan's own experience, from what Zan typed only |

- **Hook rules** (`hookStyles`): `tanya` always; `opini` needs a picked paper (Coach) or is about the app (XNK); `cerita` needs Zan's own answers. The chosen hook is slide 1 word for word and is never reworded, but it can be marked.
- **Flow:** the fact check also reads the slides in order (`lompat`). The one slide that does not follow is written again once and checked again.
- **Marks:** an unproven line stays as written. A slide keeps its marks in `design.cek`, caption and Threads in `hq_content.marks`. A mark counts only while its words are still there. It is never drawn in the picture. **Code that redraws a slide keeps `cek`** (`POSTER.tidy`, `asMedia`).
- **Siap** with open marks asks once more and is not blocked. `kontenUnmark` is for the owner only.
- Clumsy but harmless wording is still fixed automatically. A fact check without an answer is named in the list, not hidden.

Live since 2027-01-01 (PR 476, engine v80; way back: engine commit `c66ea73fbd1ac31ffd9b30129f32f845c0f460e7`, the new columns and table can stay). Added on xnk-prod from `adapters/konten.sql` (only additions: `story`, `hook`, `hook_style`, `reply`, `marks`, `no_result` on `hq_content`, and the table `hq_content_results`).

## Results and what works (Phase AV wave 3, T-3956, T-3957)

Page: `konten/hasil.js`. Rules, shared with the server: `konten/rules.js` (`count`, `rate`, `works`, `winner`). Owner only.

- **Isi hasil:** from 7 to 30 days after Terbit, Beranda asks for the numbers (at most 3 posts at a time). They are typed by hand (V6). An empty field = not known. Lewati stores `no_result`; the numbers can still be typed from the post itself (**Hasil post**).
- **What counts:** saves + shares per view. Threads has no saves, so comments + shares.
- **Comparison:** each post against Zan's own middle post on the same network, then per hook style, pillar and kind. A group says nothing below 5 posts (`ENOUGH`), and a lead under 15 % (`CLEAR`) is "Hampir sama". It is a hint, not proof of a cause.
- **For the AI:** the 3 best hooks of the same kind of post go into `sudut` and `cerita` as examples of how to open. Offering the same hook again is filtered out. A post without a chosen hook uses the title of its first slide.

## Formulas, ideas, series, app screens (Phase AX, T-4050…T-4062)

Page: `konten/ide.js`. Shared with the server: `konten/formula.js` (shapes of a carousel, `choose`, `twin`, `anon`, `ideas`) and `konten/layar.js` (list of app screens).

- **Formula** = the order of slides. 13 built in, in four groups, plus own ones (setting `formulas`, at most 12, owner only). A formula says what it needs (`need`: a paper, numbers, Zan's own story, app screens); until then it is faint and cannot be chosen. **Pilihkan** is decided on the page (`fmOf`), never on the server: the page sends the key, and `hq_content.formula` keeps it when the post is saved. An XNK formula never appears on a Coach post.
- **New slide kinds:** `s-chat`, `s-step`, `s-pick`, `s-study`, `s-table`, `s-chart`, two phones (`s-phone` look e, `screen2`), the magnifying glass (look f; it stands on the button named in `layar.js`), black cut-outs (looks d, e, f).
- **App screens renew themselves:** `tools/layar-shot.js` takes them from the demo in `xnkcoach.yml` at every publish (sample people only). A screen that fails keeps the live picture. Slides store `app:<key>`; old uploads that show the same screen are replaced by `LAYAR.now`. **A new screen = a line in `layar.js` and its steps in `JOBS`.** XNK Coach posts never get the dietitian's screens.
- **Ideas:** papers and app features without a post (`origin` `riset:<id>`, `fakta:<key>`). A feature is "Baru" for 45 days: **a new feature adds a line to `IDEAS` in `adapters/konten-fakta.js`** with its date and screen. The first three come with `kontenBoot`; the whole list (`kontenIdeas`) only when it is opened.
- **Pakai lagi** (`kontenRemix`, `origin` `remix:<id>`), **Seri** (`seri:<post key>:<n>`, the last slide leads to the next part) and **Jawab pertanyaan klien** (`tanya`; names, numbers and accounts are removed on the device, and the text is shown again before it goes on).
- **3 covers:** other hooks, checked by the editor, with other cut-outs. A cover keeps its marks (`cek`).
- **Siap** warns when a post on almost the same subject stands less than 21 days away. **Results** also compare formulas and the time of day (5 posts per group, as everywhere).
- New columns `formula` and `origin` on `hq_content`.

## Second release of Phase AX (T-4063…T-4078)

- **New slides** (`konten/bentuk.js`, prefix `bn`): quiz with its answer (`s-quiz`, one per carousel), exercise from the XNK library (`s-move`), client result (`s-result`), a marked word, one cut-out over two slides (`span`).
- **Client result is private:** owner only, Coach posts only, and only after "Klien setuju". Its numbers never go to an AI and never into the history, and the AI cannot write this slide. **A new step that reads slides leaves `s-result` out.**
- **Writing** (`konten/pena.js`, prefix `pn`): own hooks as a pattern (`kontenHooks`), simpler words, the sceptic, a short and a long caption, search words, a description per picture (made from the words on the slide and the picture's name; no AI sees a picture).
- **Planning** (`konten/rencana.js`, prefix `rc`; dates in `konten/rencana-data.js`, kept equal to `RMD_HOLIDAYS` by a test): words of all slides in one list, seasons from two weeks before, Coach post to a draft tip, ten earlier versions per post (table `hq_content_versions`, `kontenVersions`, `kontenVersionBack`), writing by voice (the browser sends the sound to Google or Microsoft, asked once; hidden in the apps), a slide as square, wide or WhatsApp status.
- School holidays are not in the calendar: no source for them yet.
- **Upload:** a picture on its way is a tile; one that fails stays with the reason, a retry and, for a cut-out, saving it with its background. `kontenOops` logs the reason only. Up to 600 pictures. Meme pictures are data in the gallery, never files in the repo.
- **More layouts for the cut-out slide** (T-4082, `DR.cut.g`–`k` in `konten/slides.js`): Teks di bawah, Gambar raksasa, Judul raksasa, Balon kata, Dua warna. A slide with sums or a scale falls back to a plain layout. The marked word is a marker stroke (Stabilo), no longer a loop (Zan, 2027-01-01: the loop looked bad).
- **Content rule (Zan, 2027-01-01):** not every post uses the owner's own story. A slide carries something to use: a step, a number, an example.
- **Pictures rest after use** (`freshPics`): the AI is not offered a photo of the last 8 posts, or a meme or cut-out of the last 4 (at least 12 of each stay). Without a fresh photo, slide 1 takes a cut-out.
- **WhatsApp export:** the `.zip` is known by its first bytes, whatever its name; only the chat is read from it, so an export with photos opens too.

## Privacy

- Photos are stored in the private folder like the posts. **Photos and memes never go to an AI**; it only sees the name and the words Zan gives them.
- Zan's answers to the story questions go to a free AI. The question says: no client names.
- Search words are the only thing sent to Europe PMC.

## In the app

- **Tulis dengan AI** has three steps: the idea (or **Kasih 3 sudut**), then the papers (switch on or off, tap to read) and the questions, then the story and the hook. A caption for slides that already exist skips the last two.
- A slide remembers whose post it is and its number (`design.mark`). After moving, adding or changing the kind, the page draws the slides again (`remark` in `konten.js`). A slide whose library picture was deleted stays as it was. **A slide that is drawn again gets a new id**: code that keeps a picture id for later reads it through `nowId(id)` and stores pictures through `mediaPut`.
- The Story picture is made on the posting sheet from the first slide; it is not stored.
- **Drop and paste** (`konten/seret.js`, 2026-12-25): a picture from a folder, another website or the clipboard can be dropped or pasted anywhere. The open sheet decides where it goes (`spot()`: library, slide, poster photo, app screens, post); elsewhere it asks Meme or Foto, so a photo of a client always waits for the "agreed" mark. Phones use **Tempel** in the library. A picture of another website is fetched by the server (`kontenPicUrl`): public https hosts only, every redirect checked again, only pictures up to 12 MB, nothing about the owner sent along. The Windows / Mac app needs no new build (Pake leaves drops to the page).
- Setelan: **Foto dan meme** (library), **Gaya tulisan** with its own rules and name per kind.
- Beranda: this week and next week show the posts still missing (`R.KINDS` in `rules.js` holds the rhythm); late posts have their own section.

## Tasks

| Task | What | Claude model | Effort |
| --- | --- | --- | --- |
| T-3650 | Slide drawing with the design rules, new slide kinds, Story for each post, tests that measure margins and sizes | Opus 5.6 | high |
| T-3651 | Research: search, strength, quote check, number check, source on slide and in caption | Opus 5.6 | high |
| T-3652 | Two kinds of post: reader, voice, name, link, own writing rules, two questions before writing | Opus 5.6 | high |
| T-3653 | Picture library: photos (agreed mark) and memes (when it fits), used by the AI and by hand | Sonnet 5.6 | high |
| T-3654 | Home screen: three slots a week, late posts and posts without a time stand out, reminder offered on the home screen | Sonnet 5.6 | medium |
| T-3655 | Release: screenshots (phone and laptop, light and dark), Zan's yes, tables on production, live | Opus 5.6 | medium |
| T-3657 | Zan's own style: cut-out slides, side joke, figure with ranges, AI writer follows the content blueprint | Opus 5.6 | high |
| T-3658 | Background remover on the device: Lepas latar on a meme or agreed photo, automatic for uploads into Potongan | Opus 5.6 | medium |
| T-3656 | Paper database: Riset page, starter set of strong papers, own papers first when the AI writes, add by link or question | Opus 5.6 | high |
| T-3659 | App lines are proven by the list of real features, body lines by a paper | Opus 5.6 | medium |

- [x] T-3650 · [x] T-3651 · [x] T-3652 · [x] T-3653 · [x] T-3654 · [x] T-3655 · [x] T-3656 · [x] T-3657 · [x] T-3658 · [x] T-3659

New on the database: columns `kind`, `answers`, `sources` on `hq_content` and the tables `hq_content_pictures` and `hq_content_papers` (`adapters/konten.sql`).
Way back: revert the merge on `main` and pin the engine to `d0bd12c2341292d9dea6bbed08270d52186595a4` (v45); the new columns and tables are only added to, so the old version keeps working with them.
Everything ships from one branch and one pull request, after one set of screenshots.

Phase AV (one pull request per wave):

- [x] T-3950 Kata-kataku: library, WhatsApp, interview · [x] T-3951 the right samples per text · [x] T-3952 learning from edits (live 2027-01-01)
- [x] T-3953 story before slides · [x] T-3954 hooks · [x] T-3955 marked claims (live 2027-01-01)
- [x] T-3956 results · [x] T-3957 what works (live 2027-01-01)
- [ ] Voice test: 5 ideas written the old and the new way, Zan picks blind; passes at 4 of 5

Phase AX:

- [x] T-4050 formulas and slide kinds · [x] T-4052 app screens renewed at every publish · [x] T-4054 28 more papers, topic Kerja coach · [x] T-4055 idea bank and new features · [x] T-4056 features and dietitian facts · [x] T-4057 remix · [x] T-4058 covers · [x] T-4059 series · [x] T-4060 Story set · [x] T-4061 own formulas · [x] T-4062 results per formula and hour, too-similar warning
- [x] T-4063 hook library · [x] T-4064 simpler words · [x] T-4065 edit all slides at once · [x] T-4066 client result slide (agreed mark) · [x] T-4067 exercise slide · [x] T-4068 season calendar · [x] T-4069 search words and picture descriptions · [x] T-4070 skeptic check · [x] T-4071 short and long caption · [x] T-4072 picture across two slides · [x] T-4073 marked word · [x] T-4074 quiz slide · [x] T-4075 post to client tip · [x] T-4076 undo history per post · [x] T-4077 write by voice · [x] T-4078 poster from a slide

# Release of the apps phase (T-3550 to T-3554), 24 December 2026

| Step | Done |
| --- | --- |
| Tables on xnk-prod | `adapters/konten.sql`, `adapters/konten-app.sql`, MP4 allowed in bucket `xnk-public` (only additions) |
| Code | PR 386 (merge `5b27efd`) |
| Engine | `xnk-engine` v34 on xnk-prod: a two-line `index.ts` that imports `worker/index.ts` from the pinned commit, plus `pin.ts` that sets `XNK_SHA` to the same commit |
| XNK Konten | Data copied from xnk-test (18 screens, 4 posts, 2 AI keys, style); AI keys encrypted with Vault `xnk_konten_enc_key`; address konten.xnkcoach.id taken over by Worker `xnkcoach-konten` (workflow `xnkcoach.yml`) |

## Way back

- **Sites and server:** revert the merge on `main` and pin the engine to `9dbe457b617e0aa84645e8f6151635bd546da392` (v33). The new tables can stay; the old engine does not read them.
- **Wrong tip or exercise in the apps:** "Tarik" in XNK Konten. Everything at once: `update hq_content_live set v = v + 1, data = '{}' where id = 1;` (rehearsed on xnk-test).
- **Android:** a phone never installs a lower version number, so build the old code again with a new run number.
- **XNK Konten:** remove the custom domain from Worker `xnkcoach-konten`, then run **Deploy** in repo `xnk-konten`. Never delete the Pages project `xnk-konten`, schema `konten` or function `konten-ai` on xnk-test while it is the way back.

## Not tested before the release

Installing on real phones and computers; converting videos in Safari or on a phone (an iPhone HEVC clip was refused by Chrome on Linux).

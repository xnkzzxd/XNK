# T-3506 Release the coach fixes

**Model:** Opus 5.6, medium (Haiku 5.5 for step 2 only) · Decisions N12, N13, N14

1. **"Yang baru" note:** once per device after the update, coaches only: one short list of what changed, a "Lihat" link per item, closes for
   good. Text in one place, so the next release only changes the text.
2. **English lines** for every new text in `i18n/en.json`, `server-en.json` and `push-en.json` (Haiku 5.5; the build check finds missing ones).
3. **Full check** on `claude/coach-fixes`: all CI jobs, plus one walk through the main jobs on `xnk-test`: login, book, complete, log a
   workout, bill, client login, client booking, coach login with its own PIN.
4. **Engine bundle:** rebuild `apps-script/platform/out/` (`tools/build-worker.js`); CI does not do it.
5. **One approval for Zan:** all before/after screenshots in one message (phone, half window, laptop; light and dark), one decision card
   that covers the merge **and** the engine deploy.
6. After the yes: merge to `main`, deploy the engine pinned to that commit, check the live sites and the error table for 30 minutes.
7. **Way back**, rehearsed in step 3: revert the pull request, pin the engine to the previous commit. Appended columns can stay.
8. **Tell the coaches:** the note appears by itself. Prepare Zan's WhatsApp text ("Script C") for Coach 1 and Coach 2, each naming what they
   asked for. Coach 2 also hears that split hours already work. **Zan sends them**, only when it
   is truly live. Zan's Script C, word for word, with the bracket filled in per coach:
   > Coach, soal [masukan yang dia kasih] udah aku ubah. Mau coba lagi? Kalau masih ada yang kurang, kabarin ya.
9. Update Agent.md §7, the docs index and project memory.

## Start prompt

> Do T-3506 from docs/coachfix/T-3506-release.md. All other T-350x tasks are merged into `claude/coach-fixes`. Read docs/coachfix/README.md first.

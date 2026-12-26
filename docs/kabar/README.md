# Phase AS: messages from the coach to the client (T-3750+)

Clients hear from their coach when something about their training changes, with a picture and two buttons. Asked by the owner on 2026-12-25 ("our notification is plain and bad").

Plan with every choice and client text: [Notifications plan](https://claude.ai/artifact/AsdyzWagiicGYyuyLpNzHA). Research and mockups are linked there.

## Tasks

| Task | What | State |
| --- | --- | --- |
| T-3750 | Wave 1: messages that arrive | live since 26 December 2026 |
| T-3751 | Wave 2: the look inside the app (X mark then coach photo, record with plates, receipt after an own workout, small messages, client bell) | live since 26 December 2026 (PR 444, engine v63) |
| T-3752 | Wave 3: Android app update (Pulse sound, rest timer on the lock screen) | live since 26 December 2026 (PR 445, engine v65; phones get it with the app update) |
| T-3753 | Wave 4: coach alerts (sound only when action is needed, morning message with hours and names) | live since 26 December 2026 (PR 445, engine v65) |

## Wave 1

| Message | When |
| --- | --- |
| Session booked, moved, cancelled by the coach | 2 minutes after the last change, so a quick correction is one message |
| Session reminder | 19:00 the day before, and 2 hours before (never before 06:00) |
| Session finished | 5 minutes after Selesai: receipt, package blocks when no workout is logged, whole-package receipt on the last session |
| Package active, new program, new PR | after the coach saves |
| Log your food | once, in the afternoon, only when nothing is logged that day |

- The title is the coach's name, the text is written as the coach ("saya"), the icon is the coach's photo.
- Quiet from 21:00 to 06:00, except changes to a session that starts within 12 hours.
- A client's own booking sends nothing. A rejected renewal shows only in the bell.
- **Never in a message:** phone numbers, body weight, health data, money. Weights lifted appear only on the receipt, and the client can switch those details off.
- The coach can add one line (max 80 characters, no link, no phone number) when booking or finishing a session.
- **Saya datang** gives the coach a tick on the session. A client who was reminded and has not answered shows as **Belum jawab** from 2 hours before. Clients without push are never marked.
- Permission: the coach asks after a booking, or through one card on Hari ini. Nanti hides it for 2 weeks.

## How it works
- Switch: Script Property `KABAR_KLIEN=true` per account (`_kabarOn_`). Empty = client push exactly as before.
- `src/KabarKlien.gs`: a change is noted in sheet `KabarKlien` (for every client since wave 2, because the bell shows it too); the push planner compares the note with the current state and plans at most one message.
- Pictures travel as numbers in the push data. The phone draws them: `parts/app/52-gambar-kabar.part`, copied into the service worker by `tools/build-static.js`. The same drawing is used in the app.
- Schedules column N `Hadir`: `ya|<start>` or `tanya|<start>`. A moved session loses the answer by itself.
- The button in the push answers with a signed code (`confirmSessionCode`), so it works without opening the app.
- Browser: `parts/app/53-kabar-klien.part`, `parts/theme/37-kabar-klien.part` (prefix `kb-`).
- Fixed on the way: a client who had already allowed notifications was never subscribed (`pushOnBootstrap`, part 15). Now it subscribes by itself, but only while the switch is on, so merging the pages alone signs nobody up.

## Wave 2: inside the app
Client app only, and only while `KABAR_KLIEN` is on, except the small messages, the bell's look and the coach reconnect.

- **Banner** (`parts/app/54-pesan-di-aplikasi.part`, `window.pesanShow`): the app's mark (`.logo-mark`, so a coach's own logo) draws itself, turns into the coach photo, then the message opens with the Pulse sound. It comes from two places:
  - a push that arrives while the app is open: the service worker asks the page (`{xnk:'kabar'}` with a port). The page answers `ok` and the system notification is skipped. No answer in 1.2 s = normal notification. **Safari never asks**, because it requires a notification for every push, so on an iPhone with notifications on the system notification shows instead of the banner.
  - a device without notifications: the newest coach message from the bell, once (`window.pesanBell`).
- **Bell**: sheet `KabarLog` keeps 14 days of sent messages, also for clients without a device. The list uses the coach bell's `nb-*` classes.
- **Record** (`window.rekorShow`): plates load for `(Barbell)` lifts on a 20 kg bar, otherwise the number climbs. Once per record and device (`xnk_rekor_seen`). `logMyWorkout` answers `struk` and `rekor`; `getMySessionPicture` answers `rekor` too.
- **Receipt** after the client's own workout, in the finish sheet (`window.kabarDraw`).
- **Sound switch** "Suara pesan" is per device (`xnk_suara_off`). Browsers allow sound only after the first tap.
- **Small messages** (`showToast`): a rectangle with an icon tile, silent, everywhere. Bad news stays 6.5 s.
- **Coach reconnect** (`window.pushKeepAdmin`, part 15): a device that once had coach alerts on signs itself up again after a lost token or a new login. A device where the coach switched alerts off is left alone.

## Wave 3: the Android apps
- **Channels** (`XnkChannels.java`): `xnk-sesi`, `xnk-kabar`, `xnk-tagihan`, `xnk-penting` play Pulse (`res/raw/pulse.ogg`); `xnk-senyap` and `xnk-istirahat` are silent; `xnk-set` is the end of a rest. A channel's sound is fixed once a phone has it: **a different sound needs a new channel id**.
- **Client apps (Trusted Web Activity)**: Chrome hands the page's notifications to `XnkDelegation.java`, which picks the channel by tag.
- **Coach apps (WebView)**: FCM. A phone whose app says `XNKPush.v()` = 2 is saved with `p256dh: 'v2'` and gets a data-only message that `XnkMessagingService.java` draws itself; older apps get the old form.
- **Rest timer** (`parts/app/57-istirahat-di-layar-kunci.part`, `XnkRest.java`): while the page is hidden during a rest, the lock screen shows a countdown that the phone runs by itself, with +15 detik and Lewati. An exact alarm turns it into "Set berikutnya!". In a browser without the app it is a silent notification with the end time, and no alarm. iPhone: not possible, the timer stays in the app.
- Left out: training pictures and buttons for client phones that get push through FCM (phones without a browser that supports these apps). They get text.

## Wave 4: coach alerts
- **Sound only when action is needed**: `NOTIF_LOUD` in `Notif.gs` (booking, move, cancel, payment proof, renewal, security). Everything else has `s: 1` and arrives silent.
- **06:00 and 19:00 summary**: hours and first names, up to six sessions, or the first five and a count. Android draws the list as a picture (`pic.t = 'hari'`).
- Titles start with the client's first name. A tap on a grouped alert opens the bell (`/?buka=lonceng`).
- An alert that makes a sound opens the wave 2 banner when the panel is open; silent ones stay in the bell and the notification list. "Suara di aplikasi" switches the sound off on that device.

## What each phone shows

| Phone | Result |
| --- | --- |
| Android | coach photo, picture and buttons: seen in an emulator (Android 14, Chrome 113). The header said "Chrome"; **the released app's header was not checked** |
| iPhone | name and text only, by Apple's rules; a tap opens the session with the same two choices. **Not tried on a device** |

## Demo
`/demo/?klien&kabar` (client), `/demo/?kabar` (coach), `/demo/?klien&kabar&habis` (whole-package receipt).

## Tests
`tests/kabar.test.js`, `tests/push-sw.test.js`, `tests/push-ask.test.js`, browser-check sections "Pesan di aplikasi klien" and "Notifikasi coach dan istirahat di layar kunci", `android/tests/emulator.js` (channels, silent alerts, countdown, end of the rest).

## Release (26 December 2026)
Live for every coach since 10:28 WIB: PR 440 (code), PR 441 (engine bundle, sign-ups), `xnk-engine` v62 on xnk-prod pinned to `6d3682b`, `KABAR_KLIEN=true` for all 11 accounts.

Wave 2: PR 444, `xnk-engine` v63 pinned to `2ba02fd`.

Way back: remove `KABAR_KLIEN`. Engine: pin `6d3682b` (wave 1) or `4e63e00` (before).

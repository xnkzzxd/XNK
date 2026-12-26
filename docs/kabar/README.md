# Phase AS: messages from the coach to the client (T-3750+)

Clients hear from their coach when something about their training changes, with a picture and two buttons. Asked by the owner on 2026-12-25 ("our notification is plain and bad").

Plan with every choice and client text: [Notifications plan](https://claude.ai/artifact/AsdyzWagiicGYyuyLpNzHA). Research and mockups are linked there.

## Tasks

| Task | What | State |
| --- | --- | --- |
| T-3750 | Wave 1: messages that arrive | built, PR 440, off until the owner switches it on |
| T-3751 | Wave 2: the look inside the app (X mark then coach photo, record with plates, receipt after an own workout, small messages, client bell) | planned |
| T-3752 | Wave 3: Android app update (Pulse sound, rest timer on the lock screen) | planned |
| T-3753 | Wave 4: coach alerts (sound only when action is needed, morning message with hours and names) | planned |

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
- `src/KabarKlien.gs`: a change is noted in sheet `KabarKlien` (only when the client has a device); the push planner compares the note with the current state and plans at most one message.
- Pictures travel as numbers in the push data. The phone draws them: `parts/app/52-gambar-kabar.part`, copied into the service worker by `tools/build-static.js`. The same drawing is used in the app.
- Schedules column N `Hadir`: `ya|<start>` or `tanya|<start>`. A moved session loses the answer by itself.
- The button in the push answers with a signed code (`confirmSessionCode`), so it works without opening the app.
- Browser: `parts/app/53-kabar-klien.part`, `parts/theme/37-kabar-klien.part` (prefix `kb-`).
- Fixed on the way: a client who had already allowed notifications was never subscribed (`pushOnBootstrap`, part 15). Now it subscribes by itself, but only while the switch is on, so merging the pages alone signs nobody up.

## What each phone shows

| Phone | Result |
| --- | --- |
| Android | coach photo, picture and buttons: seen in an emulator (Android 14, Chrome 113). The header said "Chrome"; **the released app's header was not checked** |
| iPhone | name and text only, by Apple's rules; a tap opens the session with the same two choices. **Not tried on a device** |

## Demo
`/demo/?klien&kabar` (client), `/demo/?kabar` (coach), `/demo/?klien&kabar&habis` (whole-package receipt).

## Tests
`tests/kabar.test.js`, `tests/push-sw.test.js`, `tests/push-ask.test.js`.

## Release
1. Merge after the owner's OK on the screenshots.
2. New engine pin on xnk-prod ([apps/Release.md](../apps/Release.md)), only after the owner's yes.
3. In the same release: `KABAR_KLIEN=true` for every coach and in `adapters/signup.js`, an answer on the Bantuan page and "Yang baru".

Way back: remove `KABAR_KLIEN`. Nothing else has to be undone.

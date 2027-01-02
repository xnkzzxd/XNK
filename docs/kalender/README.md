# Phase AY: Google Calendar for coaches (T-4100+)

A coach connects once. Their sessions appear in Google Calendar by themselves, and their own events close those hours for clients. A client asked for this on 2027-01-01.

## The owner's choices (2027-01-01)
1. Both ways.
2. Coaches first. Started on the owner's own account; on 2027-01-02 the owner chose to publish at once and open it to every coach, before Google's review. **Clients do not get automatic sync in this phase**; they keep the "Tambah ke kalender" button.
3. Busy in Google = clients cannot book. The coach still can, with a warning. Existing sessions are never cancelled.
4. Event title = full name + session number ("Sari Dewi · sesi 5 dari 12"). Never a phone number, note or health data.
5. Plan Pro 30 and up.
6. Watches and health apps: later ([perangkat/](../perangkat/README.md)).

## What a coach should know
- Sessions go to a separate calendar called "XNK". Changing or deleting an event in Google does not change the session.
- Only the main calendar is read, and only when it is busy, not what the event is. An event marked "Free" closes nothing.
- A change in XNK reaches Google within seconds. A new event in Google closes the hour within 5 minutes, and is checked again right before a client books.

## How it works

| Part | Where |
| --- | --- |
| Busy hours in the slot engine, list of events, panel gate | `pt-scheduler/src/Kalender.gs`, sheet `KalenderSibuk` |
| Google: permission, sending, reading, disconnecting | `platform/adapters/kalender.js` |
| Tables `gcal_links`, `gcal_events`, `gcal_states` | `platform/adapters/kalender.sql` |
| Encryption of the permission | `platform/adapters/sandi.js` (also used by XNK Konten) |
| Page Google returns to | `platform/app/kalender.html` → coach.xnkcoach.id/kalender/ |
| Card in Jam kerja & cuti | `parts/app/69-google-kalender.part`, sheet `#sheet-gk` |

- Permissions asked: `calendar.app.created` (only calendars this app made) and `calendar.events.freebusy` (busy times only).
- The start of a connection is a random code, valid 10 minutes, used once, stored as a hash. The return page shows whose account it is and asks before connecting.
- Event ids come from the session id, so sending twice never makes two events. Only changed events are sent.
- Google slow: booking waits at most 1.5 seconds, then uses the last known hours. No answer for 24 hours: the old busy hours are dropped.
- Permission withdrawn in Google: hours open again, one push to the coach, the card shows **Sambungkan lagi**.
- Rehearsal copies and the demo never talk to Google.

## Tasks

| Task | Content | State |
| --- | --- | --- |
| T-4100 | Busy hours in the slot engine | built |
| T-4101 | Google adapter, tables, routes, return page | built, tested against a pretend Google |
| T-4102 | Panel card, plan feature, privacy pages, docs | built; the owner looks at the screenshots |
| T-4103 | Real Google on the owner's account | live 2027-01-02 (engine v87); first connection still to be made |
| T-4104 | Every coach on Pro 30+, new sign-ups included; Google's review | on once the owner has published the OAuth screen; the review is open |

Not done on purpose until T-4104, because nobody can use it yet: the price table (`hub-harga.js`), feature pages, Bantuan and `konten-fakta.js`. XNK HQ already knows the feature.

## Setting it up (T-4103)
1. Google Cloud: new project, switch on the Google Calendar API, OAuth screen "External" with home page `https://xnkcoach.id/` and privacy page `https://xnkcoach.id/privasi/`, the two permissions above.
2. OAuth client, type "Web application", return address exactly `https://coach.xnkcoach.id/kalender/`.
3. Vault on xnk-prod: `xnk_gcal_client_id`, `xnk_gcal_client_secret`, `xnk_gcal_enc_key` (32 random bytes, base64). Never in chat or in the repo. Losing the last one means every coach connects again.
4. Run `kalender.sql`, merge, new engine pin ([apps/Release.md](../apps/Release.md)).
5. `GCAL_ENABLED=true` for `xnk`, and raise `tenant_state.version` by 1 in the same step, so the running engine sees it.
6. Publish the OAuth screen: in "Testing" a permission ends after 7 days. Before Google's review coaches see "Google hasn't verified this app", and at most 100 people can connect over the life of the project.

Try for real: book, move, cancel and finish a session; make a busy event and book as a client; withdraw the permission in the Google account; connect from Android, the iPhone Home Screen and Windows; check that `freeBusy` accepts the 63-day range.

**Way back:** delete `GCAL_ENABLED`. Booking hours are as before within 5 minutes. Events already sent stay in Google.

## Before T-4104
`xnkcoach.id` proven in Search Console with the same Google account, a demo video, and Google's review (Google says up to 10 days).

## Checks
`pt-scheduler/tests/kalender.test.js`, `platform/tests/kalender.test.js`, browser-check "Google Kalender", `slots-golden` (unchanged).

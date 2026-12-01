# Phase AH — Feature lock for clients (PRD)

Status: **planned** (plan written, not built). Tasks T-2800+ in [TODO.md](TODO.md); how in [Design.md](Design.md).

## Why
Coaches sell different kinds of coaching. Some clients should get only booking and a coach-made program, not Gizi, the logger, photos or share cards. Today every client gets every feature. This phase lets the coach restrict features per client, with a preset per package, without changing prices and without touching any client who is already using the app.

## Owner decisions (2026-12-01)
- **Model:** package preset **and** per-client override. The preset is copied to a new client when the client is created; after that only the client's own setting counts.
- **Lockable groups (5):** `makan` (Gizi, menu, food log), `latihan` (the whole Latihan tab: logger, coach program view, routines, auto program), `progres` (photos, share cards, report PDF, level and moments), `booking` (self-booking), `info` (content, rating and package evaluation, class group).
- **Never lockable:** login, Hari ini, notifications, Jadwal (view own sessions, cancel / reschedule), Paket saya and Perpanjang / beli paket, cuti request, coach profile and WhatsApp contact, and **body-measurement logging**.
- **Locked look:** greyed with a lock icon, not hidden. Tapping opens a sheet with a WhatsApp button to the coach. Nothing is stored.
- **Existing clients stay as they are.** An empty lock cell means open. No migration. The coach may lock one by one, or use a bulk "Terapkan kunci paket" with a confirmation. Never automatic.
- **Renewal keeps the client's locks.** Package changes never overwrite them.
- **Sessions reach 0 (new clients only):** a computed "paket habis" lock on `makan`, `latihan`, `progres` and `info`; Perpanjang and the never-lockable list keep working. Renewal restores the stored locks. Nothing is written.
- **Packages show what they leave out** ("Tidak termasuk: Makan") in the catalog and on the landing, so a client is never surprised after paying.
- **Coach keeps full access** to a locked feature on the client page; reminders and push for that feature stop for the client.
- **Master switch** `CLIENT_LOCK_ENABLED` in Pengaturan → Tampilan. Off in xnk.my.id (the owner's own app, today's behaviour, can be turned on); on by default in the Library, so every coach on xnk.web.id has it. Switch off = fully inert.
- **Who edits:** the owner edits package presets and the bulk apply; each coach edits the locks of their own clients (Phase AE scope). Not a paid-tier feature (can become one through `PLAN_FN`).

## Non-goals
Expiring locks (trial), named levels (Dasar / Standar / Lengkap), in-app "minta akses" requests, a price change, a migration of old clients, a WhatsApp gateway.

## Success
- A client with an empty lock cell behaves byte for byte as before (tests).
- A new client on a locked package cannot reach the locked features through the screen or by calling the server directly.
- xnk.my.id with the switch off is unchanged; xnk.web.id coaches get the feature with their next Library release.

## UI approval (owner rule)
No repo patch for the screens until the owner approves **screenshots of the real app** (demo build with the change), light and dark, 390 px and desktop. A hand-drawn mockup does not count.

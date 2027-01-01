# T-3508 A coach's own reminder message is really sent

Reported on 2027-01-01: a coach edited the "Sesi besok" message, the preview showed it, but clients kept getting the daily built-in texts.
Six types (Sesi besok, Booking mingguan, PR, Makan pagi, Makan sore, Hidup sehat) always used the daily variations.

## Decided by Zan (2027-01-01)

- An own message saved in Pengaturan is sent every day. **Kembalikan pesan bawaan** brings the daily variations back. No new switch.
- English clients get the own message too, as written. This counts for every reminder type.
- Messages saved before this release become active at once.
- Only the invitation for a used-up package (`booking-habis`) stays built-in. Ramadan and food restrictions are no exception.

## How

- `_rmdOwnTpl_(jenis)` reads the own message; `_rmdVariantPool_` carries it as `tpl:<jenis>` and `_rmdVariant_` returns it first.
- `_rmdEnItems_` leaves items alone when there is an own message, except items with `enJ`.
- `updateAppSettings` calls `_notifRewriteDigests_`: today's "Kirim pengingat" lists get the new text for clients not yet sent to.
  Order, count and sent marks stay; nothing is pushed or mailed again. Telegram and email digests already sent keep the old text.

Tests: `tests/reminder.test.js`, `tests/wa-en.test.js`.

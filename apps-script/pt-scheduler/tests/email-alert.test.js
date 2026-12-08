'use strict';
// Pemberitahuan Telegram juga ke email coach (NOTIF_EMAIL_REMINDERS = off | on | auto). Bawaan off = perilaku lama.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv } = require('./fixtures');

const MSG = "🗑️ <b>JADWAL DIHAPUS</b>\n\n👤 <b>Klien:</b> Ani &amp; Co\n📞 6281234567890\n👉 <a href='https://wa.me/6281234567890?text=Halo&amp;x=1'>Chat Klien</a>";
const tgCount = env => env.fetches.filter(f => /api\.telegram\.org/.test(f.url)).length;

function mk(mode, noTg) {
  const env = seededEnv();
  env.props.TELEGRAM_CHAT_IDS = '111';
  env.props.NOTIF_EMAIL = 'coach@gym.test, kedua@gym.test';
  if (mode) env.props.NOTIF_EMAIL_REMINDERS = mode;
  if (noTg) { delete env.props.TELEGRAM_BOT_TOKEN; delete env.props.TELEGRAM_CHAT_IDS; }
  return env;
}

test('bawaan (off): hanya Telegram, tanpa email', () => {
  const env = mk(null);
  env.callRaw('kirimNotifTelegram_', MSG);
  assert.equal(tgCount(env), 1);
  assert.equal(env.mails.length, 0);
});

test('on: Telegram dan satu email, subjek tanpa nomor, tautan wa.me jadi tombol, nomor di teks disamarkan', () => {
  const env = mk('on');
  env.callRaw('kirimNotifTelegram_', MSG);
  assert.equal(tgCount(env), 1);
  assert.equal(env.mails.length, 1);
  const m = env.mails[0];
  assert.equal(m.to, 'coach@gym.test, kedua@gym.test');
  assert.equal(m.subject, 'XNK: 🗑️ JADWAL DIHAPUS');
  assert.match(m.htmlBody, /<strong>JADWAL DIHAPUS<\/strong>/);
  assert.match(m.htmlBody, /Ani &amp; Co/);
  assert.ok(!/6281234567890(?!\?)/.test(m.htmlBody.replace(/href="[^"]*"/g, '')), 'nomor hanya boleh di href');
  assert.match(m.htmlBody, /href="https:\/\/wa\.me\/6281234567890\?text=Halo&amp;x=1"/);
});

test('auto: email hanya bila Telegram belum diatur', () => {
  const a = mk('auto'); a.callRaw('kirimNotifTelegram_', MSG);
  assert.equal(a.mails.length, 0);
  const b = mk('auto', true); b.callRaw('kirimNotifTelegram_', MSG);
  assert.equal(b.mails.length, 1);
});

test('opts.email === false: tidak dobel untuk pemberitahuan yang sudah punya email sendiri', () => {
  const env = mk('on');
  env.callRaw('kirimNotifTelegram_', MSG, { email: false });
  assert.equal(env.mails.length, 0);
  assert.equal(tgCount(env), 1);
});

test('tautan bukan https dibuang, HTML liar tidak lolos', () => {
  const r = require('node:vm').runInContext('_notifEmailFromAlert_', mk('on').context)("<script>x</script> <a href='javascript:alert(1)'>klik</a>");
  assert.ok(!/<script|javascript:/i.test(r.html));
});

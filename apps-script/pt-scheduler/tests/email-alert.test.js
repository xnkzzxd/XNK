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
  assert.match(m.subject, /: 🗑️ JADWAL DIHAPUS$/);   // nama depan = nama usaha (XNK / coach hub)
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

// ── email per coach ──
const coaches = env => {
  env.ss.seed('Coaches', [
    ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif', 'Headline', 'Sertifikasi', 'Prestasi', 'Lokasi', 'Instagram', 'Foto File ID', 'Bagi Hasil Tipe', 'Bagi Hasil Nilai'],
    ['C-1', 'Rizky', '6281112223334', '', '', '', '', true, '', '', '', '', '', '', 'persen', 50],
    ['C-2', 'Dewi', '6281112229999', '', '', '', '', true, '', '', '', '', '', '', 'persen', 40],
  ]);
  const md = env.sheet('MemberData');
  md.rows.find(r => r[0] === 'PT-A')[10] = 'C-1';
  md.rows.find(r => r[0] === 'PT-B')[10] = 'C-2';
};

test('setCoachEmail: pemilik saja, validasi, hapus; terbaca di getCoachesAdmin pemilik', () => {
  const env = mk(null); coaches(env);
  const owner = env.adminToken();
  assert.equal(env.call('setCoachEmail', owner, 'C-1', 'rizky@gym.test').email, 'rizky@gym.test');
  assert.throws(() => env.call('setCoachEmail', owner, 'C-1', 'bukan-email'), /tidak valid/);
  assert.throws(() => env.call('setCoachEmail', owner, 'C-9', 'a@b.co'), /tidak ditemukan/);
  const list = env.call('getCoachesAdmin', owner).coaches;
  assert.equal(list.find(c => c.id === 'C-1').notifEmail, 'rizky@gym.test');
  assert.equal(env.call('setCoachEmail', owner, 'C-1', '').email, '');
  assert.equal(env.call('getCoachesAdmin', owner).coaches.find(c => c.id === 'C-1').notifEmail, '');
});

test('email coach: hanya untuk klien coach itu; pemilik tetap menerima; tanpa dobel; mati bila alamat kosong', () => {
  const env = mk('on'); coaches(env);
  env.props.NOTIF_EMAIL = 'owner@gym.test';
  env.call('setCoachEmail', env.adminToken(), 'C-1', 'rizky@gym.test');
  env.callRaw('kirimNotifTelegram_', MSG, { memberId: 'PT-A' });
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'owner@gym.test, rizky@gym.test');
  env.callRaw('kirimNotifTelegram_', MSG, { memberId: 'PT-B' });   // coach lain tanpa email
  assert.equal(env.mails[1].to, 'owner@gym.test');
  env.callRaw('kirimNotifTelegram_', MSG);                         // tanpa klien
  assert.equal(env.mails[2].to, 'owner@gym.test');
});

test('email coach: tetap terkirim ke coach walau saklar pemilik mati; email:false hanya melewati pemilik', () => {
  const env = mk(null); coaches(env);
  env.call('setCoachEmail', env.adminToken(), 'C-1', 'rizky@gym.test');
  env.callRaw('kirimNotifTelegram_', MSG, { memberId: 'PT-A' });
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'rizky@gym.test');
  const env2 = mk('on'); coaches(env2);
  env2.call('setCoachEmail', env2.adminToken(), 'C-1', 'rizky@gym.test');
  env2.callRaw('kirimNotifTelegram_', MSG, { email: false, memberId: 'PT-A' });
  assert.equal(env2.mails.length, 1);
  assert.equal(env2.mails[0].to, 'rizky@gym.test');
});

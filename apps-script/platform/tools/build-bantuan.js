'use strict';
// T-3181 (D72): the coach help page, xnkcoach.id/bantuan/. One template (site/bantuan.html) and one place for every text:
// TEXT.<lang>. Another language = one more block here with the same question ids (tests/bantuan.test.js) and one more
// bantuanPage() call; never a second page. Every menu name in an answer is checked against the app's own source by the
// test, so a renamed button fails there. Answers stay at 1–3 short lines (Zan: no long texts).
// In a text: **bold** = a name on the screen, [label](address) = a link, {pin} = the XNK contact link for a lost PIN.
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', 'site');
const ORIGIN = 'https://xnkcoach.id';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXT = {
  id: {
    title: 'Bantuan untuk coach', desc: 'Jawaban singkat untuk coach yang memakai XNK Coach: klien, jadwal, program, notifikasi, paket, dan data.',
    h1: 'Bantuan', sub: 'Jawaban singkat untuk coach.', toc: 'Isi', home: '/', login: 'https://coach.xnkcoach.id/', loginLabel: 'Masuk',
    pinLink: 'Hubungi XNK Coach', pinText: 'Halo XNK Coach, saya lupa PIN panel. Nama coach saya: ',
    chatT: 'Belum terjawab?', chat: 'Selama masa coba dan di paket berbayar, chat kami dari panel: **Pengaturan → Akun → Chat XNK**.',
    foot: [['/bantuan/', 'Bantuan'], ['/syarat/', 'Syarat Layanan'], ['/privasi/', 'Kebijakan Privasi'], ['/daftar/', 'Daftar'], ['/', 'Beranda']],
    // [section id, title, [[question id, question, answer (a list = numbered steps)]]]
    sections: [
      ['mulai', 'Mulai', [
        ['langkah-pertama', 'Akun sudah jadi. Mulai dari mana?', [
          'Tambah klien pertama: **Klien → Klien baru**.',
          'Atur jam kerja: **Coach → Profil → Jam kerja & cuti → Ubah**.',
          'Bagikan halaman Anda: **Coach → Profil → Bagikan halaman saya**.']],
        ['masuk', 'Di mana saya masuk?', 'Coach: [coach.xnkcoach.id](https://coach.xnkcoach.id/), pilih nama usaha, lalu PIN. Klien: [app.xnkcoach.id](https://app.xnkcoach.id/).'],
        ['lupa-pin', 'Saya lupa PIN.', '{pin} dengan nomor WhatsApp yang dipakai saat daftar. PIN baru dikirim ke email akun Anda.'],
        ['terkunci', 'Login terkunci.', 'Terlalu banyak PIN salah. Tunggu 10 menit, lalu coba lagi.'],
        ['pasang', 'Bagaimana memasang aplikasinya?', 'Buka [halaman unduhan](/aplikasi/?untuk=coach) dari HP atau laptop Anda. Untuk Android, iPhone, Windows, dan Mac.'],
      ]],
      ['klien', 'Klien', [
        ['klien-masuk', 'Bagaimana klien masuk?', 'Dengan nomor WhatsApp yang Anda daftarkan, tanpa kata sandi. Sesudah klien disimpan, kirim link-nya lewat tombol WhatsApp yang muncul.'],
        ['klien-daftar', 'Bisakah klien mendaftar sendiri?', 'Bisa, dari halaman Anda. Isi dulu paketnya di **Pengaturan → Paket & Harga** supaya klien bisa memilih.'],
        ['perpanjang', 'Paket klien habis. Bagaimana memperpanjang?', 'Buka klien itu, lalu ketuk **Perpanjang**. Klien juga bisa memintanya dari aplikasinya.'],
        ['tahan', 'Klien sakit atau cuti.', 'Buka klien itu, ketuk **⋯ → Tahan klien**. Datanya tetap ada, dan klien yang cuti tidak dihitung di batas paket Anda.'],
        ['klien-bayar', 'Bisakah klien mengirim bukti bayar?', 'Bisa. Nyalakan **Pengaturan → Keuangan → Fitur keuangan**, lalu isi rekening atau QRIS Anda. Bukti dari klien Anda terima di **Keuangan**.'],
      ]],
      ['jadwal', 'Jadwal', [
        ['lama-sesi', 'Mengubah lama sesi dan jeda', '**Coach → Profil → Jam kerja & cuti → Ubah**. Lama sesi 30–120 menit, jeda sampai 30 menit.'],
        ['libur', 'Saya mau libur.', '**Coach → Profil → Jam kerja & cuti**, lalu ketuk **Tambah** di bagian Cuti. Jam itu tidak bisa dibooking klien.'],
        ['tidak-bisa-booking', 'Klien tidak bisa booking.', 'Cek sisa sesinya, jam kerja Anda, dan apakah klien sedang ditahan. Klien bisa booking sampai 60 hari ke depan.'],
        ['pindah-jadwal', 'Sampai kapan klien bisa pindah jadwal?', 'Sampai 2 jam sebelum sesi. Ubah di **Pengaturan → Keamanan → Batas ganti jadwal (jam)**.'],
      ]],
      ['latihan', 'Latihan', [
        ['program', 'Menyusun program klien', 'Buka klien itu, tab **Latihan → Atur program**.'],
        ['catat-latihan', 'Mencatat latihan', 'Buka klien itu, lalu **Mulai latihan**. Klien juga bisa mencatat sendiri, dan hasilnya tampil di kedua aplikasi.'],
        ['hevy', 'Memindahkan catatan dari Hevy', 'Ekspor file CSV dari Hevy, lalu buka klien itu: **⋯ → Impor dari Hevy**.'],
        ['tanpa-sinyal', 'Tidak ada sinyal di gym.', 'Tetap catat. Data tersimpan di HP dan terkirim saat sinyal kembali. Jangan keluar akun sebelum terkirim.'],
      ]],
      ['pesan', 'Pesan & notifikasi', [
        ['pesan-otomatis', 'Apakah aplikasi mengirim WhatsApp ke klien?', 'Tidak otomatis. Aplikasi menyiapkan pesannya, Anda yang mengirim dari lonceng di atas. Nyalakan di **Pengaturan → Pengingat Klien** (mulai paket Starter).'],
        ['notifikasi', 'Menyalakan notifikasi', '**Pengaturan → Notifikasi**, lalu nyalakan **Notifikasi di perangkat ini**. Ulangi di setiap HP atau laptop.'],
        ['notifikasi-iphone', 'Notifikasi di iPhone tidak muncul.', 'Buka panel di Safari, ketuk Bagikan → **Tambah ke Layar Utama**. Buka dari ikon itu, lalu nyalakan notifikasinya.'],
      ]],
      ['paket', 'Paket XNK', [
        ['masa-coba', 'Apa yang terjadi sesudah masa coba 14 hari?', 'Akun pindah ke Free: 3 klien aktif dan fitur inti. Data tidak dihapus. Lihat [semua paket](/#harga).'],
        ['bayar', 'Bagaimana membayar paket?', '**Pengaturan → Akun → Bayar / naik paket**. Transfer atau QRIS, lalu unggah bukti. Biasanya dicek dalam 1×24 jam.'],
        ['klien-lebih', 'Klien saya lebih banyak dari batas paket.', 'Anda punya 3 hari untuk memilih klien yang tetap aktif. Yang lain ditahan, datanya aman, dan aktif lagi saat paket dinaikkan.'],
      ]],
      ['data', 'Data', [
        ['unduh', 'Mengunduh semua data', '**Pengaturan → Akun → Unduh data saya**. Hasilnya satu file Excel. Foto progres tidak ikut.'],
        ['siapa-lihat', 'Siapa yang bisa melihat data klien saya?', 'Coach lain di luar usaha Anda tidak bisa. Selengkapnya di [Kebijakan Privasi](/privasi/).'],
      ]],
    ],
  },
};

/** Text with **bold**, [label](address) and {pin} → HTML; everything else is escaped. */
function rich(s, pin) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^)\s]*)\)/g, '<a href="$2">$1</a>')
    .replace(/\{pin\}/g, () => pin);
}

function fill(html, map) {
  for (const [k, v] of Object.entries(map)) html = html.split(k).join(v);
  const left = html.match(/__[A-Z][A-Z_0-9]*__/);
  if (left) throw new Error('build-bantuan: ' + left[0] + ' tidak terisi.');
  return html;
}

/**
 * One page. o: lang (a key of TEXT), url (this page), contact (https / wa.me / mailto link for a lost PIN; without one the
 * answer points at Syarat Layanan → Kontak).
 */
function bantuanPage(o) {
  const lang = o.lang || 'id', t = TEXT[lang];
  if (!t) throw new Error('build-bantuan: bahasa "' + lang + '" belum ada.');
  const contact = String(o.contact || '');
  let href = '/syarat/#s14';
  if (/^https:\/\/wa\.me\/\d+$/.test(contact)) href = contact + '?text=' + encodeURIComponent(t.pinText);
  else if (/^(https:\/\/|mailto:)[^\s"<>]+$/.test(contact)) href = contact;
  const pin = `<a href="${esc(href)}" rel="noopener">${esc(t.pinLink)}</a>`;
  const ans = a => Array.isArray(a) ? '<ol>' + a.map(x => '<li>' + rich(x, pin) + '</li>').join('') + '</ol>' : '<p>' + rich(a, pin) + '</p>';
  const css = n => fs.readFileSync(path.join(SITE, n), 'utf8').trim();
  return fill(fs.readFileSync(path.join(SITE, 'bantuan.html'), 'utf8'), {
    __BASE_CSS__: css('base.css'), __DOC_CSS__: css('doc.css'),
    __LANG__: lang, __TITLE__: esc(t.title + ' · XNK Coach'), __DESC__: esc(t.desc), __CANONICAL__: esc(o.url),
    __HOME__: esc(t.home), __LOGIN__: esc(t.login), __LOGIN_LABEL__: esc(t.loginLabel),
    __TOC__: esc(t.toc), __H1__: esc(t.h1), __SUB__: esc(t.sub),
    __TOC_ITEMS__: t.sections.map(s => `<li><a href="#${s[0]}">${esc(s[1])}</a></li>`).join('') + `<li><a href="#chat">${esc(t.chatT)}</a></li>`,
    __SECTIONS__: t.sections.map(s => `    <h2 id="${s[0]}">${esc(s[1])}</h2>\n    <div class="faq">\n` +
      s[2].map(q => `      <details id="${q[0]}"><summary>${esc(q[1])}</summary>${ans(q[2])}</details>`).join('\n') + '\n    </div>').join('\n'),
    __CHAT_T__: esc(t.chatT), __CHAT__: rich(t.chat, pin),
    __FOOT__: t.foot.map(f => `<a href="${esc(f[0])}">${esc(f[1])}</a>`).join(''),
  });
}

/** Files for xnkcoach.id. o: origin, contact (hub.json contactUrl). */
function bantuanFiles(o) {
  const origin = (o && o.origin) || ORIGIN;
  return { 'bantuan/index.html': bantuanPage({ lang: 'id', url: origin + '/bantuan/', contact: o && o.contact }) };
}

module.exports = { bantuanPage, bantuanFiles, TEXT, rich };

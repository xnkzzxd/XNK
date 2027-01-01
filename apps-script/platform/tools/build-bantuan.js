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
        ['passkey', 'Bisa masuk dengan sidik jari atau wajah?', 'Bisa, dengan passkey: **Pengaturan → Keamanan → Passkey → Atur**. PIN tetap berlaku. Ganti PIN menghapus semua passkey. Aplikasi Mac hanya memakai PIN.'],
        ['lupa-pin', 'Saya lupa PIN.', '{pin} dengan nomor WhatsApp yang dipakai saat daftar. PIN baru dikirim ke email akun Anda.'],
        ['terkunci', 'Login terkunci.', 'Terlalu banyak PIN salah. Tunggu 10 menit, lalu coba lagi.'],
        ['pasang', 'Bagaimana memasang aplikasinya?', 'Buka [halaman unduhan](/aplikasi/?untuk=coach) dari HP atau laptop Anda. Untuk Android, iPhone, Windows, dan Mac.'],
      ]],
      ['klien', 'Klien', [
        ['klien-masuk', 'Bagaimana klien masuk?', 'Dengan nomor WhatsApp yang Anda daftarkan, tanpa kata sandi. Sesudah klien disimpan, kirim aplikasinya lewat tombol WhatsApp yang muncul. Kapan saja lagi: **Klien → Kirim aplikasi**.'],
        ['klien-daftar', 'Bisakah klien mendaftar sendiri?', 'Bisa, dari halaman Anda. Isi dulu paketnya di **Pengaturan → Paket & Harga** supaya klien bisa memilih.'],
        ['perpanjang', 'Paket klien habis. Bagaimana memperpanjang?', 'Buka klien itu, lalu ketuk **Perpanjang**. Klien juga bisa memintanya dari aplikasinya.'],
        ['tahan', 'Klien sakit atau cuti.', 'Ketuk tombol +, lalu **Klien cuti**, atau buka klien itu lalu **⋯ → Tahan klien**. Datanya tetap ada, dan klien yang cuti tidak dihitung di batas paket Anda.'],
        ['klien-bayar', 'Bisakah klien mengirim bukti bayar?', 'Bisa. Nyalakan **Pengaturan → Keuangan → Fitur keuangan**, lalu isi rekening atau QRIS Anda. Bukti dari klien Anda terima di **Keuangan**.'],
      ]],
      ['jadwal', 'Jadwal', [
        ['lama-sesi', 'Mengubah lama sesi dan jeda', '**Coach → Profil → Jam kerja & cuti → Ubah**. Lama sesi 30–120 menit, jeda sampai 30 menit.'],
        ['libur', 'Saya mau libur.', 'Ketuk tombol +, lalu **Libur**. Pilih tanggalnya. Untuk melihat atau menghapusnya: **Coach → Profil → Jam kerja & cuti**. Jam itu tidak bisa dibooking klien.'],
        ['tidak-bisa-booking', 'Klien tidak bisa booking.', 'Cek sisa sesinya, jam kerja Anda, dan apakah klien sedang ditahan. Klien bisa booking sampai 60 hari ke depan.'],
        ['pindah-jadwal', 'Sampai kapan klien bisa pindah jadwal?', 'Sampai 2 jam sebelum sesi. Ubah di **Pengaturan → Keamanan → Batas ganti jadwal (jam)**.'],
      ]],
      ['latihan', 'Latihan', [
        ['program', 'Menyusun program klien', 'Buka klien itu, tab **Latihan → Atur program**.'],
        ['kirim-program', 'Mengirim program ke klien', 'Di **Atur program**, pilih **Kirim program**: PDF atau gambar, semua hari atau satu hari. Tersedia mulai paket Pro 30.'],
        ['laporan-awal', 'Memberi klien laporan data pertamanya', 'Buka klien itu: **⋯ → Laporan awal**. Kirim PDF-nya, atau nyalakan **Tampilkan di aplikasi klien**. Kesehatan, tes, dan kalori ikut mulai paket Pro 30.'],
        ['timbangan', 'Mencatat lemak, otot, dan air dari timbangan', 'Buka klien itu, **Catat ukuran → Angka dari timbangan**. Tanpa timbangan, aplikasi menampilkan perkiraan bertanda ±. Mulai paket Pro 30.'],
        ['catat-latihan', 'Mencatat latihan', 'Buka klien itu, lalu **Mulai latihan**. Klien juga bisa mencatat sendiri, dan hasilnya tampil di kedua aplikasi.'],
        ['hevy', 'Memindahkan catatan dari Hevy', 'Ekspor file CSV dari Hevy, lalu buka klien itu: **⋯ → Impor dari Hevy**.'],
        ['tanpa-sinyal', 'Tidak ada sinyal di gym.', 'Tetap catat. Data tersimpan di HP dan terkirim saat sinyal kembali. Jangan keluar akun sebelum terkirim.'],
      ]],
      ['pesan', 'Pesan & notifikasi', [
        ['pesan-otomatis', 'Apakah aplikasi mengirim WhatsApp ke klien?', 'Tidak otomatis. Aplikasi menyiapkan pesannya, Anda yang mengirim dari lonceng di atas. Nyalakan di **Pengaturan → Pengingat Klien** (mulai paket Starter).'],
        ['notifikasi-klien', 'Pengingat apa yang diterima klien?', 'Malam sebelum sesi dan 2 jam sebelumnya, juga saat sesi dibuat, dipindah, dibatalkan, atau selesai. Klien menyalakannya sendiri di aplikasinya. Jawaban **Saya datang** tampil sebagai centang di **Jadwal**.'],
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
  en: {
    title: 'Help for coaches', desc: 'Short answers for coaches who use XNK Coach: clients, schedule, programs, notifications, plans and data.',
    h1: 'Help', sub: 'Short answers for coaches.', toc: 'Contents', home: '/en/', login: 'https://coach.xnkcoach.id/', loginLabel: 'Log in',
    pinLink: 'Contact XNK Coach', pinText: 'Hi XNK Coach, I forgot my panel PIN. My coach name: ', pinFallback: '/en/terms/#t14',
    chatT: 'Still stuck?', chat: 'During the trial and on paid plans, chat with us from the panel: **Settings → Account → Chat with XNK**.',
    foot: [['/en/help/', 'Help'], ['/en/terms/', 'Terms of Service'], ['/en/privacy/', 'Privacy Policy'], ['/en/signup/', 'Sign up'], ['/en/', 'Home']],
    sections: [
      ['mulai', 'Getting started', [
        ['langkah-pertama', 'My account is ready. Where do I start?', [
          'Add your first client: **Clients → New client**.',
          'Set your hours: **Coach → Profile → Working hours & breaks → Edit**.',
          'Share your page: **Coach → Profile → Share my page**.']],
        ['masuk', 'Where do I log in?', 'Coaches: [coach.xnkcoach.id](https://coach.xnkcoach.id/), pick your business name, then your PIN. Clients: [app.xnkcoach.id](https://app.xnkcoach.id/).'],
        ['passkey', 'Can I log in with a fingerprint or my face?', 'Yes, with a passkey: **Settings → Security → Passkey → Set**. Your PIN still works. Changing the PIN removes every passkey. The Mac app uses the PIN only.'],
        ['lupa-pin', 'I forgot my PIN.', '{pin} from the WhatsApp number you signed up with. A new PIN is sent to your account email.'],
        ['terkunci', 'My login is locked.', 'Too many wrong PINs. Wait 10 minutes, then try again.'],
        ['pasang', 'How do I install the app?', 'Open the [download page](/en/aplikasi/?untuk=coach) on your phone or laptop. For Android, iPhone, Windows and Mac.'],
      ]],
      ['klien', 'Clients', [
        ['klien-masuk', 'How do clients log in?', 'With the phone number you saved for them, no password. After you save a client, send them the app with the WhatsApp button that appears. Any time later: **Clients → Send the app**.'],
        ['klien-daftar', 'Can clients sign up themselves?', 'Yes, from your page. Add your packages first in **Settings → Packages & Prices** so clients can pick one.'],
        ['perpanjang', "A client's package is used up. How do I renew it?", 'Open that client and tap **Renew**. Clients can also ask for it from their app.'],
        ['tahan', 'A client is ill or away.', "Tap +, then **Client break**, or open that client and tap **⋯ → Hold client**. Their data stays, and a client on hold doesn't count toward your plan limit."],
        ['klien-bayar', 'Can clients send proof of payment?', 'Yes. Turn on **Settings → Finance → Finance features**, then fill in your payment details. Proofs from clients arrive in **Finance**.'],
      ]],
      ['jadwal', 'Schedule', [
        ['lama-sesi', 'Changing session length and break', '**Coach → Profile → Working hours & breaks → Edit**. Sessions 30–120 minutes, breaks up to 30 minutes.'],
        ['libur', 'I want time off.', "Tap +, then **Day off**, and pick the dates. To see or delete it: **Coach → Profile → Working hours & breaks**. Clients can't book those hours."],
        ['tidak-bisa-booking', "A client can't book.", 'Check their sessions left, your working hours, and whether the client is on hold. Clients can book up to 60 days ahead.'],
        ['pindah-jadwal', 'How late can a client reschedule?', 'Up to 2 hours before the session. Change it in **Settings → Security → Reschedule limit (hours)**.'],
      ]],
      ['latihan', 'Training', [
        ['program', "Building a client's program", 'Open that client, tab **Training → Set up program**.'],
        ['kirim-program', 'Sending a program to a client', 'In **Set up program**, choose **Send program**: PDF or pictures, all days or one day. Available from the Pro 30 plan.'],
        ['laporan-awal', 'Giving a client a report of their first data', 'Open that client: **⋯ → Baseline report**. Send the PDF, or turn on **Show in the client\'s app**. Health, tests, and calories are included from the Pro 30 plan.'],
        ['timbangan', 'Logging fat, muscle, and water from a body scale', 'Open that client, **Log measurements → Body scale numbers**. Without a scale, the app shows estimates marked ±. From the Pro 30 plan.'],
        ['catat-latihan', 'Logging a workout', 'Open that client, then **Start workout**. Clients can log too, and the result shows in both apps.'],
        ['hevy', 'Moving logs from Hevy', 'Export the CSV file from Hevy, then open that client: **⋯ → Import from Hevy**.'],
        ['tanpa-sinyal', 'No signal at the gym.', "Keep logging. Data is kept on the phone and sent when the signal is back. Don't log out before it is sent."],
      ]],
      ['pesan', 'Messages & notifications', [
        ['pesan-otomatis', 'Does the app send WhatsApp messages to clients?', 'Not by itself. The app prepares the message and you send it from the bell at the top. Turn it on in **Settings → Client Reminders** (from the Starter plan).'],
        ['notifikasi-klien', 'Which reminders does a client get?', 'The evening before a session and 2 hours before it, and when a session is booked, moved, cancelled or finished. Clients turn this on in their own app. Their **I\'ll be there** shows as a tick in **Schedule**.'],
        ['notifikasi', 'Turning on notifications', '**Settings → Notifications**, then turn on **Notifications on this device**. Repeat on each phone or laptop.'],
        ['notifikasi-iphone', "Notifications don't show on iPhone.", 'Open the panel in Safari, tap Share → **Add to Home Screen**. Open it from that icon, then turn on notifications.'],
      ]],
      ['paket', 'XNK plans', [
        ['masa-coba', 'What happens after the 14-day trial?', 'Your account moves to Free: 3 active clients and the core features. No data is deleted. See [all plans](/en/#harga).'],
        ['bayar', 'How do I pay for a plan?', '**Settings → Account → Pay / upgrade**. Pay by PayPal or Wise, then upload the proof. It is usually checked within 24 hours.'],
        ['klien-lebih', 'I have more clients than my plan allows.', 'You have 3 days to pick the clients who stay active. The others are put on hold, their data is safe, and they come back when you upgrade.'],
      ]],
      ['data', 'Data', [
        ['unduh', 'Downloading all data', '**Settings → Account → Download my data**. You get one Excel file. Progress photos are not included.'],
        ['siapa-lihat', "Who can see my clients' data?", 'No coach outside your business can. More in the [Privacy Policy](/en/privacy/).'],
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
  let href = t.pinFallback || '/syarat/#s14';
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

/** Phase AM: the English page /en/help/ (only with the English site). A lost PIN goes to the support email when the build has one. */
function helpEnFiles(o) {
  const origin = (o && o.origin) || ORIGIN, mail = String((o && o.support) || '').trim();
  const contact = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(mail) ? 'mailto:' + mail : o && o.contact;
  return { 'en/help/index.html': bantuanPage({ lang: 'en', url: origin + '/en/help/', contact }) };
}

module.exports = { bantuanPage, bantuanFiles, helpEnFiles, TEXT, rich };

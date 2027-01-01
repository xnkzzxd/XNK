'use strict';
// Zan 2027-01-01: one page per main feature on xnkcoach.id, so a search for one thing ("aplikasi booking personal trainer")
// finds a page about that thing. Indonesian /fitur/<key>/, English /en/features/<key>/ (only with the English site).
// Every text lives in TEXT (one block per language, same order); pictures are the landing's app pictures
// (xnk-library/tools/hub-shots.js, English ones in img/en/). Which plan has what is read from hub-harga.js COMPARE,
// never typed here. Only facts about the app (docs/Features.md): no health claims, no promises. Short: icons carry it.
// Static pages without scripts. Dietitian features are left out (owner's account only).
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', 'site');
const ORIGIN = 'https://xnkcoach.id';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Lucide outlines (ISC), the icon set of the app.
const ICON = {
  cal: '<path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/>',
  swap: '<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3z"/><path d="m9 12 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0"/>',
  down: '<path d="M12 15V3M7 10l5 5 5-5M5 21h14"/>',
  gym: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h6M8 13h8M8 17h5"/>',
  nosig: '<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5a15 15 0 0 1 11.3 3.8M16.9 11.3a10 10 0 0 1 2.2 1.7M5 13a10 10 0 0 1 5.2-2.8M2 2l20 20"/>',
  up: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  food: '<path d="M3 2v7a3 3 0 0 0 6 0V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2zm0 0v7"/>',
  basket: '<path d="m5 11 4-7M19 11l-4-7M2 11h20M3.5 11l1.6 7.4A2 2 0 0 0 7 20h10a2 2 0 0 0 2-1.6L20.5 11"/>',
  pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  bill: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM8 8h8M8 12h8M8 16h5"/>',
  qr: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><path d="M15 15h2v2M21 15v.01M15 21h.01M21 18v3h-3"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v4a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5"/>',
  chart: '<path d="M3 3v18h18M8 17v-5M13 17V8M18 17v-8"/>',
  page: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3-3a2 2 0 0 0-3 0L6 21"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22v-9h6v9"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
};
const svg = k => { if (!ICON[k]) throw new Error('build-fitur: ikon ' + k); return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`; };

// plan: rows of hub-harga.js COMPARE (the Indonesian label), here with the page's own label.
const TEXT = {
  id: {
    home: '/', homeName: 'Beranda', base: '/fitur/', login: ['https://coach.xnkcoach.id/', 'Masuk'], signup: ['/daftar/', 'Daftar'], demo: ['/demo/', 'Coba demo'],
    try: 'Pro 14 hari gratis, tanpa kartu.', how: 'Cara kerjanya', plan: 'Ada di paket', faq: 'Tanya jawab', more: 'Fitur lain', all: 'Semua paket', from: 'Mulai ', prices: ['/#harga', 'Lihat harga'],
    foot: [['/', 'Beranda'], ['/personal-trainer/', 'Cari personal trainer'], ['/aplikasi/gratis/', 'Aplikasi gratis'], ['/aplikasi/manajemen-gym/', 'Untuk studio'], ['/artikel/', 'Artikel'], ['/tentang/yandura-jizdan/', 'Pembuat'], ['/bantuan/', 'Bantuan'], ['/syarat/', 'Syarat Layanan'], ['/privasi/', 'Kebijakan Privasi']],
    pages: [
      { key: 'booking', icon: 'cal', nav: 'Booking & jadwal', title: 'Aplikasi booking dan jadwal gym untuk PT', h1: 'Aplikasi booking dan jadwal gym untuk personal trainer',
        desc: 'Aplikasi booking dan jadwal gym untuk personal trainer. Klien memilih jam kosong dari HP, tanpa bentrok, sisa sesi terhitung. Gratis untuk 3 klien.',
        lead: 'Klien memilih jam kosong dan booking sendiri. Jadwal Anda tidak bentrok.', shots: [['klien-booking', 'Klien memilih hari untuk booking sesi'], ['coach-jadwal', 'Kalender sesi di panel coach']],
        tiles: [['cal', 'Jam kosong', 'Klien hanya melihat jam yang masih bebas.'], ['swap', 'Pindah sendiri', 'Sampai 2 jam sebelum sesi, atau batas Anda.'], ['shield', 'Tanpa bentrok', 'Jam yang sudah terisi langsung tertutup.'],
          ['clock', 'Lama sesi', '30–120 menit, dengan jeda antarsesi.'], ['bell', 'Pengingat', 'Malam sebelumnya dan 2 jam sebelum sesi.'], ['down', 'Kalender HP', 'Klien menyimpan sesinya sekali ketuk.']],
        steps: ['Atur jam kerja dan hari libur Anda.', 'Bagikan halaman Anda ke klien.', 'Booking masuk, notifikasinya sampai di HP Anda.'],
        plan: [['Booking & reschedule mandiri oleh klien', 'Booking oleh klien'], ['Jadwal, kalender, sisa sesi otomatis', 'Kalender dan sisa sesi'], ['Pengingat WhatsApp siap kirim', 'Pesan WhatsApp siap kirim'], ['Kelas grup & bagi hasil coach', 'Kelas grup']],
        faq: [['Apakah ada aplikasi jadwal gym gratis?', 'Ada. Paket Free XNK Coach memuat jadwal dan booking untuk 3 klien aktif.'],
          ['Apakah klien harus mengunduh aplikasi?', 'Tidak. Klien membuka alamat Anda di browser HP dan masuk dengan nomor WhatsApp, tanpa kata sandi.'],
          ['Bisakah klien membatalkan sesi sendiri?', 'Tidak. Klien bisa memindah jadwal; membatalkan hanya bisa oleh coach.'],
          ['Bisa booking rutin tiap minggu?', 'Bisa. Klien atau coach memilih hari dan jam, lalu beberapa minggu dibooking sekaligus.']] },
      { key: 'program-latihan', icon: 'gym', nav: 'Program latihan', title: 'Aplikasi program latihan gym untuk PT', h1: 'Aplikasi program latihan gym untuk personal trainer',
        desc: 'Aplikasi program latihan dan pencatat latihan gym: 30 template, lebih dari 1.400 gerakan, video. Klien mencatat tiap set dari HP.',
        lead: 'Susun seminggu penuh di satu layar. Klien mencatat tiap set dari HP.', shots: [['coach-program', 'Susun program latihan klien di satu layar'], ['klien-latihan', 'Program latihan di aplikasi klien']],
        tiles: [['grid', '30 template', 'Siap pakai, lalu ubah sesuai klien.'], ['gym', '1.400+ gerakan', 'Lebih dari 400 dengan video.'], ['copy', 'Salin program', 'Dari hari lain atau klien lain.'],
          ['up', 'Rekor tercatat', 'Angka sesi lalu tampil di tiap set.'], ['file', 'PDF & gambar', 'Kirim program ke klien di luar aplikasi.'], ['nosig', 'Tanpa sinyal', 'Tetap dicatat, terkirim saat online.']],
        steps: ['Pilih template atau mulai kosong.', 'Atur gerakan, set, dan repetisi.', 'Klien latihan, hasilnya tampil di panel Anda.'],
        plan: [['Program latihan per klien', 'Program per klien'], ['30 template program siap pakai', '30 template'], ['Program latihan otomatis', 'Program otomatis'], ['Program jadi PDF atau gambar', 'PDF atau gambar']],
        faq: [['Apakah bisa menjadi aplikasi pencatat latihan gym?', 'Bisa. Klien mencatat kilogram dan repetisi tiap set, dengan timer istirahat dan rekor. Coach melihat hasilnya.'],
          ['Bisakah memindahkan catatan dari Hevy?', 'Bisa. Ekspor file CSV dari Hevy, lalu impor di halaman klien.'],
          ['Apa itu program otomatis?', 'Program yang disusun dari level, tujuan, jumlah hari, dan alat klien. Coach bisa mengubahnya kapan saja.'],
          ['Apakah coach bisa mencatat untuk klien?', 'Bisa. Hasilnya tampil di aplikasi coach dan klien.']] },
      { key: 'gizi', icon: 'food', nav: 'Gizi', title: 'Aplikasi gizi klien untuk personal trainer', h1: 'Aplikasi gizi untuk klien personal trainer',
        desc: 'Target kalori dan makro per klien, menu harian masakan Jawa dan Sunda, daftar belanja, dan buku harian makan yang bisa dilihat coach.',
        lead: 'Target kalori, menu masakan rumahan, dan catatan makan di satu tempat.', shots: [['klien-makan', 'Target dan menu hari ini di aplikasi klien'], ['coach-gizi', 'Gizi klien di panel coach']],
        tiles: [['target', 'Target harian', 'Kalori, protein, karbo, dan lemak.'], ['food', 'Menu rumahan', 'Masakan Jawa dan Sunda sehari-hari.'], ['swap', 'Ganti menu', 'Satu bahan atau satu kali makan.'],
          ['basket', 'Daftar belanja', 'Dibuat dari menu klien.'], ['pen', 'Catat makan', 'Dari daftar makanan Indonesia.'], ['chat', 'Catatan coach', 'Satu pesan untuk tiap hari.']],
        steps: ['Isi tinggi, berat, dan tujuan klien.', 'Target dan menu langsung jadi.', 'Klien mencatat makan, Anda memberi catatan.'],
        plan: [['Gizi: target kalori, menu, catat makan', 'Target, menu, catat makan'], ['Berat & ukuran tubuh, grafik', 'Berat dan ukuran tubuh'], ['Laporan PDF progres klien', 'Laporan PDF']],
        faq: [['Dari mana data makanannya?', 'Dari Tabel Komposisi Pangan Indonesia (TKPI), ditambah beberapa perkiraan yang ditandai.'],
          ['Bisakah klien punya pantangan makanan?', 'Bisa. Menu mengikuti pantangan dan anggaran yang diisi.'],
          ['Apakah ini pengganti ahli gizi?', 'Tidak. Untuk kondisi medis, klien tetap perlu ke dokter atau ahli gizi.']] },
      { key: 'keuangan', icon: 'wallet', nav: 'Keuangan', title: 'Aplikasi keuangan personal trainer', h1: 'Aplikasi keuangan untuk personal trainer',
        desc: 'Tagihan klien, bukti bayar, invoice, pengeluaran, dan laba personal trainer di satu layar. Rekening dan QRIS Anda tampil di aplikasi klien.',
        lead: 'Lihat siapa yang belum bayar, lalu terima buktinya sekali ketuk.', shots: [['coach-keuangan', 'Ringkasan keuangan di panel coach'], ['klien-bayar', 'Paket dan tagihan di aplikasi klien']],
        tiles: [['bill', 'Tagihan', 'Jatuh tempo dan yang telat terlihat.'], ['qr', 'Rekening & QRIS', 'Tampil di aplikasi klien.'], ['check', 'Bukti bayar', 'Klien mengirim, Anda ketuk Terima.'],
          ['file', 'Invoice', 'Invoice dan kuitansi dalam PDF.'], ['wallet', 'Pengeluaran', 'Termasuk yang rutin tiap bulan.'], ['chart', 'Laporan', 'Laba 12 bulan dan perkiraan kas.']],
        steps: ['Isi rekening atau QRIS Anda.', 'Tagihan muncul saat klien mengambil paket.', 'Terima buktinya, statusnya jadi lunas.'],
        plan: [['Keuangan dasar: tagihan, status bayar, info rekening', 'Tagihan dan status bayar'], ['Bukti bayar dari klien', 'Bukti bayar dari klien'], ['Keuangan lengkap: pengeluaran, laba, invoice, laporan, CSV', 'Invoice, laba, laporan'], ['Kelas grup & bagi hasil coach', 'Bagi hasil coach']],
        faq: [['Apakah uang klien lewat XNK?', 'Tidak. Klien membayar langsung ke rekening atau QRIS Anda.'],
          ['Apakah ada potongan per transaksi?', 'Tidak ada. Anda hanya membayar paket XNK Coach.'],
          ['Bisakah datanya diunduh?', 'Bisa, sebagai CSV mulai paket Pro 30. Semua data akun juga bisa diunduh sebagai Excel.']] },
      { key: 'cari-klien', icon: 'page', nav: 'Cari klien', title: 'Halaman dan poster untuk cari klien PT', h1: 'Cari klien baru sebagai personal trainer',
        desc: 'Setiap coach punya halaman sendiri dengan paket, harga, dan jam kosong, ditambah poster siap bagikan dan ulasan klien. Gratis untuk mulai.',
        lead: 'Halaman Anda sendiri, poster jam kosong, dan ulasan klien.', shots: [['coach-poster', 'Poster jam kosong dari jadwal coach'], ['coach-ulasan', 'Ulasan klien di panel coach']],
        tiles: [['page', 'Halaman Anda', 'xnkcoach.id/namaanda'], ['pin', 'Halaman kota', 'Muncul di daftar coach di kota Anda.'], ['image', 'Poster', 'Jam kosong per hari, minggu, atau bulan.'],
          ['star', 'Ulasan klien', 'Tampil dengan izin klien.'], ['share', 'Kartu bagikan', 'Hasil latihan klien untuk Instagram.'], ['chat', 'WhatsApp', 'Calon klien langsung chat Anda.']],
        steps: ['Isi foto, profil, dan paket.', 'Bagikan halaman atau poster.', 'Calon klien mendaftar dan memilih paket.'],
        plan: [['Halaman info publik (paket, jam kosong, daftar)', 'Halaman publik'], ['Poster jam kosong', 'Poster jam kosong'], ['Catatan sesi, rating & evaluasi paket', 'Ulasan klien'], ['Kartu bagikan untuk Instagram', 'Kartu bagikan']],
        faq: [['Apakah halaman saya bisa muncul di Google?', 'Bisa. Halaman coach boleh dibaca Google dan asisten AI, dan masuk daftar per kota. Posisinya ditentukan oleh mereka.'],
          ['Apa yang membuat halaman lebih menarik?', 'Foto, profil singkat, paket dengan harga, dan jam kosong. Semuanya diisi dari panel.'],
          ['Apakah ulasan bisa dipalsukan?', 'Ulasan hanya datang dari klien yang sudah latihan, dan komentar tampil hanya dengan izinnya.']] },
    ],
  },
  en: {
    home: '/en/', homeName: 'Home', base: '/en/features/', login: ['https://coach.xnkcoach.id/', 'Log in'], signup: ['/en/signup/', 'Sign up'], demo: ['/en/#demo', 'See the demo'],
    try: 'Pro free for 14 days, no card.', how: 'How it works', plan: 'Included in', faq: 'Questions', more: 'More features', all: 'Every plan', from: 'From ', prices: ['/en/#harga', 'See prices'],
    foot: [['/en/', 'Home'], ['/en/help/', 'Help'], ['/en/terms/', 'Terms of Service'], ['/en/privacy/', 'Privacy Policy']],
    pages: [
      { key: 'booking', icon: 'cal', nav: 'Booking & schedule', title: 'Booking app for personal trainers', h1: 'Booking app for personal trainers',
        desc: 'Clients pick a free hour and book from their phone. No double bookings, and sessions left are counted for you. Free for 3 clients.',
        lead: 'Clients pick a free hour and book it themselves. No double bookings.', shots: [['klien-booking', 'A client choosing a day to book'], ['coach-jadwal', 'The session calendar in the coach app']],
        tiles: [['cal', 'Free hours', 'Clients only see hours that are open.'], ['swap', 'Self reschedule', 'Up to 2 hours before, or your own limit.'], ['shield', 'No clashes', 'A taken hour closes right away.'],
          ['clock', 'Session length', '30–120 minutes, with breaks.'], ['bell', 'Reminders', 'The evening before and 2 hours before.'], ['down', 'Phone calendar', 'Clients save a session in one tap.']],
        steps: ['Set your working hours and days off.', 'Share your page with clients.', 'Bookings come in with a notification.'],
        plan: [['Booking & reschedule mandiri oleh klien', 'Booking by clients'], ['Jadwal, kalender, sisa sesi otomatis', 'Calendar and sessions left'], ['Pengingat WhatsApp siap kirim', 'Ready-written WhatsApp messages'], ['Kelas grup & bagi hasil coach', 'Group classes']],
        faq: [['Is there a free version?', 'Yes. The Free plan includes the schedule and booking for 3 active clients.'],
          ['Do clients need to download an app?', 'No. They open your address in the phone browser and log in with their phone number, no password.'],
          ['Can clients cancel a session?', 'No. They can move it; only the coach can cancel.'],
          ['Can sessions repeat every week?', 'Yes. Pick the days and hour, and several weeks are booked at once.']] },
      { key: 'workout-programs', icon: 'gym', nav: 'Workout programs', title: 'Workout program app for trainers', h1: 'Workout program app for personal trainers',
        desc: 'Build a client program on one screen: 30 templates, over 1,400 exercises, videos and set logging. Clients log workouts on their phone.',
        lead: 'Build the whole week on one screen. Clients log every set on their phone.', shots: [['coach-program', 'Building a client program on one screen'], ['klien-latihan', 'The program in the client app']],
        tiles: [['grid', '30 templates', 'Ready to use, easy to change.'], ['gym', '1,400+ exercises', 'More than 400 with video.'], ['copy', 'Copy programs', 'From another day or client.'],
          ['up', 'Records', 'Last session shows next to each set.'], ['file', 'PDF & pictures', 'Send a program outside the app.'], ['nosig', 'Works offline', 'Logged now, sent when back online.']],
        steps: ['Pick a template or start empty.', 'Set exercises, sets and reps.', 'Clients train, you see the results.'],
        plan: [['Program latihan per klien', 'Program per client'], ['30 template program siap pakai', '30 templates'], ['Program latihan otomatis', 'Automatic program'], ['Program jadi PDF atau gambar', 'PDF or pictures']],
        faq: [['Does it work as a workout log?', 'Yes. Clients log weight and reps for every set, with a rest timer and records. The coach sees the results.'],
          ['Can I move logs from Hevy?', 'Yes. Export the CSV file from Hevy, then import it on the client page.'],
          ['What is the automatic program?', "A program built from the client's level, goal, days and equipment. You can change it any time."],
          ['Can the coach log for a client?', 'Yes. The result shows in both apps.']] },
      { key: 'nutrition', icon: 'food', nav: 'Nutrition', title: 'Nutrition app for personal trainers', h1: 'Nutrition app for personal trainers',
        desc: 'Calorie and macro targets per client, a daily menu, a shopping list and a food diary the coach can read and comment on.',
        lead: 'Calorie targets, a daily menu and a food diary in one place.', shots: [['klien-makan', "Today's target and menu in the client app"], ['coach-gizi', 'Client nutrition in the coach app']],
        tiles: [['target', 'Daily target', 'Calories, protein, carbs and fat.'], ['food', 'Home-style menu', 'Everyday Indonesian meals.'], ['swap', 'Swap meals', 'One food or a whole meal.'],
          ['basket', 'Shopping list', "Made from the client's menu."], ['pen', 'Food diary', 'Indonesian and USDA food lists.'], ['chat', 'Coach notes', 'One message for each day.']],
        steps: ['Enter height, weight and goal.', 'Target and menu are ready.', 'Clients log food, you leave notes.'],
        plan: [['Gizi: target kalori, menu, catat makan', 'Target, menu, food diary'], ['Berat & ukuran tubuh, grafik', 'Weight and body measures'], ['Laporan PDF progres klien', 'PDF report']],
        faq: [['Where does the food data come from?', "From Indonesia's national food composition table (TKPI) and the USDA list, plus a few estimates that are marked."],
          ['Can clients avoid certain foods?', 'Yes. The menu follows the foods to avoid and the budget they enter.'],
          ['Does it replace a dietitian?', 'No. For medical conditions, clients should see a doctor or dietitian.']] },
      { key: 'finance', icon: 'wallet', nav: 'Finance', title: 'Finance app for personal trainers', h1: 'Finance app for personal trainers',
        desc: 'Client bills, proof of payment, invoices, expenses and profit on one screen. Your payment details show in the client app.',
        lead: 'See who still has to pay, then accept the proof in one tap.', shots: [['coach-keuangan', 'The money overview in the coach app'], ['klien-bayar', 'Package and bills in the client app']],
        tiles: [['bill', 'Bills', 'Due dates and late ones stand out.'], ['qr', 'Payment details', 'Shown in the client app.'], ['check', 'Proof of payment', 'Clients send it, you tap Accept.'],
          ['file', 'Invoices', 'Invoices and receipts as PDF.'], ['wallet', 'Expenses', 'Monthly ones included.'], ['chart', 'Reports', '12 months of profit, cash forecast.']],
        steps: ['Enter how clients can pay you.', 'A bill appears when a client takes a package.', 'Accept the proof and it is marked paid.'],
        plan: [['Keuangan dasar: tagihan, status bayar, info rekening', 'Bills and payment status'], ['Bukti bayar dari klien', 'Proof from clients'], ['Keuangan lengkap: pengeluaran, laba, invoice, laporan, CSV', 'Invoices, profit, reports'], ['Kelas grup & bagi hasil coach', 'Coach share']],
        faq: [['Does client money go through XNK?', 'No. Clients pay you directly.'],
          ['Is there a fee per payment?', 'No. You only pay for your XNK Coach plan.'],
          ['Can I use my own currency?', 'Yes. Set your currency once in Settings.']] },
      { key: 'get-clients', icon: 'page', nav: 'Get clients', title: 'Get clients as a personal trainer', h1: 'Get new clients as a personal trainer',
        desc: 'Every coach gets a public page with packages, prices and free hours, plus ready-to-share posters and client reviews. Free to start.',
        lead: 'Your own page, free-slot posters and client reviews.', shots: [['coach-poster', 'A free-slot poster made from the schedule'], ['coach-ulasan', 'Client reviews in the coach app']],
        tiles: [['page', 'Your page', 'xnkcoach.id/yourname'], ['pin', 'City pages', 'You are listed with coaches in your city.'], ['image', 'Posters', 'Free slots by day, week or month.'],
          ['star', 'Reviews', "Shown with the client's consent."], ['share', 'Share cards', 'Client results for Instagram.'], ['chat', 'WhatsApp', 'New clients message you directly.']],
        steps: ['Add a photo, profile and packages.', 'Share your page or a poster.', 'New clients sign up and pick a package.'],
        plan: [['Halaman info publik (paket, jam kosong, daftar)', 'Public page'], ['Poster jam kosong', 'Free-slot posters'], ['Catatan sesi, rating & evaluasi paket', 'Client reviews'], ['Kartu bagikan untuk Instagram', 'Share cards']],
        faq: [['Can my page show up on Google?', 'Yes. Google and AI assistants may read coach pages, and they are listed by city. The ranking is up to them.'],
          ['What makes a page stronger?', 'A photo, a short profile, packages with prices and free hours. You fill them in from the app.'],
          ['Can reviews be faked?', 'Reviews only come from clients who have trained, and a comment shows only with their consent.']] },
    ],
  },
};

/** First plan that has a COMPARE row: '' = every plan, else its name. */
function planOf(harga, label) {
  for (const [, rows] of harga.COMPARE) for (const r of rows) if (r[0] === label) {
    const i = r.slice(1).findIndex(Boolean);
    return i <= 0 ? '' : harga.TIERS[i].name;
  }
  throw new Error('build-fitur: baris paket "' + label + '" tidak ada di hub-harga.js COMPARE.');
}

const CSS = `.top .brand { min-height: 2.75rem; }
.f-sec .link { display: inline-flex; align-items: center; margin-top: .3rem; }
.f-hero { background: var(--band); color: var(--on-band); padding: 1.5rem 0 0; overflow: hidden; }
.f-hero .wrap { display: grid; gap: 1.5rem; }
.f-hero h1 { font-size: clamp(2rem, 8vw, 3.4rem); font-weight: 800; line-height: 1.04; margin: .5rem 0 .7rem; text-wrap: balance; }
.f-hero .lead { font-size: 1.1rem; color: var(--band-mut); margin: 0 0 1.1rem; max-width: 30rem; }
.f-hero .crumb { font-size: .88rem; color: var(--band-mut); display: flex; align-items: center; gap: .5rem; }
.f-hero .crumb a { color: inherit; min-height: 2.75rem; display: inline-flex; align-items: center; }
.f-hero .cta { display: flex; flex-wrap: wrap; gap: .6rem; }
.f-hero .cta .btn { flex: 1 1 9rem; background: #fff; color: #0b0b0b; border-color: #fff; }
.f-hero .cta .ghost { background: transparent; color: var(--on-band); border-color: var(--band-line); }
.f-hero .note { color: var(--band-mut); font-size: .9rem; margin: .7rem 0 0; }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; align-items: end; }
.shots span { display: block; overflow: hidden; border-radius: 1.1rem 1.1rem 0 0; aspect-ratio: 39 / 50; background: #1d1d1c; box-shadow: 0 0 0 1px var(--band-line); }
.shots span + span { aspect-ratio: 39 / 56; }
.shots img { display: block; width: 100%; height: auto; }
.f-sec { padding-top: 1.75rem; }
.f-sec h2 { font-size: 1.45rem; font-weight: 800; margin: 0 0 .8rem; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; list-style: none; margin: 0; padding: 0; }
.tiles li { background: var(--card); border: 1px solid var(--line); border-radius: .9rem; padding: .9rem; }
.tiles .i, .more .i { width: 1.5rem; height: 1.5rem; }
.tiles b { display: block; margin: .5rem 0 .15rem; line-height: 1.25; }
.tiles span { color: var(--mut); font-size: .92rem; line-height: 1.4; display: block; overflow-wrap: anywhere; }
.two { display: grid; gap: 1.75rem; }
.steps { list-style: none; counter-reset: s; margin: 0; padding: 0; display: grid; gap: .6rem; }
.steps li { counter-increment: s; display: flex; align-items: center; gap: .8rem; background: var(--card); border: 1px solid var(--line); border-radius: .9rem; padding: .7rem .9rem; min-height: 3.4rem; }
.steps li::before { content: counter(s); flex: none; width: 2rem; height: 2rem; display: grid; place-items: center; border-radius: .5rem; background: var(--ink); color: var(--on-ink); font-weight: 800; }
.plans { margin: 0; background: var(--card); border: 1px solid var(--line); border-radius: .9rem; padding: .2rem .9rem; }
.plans div { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: .7rem 0; border-top: 1px solid var(--line); }
.plans div:first-child { border-top: 0; }
.plans dd { margin: 0; font-weight: 700; text-align: right; white-space: nowrap; }
.faq { display: grid; gap: .5rem; }
.faq details { background: var(--card); border: 1px solid var(--line); border-radius: .9rem; padding: 0 .9rem; }
.faq summary { cursor: pointer; font-weight: 700; padding: .75rem 0; min-height: 2.75rem; list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: "+"; font-weight: 400; font-size: 1.3rem; line-height: 1; color: var(--mut); }
.faq details[open] summary::after { transform: rotate(45deg); }
.faq p { margin: 0 0 .8rem; color: var(--mut); }
.more { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }
.more a { display: flex; align-items: center; gap: .7rem; min-height: 3.4rem; padding: .7rem .9rem; border: 1px solid var(--line); border-radius: .9rem; background: var(--card); text-decoration: none; font-weight: 700; line-height: 1.25; }
.foot a { min-height: 2.75rem; display: inline-flex; align-items: center; }
.foot .wrap { align-items: center; }
@media (min-width: 768px) { .tiles { grid-template-columns: repeat(3, 1fr); } .two { grid-template-columns: 1fr 1fr; gap: 1.25rem; } .more { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 900px) { .f-hero { padding-top: 2rem; } .f-hero .wrap { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 3rem; align-items: center; } .f-hero .cta .btn { flex: 0 1 auto; min-width: 10rem; } .shots { align-self: end; max-width: 31rem; margin-left: auto; width: 100%; } .f-sec { padding-top: 2.25rem; } }`;

const css = n => fs.readFileSync(path.join(SITE, n), 'utf8').trim();
function head(lang, title, desc, url, extra) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${desc ? `<meta name="description" content="${esc(desc)}">\n` : ''}${url ? `<link rel="canonical" href="${esc(url)}">\n` : ''}${extra || ''}<meta name="theme-color" content="#0b0b0b">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
${css('base.css')}
${CSS}
</style>
</head>`;
}

/** One feature page. o: { origin, harga, en } (en = the English site is on: hreflang). */
function featurePage(lang, i, o) {
  const t = TEXT[lang], p = t.pages[i], O = o.origin;
  const addr = l => O + TEXT[l].base + TEXT[l].pages[i].key + '/';
  const alt = o.en ? ['id', 'en'].map(l => `<link rel="alternate" hreflang="${l}" href="${addr(l)}">\n`).join('') + `<link rel="alternate" hreflang="x-default" href="${addr('id')}">\n` : '';
  const other = lang === 'id' ? 'en' : 'id';
  const img = (s, n) => `<span><img src="/img/${lang === 'en' ? 'en/' : ''}${s[0]}.jpg" alt="${esc(s[1])}" width="390" height="844"${n ? '' : ' fetchpriority="high"'}></span>`;
  return `${head(lang, p.title + ' · XNK Coach', p.desc, addr(lang), alt)}
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="${t.home}"><img src="/img/logo-64.png" alt="" width="64" height="64">XNK Coach</a>
  <div class="links"><a class="btn ghost" href="${t.login[0]}">${esc(t.login[1])}</a></div>
</div></header>
<main>
<section class="f-hero"><div class="wrap">
  <div>
    <nav class="crumb" aria-label="${lang === 'en' ? 'Breadcrumb' : 'Remah roti'}"><a href="${t.home}">${esc(t.homeName)}</a> › <span>${esc(p.nav)}</span></nav>
    <h1>${esc(p.h1)}</h1>
    <p class="lead">${esc(p.lead)}</p>
    <div class="cta"><a class="btn big" href="${t.signup[0]}">${esc(t.signup[1])}</a><a class="btn ghost big" href="${t.demo[0]}">${esc(t.demo[1])}</a></div>
    <p class="note">${esc(t.try)}</p>
  </div>
  <div class="shots">${p.shots.map(img).join('')}</div>
</div></section>
<div class="wrap">
  <section class="f-sec"><ul class="tiles">${p.tiles.map(x => `<li>${svg(x[0])}<b>${esc(x[1])}</b><span>${esc(x[2])}</span></li>`).join('')}</ul></section>
  <div class="two f-sec">
    <section><h2>${esc(t.how)}</h2><ol class="steps">${p.steps.map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ol></section>
    <section><h2>${esc(t.plan)}</h2><dl class="plans">${p.plan.map(x => { const n = planOf(o.harga, x[0]); return `<div><dt>${esc(x[1])}</dt><dd>${esc(n ? t.from + n : t.all)}</dd></div>`; }).join('')}</dl><a class="link" href="${t.prices[0]}">${esc(t.prices[1])}</a></section>
  </div>
  <section class="f-sec"><h2>${esc(t.faq)}</h2><div class="faq">${p.faq.map(x => `<details><summary>${esc(x[0])}</summary><p>${esc(x[1])}</p></details>`).join('')}</div></section>
  <section class="f-sec"><h2>${esc(t.more)}</h2><nav class="more" aria-label="${esc(t.more)}">${t.pages.filter(x => x !== p).map(x => `<a href="${t.base}${x.key}/">${svg(x.icon)}${esc(x.nav)}</a>`).join('')}</nav></section>
</div>
</main>
<footer class="foot"><div class="wrap"><span>© XNK Coach</span>${t.foot.map(f => `<a href="${f[0]}">${esc(f[1])}</a>`).join('')}${o.en ? `<a href="${TEXT[other].base}${TEXT[other].pages[i].key}/" hreflang="${other}">${other === 'en' ? 'English' : 'Bahasa Indonesia'}</a>` : ''}</div></footer>
</body>
</html>
`;
}

/** Every feature page: [{ lang, key, dir, nav, title, h1, desc, shot }] (also read by the sitemap, share images and llms.txt). */
function fiturList(en) {
  return (en ? ['id', 'en'] : ['id']).flatMap(l => TEXT[l].pages.map((p, i) => ({ lang: l, i, key: p.key, dir: TEXT[l].base.slice(1) + p.key, nav: p.nav, h1: p.h1, desc: p.desc, lead: p.lead,
    og: `img/og/fitur/${TEXT.id.pages[i].key}${l === 'en' ? '-en' : ''}.jpg`, shot: (l === 'en' ? 'en/' : '') + (i ? p.shots[0][0] : p.shots[1][0]) })));
}

function fiturFiles(o) {
  const opt = Object.assign({ origin: ORIGIN }, o);
  return Object.fromEntries(fiturList(opt.en).map(f => [f.dir + '/index.html', featurePage(f.lang, f.i, opt)]));
}

/** 404.html: a mistyped address (Cloudflare serves it with status 404). One page for both languages. */
function notFoundPage() {
  const link = (href, icon, text) => `<a href="${href}">${svg(icon)}${esc(text)}</a>`;
  return `${head('id', 'Halaman tidak ada · XNK Coach', '', '', '<meta name="robots" content="noindex">\n')}
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="/"><img src="/img/logo-64.png" alt="" width="64" height="64">XNK Coach</a>
  <div class="links"><a class="btn ghost" href="/#masuk">Masuk</a></div>
</div></header>
<main class="wrap f-sec">
  <h1 style="font-size:clamp(2rem,8vw,3.2rem);font-weight:800;line-height:1.05;margin:.5rem 0">Halaman ini tidak ada.</h1>
  <p class="mut" style="margin:0 0 1.2rem">Mungkin salah ketik. <span lang="en">This page doesn't exist.</span></p>
  <nav class="more" aria-label="Pilihan">${link('/', 'page', 'Beranda')}${link('/personal-trainer/', 'pin', 'Cari personal trainer')}${link('/bantuan/', 'chat', 'Bantuan')}${link('/en/', 'page', 'English')}</nav>
</main>
</body>
</html>
`;
}

module.exports = { head, svg, esc, fiturFiles, fiturList, featurePage, notFoundPage, planOf, TEXT };

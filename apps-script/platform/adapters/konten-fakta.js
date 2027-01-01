'use strict';
// XNK Konten: what the app really does (T-3659, docs/konten/README.md). A line about the app needs a line of this list, as a
// line about the body needs a paper. The AI writer gets this list and may not add to it.
//   [fact, plan, proof, more]   plan: '' = every plan, or the first plan that has it.
//   more = {s: screen of konten/layar.js that shows it, d: 'YYYY-MM-DD' the day it went live}: a fact without a post becomes an
//   idea, and one younger than 45 days is offered as "Fitur baru" (T-4055). A new line always has both.
//   proof = API functions of the coach app ('getOpenSlots clientBookSchedule'), or [file from the repo root, text in it].
// tests/konten-fakta.test.js fails when a proof is gone from the app, a plan or a number is wrong. New feature = new line here.
const PRO = 'Pro 30 ke atas', STUDIO = 'Studio';
const PT = 'apps-script/pt-scheduler/';
const LIST = [
  ['XNK Coach adalah aplikasi untuk personal trainer, dibuat oleh seorang personal trainer.', '', ['docs/brand/README.md', 'personal trainer']],
  // Booking and schedule
  ['Klien booking sendiri di aplikasi tanpa chat: lihat jam kosong lalu pilih jam.', '', 'getOpenSlots clientBookSchedule', { s: 'k-jadwal' }],
  ['Coach mengirim aplikasi klien lewat WhatsApp dengan satu ketukan, lengkap dengan link pasang.', '', 'getAdminBootstrap'],
  ['Klien bisa pindah jadwal sendiri.', '', 'clientRescheduleSchedule'],
  ['Klien bisa booking jadwal rutin beberapa minggu sekaligus.', '', 'clientBookRecurring'],
  ['Jadwal sesi klien bisa masuk ke Google Calendar atau kalender HP.', '', [PT + 'parts/app/10-catatan-sesi-fase-i2.part', 'buildIcs']],
  ['Sistem menolak dua booking di jam yang sama, jadi jadwal tidak bentrok.', '', 'clientBookSchedule'],
  ['Coach mengatur jam kerja, hari libur dan cuti sendiri.', '', 'saveCoachAvailability', { s: 'c-jam' }],
  ['Lama sesi bisa 30, 45, 60, 75, 90 atau 120 menit, jeda antar sesi 5, 10, 15 atau 30 menit.', '', [PT + 'src/DurasiSesi.gs', 'SESI_DURASI']],
  ['Klien yang sakit atau pergi bisa ditahan dulu (cuti), klien juga bisa minta cuti sendiri.', '', 'setClientHold requestMyHold'],
  ['Booking baru langsung jadi notifikasi di HP coach.', '', [PT + 'src/Notif.gs', 'booking']],
  ['Jam operasional studio bisa punya jam istirahat dan hari tutup, dan jam itu tidak ditawarkan ke klien.', '', [PT + 'src/Kode.gs', '_studioRanges_'], { s: 'c-jam', d: '2026-12-24' }],
  ['Klien dapat kabar bergambar di HP: sesi berikutnya, perubahan jadwal, dan ringkasan setelah sesi.', '', 'getMySessionPicture', { s: 'k-pesan', d: '2026-12-26' }],
  ['Klien bisa mengetuk "Saya datang" untuk memberi tahu coach bahwa ia datang ke sesi.', '', 'confirmMySession', { s: 'k-pesan', d: '2026-12-26' }],
  // Clients and sessions
  ['Sisa sesi tiap klien terhitung otomatis dan langsung kelihatan di daftar klien.', '', 'completeSession', { s: 'c-klien' }],
  ['Klien minta perpanjang paket dari aplikasi, coach tinggal terima.', '', 'requestRenewal decideRenewal', { s: 'k-pilih-paket' }],
  ['Coach bisa mengunci fitur tertentu untuk klien tertentu.', '', 'setMemberLocks'],
  ['Catatan sesi: apa yang dilatih dan fokus sesi berikutnya.', PRO, 'saveSessionNote'],
  ['Klien memberi rating setelah sesi.', PRO, 'rateSession'],
  // Training
  ['Susun program latihan klien di satu layar, semua hari sekaligus, dan bisa salin dari klien lain.', '', 'saveMemberProgram', { s: 'c-program' }],
  ['Library 1.486 gerakan latihan, lebih dari 400 di antaranya dengan video.', '', ['exercises/exercises.min.json', '"items"']],
  ['Klien membuka program latihannya sendiri di HP dan mencatat set, kg dan rep.', '', 'getMyProgram logMyWorkout', { s: 'k-latihan' }],
  ['Catatan latihan menampilkan angka latihan sebelumnya, timer istirahat dan rekor baru (PR).', '', 'getMyWorkout'],
  ['Latihan bisa dicatat tanpa sinyal, terkirim sendiri saat sinyal kembali.', '', [PT + 'parts/app/01-awal.part', 'xnk_wl_queue']],
  ['Coach dan klien melihat catatan latihan yang sama.', '', 'getMyDataVer getMemberDataVer'],
  ['Klien bisa mengganti gerakan dengan pilihan yang mirip.', '', 'swapMyExercise'],
  ['30 template program latihan siap pakai.', '', 'applyXnkTemplate'],
  ['Coach menyimpan template programnya sendiri untuk dipakai ke klien lain.', PRO, 'saveProgramTemplate applyProgramTemplate'],
  ['Program latihan otomatis yang bisa diubah coach.', PRO, 'regenerateProgram'],
  ['Program klien bisa dikirim jadi PDF atau gambar, lengkap dengan cara tiap gerakan.', PRO, [PT + 'parts/app/48-kirim-program.part', 'pdfFromJpegs']],
  ['Riwayat latihan dari Hevy bisa diimpor.', '', 'importHevyWorkouts'],
  ['Timer istirahat latihan tetap jalan di layar kunci HP Android.', '', [PT + 'parts/app/57-istirahat-di-layar-kunci.part', 'XNKRest'], { s: 'k-latihan', d: '2026-12-26' }],
  // Progress and food
  ['Berat dan ukuran badan klien tercatat dan jadi grafik.', '', 'saveMemberMeasurement getMyProgress', { s: 'c-progres' }],
  ['Cara mengukur tiap bagian badan ada panduannya.', '', [PT + 'parts/app/21-cara-ukur.part', 'ukurOpen']],
  ['Foto progres klien tersimpan privat.', PRO, 'uploadMyProgressPhoto'],
  ['Asesmen dan tes kebugaran dengan grafik.', PRO, 'saveAssessment saveFitnessTests'],
  ['Laporan progres klien jadi PDF.', PRO, 'getMemberReport'],
  ['Data pertama klien jadi laporan awal PDF: titik mulai, target, dan langkah pertama.', '', 'getMemberBaseline getMyBaseline', { s: 'c-laporan-awal', d: '2026-12-31' }],
  ['Lemak, otot, air, dan lemak visceral dari timbangan tercatat; tanpa timbangan, lemak, otot, dan air tampil sebagai perkiraan.', PRO, [PT + 'src/Komposisi.gs', "_planFeatOff_('care')"], { s: 'k-progres', d: '2026-12-31' }],
  ['Rencana makan harian dengan target kalori dan protein, menu bisa ditukar, dan klien mencatat makannya.', PRO, 'getMyNutrition swapMyMenuItem logMyFood', { s: 'k-rencana' }],
  ['Kartu latihan dan progres untuk dibagikan ke Instagram.', PRO, 'getMyShareData'],
  // Money
  ['Tagihan klien dan status bayarnya ada di satu tempat.', '', 'getBills savePayment', { s: 'c-tagihan' }],
  ['Klien mengirim bukti bayar di aplikasi, coach tinggal ketuk Terima.', '', 'submitMyPayProof decidePayClaim', { s: 'c-keuangan' }],
  ['Rekening dan QRIS coach tampil di aplikasi klien.', '', 'getMyPayInfo uploadPayQris', { s: 'k-paket' }],
  ['Invoice dan kuitansi langsung jadi, bisa dikirim ke klien.', PRO, [PT + 'parts/app/37-invoice-kuitansi.part', 'KW-'], { s: 'k-invoice' }],
  ['Pengeluaran, laba dan laporan keuangan coach.', PRO, 'saveExpense getFinanceOverview', { s: 'c-laporan' }],
  ['Halaman Keuangan muat di satu layar: uang masuk, laba, yang belum dibayar, dan yang perlu dikerjakan hari ini.', '', 'getFinancePage', { s: 'c-keuangan', d: '2026-12-26' }],
  ['Coach bisa pasang target uang masuk per bulan dan melihat kurangnya berapa.', '', [PT + 'src/Keuangan.gs', 'FIN_TARGET'], { s: 'c-keuangan', d: '2026-12-26' }],
  ['Tagihan mengingat kapan terakhir diingatkan lewat WhatsApp.', '', 'markBillReminded', { s: 'c-tagihan', d: '2026-12-26' }],
  ['Semua angka uang bisa disembunyikan dengan satu ketukan, jadi aman membuka HP di depan klien.', '', [PT + 'parts/app/55-ringkasan-keuangan.part', 'xnk_fin_eye'], { s: 'c-keuangan', d: '2026-12-30' }],
  // Getting clients
  ['Jam kosong per hari, minggu atau bulan jadi poster siap bagikan.', '', 'getPosterSlots', { s: 'c-poster' }],
  ['Coach bisa menulis kota lain tempat ia melatih dan apakah ia datang ke rumah klien.', '', 'saveCoach'],
  ['Tiap coach punya halaman sendiri berisi paket, harga dan jam kosong untuk dibagikan.', '', 'getPriceListPublic getCoaches', { s: 'k-coach' }],
  ['Pengingat sesi untuk klien sudah tertulis, coach tinggal kirim lewat WhatsApp.', 'Starter ke atas', [PT + 'src/Plan.gs', "PLAN_BASIC_REMINDERS = ['sesi-besok'"]],
  // Teams
  ['Banyak coach dalam satu akun, tiap coach login sendiri.', STUDIO, 'setCoachPin'],
  ['Kelas grup.', STUDIO, 'createClassGroup'],
  ['Bagi hasil coach dihitung otomatis.', STUDIO, 'saveCoachShare'],
  ['Klien latihan dengan satu coach tetap, dan bisa minta ganti coach dari aplikasi.', STUDIO, [PT + 'src/GantiCoach.gs', 'requestMyCoachChange'], { s: 'k-coach', d: '2026-12-25' }],
  // Where and how much
  ['Coach menyusun sendiri isi dan urutan Dashboard.', '', 'saveDashLayout', { s: 'c-atur-dashboard', d: '2026-12-30' }],
  ['Coach bisa masuk dengan sidik jari atau wajah (passkey), PIN tetap ada sebagai cadangan.', '', 'addPasskey passkeyLogin', { s: 'c-dashboard', d: '2026-12-26' }],
  ['Ada aplikasi Android, Windows dan Mac; di iPhone dipasang lewat Safari.', '', ['apps-script/platform/tools/build-aplikasi.js', 'Safari']],
  ['Coach baru dapat 14 hari Pro gratis, lalu tetap gratis untuk 3 klien. Daftar di xnkcoach.id/daftar.', '', ['apps-script/platform/adapters/signup.js', 'TRIAL_DAYS']],
];
/**
 * The owner's own service, not a feature of XNK Coach (T-4056): only the owner's clients can work with a dietitian, so this list
 * goes into Coach posts about food and never into an XNK post.
 */
const GIZI = [
  ['Klienku bisa didampingi dietisien, bukan cuma coach.', '', 'setMemberDietitian', { s: 'g-dashboard', d: '2027-01-01' }],
  ['Dietisien mengisi asesmen dulu, lalu menentukan target, lalu menulis menunya.', '', 'saveNutAssessment saveNutPlan', { s: 'g-klien-gizi', d: '2027-01-01' }],
  ['Klien bisa booking konsultasi dengan dietisien, online atau tatap muka.', '', 'bookMyConsult', { s: 'k-konsul', d: '2027-01-01' }],
  ['Klien bisa menukar makanan di menunya, dietisien melihat dan membalas.', '', 'swapMyPlanFood replyNutSwap', { s: 'g-klien-gizi', d: '2027-01-01' }],
  ['Klien mencentang tujuan harian dan menjawab cek rutin dari dietisien.', '', 'tickMyNutGoal submitMyNutCheckin', { s: 'g-dashboard', d: '2027-01-01' }],
];
const FOOD = /\b(?:gizi|nutrisi|diet\w*|makan\w*|menu|kalori|protein|karbo\w*|lemak|porsi)\b/i;
const text = x => x[0].replace(/\.$/, '') + (x[1] ? ' (paket ' + x[1] + ').' : '.');
const key = x => x[0].toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').slice(0, 6).join('-');
/** For the idea bank: every fact that can be a post, with its screen and its day. The first line (what XNK is) and the offer are no feature. */
const IDEAS = LIST.filter(x => !/^XNK Coach adalah|^Coach baru dapat/.test(x[0])).map(x => ({ key: key(x), text: text(x), screen: (x[3] || {}).s || '', since: (x[3] || {}).d || '' }));
module.exports = { LIST, GIZI, FOOD, IDEAS, PRO, STUDIO, TEXTS: LIST.map(text), GIZI_TEXTS: GIZI.map(text) };

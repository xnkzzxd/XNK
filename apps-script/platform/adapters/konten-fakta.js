'use strict';
// XNK Konten: what the app really does (T-3659, docs/konten/README.md). A line about the app needs a line of this list, as a
// line about the body needs a paper. The AI writer gets this list and may not add to it.
//   [fact, plan, proof]   plan: '' = every plan, or the first plan that has it.
//   proof = API functions of the coach app ('getOpenSlots clientBookSchedule'), or [file from the repo root, text in it].
// tests/konten-fakta.test.js fails when a proof is gone from the app, a plan or a number is wrong. New feature = new line here.
const PRO = 'Pro 30 ke atas', STUDIO = 'Studio';
const PT = 'apps-script/pt-scheduler/';
const LIST = [
  ['XNK Coach adalah aplikasi untuk personal trainer, dibuat oleh seorang personal trainer.', '', ['docs/brand/README.md', 'personal trainer']],
  // Booking and schedule
  ['Klien booking sendiri di aplikasi tanpa chat: lihat jam kosong lalu pilih jam.', '', 'getOpenSlots clientBookSchedule'],
  ['Coach mengirim aplikasi klien lewat WhatsApp dengan satu ketukan, lengkap dengan link pasang.', '', 'getAdminBootstrap'],
  ['Klien bisa pindah jadwal sendiri.', '', 'clientRescheduleSchedule'],
  ['Klien bisa booking jadwal rutin beberapa minggu sekaligus.', '', 'clientBookRecurring'],
  ['Jadwal sesi klien bisa masuk ke Google Calendar atau kalender HP.', '', [PT + 'parts/app/10-catatan-sesi-fase-i2.part', 'buildIcs']],
  ['Sistem menolak dua booking di jam yang sama, jadi jadwal tidak bentrok.', '', 'clientBookSchedule'],
  ['Coach mengatur jam kerja, hari libur dan cuti sendiri.', '', 'saveCoachAvailability'],
  ['Lama sesi bisa 30, 45, 60, 75, 90 atau 120 menit, jeda antar sesi 5, 10, 15 atau 30 menit.', '', [PT + 'src/DurasiSesi.gs', 'SESI_DURASI']],
  ['Klien yang sakit atau pergi bisa ditahan dulu (cuti), klien juga bisa minta cuti sendiri.', '', 'setClientHold requestMyHold'],
  ['Booking baru langsung jadi notifikasi di HP coach.', '', [PT + 'src/Notif.gs', 'booking']],
  // Clients and sessions
  ['Sisa sesi tiap klien terhitung otomatis dan langsung kelihatan di daftar klien.', '', 'completeSession'],
  ['Klien minta perpanjang paket dari aplikasi, coach tinggal terima.', '', 'requestRenewal decideRenewal'],
  ['Coach bisa mengunci fitur tertentu untuk klien tertentu.', '', 'setMemberLocks'],
  ['Catatan sesi: apa yang dilatih dan fokus sesi berikutnya.', PRO, 'saveSessionNote'],
  ['Klien memberi rating setelah sesi.', PRO, 'rateSession'],
  // Training
  ['Susun program latihan klien di satu layar, semua hari sekaligus, dan bisa salin dari klien lain.', '', 'saveMemberProgram'],
  ['Library 1.486 gerakan latihan, lebih dari 400 di antaranya dengan video.', '', ['exercises/exercises.min.json', '"items"']],
  ['Klien membuka program latihannya sendiri di HP dan mencatat set, kg dan rep.', '', 'getMyProgram logMyWorkout'],
  ['Catatan latihan menampilkan angka latihan sebelumnya, timer istirahat dan rekor baru (PR).', '', 'getMyWorkout'],
  ['Latihan bisa dicatat tanpa sinyal, terkirim sendiri saat sinyal kembali.', '', [PT + 'parts/app/01-awal.part', 'xnk_wl_queue']],
  ['Coach dan klien melihat catatan latihan yang sama.', '', 'getMyDataVer getMemberDataVer'],
  ['Klien bisa mengganti gerakan dengan pilihan yang mirip.', '', 'swapMyExercise'],
  ['30 template program latihan siap pakai.', '', 'applyXnkTemplate'],
  ['Coach menyimpan template programnya sendiri untuk dipakai ke klien lain.', PRO, 'saveProgramTemplate applyProgramTemplate'],
  ['Program latihan otomatis yang bisa diubah coach.', PRO, 'regenerateProgram'],
  ['Program klien bisa dikirim jadi PDF atau gambar, lengkap dengan cara tiap gerakan.', PRO, [PT + 'parts/app/48-kirim-program.part', 'pdfFromJpegs']],
  ['Riwayat latihan dari Hevy bisa diimpor.', '', 'importHevyWorkouts'],
  // Progress and food
  ['Berat dan ukuran badan klien tercatat dan jadi grafik.', '', 'saveMemberMeasurement getMyProgress'],
  ['Cara mengukur tiap bagian badan ada panduannya.', '', [PT + 'parts/app/21-cara-ukur.part', 'ukurOpen']],
  ['Foto progres klien tersimpan privat.', PRO, 'uploadMyProgressPhoto'],
  ['Asesmen dan tes kebugaran dengan grafik.', PRO, 'saveAssessment saveFitnessTests'],
  ['Laporan progres klien jadi PDF.', PRO, 'getMemberReport'],
  ['Data pertama klien jadi laporan awal PDF: titik mulai, target, dan langkah pertama.', '', 'getMemberBaseline getMyBaseline'],
  ['Lemak, otot, air, dan lemak visceral dari timbangan tercatat; tanpa timbangan, lemak, otot, dan air tampil sebagai perkiraan.', PRO, [PT + 'src/Komposisi.gs', "_planFeatOff_('care')"]],
  ['Rencana makan harian dengan target kalori dan protein, menu bisa ditukar, dan klien mencatat makannya.', PRO, 'getMyNutrition swapMyMenuItem logMyFood'],
  ['Kartu latihan dan progres untuk dibagikan ke Instagram.', PRO, 'getMyShareData'],
  // Money
  ['Tagihan klien dan status bayarnya ada di satu tempat.', '', 'getBills savePayment'],
  ['Klien mengirim bukti bayar di aplikasi, coach tinggal ketuk Terima.', '', 'submitMyPayProof decidePayClaim'],
  ['Rekening dan QRIS coach tampil di aplikasi klien.', '', 'getMyPayInfo uploadPayQris'],
  ['Invoice dan kuitansi langsung jadi, bisa dikirim ke klien.', PRO, [PT + 'parts/app/37-invoice-kuitansi.part', 'KW-']],
  ['Pengeluaran, laba dan laporan keuangan coach.', PRO, 'saveExpense getFinanceOverview'],
  // Getting clients
  ['Jam kosong per hari, minggu atau bulan jadi poster siap bagikan.', '', 'getPosterSlots'],
  ['Coach bisa menulis kota lain tempat ia melatih dan apakah ia datang ke rumah klien.', '', 'saveCoach'],
  ['Tiap coach punya halaman sendiri berisi paket, harga dan jam kosong untuk dibagikan.', '', 'getPriceListPublic getCoaches'],
  ['Pengingat sesi untuk klien sudah tertulis, coach tinggal kirim lewat WhatsApp.', 'Starter ke atas', [PT + 'src/Plan.gs', "PLAN_BASIC_REMINDERS = ['sesi-besok'"]],
  // Teams
  ['Banyak coach dalam satu akun, tiap coach login sendiri.', STUDIO, 'setCoachPin'],
  ['Kelas grup.', STUDIO, 'createClassGroup'],
  ['Bagi hasil coach dihitung otomatis.', STUDIO, 'saveCoachShare'],
  // Where and how much
  ['Ada aplikasi Android, Windows dan Mac; di iPhone dipasang lewat Safari.', '', ['apps-script/platform/tools/build-aplikasi.js', 'Safari']],
  ['Coach baru dapat 14 hari Pro gratis, lalu tetap gratis untuk 3 klien. Daftar di xnkcoach.id/daftar.', '', ['apps-script/platform/adapters/signup.js', 'TRIAL_DAYS']],
];
const text = x => x[0].replace(/\.$/, '') + (x[1] ? ' (paket ' + x[1] + ').' : '.');
module.exports = { LIST, PRO, STUDIO, TEXTS: LIST.map(text) };

'use strict';
// XNK Konten (T-4052): the screens of the app that posts can show. The pictures are made from the demo by tools/layar-shot.js
// every time the site is published (layar/<key>.jpg, <key>-s.jpg, index.json), so they are always today's app, with sample people only.
// Shared by the page and the server; a new screen = a row here and a row in JOBS of tools/layar-shot.js (tests compare the two).
var LAYAR = (function () {
  // key · name for the owner and the AI · side: c coach, k klien, g dietisien (coach posts only) · text of the button the magnifying glass stands on · ids of uploaded pictures it replaces
  var LIST = [
    ['c-dashboard', 'Dashboard coach', 'c', 'Detail', '12fc73d3-ad9d-4a8b-b0d8-a56bfb44a1f3'],
    ['c-atur-dashboard', 'Atur dashboard', 'c', ''],
    ['c-klien', 'Daftar klien', 'c', 'Klien baru', 'k154ca193462143cca9531406f31d184d', 'f7b8792e-a2c6-46df-ba35-775ea4c9f6d9'],
    ['c-jadwal', 'Jadwal coach', 'c', '', '8b20bd51-265e-450b-8709-fec2ab8f96ef'],
    ['c-coach', 'Hari ini coach', 'c', 'Selesai', '2088d8f9-c2d4-40de-83a0-6adf5234818e'],
    ['c-keuangan', 'Keuangan', 'c', 'Cek bukti bayar', 'feae0f67-4ffb-4b51-8d97-00154bd78508'],
    ['c-tagihan', 'Daftar tagihan', 'c', ''],
    ['c-laporan', 'Laporan keuangan', 'c', 'Dibanding bulan lalu'],
    ['c-halaman-klien', 'Halaman klien', 'c', 'Chat WA'],
    ['c-progres', 'Progres klien di HP coach', 'c', ''],
    ['c-latihan', 'Latihan klien di HP coach', 'c', 'Atur program'],
    ['c-program', 'Susun program', 'c', 'Salin dari', 'k15818bcaeb5044519b03964db247b272'],
    ['c-gizi', 'Gizi klien di HP coach', 'c', 'Buka'],
    ['c-data', 'Data klien', 'c', ''],
    ['c-laporan-awal', 'Laporan awal klien', 'c', 'Kirim WA'],
    ['c-poster', 'Poster coach', 'c', 'Bagikan', 'k35bbaebc406d4652b18a7d7dc35a2fde'],
    ['c-jam', 'Jam kerja coach', 'c', '', 'k15db0cbe81264f3aa4177e3a484461e0'],
    ['c-pengaturan', 'Pengaturan', 'c', '', '5137b5d6-7949-4f94-9420-4bae0d63fdeb'],
    ['k-hari-ini', 'Hari ini klien', 'k', 'Jadwal', 'c1ac69be-6e37-44c9-bfe7-2910affe0568'],
    ['k-pesan', 'Kabar sesi di HP klien', 'k', 'Ubah jadwal'],
    ['k-jadwal', 'Jadwal klien', 'k', '', 'd922e56b-ab06-48f4-bdaa-d8b37c572460'],
    ['k-latihan', 'Latihan klien', 'k', 'Mulai', '16a943d3-ba79-49c2-9707-2903b54e42d5'],
    ['k-makan', 'Makan klien', 'k', 'Belanja', '4ccdbadb-323a-492b-a60c-0b13765bc684'],
    ['k-rencana', 'Rencana makan klien', 'k', 'Belanja', '092d614a-d572-4289-9c40-a788410ca703'],
    ['k-progres', 'Progres klien', 'k', 'Catat ukuran', 'bfc76136-4f2f-4071-aa81-43a10c56cf1d'],
    ['k-saya', 'Saya: level dan kartu klien', 'k', 'Bagikan', '7ce53070-9c7b-44f6-9c35-8511724bc417'],
    ['k-paket', 'Paket dan tagihan klien', 'k', 'Bayar', 'b6d43837-4ce1-43c2-9b4b-c730c48d46af'],
    ['k-invoice', 'Invoice untuk klien', 'k', 'Unduh PDF'],
    ['k-pilih-paket', 'Klien pilih paket', 'k', ''],
    ['k-coach', 'Profil coach di HP klien', 'k', 'Booking', '63742e14-ecdf-4507-994c-e2d0028d5035'],
    ['k-konsul', 'Klien booking konsultasi gizi', 'g', ''],
    ['g-dashboard', 'Dashboard dietisien', 'g', ''],
    ['g-jadwal', 'Jadwal dietisien', 'g', ''],
    ['g-klien', 'Daftar klien dietisien', 'g', ''],
    ['g-klien-gizi', 'Halaman klien dietisien', 'g', 'Target'],
    ['g-menu', 'Template menu dietisien', 'g', ''],
    ['g-profil', 'Profil dietisien', 'g', ''],
  ].map(function (x) { return { key: x[0], name: x[1], side: x[2], spot: x[3], was: x.slice(4) }; });
  var PRE = 'app:';
  /** Coach screen and client screen of the same thing, for two phones on one slide. */
  var PAIRS = [['c-jadwal', 'k-jadwal'], ['c-program', 'k-latihan'], ['c-progres', 'k-progres'], ['c-tagihan', 'k-paket'], ['c-gizi', 'k-makan']];
  function get(id) { id = String(id || ''); return LIST.filter(function (x) { return PRE + x.key === id || x.was.indexOf(id) !== -1; })[0] || null; }
  /** An uploaded picture that the app itself now shows better is the new one everywhere, also in old drafts. */
  function now(id) { var x = get(id); return x ? PRE + x.key : String(id || ''); }
  /** For a post: XNK posts never show the dietitian's screens. mine = uploaded ones [{id, name, category}]. */
  function list(kind, mine) {
    return LIST.filter(function (x) { return kind !== 'xnk' || x.side !== 'g'; }).map(function (x) { return { id: PRE + x.key, name: x.name, side: x.side, spot: !!x.spot, category: { c: 'App coach', k: 'App klien', g: 'Dietisien' }[x.side] }; })
      .concat((mine || []).filter(function (x) { return !get(x.id); }).map(function (x) { return { id: x.id, name: x.name, category: x.category, side: '', spot: false }; }));
  }
  return { LIST: LIST, PRE: PRE, PAIRS: PAIRS, get: get, now: now, list: list };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LAYAR;

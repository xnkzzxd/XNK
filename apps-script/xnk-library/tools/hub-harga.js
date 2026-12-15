'use strict';
// T-2265: paket dan harga XNK untuk halaman depan xnk.web.id (bagian #harga, isian paket di form daftar, data terstruktur).
// SATU sumber untuk landing. Angkanya HARUS sama dengan PUSAT_TIERS / PUSAT_SETUP di apps-script/xnk-pusat/src/Pusat.gs
// (XNK HQ); tests/hub.test.js membandingkan keduanya. Ubah keduanya bersama bila harga berubah.
// Isi mengikuti "XNK Proposal Coach" (29 Okt 2026), dengan teks yang benar untuk hub hari ini. Keputusan pemilik: halaman depan
// TIDAK menyebut Google atau spreadsheet (tests/hub.test.js memeriksanya); tempat data cukup disebut "tempat data khusus". Akun dan data
// coach dibuatkan pemilik (docs/library/Akun.md), halaman info publik ada di semua paket, notifikasi coach lewat push/email.

// T-3172 / T-3183 (D60, D85–D94; pemilik 2026-12-10: langsung tayang): Free + harga baru. Tahunan = 10 × bulanan, Lifetime =
// 36 × bulanan (D90). Setup Standar dihapus, Custom tetap (D85). Beli putus tidak dijual lagi (pembeli lama tetap jalan).
// Isi paket = PLAN_TIERS di pt-scheduler/src/Plan.gs (tests/plan.test.js).
const TIERS = [
  {
    key: 'free', name: 'Free', bulanan: 0, tahunan: 0, lifetime: 0,
    limit: '1 coach · sampai 3 klien aktif',
    items: ['Booking & jadwal mandiri oleh klien', 'Mode latihan & rekor', 'Berat & ukuran tubuh', 'Notifikasi push ke coach'],
    fit: 'Untuk mencoba, atau PT dengan sedikit klien.',
  },
  {
    key: 'starter', name: 'Starter', bulanan: 99000, tahunan: 990000, lifetime: 3564000,
    limit: '1 coach · sampai 10 klien aktif',
    items: ['Semua di Free', 'Pengingat sesi & booking', 'Notifikasi push & email'],
    fit: 'Untuk PT yang baru mulai merapikan klien.',
  },
  {
    key: 'pro30', name: 'Pro 30', bulanan: 249000, tahunan: 2490000, lifetime: 8964000, popular: true,
    limit: '1 coach · sampai 30 klien aktif',
    items: ['Semua di Starter', 'Keuangan lengkap', 'Gizi & target kalori', 'Foto progres, asesmen, catatan sesi', 'Laporan PDF progres klien', 'Kartu bagikan & template program'],
    fit: 'Untuk PT full-time yang ingin klien bertahan lama.',
  },
  {
    key: 'pro', name: 'Pro Unlimited', short: 'Pro ∞', bulanan: 399000, tahunan: 3990000, lifetime: 14364000,
    limit: '1 coach · klien tanpa batas',
    items: ['Semua di Pro 30', 'Klien aktif tanpa batas'],
    fit: 'Untuk PT dengan banyak klien.',
  },
  {
    key: 'studio', name: 'Studio', bulanan: 699000, tahunan: 6990000, lifetime: 25164000,
    limit: '5 coach · klien tanpa batas',
    items: ['Semua di Pro Unlimited', 'Banyak coach, klien pilih coach', 'Kelas grup & bagi hasil coach', 'Login sendiri untuk tiap coach'],
    fit: 'Untuk tim kecil, studio, atau gym.',
  },
];

const SETUP = {
  custom: {
    name: 'Setup Custom', price: 2100000, lead: 'Opsional. Kami siapkan semuanya untuk Anda.',
    items: ['Impor data dan riwayat lama dari Excel / catatan', 'Atur paket, harga, jam operasional', 'Penyesuaian teks & tampilan', 'Pelatihan online 2 sesi'],
  },
};

const EXTRA_COACH = 99000;                       // Studio: per coach di atas 5, per bulan (D94)
const THANKS_MONTHS = { standar: 2, custom: 6 }; // bulan gratis untuk coach yang dulu membayar setup (D86, XNK HQ)
const FIRST_MONTH_FREE = false;                  // dihapus (D88); coba Pro 14 hari datang bersama pendaftaran mandiri (T-3180)

// Penawaran coach pendiri (pemilik 2026-12-13, rencana 50 coach): hanya di xnkcoach.id (build-hub.js landingSignup dan
// halaman /daftar/); hub xnk.web.id tetap sama. Paket dan harga tidak berubah. n = angka besar, t = judul, d = satu kalimat.
const FOUNDING = {
  seats: 20,
  rows: [
    { n: '20', t: 'Harga terkunci', d: 'Selamanya, untuk 20 coach pertama yang bayar. Plus WhatsApp langsung ke Zan.' },
    { n: 'Rp 0', t: 'Pindah klien', d: 'Zan memasukkan daftar klien Anda dari Excel, catatan, atau WhatsApp.' },
    { n: '+1', t: 'Bulan gratis', d: 'Ajak coach lain. Saat dia bayar, Anda berdua dapat 1 bulan gratis.' },
  ],
};

/** Kartu hitam "Coach pendiri" di atas daftar harga xnkcoach.id (gaya di build-hub.js FOUNDING_CSS). */
function founding() {
  return '<div class="card ink found" id="pendiri" role="region" aria-labelledby="pendiri-h">' +
    `<h3 class="kicker" id="pendiri-h">Coach pendiri</h3><ul>` +
    FOUNDING.rows.map(r => `<li><b class="n">${esc(r.n).replace(' ', '\u00a0')}</b><b>${esc(r.t)}</b><span>${esc(r.d)}</span></li>`).join('') +
    '</ul></div>';
}

// Tabel "Bandingkan semua fitur": true = ✓, false = —, teks = isi sel. Urutan kolom = TIERS.
const COMPARE = [
  ['Dasar', [
    ['Panel coach + portal klien', true, true, true, true, true],
    ['Klien aktif', '3', '10', '30', 'Tanpa batas', 'Tanpa batas'],
    ['Jumlah coach', '1', '1', '1', '1', '5+'],
    ['Booking & reschedule mandiri oleh klien', true, true, true, true, true],
    ['Jadwal, kalender, sisa sesi otomatis', true, true, true, true, true],
    ['Paket & harga, jam operasional', true, true, true, true, true],
    ['Halaman info publik (paket, jam kosong, daftar)', true, true, true, true, true],
    ['Notifikasi ke coach', 'Push', 'Push & email', 'Push & email', 'Push & email', 'Push & email'],
  ]],
  ['Latihan & progres', [
    ['Mode latihan, timer istirahat, rekor (PR)', true, true, true, true, true],
    ['Program latihan per klien', true, true, true, true, true],
    ['Program latihan otomatis', false, false, true, true, true],
    ['Template program & Jelajahi', false, false, true, true, true],
    ['Berat & ukuran tubuh, grafik', true, true, true, true, true],
    ['Foto progres privat, rapor tubuh, badge', false, false, true, true, true],
    ['Catatan sesi, rating & evaluasi paket', false, false, true, true, true],
    ['Asesmen & tes kebugaran', false, false, true, true, true],
    ['Laporan PDF progres klien', false, false, true, true, true],
  ]],
  ['Bisnis & klien', [
    ['Pengingat WhatsApp siap kirim', false, 'Sesi & booking', 'Semua jenis', 'Semua jenis', 'Semua jenis'],
    ['Gizi: target kalori, menu, catat makan', false, false, true, true, true],
    ['Keuangan dasar: tagihan, status bayar, info rekening', true, true, true, true, true],
    ['Keuangan lengkap: pengeluaran, laba, invoice, laporan, CSV', false, false, true, true, true],
    ['Kartu bagikan untuk Instagram', false, false, true, true, true],
    ['Info & tips untuk klien', false, false, true, true, true],
    ['Banyak coach, klien pilih coach', false, false, false, false, true],
    ['Kelas grup & bagi hasil coach', false, false, false, false, true],
    ['Dukungan', false, 'Jam kerja', 'Prioritas', 'Prioritas', 'Prioritas + review'],
  ]],
];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Rp 149.000" (titik ribuan, tanpa desimal; spasi tak terputus setelah "Rp"). */
function rp(n) { return 'Rp\u00a0' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
/** Ringkas: "Rp 149rb", "Rp 1,49 jt", "Rp 2,1 jt", "Rp 14,9 jt" (spasi sebelum "jt" tidak terputus). */
function rpShort(n) {
  // Spasi tak terputus sebelum "jt": di kolom sempit baris hanya patah setelah "Rp", tidak sebelum "jt".
  if (n >= 1e6) return 'Rp\u00a0' + String(Math.round(n / 1e4) / 100).replace('.', ',') + '\u00a0jt';
  return 'Rp\u00a0' + Math.round(n / 1000) + 'rb';
}
const paid = () => TIERS.filter(t => t.bulanan > 0);
const freeTier = () => TIERS.find(t => t.bulanan === 0);
/** "Gratis" bila ada paket Free, selain itu harga bulanan termurah ("Rp 99rb"): ringkasan "Mulai dari". */
function mulai() { return freeTier() ? 'Gratis' : rpShort(Math.min.apply(null, TIERS.map(t => t.bulanan))); }
/** Fakta di hero: "Gratis sampai 3 klien" atau "Mulai Rp 99rb/bulan". */
function mulaiFakta() {
  const f = freeTier(), m = f && /sampai (\d+) klien/.exec(f.limit);
  return f ? 'Gratis sampai ' + (m ? m[1] : '') + ' klien' : 'Mulai ' + mulai() + '/bulan';
}
/** Angka saja, dalam bentuk PUSAT_TIERS / PUSAT_SETUP / PUSAT_EXTRA_COACH / PUSAT_THANKS_MONTHS (untuk tes dan hub-check). */
function pusatShape() {
  const tiers = {};
  for (const t of TIERS) tiers[t.key] = { name: t.name, bulanan: t.bulanan, tahunan: t.tahunan, lifetime: t.lifetime };
  const setup = {};
  for (const k of Object.keys(SETUP)) setup[k] = SETUP[k].price;
  return { tiers, setup, extraCoach: EXTRA_COACH, thanks: THANKS_MONTHS };
}

const yes = '<span class="ok" role="img" aria-label="Ya">✓</span>';
const no = '<span class="no" role="img" aria-label="Tidak">—</span>';
const cell = v => v === true ? yes : v === false ? no : esc(v);
const ticks = items => '<ul class="ticks">' + items.map(i => `<li>${esc(i)}</li>`).join('') + '</ul>';
const amountShort = n => n > 0 ? rpShort(n) : 'Gratis';

/** Isi bagian #harga (dipasang di <!--HARGA--> hub-site/index.html). */
function render() {
  const pro = TIERS.find(t => t.popular) || paid()[0];
  const cyc = '<div class="cyc" id="cyc" role="group" aria-label="Cara bayar">' +
    '<button type="button" data-cyc="bulanan" aria-pressed="true">Bulanan</button>' +
    '<button type="button" data-cyc="tahunan" aria-pressed="false">Tahunan<span>gratis 2 bulan</span></button></div>';
  const cards = `<div class="tiers n${TIERS.length}">` + TIERS.map(t =>
    `<article class="card tier${t.popular ? ' ink' : ''}" id="paket-${t.key}" aria-labelledby="paket-${t.key}-h">` +
    `<div class="tier-head"><h3 id="paket-${t.key}-h">${esc(t.name)}</h3>${t.popular ? '<span class="tag">Disarankan</span>' : ''}</div>` +
    `<p class="lim">${esc(t.limit)}</p>` +
    (t.bulanan > 0
      ? `<p class="price m"><b>${rp(t.bulanan)}</b><span>/bulan</span></p><p class="price y"><b>${rp(t.tahunan)}</b><span>/tahun</span></p>` +
        '<p class="psub m">Bayar tiap bulan, berhenti kapan saja</p>' +
        `<p class="psub y">± ${rpShort(t.tahunan / 12)}/bulan · gratis 2 bulan</p>`
      : '<p class="price"><b>Gratis</b></p><p class="psub">Tanpa batas waktu, tanpa kartu</p>') +
    ticks(t.items) +
    (t.key === 'studio' ? `<p class="lim">Coach ke-6 dan seterusnya ${rpShort(EXTRA_COACH)}/bulan per coach</p>` : '') +
    `<p class="fit">${esc(t.fit)}</p>` +
    `<a class="btn" href="#daftar" data-plan="${t.key}">Pilih ${esc(t.name)}</a></article>`).join('') + '</div>';
  const su = SETUP.custom;
  const setups = '<p class="kicker sub">Setup · opsional, sekali bayar</p>' +
    `<div class="setups"><div class="card ink setup-one"><div><h3>${esc(su.name)}</h3><p class="price"><b>${rp(su.price)}</b></p><p class="lead2">${esc(su.lead)}</p></div>${ticks(su.items)}</div></div>`;
  const head = '<thead><tr><th scope="col"><span class="vh">Fitur</span></th>' + TIERS.map(t =>
    `<th scope="col"${t.popular ? ' class="p"' : ''}>${t.short ? `<span class="nm-l">${esc(t.name)}</span><span class="nm-s" aria-hidden="true">${esc(t.short)}</span>` : esc(t.name)}<small>${t.bulanan > 0 ? rpShort(t.bulanan) + '/bln' : 'Gratis'}</small></th>`).join('') + '</tr></thead>';
  const body = '<tbody>' + COMPARE.map(([g, rows]) =>
    `<tr class="grp"><th colspan="${TIERS.length + 1}" scope="colgroup">${esc(g)}</th></tr>` + rows.map(r =>
      `<tr><th scope="row">${esc(r[0])}</th>` + TIERS.map((t, i) => `<td${t.popular ? ' class="p"' : ''}>${cell(r[i + 1])}</td>`).join('') + '</tr>').join('')).join('') +
    '</tbody>';
  const cmp = `<details class="more" id="banding"><summary>Bandingkan semua fitur</summary><table class="cmp n${TIERS.length}">${head}${body}</table></details>`;
  const P = paid();
  const other = '<details class="more" id="bayar-lain"><summary>Pilihan bayar lain: tahunan dan lifetime</summary><table class="cmp pay">' +
    '<thead><tr><th scope="col"><span class="vh">Cara bayar</span></th>' + P.map(t => `<th scope="col"${t.popular ? ' class="p"' : ''}>${t.short ? `<span class="nm-l">${esc(t.name)}</span><span class="nm-s" aria-hidden="true">${esc(t.short)}</span>` : esc(t.name)}</th>`).join('') + '</tr></thead><tbody>' +
    [['bulanan', 'Bulanan', 'Bayar tiap bulan, berhenti kapan saja.'],
      ['tahunan', 'Tahunan', '12 bulan di muka, gratis 2 bulan.'],
      ['lifetime', 'Lifetime', 'Bayar sekali; update dan dukungan selama layanan XNK berjalan.']].map(([k, n, d]) =>
      `<tr><th scope="row">${n}<small>${esc(d)}</small></th>` + P.map(t => `<td${t.popular ? ' class="p"' : ''}>${amountShort(t[k]).replace('Rp\u00a0', 'Rp ')}</td>`).join('') + '</tr>').join('') +
    '</tbody></table>' +
    `<p class="note">Setup Custom (${rp(su.price)}) opsional untuk semua cara bayar. Lifetime adalah lisensi untuk satu coach atau studio, tidak untuk dijual ulang.</p></details>`;
  const sesi = Math.ceil(pro.bulanan / 50000) * 50000;
  const payback = '<div class="card payback"><div><p class="kicker">Hitung balik modal</p><b>± 1 sesi / bulan</b></div>' +
    `<p>Kalau satu sesi PT Anda sekitar ${rp(sesi)}, satu sesi tambahan per bulan, dari klien yang tidak jadi berhenti atau dari jam admin yang kini bisa dipakai melatih, sudah menutup paket ${esc(pro.name)}.</p></div>`;
  const notes = '<p class="note">Klien aktif = klien yang masih punya sisa sesi atau jadwal mendatang; klien cuti tidak dihitung. ' +
    'Domain sendiri (misalnya namaanda.com) tidak termasuk; biayanya mengikuti penyedia domain dan dibayar langsung oleh coach.</p>';
  return cyc + cards + setups + payback + cmp + other + notes;
}

/** <option> paket untuk form daftar. */
function planOptions() {
  return '<option value="">Belum tahu</option>' + TIERS.map(t => `<option value="${t.key}">${esc(t.name)}</option>`).join('');
}

/** Penawaran (schema.org Offer) per paket, harga bulanan, untuk data terstruktur landing. */
function offers(url) {
  return TIERS.map(t => ({
    '@type': 'Offer', name: t.name, url: url + '#paket-' + t.key, price: String(t.bulanan), priceCurrency: 'IDR',
    priceSpecification: { '@type': 'UnitPriceSpecification', price: t.bulanan, priceCurrency: 'IDR', unitCode: 'MON', referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' } },
  }));
}

module.exports = { FOUNDING, founding, TIERS, SETUP, COMPARE, FIRST_MONTH_FREE, EXTRA_COACH, THANKS_MONTHS, rp, rpShort, mulai, mulaiFakta, pusatShape, render, planOptions, offers };

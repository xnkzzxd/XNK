'use strict';
// Found on Google, steps 2 and 4 (Zan's plan, 2027-01-01; docs/platform/SEO.md): one page per search on xnkcoach.id, in the
// look of the feature pages (build-fitur.js) and the city pages (build-kota.js). Indonesian only, static, no scripts.
//   /aplikasi/gratis/           the free plan: what is in it, read from hub-harga.js COMPARE
//   /aplikasi/manajemen-gym/    studios with trainers; says plainly what XNK does not do (door access, cashier)
//   /artikel/ + four articles   prices come from what coaches publish (coach-data.js); a health claim needs a paper in SRC
const path = require('path');
const H = require(path.join(__dirname, '..', '..', 'xnk-library', 'tools', 'build-hub.js'));
const P = require(path.join(__dirname, '..', '..', 'xnk-library', 'tools', 'hub-harga.js'));
const F = require('./build-fitur.js');
const K = require('./build-kota.js');

const { esc, svg } = F;
const DATE = '2027-01-01';
const tier = k => P.TIERS.find(t => t.key === k);
const clients = k => /(\d+) klien/.exec(tier(k).limit)[1];
const sec = (h, b) => `<section class="f-sec"><h2>${esc(h)}</h2>${b}</section>`;
const tiles = l => `<section class="f-sec"><ul class="tiles">${l.map(x => `<li>${svg(x[0])}<b>${esc(x[1])}</b><span>${esc(x[2])}</span></li>`).join('')}</ul></section>`;
const rows = l => `<dl class="plans">${l.map(x => `<div><dt>${x[2] ? `<a href="${esc(x[2])}">${esc(x[0])}</a>` : esc(x[0])}${x[3] ? `<br><span class="mut">${esc(x[3])}</span>` : ''}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl>`;
const steps = l => `<ol class="steps">${l.map(x => `<li><span><b>${esc(x[0])}</b>${x[1] ? '<br><span class="mut">' + esc(x[1]) + '</span>' : ''}</span></li>`).join('')}</ol>`;
const nav = (label, l) => sec(label, `<nav class="more" aria-label="${esc(label)}">${l.map(m => `<a href="${m[0]}">${svg(m[1])}${esc(m[2])}</a>`).join('')}</nav>`);
const shots = l => `<div class="shots">${l.map(s => `<span><img src="/img/${s[0]}.jpg" alt="${esc(s[1])}" width="390" height="844"></span>`).join('')}</div>`;
const cta = (a, b) => `<a class="btn big" href="${a[0]}">${esc(a[1])}</a><a class="btn ghost big" href="${b[0]}">${esc(b[1])}</a>`;
const SIGN = ['/daftar/', 'Daftar'], DEMO = ['/demo/', 'Coba demo'], FIND = ['/personal-trainer/', 'Cari personal trainer'];

// Papers used in the articles; each abstract was read on PubMed (docs/program/Rules.md, docs/gerakan/Sumber.md).
const SRC = {
  acsm: ['ACSM: latihan beban untuk orang dewasa sehat (2009)', '10.1249/MSS.0b013e3181915670'],
  who: ['WHO: pedoman aktivitas fisik (2020)', '10.1136/bjsports-2020-102955'],
  skrining: ['ACSM: pemeriksaan sebelum olahraga (2015)', '10.1249/MSS.0000000000000664'],
  alat: ['Heidel dkk.: mesin dan beban bebas, meta-analisis (2022)', '10.23736/S0022-4707.21.12929-9'],
  gagal: ['Refalo dkk.: latihan sampai gagal, meta-analisis (2023)', '10.1007/s40279-022-01784-y'],
  jeda: ['Singer dkk.: lama istirahat, meta-analisis (2024)', '10.3389/fspor.2024.1429789'],
};
/** A sentence with numbered sources: say('text', ['acsm'], used). */
const say = (t, keys, used) => `<p class="say">${esc(t)}${(keys || []).map(k => { if (!SRC[k]) throw new Error('build-halaman: sumber ' + k); if (!used.includes(k)) used.push(k); const n = used.indexOf(k) + 1; return ` <a class="ref" href="#s${n}" aria-label="Sumber ${n}">[${n}]</a>`; }).join('')}</p>`;
const sources = (used, extra) => sec('Sumber', `<ol class="refs">${used.map((k, i) => `<li id="s${i + 1}"><a href="https://doi.org/${SRC[k][1]}" rel="noopener">${esc(SRC[k][0])}</a></li>`).join('')}${(extra || []).map(x => `<li><a href="${esc(x[1])}" rel="noopener">${esc(x[0])}</a></li>`).join('')}</ol>`);

const CSS = `<style>
@media (min-width: 900px) { .f-hero .wrap > div:first-child { padding-bottom: 1.5rem; } }
.steps + .say, .tiles + .say { margin-top: 1rem; }
.ref { font-size: .8em; text-decoration: none; padding: .5rem .15rem; }
.refs { margin: 0; padding-left: 1.3rem; color: var(--mut); font-size: .95rem; }
.refs li { padding: .35rem 0; overflow-wrap: anywhere; }
.plans .mut, .steps .mut { font-size: .92rem; font-weight: 400; }
.plans dt { min-width: 0; overflow-wrap: anywhere; }
.plans a { display: inline-flex; min-height: 2.75rem; align-items: center; }
.ticks2 { list-style: none; margin: 0; padding: .3rem .9rem; background: var(--card); border: 1px solid var(--line); border-radius: .9rem; }
.ticks2 li { display: flex; gap: .7rem; padding: .6rem 0; border-top: 1px solid var(--line); line-height: 1.35; }
.ticks2 li:first-child { border-top: 0; }
.ticks2 .i { width: 1.2rem; height: 1.2rem; flex: none; margin-top: .05rem; }
.tri { display: grid; gap: 1.25rem; }
@media (min-width: 768px) { .tri { grid-template-columns: repeat(3, 1fr); gap: .8rem; } }
</style>`;

const SINGLE_NOT = /\b(couple|trio|grup|group|kelas|clas|class|online)\b/i;
/** Coaches with a published price, cheapest first: name, city, per-session start, and the price of one session. */
function priceRows(hub, data) {
  const out = [];
  for (const g of Object.values(H.cityGroups(hub))) for (const c of g.coaches) {
    const x = K.facts(c, data && data[c.slug]), m = x.price && x.price[1] === 'mulai per sesi' && Number(String(x.price[0]).replace(/\D/g, ''));
    if (!m) continue;
    const one = x.packs.filter(p => Number(p.jumlahSesi) === 1 && !SINGLE_NOT.test(p.namaPaket)).map(p => Number(p.harga));
    out.push({ name: x.name, city: g.city, url: x.url, per: m, one: one.length ? Math.min(...one) : 0 });
  }
  return out.sort((a, b) => a.per - b.per);
}
const rp = n => 'Rp\u00a0' + Math.round(n).toLocaleString('id-ID');

/** Every page: [{ dir, nav, h1, title, desc, lead, … }]. */
function pages(o) {
  const free = tier('free'), studio = tier('studio'), n = clients('free');
  const all = P.COMPARE.flatMap(g => g[1]);
  const inFree = all.filter(r => r[1] === true).map(r => r[0]), notFree = all.filter(r => r[1] === false && r[3] === true).map(r => r[0]);
  const list = l => `<ul class="ticks2">${l.map(x => `<li>${svg('check')}<span>${esc(x)}</span></li>`).join('')}</ul>`;
  const px = priceRows(o.hub, o.data), month = new Date((o.now || Date.now()) + 7 * 36e5).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const ones = px.filter(x => x.one).map(x => x.one), known = px.length >= 3;
  const range = l => Math.min(...l) === Math.max(...l) ? rp(l[0]) : `${rp(Math.min(...l))}–${rp(Math.max(...l))}`;
  const ref = [], u = [];   // sources used per article, numbered in order
  const day = (t, l) => `<section><h2>${t}</h2>${rows(l)}</section>`;
  const prog = `<div class="tri f-sec">${day('Hari A', [['Leg Press', '2 set'], ['Hip Thrust', '2 set'], ['Leg Curl', '2 set'], ['Chest Press (mesin)', '2 set'], ['Lat Pulldown', '2 set'], ['Dead Bug', '2 set']])}${day('Hari B', [['Goblet Squat', '2 set'], ['Hip Thrust', '2 set'], ['Chest Press (mesin)', '2 set'], ['Seated Cable Row', '3 set'], ['Shoulder Press', '2 set'], ['Side Plank', '2 set']])}${day('Hari C', [['Leg Press', '2 set'], ['Hip Thrust', '2 set'], ['Leg Curl', '2 set'], ['Chest Press (mesin)', '2 set'], ['Lat Pulldown', '2 set'], ['Seated Cable Row', '2 set']])}</div>` +
          '<p class="src">Contoh: Senin A, Rabu B, Jumat C. Side Plank dihitung per sisi, dalam detik.</p>' +
          sec('Aturan mainnya', `<ul class="tiles">${[['up', '8–12 repetisi', 'Pilih beban yang terasa berat di repetisi terakhir, dengan gerakan tetap rapi.'], ['clock', 'Istirahat 2 menit', 'Di antara set.'], ['check', 'Sisakan 2–3 repetisi', 'Berhenti sebelum benar-benar tidak kuat.'], ['pen', 'Catat', 'Tulis beban dan repetisi tiap set.']].map(x => `<li>${svg(x[0])}<b>${x[1]}</b><span>${x[2]}</span></li>`).join('')}</ul>`) +
          sec('Kenapa begini', say('Untuk pemula, panduan ACSM menyarankan 2–3 hari latihan beban seminggu dengan beban untuk 8–12 repetisi, dan gerakan yang memakai banyak sendi lebih dulu.', ['acsm'], u) +
            say('Beban dinaikkan 2–10 persen setelah Anda bisa menambah 1–2 repetisi dari target.', ['acsm'], u) +
            say('Mesin dan beban bebas memberi hasil serupa untuk ukuran otot dan kekuatan umum. Pilih yang Anda sukai.', ['alat'], u) +
            say('Latihan sampai benar-benar gagal tidak terbukti lebih baik untuk menambah otot.', ['gagal'], u) +
            say('Istirahat lebih dari 60 detik sedikit lebih baik untuk otot. Di atas 90 detik, bedanya tidak terlihat jelas.', ['jeda'], u)) +
          sec('Tambahkan gerak harian', say('WHO menyarankan orang dewasa bergerak sedang 150–300 menit seminggu, misalnya jalan cepat, ditambah latihan kekuatan.', ['who'], u)) +
          sec('Sebelum mulai', say('Punya keluhan seperti nyeri dada, atau penyakit jantung, ginjal, atau diabetes? Tanyakan ke dokter dulu. Hentikan latihan bila terasa nyeri tajam.', ['skrining'], u));
  const out = [
    { dir: 'aplikasi/gratis', nav: 'Aplikasi gratis', icon: 'check', title: 'Aplikasi personal trainer gym gratis · XNK Coach', h1: 'Aplikasi personal trainer gym gratis',
      desc: `Aplikasi gratis untuk personal trainer gym: jadwal, booking, program latihan, dan tagihan untuk ${n} klien aktif. Tanpa batas waktu, tanpa kartu.`,
      lead: `Gratis untuk ${n} klien aktif. Tanpa batas waktu, tanpa kartu.`, cta: cta(SIGN, DEMO), shots: [['coach-dashboard', 'Panel XNK Coach untuk personal trainer'], ['klien-hari-ini', 'Aplikasi XNK Coach untuk klien']],
      body: tiles([['cal', 'Jadwal dan booking', 'Klien memilih jam kosong sendiri.'], ['gym', 'Program latihan', '30 template, klien mencatat tiap set.'], ['bill', 'Tagihan', 'Status bayar dan rekening Anda.'], ['page', 'Halaman sendiri', 'Paket, harga, dan jam kosong.'], ['image', 'Poster', 'Jam kosong siap dibagikan.'], ['nosig', 'Tanpa sinyal', 'Latihan tetap tercatat.']]) +
        `<div class="two f-sec"><section><h2>Ada di Free</h2>${list(inFree)}</section><section><h2>Mulai Pro 30</h2>${list(notFree)}</section></div>` +
        sec('Cara mulai', steps([['Daftar', 'Sekitar dua menit.'], ['Coba Pro 14 hari', 'Semua fitur Pro, tanpa kartu.'], ['Lanjut Free atau pilih paket', `Tidak membayar berarti pindah ke Free dengan ${n} klien aktif.`]])) +
        '', faq: [['Apakah benar gratis?', `Ya. Paket Free tidak punya batas waktu, untuk 1 coach dan ${n} klien aktif.`], ['Apa itu klien aktif?', 'Klien yang masih punya sisa sesi atau jadwal mendatang. Klien cuti tidak dihitung.'],
          [`Bagaimana kalau klien saya lebih dari ${n}?`, `Paket Starter memuat ${clients('starter')} klien aktif, ${P.rp(tier('starter').bulanan)} per bulan.`], ['Apakah klien saya perlu membayar?', 'Tidak. Aplikasi klien gratis.']],
      more: [['/aplikasi/manajemen-gym/', 'grid', 'Untuk studio'], ['/#harga', 'bill', 'Semua harga'], ['/fitur/booking/', 'cal', 'Booking & jadwal'], ['/fitur/program-latihan/', 'gym', 'Program latihan']] },

    { dir: 'aplikasi/manajemen-gym', nav: 'Aplikasi studio', icon: 'grid', title: 'Aplikasi manajemen gym dan studio PT · XNK Coach', h1: 'Aplikasi manajemen gym dan studio PT',
      desc: 'Software gym untuk studio dengan personal trainer: jadwal tiap coach, aplikasi member, kelas grup, tagihan, dan bagi hasil coach. Tanpa akses pintu dan kasir.',
      lead: 'Jadwal tiap coach, aplikasi member, tagihan, dan bagi hasil di satu tempat.', cta: cta(SIGN, DEMO), shots: [['coach-jadwal', 'Kalender sesi di panel coach'], ['klien-bayar', 'Paket dan tagihan di aplikasi member']],
      body: tiles([['chat', 'Login tiap coach', 'Coach hanya melihat kliennya sendiri.'], ['page', 'Aplikasi member', 'Paket, sisa sesi, jadwal, latihan.'], ['cal', 'Pilih coach', 'Member melihat jam kosong tiap coach.'], ['gym', 'Kelas grup', 'Kapasitas dan jadwal kelas.'], ['bill', 'Tagihan', 'Jatuh tempo dan bukti bayar.'], ['wallet', 'Bagi hasil', 'Bagian tiap coach terhitung.']]) +
        `<div class="two f-sec"><section><h2>Cocok untuk</h2>${list(['Studio personal training', 'Gym yang menjual sesi PT', 'Tim kecil dengan beberapa coach'])}</section><section><h2>Yang tidak ada</h2><ul class="ticks2 no">${['Akses pintu, gate, atau sidik jari', 'Kasir (POS) dan stok barang'].map(x => `<li>${svg('x')}<span>${esc(x)}</span></li>`).join('')}</ul></section></div>` +
        sec('Harga paket Studio', rows([['5 coach, klien tanpa batas', P.rp(studio.bulanan) + '/bulan'], ['Coach ke-6 dan seterusnya', P.rp(P.EXTRA_COACH) + '/bulan'], ['Bayar tahunan', P.rp(studio.tahunan) + '/tahun']]) + '<a class="link" href="/#harga">Lihat semua harga</a>'),
      faq: [['Apakah ada aplikasi untuk member?', 'Ada. Member membuka alamat studio di HP dan masuk dengan nomor WhatsApp, tanpa kata sandi.'], ['Bisakah dipakai untuk membuka pintu gym?', 'Tidak. XNK Coach tidak terhubung ke pintu, gate, atau mesin sidik jari.'],
        ['Apakah ada kasir?', 'Tidak ada kasir atau stok barang. Yang ada tagihan paket, bukti bayar, pengeluaran, dan laba.'], ['Apakah coach bisa melihat klien coach lain?', 'Tidak. Setiap coach masuk dengan PIN sendiri dan hanya melihat kliennya.'], ['Bisa dicoba dulu?', 'Bisa. Demo terbuka tanpa daftar, dan akun baru mencoba Pro 14 hari gratis.']],
      more: [['/aplikasi/gratis/', 'check', 'Aplikasi gratis'], ['/fitur/keuangan/', 'wallet', 'Keuangan'], ['/fitur/booking/', 'cal', 'Booking & jadwal'], ['/#harga', 'bill', 'Semua harga']] },

    { dir: 'artikel/biaya-personal-trainer', art: true, icon: 'bill', nav: 'Biaya personal trainer', title: 'Berapa biaya personal trainer? · XNK Coach', h1: 'Berapa biaya personal trainer?',
      desc: known ? `Biaya personal trainer dari harga yang dipasang ${px.length} coach: mulai ${range(px.map(x => x.per))} per sesi. Lihat harga tiap kota dan yang membuatnya berbeda.` : 'Biaya personal trainer bergantung pada tempat, jumlah sesi, dan isi paket. Lihat harga yang dipasang coach di tiap kota.',
      lead: known ? `Mulai ${range(px.map(x => x.per))} per sesi, dari harga yang dipasang ${px.length} coach di XNK Coach, ${month}.` : 'Harga ditentukan tiap coach. Ini yang membuatnya berbeda.', cta: cta(FIND, ['/artikel/cara-memilih-personal-trainer/', 'Cara memilih']),
      body: (known ? sec('Harga per coach', rows(px.map(x => [x.name, rp(x.per) + ' / sesi', x.url, x.city + (x.one ? ` · 1 sesi saja ${rp(x.one)}` : '')])) + '<p class="src">Harga terendah per sesi bila mengambil paket. Diambil dari halaman coach dan bisa berubah.</p>') : '') +
        sec('Yang membuat harga berbeda', `<ul class="tiles">${[['grid', 'Jumlah sesi', 'Paket biasanya lebih murah per sesi daripada bayar satuan.'], ['home', 'Tempat', 'Latihan di rumah bisa lebih mahal karena coach yang datang.'], ['food', 'Isi paket', 'Ada yang termasuk program, menu makan, atau laporan.'], ['clock', 'Lama sesi', 'Tanyakan berapa menit satu sesi.'], ['star', 'Pengalaman', 'Coach menentukan harganya sendiri.'], ['gym', 'Biaya gym', 'Tanyakan apakah iuran gym sudah termasuk.']].map(x => `<li>${svg(x[0])}<b>${x[1]}</b><span>${x[2]}</span></li>`).join('')}</ul>`) +
        sec('Cara menghitungnya', steps([['Bagi harga paket dengan jumlah sesi', 'Contoh: Rp 900.000 untuk 8 sesi berarti Rp 112.500 per sesi.'], ['Tambahkan biaya lain', 'Iuran gym atau ongkos coach ke rumah.'], ['Cek masa berlaku', 'Sesi yang hangus membuat harga per sesi naik.']])),
      faq: (ones.length >= 2 ? [['Berapa biaya personal trainer untuk satu kali latihan?', `${range(ones)} di coach yang menjual sesi satuan di XNK Coach, ${month}.`]] : []).concat([['Apakah harus membayar penuh di awal?', 'Tiap coach punya aturan sendiri. Tanyakan sebelum memilih paket.'], ['Apakah XNK Coach mengambil potongan?', 'Tidak. Klien membayar langsung ke coach.']]) },

    { dir: 'artikel/cara-memilih-personal-trainer', art: true, icon: 'check', nav: 'Cara memilih personal trainer', title: 'Cara memilih personal trainer · XNK Coach', h1: 'Cara memilih personal trainer',
      desc: 'Enam hal yang perlu dicek sebelum memilih personal trainer, pertanyaan untuk sesi pertama, dan tanda untuk mencari coach lain.',
      lead: 'Enam hal untuk dicek sebelum membayar paket.', cta: cta(FIND, ['/artikel/biaya-personal-trainer/', 'Lihat biayanya']), refs: ref,
      body: tiles([['target', 'Tujuan Anda', 'Cari coach yang biasa menangani tujuan yang sama.'], ['file', 'Sertifikat', 'Tanyakan nama lembaga dan masa berlakunya.'], ['star', 'Ulasan', 'Baca pengalaman klien yang sudah latihan.'], ['bill', 'Harga jelas', 'Jumlah sesi, masa berlaku, dan aturan batal tertulis.'], ['cal', 'Jadwal cocok', 'Jam kosong coach sesuai dengan jam Anda.'], ['chat', 'Nyaman', 'Anda berani bertanya dan berkata tidak.']]) +
        sec('Coba satu sesi dulu', steps([['Coach bertanya soal kesehatan', 'Cedera, obat, dan kondisi lain, sebelum latihan dimulai.'], ['Coach melihat cara Anda bergerak', 'Lalu memilih gerakan yang sesuai.'], ['Anda tahu alasan tiap gerakan', 'Coach menjelaskan dengan bahasa yang mudah.'], ['Hasilnya dicatat', 'Beban dan repetisi, supaya kemajuan terlihat.']]) +
          say('Keluhan seperti nyeri dada, atau penyakit jantung, ginjal, dan diabetes, perlu disebutkan sebelum mulai. Coach yang baik meminta Anda ke dokter dulu bila perlu.', ['skrining'], ref)) +
        sec('Cari coach lain bila', `<ul class="ticks2 no">${['Hasil dijanjikan pasti dalam beberapa hari', 'Rasa nyeri disuruh ditahan', 'Obat atau suntikan ditawarkan', 'Harga dan aturan berubah setelah Anda membayar'].map(x => `<li>${svg('x')}<span>${esc(x)}</span></li>`).join('')}</ul>`),
      faq: [['Apa yang ditanyakan ke personal trainer?', 'Pengalaman dengan tujuan seperti Anda, sertifikat, isi paket, masa berlaku sesi, dan aturan pindah jadwal.'], ['Apakah pemula perlu personal trainer?', 'Tidak wajib. Coach membantu belajar teknik dan menyusun program. Anda juga bisa mulai dari program pemula yang sederhana.'], ['Berapa kali latihan seminggu?', 'Untuk pemula, 2–3 hari latihan beban seminggu, menurut panduan ACSM.']] },

    { dir: 'artikel/cara-menjadi-personal-trainer', art: true, icon: 'up', nav: 'Menjadi personal trainer', title: 'Cara menjadi personal trainer · XNK Coach', h1: 'Cara menjadi personal trainer',
      desc: 'Langkah menjadi personal trainer di Indonesia: belajar dasar, ikut sertifikasi, berlatih melatih, menentukan harga, dan mencari klien pertama.',
      lead: 'Dari belajar dasar sampai klien pertama.', cta: cta(['/aplikasi/gratis/', 'Aplikasi gratis'], DEMO),
      body: sec('Langkahnya', steps([['Latihan sendiri dengan teratur', 'Anda perlu merasakan gerakan yang nanti Anda ajarkan.'], ['Pelajari dasarnya', 'Anatomi, teknik gerakan, penyusunan program, dan gizi dasar.'], ['Ikut sertifikasi', 'Misalnya APKI di Indonesia, atau lembaga internasional seperti NASM dan ACE.'], ['Belajar pertolongan pertama', 'Termasuk CPR.'], ['Berlatih melatih', 'Mulai dengan mendampingi coach lain, atau teman dan keluarga.'], ['Tentukan paket dan harga', 'Jumlah sesi, masa berlaku, dan aturan batal.'], ['Cari klien pertama', 'Pasang foto, harga, dan jam kosong di satu halaman.']])) +
        sec('Tentang sertifikat', '<p class="say">APKI (Asosiasi Pelatih Kebugaran Indonesia) membuka kursus Fitness Trainer. Yang lulus mendapat sertifikat Certified Fitness Trainer, berlaku tiga tahun, dan kursusnya memuat pelatihan pertolongan pertama.</p><p class="say">Setiap gym punya syarat sendiri. Tanyakan sertifikat yang diterima sebelum mendaftar kursus, dan cek biaya serta jadwalnya di situs lembaganya.</p>') +
        sec('Alat kerja pertama', `<ul class="tiles">${[['pen', 'Formulir kesehatan', 'Diisi klien sebelum sesi pertama.'], ['gym', 'Catatan latihan', 'Beban dan repetisi tiap sesi.'], ['cal', 'Jadwal', 'Supaya dua klien tidak memesan jam yang sama.'], ['bill', 'Catatan pembayaran', 'Siapa yang sudah dan belum bayar.']].map(x => `<li>${svg(x[0])}<b>${x[1]}</b><span>${x[2]}</span></li>`).join('')}</ul>`),
      extra: [['APKI: Fitness Trainer Course', 'https://apki.or.id/product/fitness-trainer-course/'], ['APKI: pentingnya pelatihan CPR', 'https://apki.or.id/pentingnya-pelatihan-cpr/']],
      faq: [['Apakah harus kuliah olahraga?', 'Tidak selalu. Tiap gym punya syarat sendiri; tanyakan sertifikat dan pengalaman yang diminta.'], ['Apakah badan harus berotot?', 'Tidak ada aturan seperti itu. Klien membutuhkan coach yang sabar, aman, dan bisa menjelaskan.'],
        ['Berapa harga untuk coach baru?', known ? `Lihat harga coach lain di kota Anda sebagai pembanding. Di XNK Coach, harga mulai ${range(px.map(x => x.per))} per sesi.` : 'Lihat harga coach lain di kota Anda sebagai pembanding.']] },

    { dir: 'artikel/program-gym-pemula', art: true, icon: 'gym', nav: 'Program gym pemula', title: 'Contoh program gym untuk pemula · XNK Coach', h1: 'Contoh program gym untuk pemula',
      desc: 'Program gym pemula 3 hari seminggu: latihan seluruh tubuh, jumlah set, repetisi, istirahat, dan kapan beban dinaikkan. Dengan sumber penelitian.',
      lead: 'Tiga hari seminggu, seluruh tubuh tiap latihan.', cta: cta(FIND, ['/artikel/cara-memilih-personal-trainer/', 'Cara memilih coach']), refs: u,
      body: prog,
      faq: [['Berapa lama satu sesi?', 'Sekitar 45–60 menit, termasuk istirahat.'], ['Gerakannya tidak ada di gym saya, bagaimana?', 'Ganti dengan gerakan yang melatih bagian yang sama, misalnya Leg Press menjadi Goblet Squat.'], ['Kapan programnya diganti?', 'Tidak perlu sering. Selama beban atau repetisi masih naik, lanjutkan.']] },
  ];
  return out;
}
function halamanFiles(o) {
  const O = o.origin, list = pages(o), out = {}, arts = list.filter(p => p.art);
  const other = p => arts.filter(x => x !== p).map(x => ['/' + x.dir + '/', x.icon, x.nav]);
  for (const p of list) {
    const crumbs = [['/', 'Beranda']].concat(p.art ? [['/artikel/', 'Artikel']] : []), url = `${O}/${p.dir}/`;
    out[p.dir + '/index.html'] = K.page({ origin: O, dir: p.dir, title: p.title, desc: p.desc, h1: p.h1, lead: p.lead, share: false, crumb: crumbs.concat(p.nav), cta: p.cta, shots: p.shots && shots(p.shots),
      ld: (p.art ? [{ '@context': 'https://schema.org', '@type': 'Article', headline: p.h1, description: p.desc, url, mainEntityOfPage: url, inLanguage: 'id', datePublished: DATE, image: O + '/img/og/xnkcoach.jpg',
        author: { '@type': 'Organization', '@id': O + '/#org', name: 'XNK Coach', url: O + '/' }, publisher: { '@id': O + '/#org' } }] : []).concat(K.crumbsLd(O, crumbs.concat([['/' + p.dir + '/', p.nav]]))),
      body: CSS + p.body + K.faqHtml(p.faq) + ((p.refs && p.refs.length) || p.extra ? sources(p.refs || [], p.extra) : '') + nav(p.art ? 'Artikel lain' : 'Lanjut ke', p.art ? other(p).concat([['/personal-trainer/', 'pin', 'Cari personal trainer']]) : p.more) });
  }
  out['artikel/index.html'] = K.page({ origin: O, dir: 'artikel', title: 'Artikel personal trainer dan gym · XNK Coach', desc: 'Artikel singkat soal biaya personal trainer, cara memilih coach, cara menjadi personal trainer, dan program gym pemula.',
    h1: 'Artikel', lead: 'Jawaban singkat untuk klien dan coach.', share: false, crumb: [['/', 'Beranda'], 'Artikel'], ld: [K.crumbsLd(O, [['/', 'Beranda'], ['/artikel/', 'Artikel']])],
    body: CSS + `<section class="f-sec"><ul class="tiles">${arts.map(a => `<li>${svg(a.icon)}<b><a href="/${a.dir}/">${esc(a.h1)}</a></b><span>${esc(a.lead)}</span></li>`).join('')}</ul></section>` });
  return out;
}

/** For the sitemap, share tags and llms.txt. */
const halamanList = o => pages(o).map(p => ({ dir: p.dir, nav: p.nav, h1: p.h1, desc: p.desc })).concat({ dir: 'artikel', nav: 'Artikel', h1: 'Artikel', desc: 'Semua artikel' });

module.exports = { halamanFiles, halamanList, priceRows, SRC };

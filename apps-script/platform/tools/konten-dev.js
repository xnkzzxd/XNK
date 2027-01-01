'use strict';
// XNK Konten on this computer with sample posts, for building and screenshots (tools/konten-check.js). Runs the real
// server (adapters/konten.js) on a local Postgres in its own schema; files stay in memory, pushes are logged.
//   XNK_PG_URL=postgres://… node apps-script/platform/tools/konten-dev.js [port]   → http://localhost:<port>/  (PIN 123456, helper 654321)
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const HERE = path.join(__dirname, '..');
const { createKonten } = require(path.join(HERE, 'adapters', 'konten.js'));
const { createKontenApp } = require(path.join(HERE, 'adapters', 'konten-app.js'));
const { createEngine } = require(path.join(HERE, 'adapters', 'engine.js'));
const { createMemoryStore } = require(path.join(HERE, 'adapters', 'memory-store.js'));
const { gsSource } = require('./gs-source.js');
const Ai = require(path.join(HERE, 'adapters', 'konten-ai.js'));
const { fakeAi, GEM, GROQ } = require(path.join(HERE, 'tests', 'fake-ai.js'));
const { applySql } = require(path.join(HERE, 'tests', 'pg-schema.js'));
const { kontenFiles } = require(path.join(__dirname, 'build-konten.js'));
const day = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const hash = (pin) => { const salt = crypto.randomBytes(12).toString('hex'); return { salt, hash: crypto.createHash('sha256').update(salt + ':' + pin).digest('base64url') }; };

/** Sample posts, all days counted from today. */
const POSTS = [
  ['Dua coach coba, ini hasilnya', -6, '19:00', ['instagram', 'tiktok'], 'terbit', 'built', 'Dua coach sudah coba.\n\nIni yang mereka pakai tiap hari.', '#personaltrainer #coachpt'],
  ['Satu porsi nasi itu berapa kalori?', -2, '12:00', ['instagram'], 'terbit', 'data', 'Kita hitung pakai makanan sehari-hari.', '#gizi #personaltrainer', 'coach'],
  ['Masukan dari coach yang coba XNK Coach', 0, '05:00', ['instagram', 'tiktok'], 'siap', 'built', 'Masukan dari coach lain lebih berguna daripada tebakanku sendiri.\n\nIni sebagian isinya, dan semuanya aku kerjain.\n\nCoba gratis 14 hari di xnkcoach.id/daftar', '#personaltrainer #coachpt #ptindonesia'],
  ['Takut ribet pindah? Gampang kok', 2, '19:00', ['instagram', 'tiktok'], 'draf', 'built', 'Mikir "ribet ya pindah ke aplikasi baru?" Wajar banget.', '#personaltrainer'],
  ['Update minggu ini', 3, '08:00', ['threads'], 'draf', 'process', 'Minggu ini aku kerjain semua masukan coach.', ''],
  ['Kamus XNK: Process', 9, '19:00', ['instagram', 'threads'], 'ide', 'process', '', ''],
  ['Kenapa 45 menit cukup?', null, '', ['instagram'], 'ide', 'data', '', '', 'coach'],
];

/** One real paper, as Europe PMC answers (doi 10.1136/bjsports-2017-097608; abstract shortened to the sentences used). */
const PAPER = { doi: '10.1136/bjsports-2017-097608', title: 'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults.', authorString: 'Morton RW, Murphy KT, McKellar SR.', pubYear: '2018',
  journalInfo: { journal: { medlineAbbreviation: 'Br J Sports Med' } }, pubTypeList: { pubType: ['Meta-Analysis', 'Systematic Review'] }, isOpenAccess: 'Y', citedByCount: 900,
  abstractText: 'Data from 49 studies with 1863 participants showed that dietary protein supplementation significantly increased changes in strength and muscle size during prolonged resistance exercise training. Protein supplementation beyond total protein intakes of 1.62 g/kg/day resulted in no further gains in fat-free mass.' };
/** Another real one (doi 10.1024/0300-9831/a000543), not in the starter set: the paper that gets added by its link. */
const PAPER2 = { doi: '10.1024/0300-9831/a000543', title: 'Effect of branched-Chain Amino Acid Supplementation on Muscle Soreness following Exercise: A Meta-Analysis.', authorString: 'Fedewa MV, Spencer SO, Williams TD.', pubYear: '2019',
  journalInfo: { journal: { medlineAbbreviation: 'Int J Vitam Nutr Res' } }, pubTypeList: { pubType: ['Meta-Analysis'] }, isOpenAccess: 'N', citedByCount: 40,
  abstractText: 'The cumulative results of 37 effects gathered from 8 studies published between 2007 and 2017 indicated that BCAA supplementation reduced DOMS following exercise training. A large decrease in DOMS occurs following BCAA supplementation after exercise compared to a placebo supplement.' };
const [B1, B2] = PAPER2.abstractText.split(/(?<=training\.) /);
const [Q1, Q2] = PAPER.abstractText.split(/(?<=training\.) /);
/** A carousel in the shape that was asked for (konten/formula.js): the slides of "Bentuk carousel", each with words of its kind. */
function formulaReply(body) {
  const pics = [...((body.split('Gambar potongan yang ada')[1] || '').split('\\n')[0]).matchAll(/\\"([^"\\]+)\\"/g)].map(m => m[1]), scr = [...((body.split('Layar aplikasi yang ada')[1] || '').split('\\n')[0]).matchAll(/\\"([^"\\]+)\\"/g)].map(m => m[1]);
  const hook = (/Slide 1: headline persis \\"([^"\\]+)/.exec(body) || [])[1], T = ['Protein berapa, cukup?', 'Segini udah cukup', 'Lebih itu boros', 'Bagi ke tiap makan', 'Kamu sudah berapa gram?'];
  const P = { quiz: ['1 g per kg', '1,6 g per kg*', '3 g per kg'], step: ['0,8 g: belum latihan', '1,6 g: yang latihan beban*', '2 g: tambahannya kecil'], table: ['Makan | Gram | Total', '3 kali | 32 g | 96', '4 kali | 24 g | 96'], chart: ['Studi: 49', 'Gram: 1,62 g'], vs: ['Salah: Whey dulu', 'Benar: Makan dulu'], list: ['Telur di sarapan', 'Ayam di siang', 'Tempe di malam'], pick: ['Jarang masak → Telur rebus', 'Waktunya mepet → Whey'], study: ['49: studi', '1863: orang'], chat: ['Klien: Coach, besok jam berapa?', 'Aku: Jam 5 atau jam 7', 'Klien: Jam 6 nggak bisa?', 'Aku: Udah ada orang'] };
  return JSON.stringify({ title: 'Protein secukupnya', slides: [...body.matchAll(/\d+\. layout \\"(\w+)\\"/g)].map((m, i) => ({ layout: m[1], headline: i ? T[i % 5] : hook || T[0], body: m[1] === 'chat' ? '' : ['Makin banyak belum tentu makin besar.', 'Itu untuk sehari, dari semua makanan.'][i % 2], joke: 'segini doang?', pic: pics[i % (pics.length || 1)] || '', screen: scr[i % (scr.length || 1)] || '', paper: P[m[1]] && m[1] !== 'chat' ? 1 : 0, points: P[m[1]] || [] })) });
}
/** What the fake AI writes, told apart by the prompt. */
function reply(body) {
  if (/mengganti istilah sulit/.test(body)) {   // T-4064
    const m = /Slide ini:\\n(\{.*?\})\\n\\nGanti/.exec(body); if (!m) return null;
    const easy = t => [['Digabung jadi satu hasil', 'Semuanya dihitung bareng'], ['tambahan ototnya tidak makin besar', 'ototnya nggak nambah lagi'], ['RIR', 'sisa tenaga'], ['hipertrofi', 'otot membesar']].reduce((a, x) => a.split(x[0]).join(x[1]), t), d = JSON.parse(JSON.parse('"' + m[1] + '"'));
    return JSON.stringify({ headline: easy(d.headline), body: easy(d.body), points: d.points.map(easy) });
  }
  if (/coach senior yang skeptis/.test(body)) return JSON.stringify({ kritik: [   // T-4070
    { kalimat: 'Sekitar 1,6 g per kg berat badan sehari sudah cukup', debat: 'Atlet kan butuh lebih dari itu, jangan disamaratakan.', jawab: 'Di gabungan 49 studi, tambahan otot berhenti di sekitar 1,6 g per kg sehari.', ubah: 'Buat kebanyakan orang yang latihan beban, segitu sudah cukup', riset: 1 },
    { kalimat: 'Makanan biasa juga cukup', debat: 'Whey jauh lebih cepat diserap.', jawab: 'Whey diserap 90 persen lebih cepat.', ubah: 'Pakai whey kalau kamu tidak sempat makan', riset: 0 }] });
  if (/menyusun alur/.test(body) && /Pola yang penulis pilih/.test(body)) return JSON.stringify({ alur: ['Banyak yang kira lari tiap hari paling cepat.', 'Padahal badan juga butuh hari santai.', 'Jadi selingi lari dengan jalan.'], hook: [{ gaya: 'opini', teks: 'Lari tiap hari itu boros' }, { gaya: 'tanya', teks: 'Lari segini, cukup nggak?' }, { gaya: 'opini', teks: 'Lari terus itu melelahkan' }] });
  if (/mencari riset/.test(body)) return /booking|jadwal/i.test(body.split('Ide:')[1] || '') ? '{"searches":[]}' : '{"searches":[[["protein intake"],["resistance training"]]]}';
  if (/membaca abstrak/.test(body)) {
    if (/branched-Chain/.test(body) && !/\[2\]/.test(body)) return JSON.stringify({ papers: [{ n: 1, topic: 'suplemen', answer: 'BCAA setelah latihan mengurangi pegal dibanding plasebo, dari gabungan 8 studi.', quotes: [B1, B2], studies: 8, studiesQuote: B1 }] });
    const n = Number((/\[(\d+)\] A systematic review, meta-analysis and meta-regression of the effect of protein/.exec(body) || [0, 1])[1]);
    return JSON.stringify({ papers: [{ n, topic: 'protein', answer: 'Di atas 1,6 g per kg sehari, tambahan otot tidak makin besar.', quotes: [Q1, Q2], studies: 49, studiesQuote: Q1 }] });
  }
  if (/2 pertanyaan pendek/.test(body)) return '{"questions":["Pernah ada yang tanya kamu soal protein?","Dulu kamu sendiri makan protein berapa banyak?"]}';
  if (/membagi satu topik|"bagian"/.test(body)) return JSON.stringify({ bagian: [['Takarannya dulu', 'Berapa gram protein sehari yang cukup'], ['Cara baginya', 'Membagi protein ke tiap makan'], ['Kalau kurang', 'Makanan murah yang proteinnya tinggi']].map(x => ({ judul: x[0], ide: x[1] })) });
  if (/menulis carousel/.test(body) && /Bentuk carousel:/.test(body)) return formulaReply(body);
  if (/menulis carousel/.test(body) && /Jenis: Coach/.test(body)) {
    const pic = t => ((body.split(t + ' yang ada')[1] || '').match(/\): \\"([^"\\]+)\\"/) || [])[1] || '';
    return JSON.stringify({ title: 'Protein secukupnya', slides: [['photo', 'Makin banyak protein, makin besar?', 'ternyata ada batasnya', '', pic('Foto')], ['pic', 'Habis lihat harga whey', 'pura-pura nggak lihat', '', pic('Meme')], ['number', '49 studi', '', 'Digabung jadi satu hasil, isinya 1.863 orang yang latihan beban.'], ['number', '1,6 g', '', 'protein per kg berat badan sehari. Di atas itu, tambahan ototnya tidak makin besar.', '', 1], ['vs', '', '', '', '', 0, ['Mitos: Whey itu wajib', 'Fakta: Makanan biasa juga cukup']], ['end', 'Punyamu berapa gram?', 'tulis di komentar']]
      .map(x => ({ layout: x[0], headline: x[1], hand: x[2], body: x[3] || '', pic: x[4] || '', paper: x[5] || 0, points: x[6] || [] })) });
  }
  if (/menulis carousel/.test(body)) {
    const n = Number((/Jumlah slide: (\d+)/.exec(body) || [0, 6])[1]);
    const S = [['phone', 'Klien booking sendiri', 'tanpa chat', 'Jadwal klien'], ['number', '7 chat', 'untuk satu jadwal'], ['title', 'Jam kosong kelihatan sendiri, klien tinggal pilih', 'beres'], ['phone', 'Aku tinggal buka jadwal', 'semua ada di sini', 'Beranda coach'], ['title', 'Waktuku balik ke latihan', 'bukan ke chat'], ['title', 'Sesi pindah? Klien geser sendiri', ''], ['title', 'Satu aplikasi', ''], ['title', 'Semua coach bisa', ''], ['title', 'Coba dulu', '']];
    return JSON.stringify({ title: 'Booking tanpa chat', slides: S.slice(0, n - 1).concat([['end', 'COBA GRATIS 14 HARI', 'lalu gratis untuk 3 klien']]).map(x => ({ layout: x[0], headline: x[1], hand: x[2], screen: x[3] || '' })) });
  }
  const coach = /Jenis: Coach/.test(body);
  if (/mencari sudut pandang/.test(body)) return JSON.stringify({ sudut: [{ dugaan: 'Kardio harus tiap hari', sudut: 'Menurutku kardio tiap hari itu boros waktu buat kebanyakan orang', riset: 1 }, { dugaan: 'Pegal tandanya latihan berhasil', sudut: 'Menurutku pegal bukan nilai rapor latihanmu', riset: 2 }, { dugaan: 'Gym cuma buat yang sudah kuat', sudut: 'Menurutku malu di gym itu wajar, semua orang pernah', riset: 0 }] });
  if (/menyusun alur/.test(body)) return JSON.stringify(coach ? { alur: ['Banyak yang kira makin banyak protein, makin cepat besar.', 'Padahal di atas takaran tertentu, tambahan ototnya tidak makin besar.', 'Jadi cukupkan dulu takaranmu, sisanya taruh di latihan.'], hook: [{ gaya: 'opini', teks: 'Protein segunung itu boros' }, { gaya: 'tanya', teks: 'Protein segini, cukup nggak?' }, { gaya: 'cerita', teks: 'Klienku minum whey tiga kali' }] }
    : { alur: ['Coach kira atur jadwal memang harus lewat chat.', 'Padahal klien bisa pilih jam kosong sendiri.', 'Coba buka jadwalmu, biar klien yang pilih.'], hook: [{ gaya: 'opini', teks: 'Chat jadwal itu buang waktu' }, { gaya: 'tanya', teks: 'Masih atur jadwal lewat chat?' }] });
  if (/SATU kalimat jadi pengalaman/.test(body)) return '{"kalimat":"Di klienku, whey cuma dipakai kalau tidak sempat makan."}';
  if (/memendekkan judul/.test(body)) return '{"titles":["Klien tinggal pilih jam"]}';
  if (/pemeriksa fakta/.test(body) && /Fakta: Makanan biasa juga cukup/.test(body)) { const n = Number((/(\d+)\. (?:Slide \d+: )?\\?"?Fakta: Makanan biasa/.exec(body) || [0, 1])[1]); return JSON.stringify({ baris: [{ n, klaim: true, bukti: '', janggal: false, ganti: 'Fakta: Yang penting totalnya' }], lompat: 0, kenapa: '' }); }
  if (/pemeriksa fakta/.test(body) && /Aku tinggal buka jadwal/.test(body)) return '{"baris":[{"n":1,"klaim":false,"bukti":"","janggal":false,"ganti":""}],"lompat":0}';
  if (/pemeriksa fakta/.test(body)) return '{"baris":[{"n":1,"klaim":false,"bukti":"","janggal":false,"ganti":""}]}';
  if (/menulis ulang SATU/.test(body)) return '{"headline":"Klien pilih jam sendiri","hand":"aku tinggal latih"}';
  if (/menulis caption/.test(body) && /Jenis: Coach/.test(body)) return JSON.stringify({ caption: 'Protein itu penting, tapi ada batasnya.\n\nSekitar 1,6 g per kg berat badan sehari sudah cukup buat kebanyakan orang yang latihan beban.\n\nPunyamu berapa gram?', pendek: 'Kebutuhan protein ada batasnya. Hitung dulu punyamu, berapa gram sehari?', cari: ['berat badan', 'latihan beban', 'diet kilat'], hashtags: '#protein #latihanbeban #gym' });
  if (/menulis caption/.test(body)) return JSON.stringify({ caption: 'Dulu satu jadwal bisa tujuh chat.\n\nSekarang klienku pilih jam sendiri, aku tinggal datang.\n\nCoba gratis di xnkcoach.id/daftar', pendek: 'Klienku pilih jam sendiri, aku tinggal datang. Coba gratis di xnkcoach.id/daftar', cari: ['jadwal'], hashtags: '#personaltrainer #coachpt #ptindonesia' });
  if (/post Threads/.test(body)) return '{"threads":"Kalian masih atur jadwal klien lewat chat? Aku dulu juga. Berapa chat biasanya untuk satu sesi?","pembuka":["Chat jadwal itu melelahkan, jujur aja.","Siapa yang ngatur jadwal sambil makan malam?"],"balasan":"Rekorku tujuh chat untuk satu sesi. Kamu berapa?"}';
  if (/editor gaya/.test(body)) return '{"ok":false,"issues":["Kalimat kedua agak kaku."]}';
  return null;
}

/** App screens: the real ones of tools/layar-shot.js from LAYAR_DIR, else one grey picture for all of them. */
const GREY = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/wAALCABUACcBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/AN2iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiv/Z', 'base64');
function layar(n) {
  const f = process.env.LAYAR_DIR && path.join(process.env.LAYAR_DIR, path.basename(n));
  if (f && fs.existsSync(f)) return fs.readFileSync(f);
  const { LIST } = require(path.join(HERE, 'konten', 'layar.js'));
  return n === 'index.json' ? JSON.stringify({ v: 'dev', keys: LIST.map(x => x.key), spot: { 'c-program': [62, 20] } }) : LIST.some(x => n.replace(/(-s)?\.jpg$/, '') === x.key) ? GREY : null;
}
let ENG = null;
const engine0 = () => ENG || (ENG = createEngine(gsSource(), { store: createMemoryStore() }));
/** Content inside the apps: published tips, one draft, one changed exercise, one changed template. */
const ISI = [
  ['tip', '', { tipe: 'tips', untuk: 'semua', judul: 'Protein cukup, otot lebih mudah terbentuk', isi: 'Usahakan 1,6 g protein per kg berat badan sehari. Bagi ke 3 sampai 4 kali makan.', url: '', kategori: 'Gizi', sumber: 'Morton dkk., British Journal of Sports Medicine, 2018 (meta-analisis)', sampai: '' }, true],
  ['tip', '', { tipe: 'pengumuman', untuk: 'coach', judul: 'Poster jam kosong bisa per bulan', isi: 'Buka Coach, Profil, lalu Poster. Pilih hari, minggu, atau bulan.', url: '', kategori: 'Aplikasi', sumber: '', sampai: '' }, true],
  ['tip', '', { tipe: 'video', untuk: 'klien', judul: 'Cara catat latihan sendiri', isi: '', url: 'https://xnkcoach.id/', kategori: 'Aplikasi', sumber: '', sampai: '' }, false],
  ['gerakan', '0025', { n: 'Barbell Bench Press', c: ['Lie on the bench with your eyes under the bar.', 'Lower the bar to your mid chest.', 'Press back up until your arms are straight.'] }, true],
];
async function seedApp(ask, tok) {
  for (const [i, x] of ISI.entries()) { const r = await ask(tok, 'kontenAppSave', { id: 'dev-isi-' + i, kind: x[0], ref: x[1], data: x[2] }); if (x[3]) await ask(tok, 'kontenAppPublish', r.id); }
}

async function start(port, o) {
  const SCH = 'kontendev' + port;   // one schema per port, so checks can run side by side
  const postgres = require('postgres');
  const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {}, connection: { search_path: SCH } });
  await sql.unsafe('drop schema if exists ' + SCH + ' cascade'); await sql.unsafe('create schema ' + SCH);
  await applySql(sql, 'set search_path to ' + SCH + ';\n' + fs.readFileSync(path.join(HERE, 'adapters', 'hq.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'adapters', 'konten.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'adapters', 'konten-app.sql'), 'utf8'));
  await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(hash('123456'))}), ('CONTENT_HELPER_HASH', ${sql.json(hash('654321'))})`;
  const store = new Map(), pushes = [];
  const files = { put: async (t, f) => { store.set(f.id, f); }, get: async (t, id) => { const f = store.get(id); return f ? { bytes: f.bytes, type: f.type } : null; }, trash: async (t, id) => { store.delete(id); }, purgeTrash: async () => 0 };
  files.publicBase = t => 'http://localhost:' + port + '/storage/v1/object/public/xnk-public/' + t + '/d/';
  const eng = engine0();   // the coach engine's own checks and previews, without any coach's data (T-3554)
  const app = createKontenApp({ sql, files, coaches: async () => 12, run: (fn, args, layer) => eng.instance({ tenant: '_', sheets: {}, props: {}, cache: {}, layer }).lookup(fn)(...args) });
  const ai = fakeAi({ [GEM(1)]: { tier: 'paid' }, [GEM(2)]: { tier: 'free' }, [GROQ(1)]: { tier: 'free' } }, reply);
  const K = createKonten({ app, riset: require(path.join(HERE, 'adapters', 'konten-riset.js')), papers: require(path.join(HERE, 'adapters', 'konten-papers.js')), sql, files, rules: require(path.join(HERE, 'konten', 'rules.js')), write: require(path.join(HERE, 'adapters', 'konten-write.js')),
    web: async (u) => { const x = (o && o.web || {})[u]; if (!x) throw new Error('no network'); return new Response(x, { headers: { 'content-type': 'image/png' } }); },
    ai: { makeEngine: Ai.makeEngine, names: Ai.aiName, encKey: crypto.randomBytes(32).toString('base64'), fetch: (u, i) => (/ebi\.ac\.uk/.test(u) ? Promise.resolve(new Response(JSON.stringify({ resultList: { result: [/query=DOI/.test(u) ? PAPER2 : PAPER] } }))) : ai(u, i)) },
    pushKey: 'B' + 'x'.repeat(86), send: async (m) => { pushes.push(m); console.log('push →', m.payload.title, m.payload.body); return 'ok'; } });
  const ask = async (tok, fn, ...a) => { const r = await K.handle(JSON.stringify({ fn, args: fn === 'kontenLogin' ? a : [tok].concat(a) })); if (!r.ok) throw new Error(fn + ': ' + r.error); return r.data; };
  const tok = (await ask('', 'kontenLogin', '123456')).token;
  if (!(o && o.empty)) for (const [i, p] of POSTS.entries()) await ask(tok, 'kontenSave', { cid: 'dev' + i, title: p[0], day: p[1] === null ? '' : day(p[1]), time: p[2], networks: p[3], status: p[4], pillar: p[5], caption: p[6], hashtags: p[7], notes: '', kind: p[8] || 'xnk' });
  if (!(o && o.empty)) await ask(tok, 'kontenStyleSave', { nama: '@jiz.dan', suara: '"aku", santai, seperti teman di gym', pembaca: '"kamu"', emoji: 'satu', panjang: 'pendek' }, 'coach');
  if (!(o && o.empty)) await seedApp(ask, tok);
  const engine = 'http://localhost:' + port + '/functions/v1/xnk-engine/', st = { down: false, slow: Number(process.env.KONTEN_DEV_SLOW || 0) };
  const TYPE = { '.wasm': 'application/wasm', '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/functions/v1/xnk-engine/konten' && req.method === 'POST') {
      let body = ''; for await (const ch of req) body += ch;
      if (st.slow) await new Promise(r => setTimeout(r, st.slow));
      if (st.down) { res.writeHead(502); res.end('down'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(await K.handle(body))); return;
    }
    if (u.pathname.startsWith('/storage/')) { const x = store.get(u.pathname.split('/').pop()); res.writeHead(x ? 200 : 404, { 'content-type': x ? x.type : 'text/plain' }); res.end(x ? Buffer.from(x.bytes) : ''); return; }
    if (u.pathname.startsWith('/layar/')) { const x = layar(u.pathname.slice(7)); res.writeHead(x ? 200 : 404, { 'content-type': /json$/.test(u.pathname) ? 'application/json' : 'image/jpeg' }); res.end(x || ''); return; }
    const f = kontenFiles({ engine }).files[u.pathname === '/' ? 'index.html' : u.pathname.slice(1)];   // built per request: edit and reload
    if (!f) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': TYPE[path.extname(u.pathname) || '.html'] || 'text/plain', 'cache-control': 'no-store' }); res.end(f);
  });
  await new Promise(r => server.listen(port, r));
  return { sql, ask, tok, st, pushes, tick: () => K.tick(), url: 'http://localhost:' + port + '/', stop: async () => { server.closeAllConnections(); server.close(); await sql.unsafe('drop schema if exists ' + SCH + ' cascade'); await sql.end(); } };
}
module.exports = { start, day, KEYS: [GEM(1), GROQ(1), GEM(2)] };

if (require.main === module) {
  if (!process.env.XNK_PG_URL) { console.error('Set XNK_PG_URL (a local Postgres).'); process.exit(1); }
  start(Number(process.argv[2]) || 8791).then(d => console.log('XNK Konten dev: ' + d.url + '  (PIN 123456)'));
}

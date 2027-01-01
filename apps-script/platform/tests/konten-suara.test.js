'use strict';
// The owner's own words (Phase AV, T-3950…T-3952): adapters/konten-suara.js and the WhatsApp reader konten/wa.js. Pure.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const S = require('../adapters/konten-suara.js'), W = require('../konten/wa.js'), Wr = require('../adapters/konten-write.js');
const row = (id, text, o) => Object.assign({ id, kind: 'both', use: 'caption', origin: 'tempel', text, before: '', ask: '', active: true }, o);

test('whatsapp: Android, iPhone and copied lines; only the picked name comes out', () => {
  const chats = [
    '12/12/26, 10.11 - Pesan dan panggilan dienkripsi secara end-to-end.\n12/12/26, 10.12 - Zan: Santai aja, minggu ini kita turunin bebannya dulu ya\n12/12/26, 10.13 - Budi Klien: rahasia aku lagi sakit maag parah coach\n12/12/26, 10.14 - Zan: <Media tidak disertakan>',
    '\u200e[12/12/26 10.12.01] Zan: Santai aja, minggu ini kita turunin bebannya dulu ya\n\u200e[12/12/26 10.13.01] Budi Klien: rahasia aku lagi sakit maag parah coach\n[12/12/26, 10:14:01\u202fAM] Zan: \u200eimage omitted',
    '[10.12, 12/12/2026] Zan: Santai aja, minggu ini kita turunin bebannya dulu ya\n[10.13, 12/12/2026] Budi Klien: rahasia aku lagi sakit maag parah coach',
    '12/12/2026 10:12 AM - Zan: Santai aja, minggu ini kita turunin bebannya dulu ya\n12/12/2026 10:13 AM - Budi Klien: rahasia aku lagi sakit maag parah coach'];
  for (const c of chats) {
    const l = W.read(c); assert.deepEqual(W.names(l).sort(), ['Budi Klien', 'Zan'], c);
    assert.deepEqual(W.of(l, 'Zan'), ['Santai aja, minggu ini kita turunin bebannya dulu ya']);
  }
  const l = W.read('1/1/27, 08.00 - Zan: jujur ya aku juga pernah\n1/1/27, 08.00 - Zan: malas latihan dua minggu\nterus balik lagi pelan-pelan\n1/1/27, 08.01 - Ani: oke\n1/1/27, 08.02 - Zan: oke siap');
  assert.deepEqual(W.of(l, 'Zan'), ['jujur ya aku juga pernah\nmalas latihan dua minggu\nterus balik lagi pelan-pelan'], 'a burst is one text, a short answer drops out');
  assert.deepEqual(W.read('Halo, ini bukan chat: cuma teks'), []);
});
test('whatsapp: the zip of an iPhone, stored or packed', async () => {
  const text = '[12/12/26 10.12.01] Zan: halo semua apa kabar hari ini';
  for (const way of [0, 8]) {
    const data = way ? zlib.deflateRawSync(Buffer.from(text)) : Buffer.from(text), name = Buffer.from('_chat.txt'), h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(way, 8); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(way, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(name.length, 28);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(30 + name.length + data.length, 16);
    const z = Buffer.concat([h, name, data, c, name, e]); assert.equal(await W.unzip(z.buffer.slice(z.byteOffset, z.byteOffset + z.length)), text);
  }
  await assert.rejects(W.unzip(new ArrayBuffer(40)), /tidak bisa dibaca/);
});
test('whatsapp: a zip as phones write it: any name, photos and another .txt beside the chat, only the chat is read', async () => {
  const text = '12/12/26 10.12 - Zan: halo semua apa kabar hari ini', py = "import zipfile,sys,io\nb=io.BytesIO()\nz=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED)\nz.writestr('IMG-1.jpg',b'x'*300000,zipfile.ZIP_STORED)\nz.writestr('catatan.txt','bukan chat')\nz.writestr('Chat WhatsApp dengan Budi.txt'," + JSON.stringify(text) + ")\nz.close()\nsys.stdout.buffer.write(b.getvalue())";
  const z = require('node:child_process').execFileSync('python3', ['-c', py], { maxBuffer: 1e7 });
  let most = 0; const f = new Blob([z]), cut = f.slice.bind(f); f.slice = (a, b) => { most = Math.max(most, (b === undefined ? f.size : b) - a); return cut(a, b); };
  assert.equal(await W.open(f), text); assert.ok(most < 70000, 'the photos are not loaded: ' + most);
  assert.equal(await W.open(new Blob([text])), text, 'a plain .txt still opens');
});
test('pasted texts: --- or two empty lines between them, one empty line belongs to the text', () => {
  assert.deepEqual(W.split('satu dua tiga\n\nempat lima\n---\nenam tujuh delapan\n\n\nsembilan sepuluh sebelas'), ['satu dua tiga\n\nempat lima', 'enam tujuh delapan', 'sembilan sepuluh sebelas']);
  assert.deepEqual(W.split('  '), []);
});

test('stored clean: no numbers, links, addresses; a chat also without the name of a client', () => {
  const t = S.clean('Kak Budi, hubungi 0812-3456-7890 atau a@b.com https://x.id/y. Coba 3 set 12 rep', 'wa');
  assert.ok(!/Budi|7890|@|http/.test(t), t); assert.match(t, /3 set 12 rep/);
});
test('samples: the right use and subject first, at most 5, mixed sources, off ones never', () => {
  const l = []; for (let i = 0; i < 8; i++) l.push(row('c' + i, 'caption nomor ' + i + ' soal apa saja yang lewat di kepala', {}));
  l.push(row('p', 'protein itu nggak usah dibikin ribet, makan telur juga jadi', { use: 'chat', origin: 'wa' }), row('q', 'protein paling sering ditanya klien baru', { use: 'cerita', origin: 'wawancara' }), row('off', 'protein protein protein', { active: false }));
  const got = S.pick(l, { kind: 'coach', use: 'caption', idea: 'Protein telur cukup nggak?' });
  assert.equal(got.length, 5); assert.ok(got.some(x => x.id === 'p') && got.some(x => x.id === 'q') && !got.some(x => x.id === 'off')); assert.equal(got.filter(x => x.origin === 'tempel').length, 3);
  assert.ok(S.pick(Array.from({ length: 9 }, (_, i) => row('l' + i, 'kata '.repeat(290))), { use: 'caption', idea: '' }).reduce((n, x) => n + x.text.length, 0) <= 2500);
});
test('habits: measured, and only with enough text', () => {
  assert.equal(S.habits([row('a', 'aku cuma satu')]), null);
  const h = S.habits(Array.from({ length: 6 }, (_, i) => row('h' + i, 'Aku nggak buru-buru sih. Pelan aja dulu, nggak apa-apa. Nanti juga naik sendiri kok.')));
  assert.equal(h.self, 'aku'); assert.equal(h.casual[0], 'nggak'); assert.ok(h.length > 3 && h.length < 6, String(h.length));
});
test('AI talk is named, unless the owner really talks like that', () => {
  const ai = 'Latihan bukan sekadar angkat beban. Ini tidak hanya soal otot, tetapi juga mental.';
  assert.match(S.voiceCheck([], { caption: ai })[0], /bukan sekadar, tidak hanya/);
  assert.ok(!/bukan sekadar/.test(S.voiceCheck([row('a', 'bukan sekadar omongan ya')], { caption: ai })[0]));
  assert.deepEqual(S.voiceCheck([], { caption: 'Pelan aja.\n\nSumber: A — B. Di era modern' }), [], 'the reference is not the owner’s text');
});

test('lessons: reworded lines are pairs; untouched text and commas teach nothing', () => {
  const ai = { caption: 'Protein itu sangat penting bagi tubuh Anda. Cukup makan telur setiap hari. Simpan post ini.', slides: ['Makin banyak protein makin besar?', 'Hitung punyamu dulu'] };
  assert.deepEqual(S.lessons(ai, { caption: ai.caption.replace('. Cukup', '.\n\ncukup') + '\n\nSumber: X 2018' }), []);
  const l = S.lessons(ai, { caption: 'Protein itu penting, tapi santai aja. Cukup makan telur setiap hari. Simpan post ini.', slides: [{ headline: 'Banyak protein, makin gede?', points: [] }, { headline: 'Hitung punyamu dulu' }] });
  assert.deepEqual(l.map(x => [x.use, x.before, x.text]), [['caption', 'Protein itu sangat penting bagi tubuh Anda', 'Protein itu penting, tapi santai aja'], ['slide', 'Makin banyak protein makin besar?', 'Banyak protein, makin gede?']]);
  assert.deepEqual(S.lessons(null, { caption: 'Teks lama yang asalnya tidak diketahui sama sekali ya' }), [], 'from before: not known');
  assert.deepEqual(S.lessons({}, { caption: 'Teks ini diketik helper dari awal sampai akhir, beneran.' }), [], 'a missing part is not known');
  const own = S.lessons({ caption: '' }, { caption: 'Ini aku ketik sendiri dari awal sampai akhir, beneran.' }); assert.deepEqual([own.length, own[0].before], [1, '']);
});

test('earlier AI versions are not the owner’s writing, and a helper’s typing makes a text unknown', () => {
  const two = S.addVersion(S.addVersion({ caption: '' }, { caption: 'Versi satu dari mesin soal protein.\n\nSumber: X' }), { caption: 'Versi dua dari mesin soal protein.' });
  assert.deepEqual(S.lessons(two, { caption: 'Versi satu dari mesin soal protein.' }), []);
  const old = { caption: '', threads: '' };
  assert.deepEqual(Object.keys(S.keepKnown({ caption: 'Teks dari AI di sini.', threads: '' }, old, { caption: 'Teks dari AI di sini.', threads: 'aku helper yang ngetik' })), ['caption']);
});

test('prompts carry the voice; a sample is never proof for a claim', () => {
  const list = [row('a', 'Creatine bikin otot naik 9 kg, percaya deh sama aku', {}), row('e', 'Santai aja', { before: 'Harap tenang', origin: 'edit' })];
  const p = { kind: 'coach', idea: 'creatine', title: '', style: '', voices: list, voice: S.voiceText(list, { kind: 'coach', use: 'caption', idea: 'creatine' }), sources: [] };
  const s = Wr.captionPrompt(p).system; assert.match(s, /percaya deh/); assert.match(s, /JANGAN ambil fakta/); assert.match(s, /"Harap tenang" → penulis: "Santai aja"/);
  assert.ok(Wr.factCheck(Object.assign({}, p, { caption: 'Creatine bikin otot naik 9 kg' })).some(x => /Angka tanpa sumber: 9/.test(x)));
  assert.equal(Wr.judge(p, ['Creatine bikin otot naik 9 kg'], [{ n: 1, klaim: true, bukti: 'Creatine bikin otot naik 9 kg' }])[0].bad, true);
});

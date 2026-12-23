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
const Ai = require(path.join(HERE, 'adapters', 'konten-ai.js'));
const { fakeAi, GEM, GROQ } = require(path.join(HERE, 'tests', 'fake-ai.js'));
const { applySql } = require(path.join(HERE, 'tests', 'pg-schema.js'));
const { kontenFiles } = require(path.join(__dirname, 'build-konten.js'));
const day = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const hash = (pin) => { const salt = crypto.randomBytes(12).toString('hex'); return { salt, hash: crypto.createHash('sha256').update(salt + ':' + pin).digest('base64url') }; };

/** Sample posts, all days counted from today. */
const POSTS = [
  ['Dua coach coba, ini hasilnya', -6, '19:00', ['instagram', 'tiktok'], 'terbit', 'built', 'Dua coach sudah coba.\n\nIni yang mereka pakai tiap hari.', '#personaltrainer #coachpt'],
  ['Satu porsi nasi itu berapa kalori?', -2, '12:00', ['instagram'], 'terbit', 'data', 'Kita hitung pakai makanan sehari-hari.', '#gizi #personaltrainer'],
  ['Masukan dari coach yang coba XNK Coach', 0, '05:00', ['instagram', 'tiktok'], 'siap', 'built', 'Masukan dari coach lain lebih berguna daripada tebakanku sendiri.\n\nIni sebagian isinya, dan semuanya aku kerjain.\n\nCoba gratis 14 hari di xnkcoach.id/daftar', '#personaltrainer #coachpt #ptindonesia'],
  ['Takut ribet pindah? Gampang kok', 2, '19:00', ['instagram', 'tiktok'], 'draf', 'built', 'Mikir "ribet ya pindah ke aplikasi baru?" Wajar banget.', '#personaltrainer'],
  ['Update minggu ini', 3, '08:00', ['threads'], 'draf', 'process', 'Minggu ini aku kerjain semua masukan coach.', ''],
  ['Kamus XNK: Process', 9, '19:00', ['instagram', 'threads'], 'ide', 'process', '', ''],
  ['Kenapa 45 menit cukup?', null, '', ['instagram'], 'ide', 'data', '', ''],
];

/** What the fake AI writes, told apart by the prompt. */
function reply(body) {
  if (/menulis carousel/.test(body)) {
    const n = Number((/Jumlah slide: (\d+)/.exec(body) || [0, 6])[1]);
    const S = [['phone', 'Klien booking sendiri', 'tanpa chat', 'Jadwal klien'], ['number', '7 chat', 'untuk satu jadwal'], ['title', 'Jam kosong kelihatan, klien tinggal pilih', 'beres'], ['phone', 'Aku tinggal buka jadwal', 'semua ada di sini', 'Beranda coach'], ['title', 'Waktuku balik ke latihan', 'bukan ke chat'], ['title', 'Sesi pindah? Klien geser sendiri', ''], ['title', 'Satu aplikasi', ''], ['title', 'Semua coach bisa', ''], ['title', 'Coba dulu', '']];
    return JSON.stringify({ title: 'Booking tanpa chat', slides: S.slice(0, n - 1).concat([['end', 'COBA GRATIS 14 HARI', 'lalu gratis untuk 3 klien']]).map(x => ({ layout: x[0], headline: x[1], hand: x[2], screen: x[3] || '' })) });
  }
  if (/menulis ulang SATU/.test(body)) return '{"headline":"Klien pilih jam sendiri","hand":"aku tinggal latih"}';
  if (/menulis caption/.test(body)) return JSON.stringify({ caption: 'Dulu satu jadwal bisa tujuh chat.\n\nSekarang klienku pilih jam sendiri, aku tinggal datang.\n\nCoba gratis di xnkcoach.id/daftar', hashtags: '#personaltrainer #coachpt #ptindonesia' });
  if (/post Threads/.test(body)) return '{"threads":"Kalian masih atur jadwal klien lewat chat? Aku dulu juga. Berapa chat biasanya untuk satu sesi?"}';
  if (/editor gaya/.test(body)) return '{"ok":false,"issues":["Kalimat kedua agak kaku."]}';
  return null;
}

async function start(port, o) {
  const SCH = 'kontendev' + port;   // one schema per port, so checks can run side by side
  const postgres = require('postgres');
  const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {}, connection: { search_path: SCH } });
  await sql.unsafe('drop schema if exists ' + SCH + ' cascade'); await sql.unsafe('create schema ' + SCH);
  await applySql(sql, 'set search_path to ' + SCH + ';\n' + fs.readFileSync(path.join(HERE, 'adapters', 'hq.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'adapters', 'konten.sql'), 'utf8'));
  await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(hash('123456'))}), ('CONTENT_HELPER_HASH', ${sql.json(hash('654321'))})`;
  const store = new Map(), pushes = [];
  const files = { put: async (t, f) => { store.set(f.id, f); }, get: async (t, id) => { const f = store.get(id); return f ? { bytes: f.bytes, type: f.type } : null; }, trash: async (t, id) => { store.delete(id); }, purgeTrash: async () => 0 };
  const K = createKonten({ sql, files, rules: require(path.join(HERE, 'konten', 'rules.js')), write: require(path.join(HERE, 'adapters', 'konten-write.js')),
    ai: { makeEngine: Ai.makeEngine, names: Ai.aiName, encKey: crypto.randomBytes(32).toString('base64'), fetch: fakeAi({ [GEM(1)]: { tier: 'paid' }, [GEM(2)]: { tier: 'free' }, [GROQ(1)]: { tier: 'free' } }, reply) },
    pushKey: 'B' + 'x'.repeat(86), send: async (m) => { pushes.push(m); console.log('push →', m.payload.title, m.payload.body); return 'ok'; } });
  const ask = async (tok, fn, ...a) => { const r = await K.handle(JSON.stringify({ fn, args: fn === 'kontenLogin' ? a : [tok].concat(a) })); if (!r.ok) throw new Error(fn + ': ' + r.error); return r.data; };
  const tok = (await ask('', 'kontenLogin', '123456')).token;
  if (!(o && o.empty)) for (const [i, p] of POSTS.entries()) await ask(tok, 'kontenSave', { cid: 'dev' + i, title: p[0], day: p[1] === null ? '' : day(p[1]), time: p[2], networks: p[3], status: p[4], pillar: p[5], caption: p[6], hashtags: p[7], notes: '' });
  const engine = 'http://localhost:' + port + '/functions/v1/xnk-engine/', st = { down: false, slow: Number(process.env.KONTEN_DEV_SLOW || 0) };
  const TYPE = { '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/functions/v1/xnk-engine/konten' && req.method === 'POST') {
      let body = ''; for await (const ch of req) body += ch;
      if (st.slow) await new Promise(r => setTimeout(r, st.slow));
      if (st.down) { res.writeHead(502); res.end('down'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(await K.handle(body))); return;
    }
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

'use strict';
// XNK Konten server (T-3553, adapters/konten.js, konten.sql). Pure rules always; the server on Postgres (XNK_PG_URL,
// like CI) in its own schema, next to the real XNK HQ servers, so the tests see a helper's token refused by them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createHq, pure } = require('../adapters/hq.js');
const { createHq2, rules } = require('../adapters/hq2.js');
const { createKonten, OWNER_ONLY } = require('../adapters/konten.js');
const { createMemoryFiles } = require('../adapters/files.js');
const K = require('../konten/rules.js');
const { applySql } = require('./pg-schema.js');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const ADAPTERS = path.join(__dirname, '..', 'adapters');
const names = (file) => { const s = fs.readFileSync(path.join(ADAPTERS, file), 'utf8'), a = s.indexOf('const API = {'); return [...new Set((s.slice(a, s.indexOf('\n  };', a)).match(/\b(hq|pusat|konten)[A-Z]\w*/g)))]; };

test('rules: what each network counts, and when a post can be Siap', () => {
  assert.equal(K.length('threads', 'Halo 💪'), 5 + 4, 'Threads counts an emoji as its UTF-8 bytes');
  assert.equal(K.length('tiktok', 'Halo 💪'), 5 + 2, 'TikTok counts UTF-16 units');
  assert.equal(K.length('instagram', 'Halo 💪'), 6);
  const p = { networks: ['instagram', 'tiktok', 'threads'], caption: 'x'.repeat(480), hashtags: '#a #b #c #d #e #f', day: '2026-12-24', time: '19:00', nMedia: 1 };
  const c = K.counts(p);
  assert.deepEqual(c.map(x => [x.net, x.n, x.max, x.over, x.overTags]), [['instagram', 499, 2200, false, true], ['tiktok', 499, 4000, false, false], ['threads', 499, 500, false, true]]);
  assert.equal(K.counts(Object.assign({}, p, { nMedia: 0 }))[1].max, 2200, 'a TikTok post without photos is a video');
  assert.equal(K.notReady(p), '');
  assert.match(K.notReady(Object.assign({}, p, { caption: 'x'.repeat(600) })), /Threads kepanjangan: 619 dari 500/);
  assert.match(K.notReady(Object.assign({}, p, { time: '' })), /tanggal dan jam/);
  assert.match(K.notReady(Object.assign({}, p, { networks: [] })), /jaringan/);
  assert.match(K.notReady(Object.assign({}, p, { caption: '', hashtags: '', nMedia: 0 })), /caption atau gambar/);
  assert.equal(Object.values(K.PILLARS).reduce((n, x) => n + x[1], 0), 100);
});

test('the server reads only its own tables and the login keys', () => {
  const js = read('adapters', 'konten.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const tables = [...new Set((js.match(/\b(?:from|into|update|join)\s+([a-z_]+)/g) || []).map(s => s.split(/\s+/)[1]))].filter(t => t !== 'set').sort();
  assert.deepEqual(tables, ['hq_content', 'hq_content_media', 'hq_content_subs', 'hq_settings']);
  assert.ok(!/select \* from hq_settings|select key, value from hq_settings`/.test(js), 'only named keys');
  const idx = read('worker', 'index.ts');
  assert.match(idx, /=== 'konten'\) return kontenRoute\(req\)/);
  assert.match(idx, /await kontenTick\(\);/);
});

test('"konten" is reserved: no coach can take the address or the storage folder', () => {
  assert.ok(require('../adapters/signup.js').RESERVED.includes('konten'));
  assert.ok(require('../tools/build-app.js').RESERVED.includes('konten'));
  assert.ok(require('../../xnk-library/tools/build-hub.js').RESERVED.includes('konten'));
});

const PG = process.env.XNK_PG_URL;
if (!PG) test('konten on postgres: skipped without XNK_PG_URL', () => {});
else {
  const postgres = require('postgres');
  const SCH = 'kontent';
  const sql = postgres(PG, { max: 4, onnotice: () => {}, connection: { search_path: SCH } });
  test.after(() => sql.end());
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkYGD4z8DAwMDAxMDAAAAMBgEDf6rXqgAAAABJRU5ErkJggg==';
  const SUB = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  const at = (d, hm) => Date.parse(d + 'T' + hm + ':00+07:00');

  async function setup() {
    await sql.unsafe('create schema if not exists ' + SCH);
    await applySql(sql, 'set search_path to ' + SCH + ';\n' + [read('adapters', 'schema.sql'), read('adapters', 'hq.sql'), read('adapters', 'konten.sql'), read('adapters', 'konten.sql')].join('\n'));
    for (const t of ['hq_content_media', 'hq_content', 'hq_content_subs', 'hq_settings']) await sql.unsafe('delete from ' + SCH + '.' + t);
    let t = at('2026-12-23', '10:00'), answer = 'ok';
    const clock = { set: (x) => { t = x; } }, sent = [], files = createMemoryFiles({ now: () => t });
    const P = pure(fs.readFileSync(path.join(__dirname, '..', '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8'));
    const legacy = createHq({ sql, pure: P, now: () => t, rules: rules(P), fetch: async () => { throw new Error('no network'); } });
    const hq2 = createHq2({ sql, pure: P, legacy, now: () => t });
    await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(await legacy.hashSecret('pin-pemilik'))}), ('CONTENT_HELPER_HASH', ${sql.json(await legacy.hashSecret('pin-pembantu'))})`;
    const srv = createKonten({ sql, files, rules: K, now: () => t, pushKey: 'PUB', send: async (m) => { sent.push(m); return typeof answer === 'function' ? answer(m) : answer; } });
    const raw = (fn, ...args) => srv.handle(JSON.stringify({ fn, args }));
    const login = async pin => { const r = await raw('kontenLogin', pin); if (!r.ok) throw new Error(r.error); return r.data.token; };
    const as = async (pin) => { let tok = await login(pin); const f = async (fn, ...a) => { const r = await raw(fn, tok, ...a); if (!r.ok) throw new Error(r.error); return r.data; }; f.tok = tok; return f; };
    return { srv, raw, login, legacy, hq2, files, sent, clock, answer: (a) => { answer = a; }, owner: await as('pin-pemilik'), helper: await as('pin-pembantu') };
  }
  const POST = { title: 'Post 4', day: '2026-12-24', time: '19:00', networks: ['instagram', 'tiktok'], caption: 'Halo', hashtags: '#ptindonesia', notes: '', pillar: 'built' };

  test('helper: refused by every XNK HQ function and by everything that is the owner’s', async () => {
    const { raw, legacy, hq2, owner, helper } = await setup();
    // Three HQ doors take no login token at all (the PIN itself, a registration code, the push relay's own secret).
    const hq = names('hq.js').filter(n => ['pusatLogin', 'pusatRegister', 'pusatPushTargets'].indexOf(n) === -1), h2 = names('hq2.js');
    assert.ok(hq.length > 10 && h2.length > 15, hq.length + ' + ' + h2.length);
    for (const token of [helper.tok, owner.tok]) {   // the owner's content token opens no HQ function either
      for (const fn of hq) { const r = await legacy.handle(JSON.stringify({ fn, args: [token, 'xnk', {}, {}] })); assert.deepEqual([fn, r.ok, r.data], [fn, false, undefined]); assert.equal(r.auth, true, fn); }
      for (const fn of h2) { const r = await hq2.handle(JSON.stringify({ fn, args: [token, 'xnk', {}, {}] })); assert.deepEqual([fn, r.ok, r.auth], [fn, false, true]); }
    }
    const p = await helper('kontenSave', Object.assign({ cid: 'c1', status: 'siap' }, POST));
    assert.deepEqual([p.status, p.approved, p.by], ['siap', false, 'helper']);
    for (const fn of OWNER_ONLY) assert.match((await raw(fn, helper.tok, p.id)).error, /Hanya pemilik/, fn);
    await assert.rejects(helper('kontenStatus', p.id, 'terbit'), /pemilik/);
    await assert.rejects(helper('kontenSave', Object.assign({}, p, { status: 'terbit' })), /pemilik/);
    assert.equal((await helper('kontenSave', Object.assign({}, p, { approved: true, approved_at: 'x' }))).approved, false, 'approval never comes from the browser');
    // The owner approves; a helper's later change needs the owner again.
    assert.equal((await owner('kontenApprove', p.id)).approved, true);
    assert.equal((await helper('kontenSave', Object.assign({}, p, { caption: 'Beda' }))).approved, false);
    await owner('kontenStatus', p.id, 'terbit');
    await assert.rejects(helper('kontenSave', Object.assign({}, p, { caption: 'Lagi' })), /sudah terbit/);
    await assert.rejects(helper('kontenMediaAdd', p.id, { data: PNG }), /sudah terbit/);
    assert.equal((await helper('kontenBoot')).pushKey, '');
  });

  test('login: roles, HQ tokens refused, wrong PINs counted together with HQ, a new PIN ends the sessions', async () => {
    const { raw, legacy, owner, helper, clock } = await setup();
    const hqTok = (await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['pin-pemilik'] }))).data.token;
    for (const bad of ['', 'x', hqTok, owner.tok.replace('owner', 'helper'), helper.tok.replace('helper', 'owner'), helper.tok.replace(/\.(\d+)\./, (m, n) => '.' + (Number(n) + 1) + '.')]) {
      const r = await raw('kontenBoot', bad); assert.deepEqual([r.ok, r.auth], [false, true]);
    }
    assert.equal((await owner('kontenBoot')).role, 'owner');
    for (let i = 0; i < 3; i++) assert.match((await raw('kontenLogin', 'salah')).error, /PIN salah/);
    for (let i = 0; i < 2; i++) assert.match((await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['salah'] }))).error, /PIN salah/);
    assert.match((await raw('kontenLogin', 'pin-pemilik')).error, /Terlalu banyak/);
    clock.set(at('2026-12-23', '10:16'));
    assert.ok((await raw('kontenLogin', 'pin-pemilik')).ok);
    await sql`delete from hq_settings where key = 'CONTENT_HELPER_HASH'`;   // helper removed
    assert.equal((await raw('kontenBoot', helper.tok)).auth, true);
    assert.match((await raw('kontenLogin', 'pin-pembantu')).error, /PIN salah/);
    clock.set(at('2027-01-23', '10:00'));
    assert.equal((await raw('kontenBoot', owner.tok)).auth, true, '30 days');
  });

  test('owner: write, plan, approve, publish, move and delete', async () => {
    const { owner, raw } = await setup();
    const p = await owner('kontenSave', Object.assign({ cid: 'c1' }, POST));
    assert.deepEqual([p.status, p.approved, p.networks], ['ide', false, ['instagram', 'tiktok']]);
    assert.equal((await owner('kontenSave', Object.assign({ cid: 'c1' }, POST, { title: 'Sama' }))).id, p.id, 'a repeated save makes no second post');
    assert.equal((await owner('kontenStatus', p.id, 'siap')).approved, true, 'the owner’s Siap is the approval');
    const done = await owner('kontenStatus', p.id, 'terbit');
    assert.ok(done.postedAt);
    assert.equal((await owner('kontenStatus', p.id, 'draf')).postedAt, '');
    await assert.rejects(owner('kontenSave', Object.assign({ cid: 'c2', status: 'siap' }, POST, { time: '' })), /tanggal dan jam/);
    await assert.rejects(owner('kontenSave', Object.assign({ cid: 'c2' }, POST, { day: '2026-02-30' })), /Tanggal/);
    await assert.rejects(owner('kontenSave', Object.assign({ cid: 'c2' }, POST, { title: '', caption: '' })), /judul/);
    const idea = await owner('kontenSave', { cid: 'c3', title: 'Ide tanpa tanggal', time: '09:00' });
    assert.deepEqual([idea.day, idea.time], ['', '']);
    await owner('kontenSave', Object.assign({ cid: 'c4' }, POST, { title: 'Lama', day: '2026-08-02' }));
    assert.deepEqual((await owner('kontenBoot')).posts.map(x => x.title), ['Ide tanpa tanggal', 'Sama'], 'two months back');
    assert.deepEqual((await owner('kontenMonth', '2026-08')).posts.map(x => x.title), ['Lama']);
    await owner('kontenDelete', p.id);
    await assert.rejects(owner('kontenSave', Object.assign({ id: p.id }, POST)), /tidak ditemukan/);
    assert.equal((await raw('constructor', owner.tok)).ok, false);
  });

  test('pictures: private storage, order, replace, delete; a helper’s picture needs approval again', async () => {
    const { owner, helper, files } = await setup();
    const p = await owner('kontenSave', Object.assign({ cid: 'c1', status: 'siap' }, POST));
    const thumb = 'data:image/jpeg;base64,/9j/4AAQ';
    let r = await owner('kontenMediaAdd', p.id, { data: PNG, w: 1080, h: 1350, thumb, design: { tpl: 'harga' }, photo: PNG });
    const a = r.added;
    assert.deepEqual([r.nMedia, r.media[0].thumb, r.media[0].poster, r.approved], [1, thumb, true, true]);
    r = await helper('kontenMediaAdd', p.id, { data: PNG, thumb: 'javascript:x' });
    const b = r.added;
    assert.deepEqual([r.nMedia, r.media[1].poster, r.approved], [2, false, false]);
    const full = await helper('kontenMediaGet', a, 'poster');
    assert.deepEqual([full.data, full.photo, full.design], [PNG, PNG, { tpl: 'harga' }]);
    assert.equal((await files.get('konten', a)).public, false);
    assert.deepEqual((await owner('kontenMediaOrder', p.id, [b, a])).media.map(m => m.id), [b, a]);
    r = await owner('kontenMediaAdd', p.id, { data: PNG, replace: b });
    assert.deepEqual(r.media.map(m => m.id), [r.added, a]);
    assert.equal(await files.get('konten', b), null);
    await owner('kontenMediaRemove', a);
    assert.equal((await files.list('konten')).length, 1);
    await assert.rejects(owner('kontenMediaAdd', p.id, { data: 'data:image/svg+xml;base64,PHN2Zz4=' }), /JPG/);
    await assert.rejects(owner('kontenMediaAdd', p.id, { data: PNG.replace('png', 'jpeg') }), /tidak bisa dibaca/);
    await assert.rejects(owner('kontenMediaAdd', 999999, { data: PNG }), /tidak ditemukan/);
    assert.equal((await files.list('konten')).length, 1, 'a refused picture leaves no file');
    await owner('kontenDelete', p.id);
    assert.equal((await files.list('konten')).length, 0);
  });

  test('reminder: once, at the planned time in WIB, to every owner device', async () => {
    const { srv, owner, sent, clock, answer } = await setup();
    await owner('kontenPushSave', SUB('hp'), 'HP'); await owner('kontenPushSave', SUB('laptop'), 'Laptop'); await owner('kontenPushSave', SUB('hp'), 'HP');
    const p = await owner('kontenSave', Object.assign({ cid: 'c1', status: 'siap' }, POST));
    await owner('kontenSave', Object.assign({ cid: 'c2' }, POST, { title: 'Baru ide' }));
    const tick = async (hm, d) => { clock.set(at(d || '2026-12-24', hm)); sent.length = 0; await srv.tick(); return sent.map(m => m.payload.body); };
    assert.deepEqual(await tick('18:55'), []);
    assert.deepEqual(await tick('19:00'), ['Post 4 · Instagram, TikTok', 'Post 4 · Instagram, TikTok']);   // two devices
    assert.deepEqual([sent[0].payload.title, sent[0].payload.url], ['Waktunya posting', '/?buka=' + p.id]);
    assert.deepEqual(await tick('19:05'), [], 'never twice');
    clock.set(at('2026-12-24', '19:06'));
    await owner('kontenSave', Object.assign({}, p, { caption: 'Diubah' }));
    assert.deepEqual(await tick('19:10'), [], 'an edit does not repeat it');
    await owner('kontenSave', Object.assign({}, p, { time: '20:00', status: 'draf' }));
    assert.deepEqual(await tick('20:00'), ['Post 4 · masih draf', 'Post 4 · masih draf'], 'moved to a new time');
    // Two ticks at the same moment: one wins.
    await owner('kontenSave', Object.assign({}, p, { time: '21:00' }));
    clock.set(at('2026-12-24', '21:00')); sent.length = 0;
    await Promise.all([srv.tick(), srv.tick(), srv.tick()]);
    assert.equal(sent.length, 2);
    // Nothing arrived: tried again on the next tick. A device that is gone is removed.
    await owner('kontenSave', Object.assign({}, p, { time: '22:00' }));
    answer('fail'); assert.equal((await tick('22:00')).length, 2);
    answer(m => (/hp$/.test(m.endpoint) ? 'gone' : 'ok')); assert.equal((await tick('22:05')).length, 2);
    assert.equal((await tick('22:10')).length, 0);
    assert.equal((await sql`select count(*)::int as n from hq_content_subs`)[0].n, 1);
    // Posted, or more than 3 hours late: no reminder.
    answer('ok');
    await owner('kontenSave', Object.assign({}, p, { time: '23:00', status: 'terbit' }));
    assert.deepEqual(await tick('23:00'), []);
    await owner('kontenSave', Object.assign({}, p, { day: '2026-12-25', time: '06:00', status: 'siap' }));
    assert.deepEqual(await tick('09:00', '2026-12-25'), []);
    await assert.rejects(owner('kontenPushSave', { endpoint: 'https://evil.example/x', keys: SUB('x').keys }), /belum bisa/);
  });

  test('tables: row level security on, nothing granted to anon', async () => {
    await setup();
    const r = await sql`select relname, relrowsecurity from pg_class where relname like 'hq_content%' and relkind = 'r' and relnamespace = ${SCH}::regnamespace order by relname`;
    assert.deepEqual(r.map(x => [x.relname, x.relrowsecurity]), [['hq_content', true], ['hq_content_media', true], ['hq_content_subs', true]]);
  });
}

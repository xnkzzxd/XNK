'use strict';
// T-3554: the tab Aplikasi of XNK Konten (adapters/konten-app.js) and how what it publishes reaches the coach engine
// (adapters/layer.js → engine o.layer → src/LapisanXnk.gs). On Postgres (XNK_PG_URL, like CI), in its own schema.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createKonten } = require('../adapters/konten.js');
const { createKontenApp, OWNER_ONLY } = require('../adapters/konten-app.js');
const { createLayer } = require('../adapters/layer.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { createMemoryFiles } = require('../adapters/files.js');
const G = require('../adapters/google.js');
const { gsSource } = require('../tools/gs-source.js');
const { demoSeed } = require('../tools/build-worker.js');
const { applySql } = require('./pg-schema.js');
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('konten-app reads only its own tables', () => {
  const js = read('adapters', 'konten-app.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const t = [...new Set((js.match(/\b(?:from|into|update|join)\s+([a-z_]+)/g) || []).map(s => s.split(/\s+/)[1]))].filter(x => x !== 'set').sort();
  assert.deepEqual(t, ['hq_content_app', 'hq_content_app_versions', 'hq_content_live']);
  assert.match(read('worker', 'index.ts'), /W\.createLayer\(sql/);
});

test('layer: one version question per request; no table or a database error never breaks a coach’s request', async () => {
  let row = { v: 1, data: { a: 1 } }, err = null, asked = [], t = 0;
  const sql = async (s, known) => { asked.push(known); if (err) throw err; return row ? [{ v: String(row.v), data: Number(row.v) !== known ? row.data : null }] : []; };
  const L = createLayer(sql, { now: () => t });
  assert.deepEqual(await L(), { v: 1, data: { a: 1 } });
  assert.equal(await L(), await L(), 'the content is taken once per version');
  row = { v: 2, data: { a: 2 } };
  assert.equal((await L()).data.a, 2);
  assert.ok(Object.isFrozen((await L()).data), 'shared by every request: nobody can change it');
  err = new Error('busy');
  assert.equal((await L()).data.a, 2, 'the last good content stays');
  err = Object.assign(new Error('no table'), { code: '42P01' });
  assert.equal(await L(), null);
  const n = asked.length; err = null;
  assert.equal(await L(), null); assert.equal(asked.length, n, 'not asked again for a minute');
  t = 61e3; assert.equal((await L()).v, 2);
});

const PG = process.env.XNK_PG_URL;
if (!PG) test('konten-app on postgres: skipped without XNK_PG_URL', () => {});
else {
  const sql = require('postgres')(PG, { max: 4, onnotice: () => {}, connection: { search_path: 'kontenapp' } });
  test.after(() => sql.end());
  const crypto = require('crypto');
  const hash = pin => ({ salt: 'x', hash: crypto.createHash('sha256').update('x:' + pin).digest('base64url') });
  let gs = null, seed = null;
  async function setup() {
    await sql.unsafe('drop schema if exists kontenapp cascade; create schema kontenapp');
    const app = read('adapters', 'konten-app.sql');
    await applySql(sql, 'set search_path to kontenapp;\n' + [read('adapters', 'hq.sql'), read('adapters', 'konten.sql'), app, app].join('\n'));
    await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(hash('owner'))}), ('CONTENT_HELPER_HASH', ${sql.json(hash('helper'))})`;
    const files = createMemoryFiles({ base: 'https://abcdefgh.supabase.co/storage/v1/object/public/xnk-public/' });
    const store = createMemoryStore();
    gs = gs || gsSource(); seed = seed || demoSeed();
    const S = JSON.parse(JSON.stringify(seed));
    Object.keys(S.sheets).forEach(n => { S.sheets[n] = S.sheets[n].map(r => G.decodeRow(r)); });
    store.put('coacha', S); store.put('coachb', S);
    const layer = createLayer(sql), engine = createEngine(gs, { store, files, layer });
    let told = 0;
    const kapp = createKontenApp({ sql, files, coaches: async () => 2, changed: () => { told++; },
      run: (fn, args, l) => engine.instance({ tenant: '_', sheets: {}, props: {}, cache: {}, layer: l }).lookup(fn)(...args) });
    const srv = createKonten({ sql, files, app: kapp, rules: require('../konten/rules.js'), write: {}, ai: { makeEngine: () => ({}), names: {} } });
    const as = async pin => { const tok = (await srv.handle(JSON.stringify({ fn: 'kontenLogin', args: [pin] }))).data.token; return async (fn, ...a) => { const r = await srv.handle(JSON.stringify({ fn, args: [tok, ...a] })); if (!r.ok) throw new Error(r.error); return r.data; }; };
    const ask = async (tenant, fn, ...args) => { const r = JSON.parse((await engine.handle(tenant, JSON.stringify({ fn, args }))).text); if (!r.ok) throw new Error(r.error); return r.data; };
    return { owner: await as('owner'), helper: await as('helper'), ask, files, engine, store, told: () => told };
  }
  const TIP = { tipe: 'tips', untuk: 'semua', judul: 'Tidur cukup', isi: 'Tidur 7 jam.', kategori: '' };
  const id = n => 'dev-item-' + n;

  test('a draft reaches nobody; Terbit reaches every coach; Tarik and Kembalikan count at once', async () => {
    const { owner, helper, ask, told } = await setup();
    const tok = async t => (await ask(t, 'adminLogin', '123456')).token, A = await tok('coacha'), B = await tok('coachb');
    const seen = async () => Promise.all([['coacha', A], ['coachb', B]].map(async ([t, k]) => { const l = (await ask(t, 'getAdminMore', k)).lapis; return l ? l.tips.map(x => x.judul) : null; }));
    assert.deepEqual(await seen(), [null, null]);
    let x = await helper('kontenAppSave', { id: id(1), kind: 'tip', data: TIP });
    assert.deepEqual([x.live, x.why, x.by], [false, '', 'helper']);
    assert.deepEqual(await seen(), [null, null], 'nothing before Terbit');
    for (const fn of OWNER_ONLY) await assert.rejects(helper(fn, id(1)), /Hanya pemilik/, fn);
    x = await owner('kontenAppPublish', id(1));
    assert.deepEqual([x.live, x.changed, x.prev, told()], [true, false, false, 1]);
    assert.deepEqual(await seen(), [['Tidur cukup'], ['Tidur cukup']]);
    x = await helper('kontenAppSave', { id: id(1), kind: 'tip', data: Object.assign({}, TIP, { judul: 'Rahasia belum terbit' }) });
    assert.deepEqual([x.live, x.changed], [true, true]);
    assert.deepEqual(await seen(), [['Tidur cukup'], ['Tidur cukup']], 'an edit waits for Terbit too');
    x = await owner('kontenAppPublish', id(1));
    assert.equal(x.prev, true);
    assert.deepEqual((await seen())[0], ['Rahasia belum terbit']);
    x = await owner('kontenAppRevert', id(1));
    assert.deepEqual([x.draft.judul, x.prev, x.changed], ['Tidur cukup', false, false]);
    assert.deepEqual((await seen())[1], ['Tidur cukup']);
    await assert.rejects(owner('kontenAppRevert', id(1)), /Tidak ada versi/);
    await assert.rejects(owner('kontenAppDelete', id(1)), /Tarik dulu/);
    x = await owner('kontenAppPull', id(1));
    assert.equal(x.live, false);
    assert.deepEqual(await seen(), [[], []]);
    await owner('kontenAppDelete', id(1));
    assert.equal((await owner('kontenAppList')).items.length, 0);
  });

  test('what cannot be published says why, and is refused; the same exercise is one item', async () => {
    const { owner } = await setup();
    let x = await owner('kontenAppSave', { id: id(1), kind: 'tip', data: Object.assign({}, TIP, { kategori: 'Gizi' }) });
    assert.match(x.why, /butuh sumber/);
    await assert.rejects(owner('kontenAppPublish', id(1)), /butuh sumber/);
    const src = await owner('kontenAppSource');
    assert.ok(src.ex.length > 1000 && src.templates.length === 30);
    const ex = src.ex[0], other = src.ex[5];
    x = await owner('kontenAppSave', { id: id(2), kind: 'gerakan', ref: ex[0], data: { n: 'Nama Baru' } });
    const again = await owner('kontenAppSave', { id: id(3), kind: 'gerakan', ref: ex[0], data: { n: other[1] } });
    assert.deepEqual([again.id, /sudah dipakai/.test(again.why)], [x.id, true]);
    const T = src.templates[0], pv = await owner('kontenAppPreview', T.id, T, 'full');
    assert.equal(pv.days.length, T.days);
    x = await owner('kontenAppSave', { id: id(4), kind: 'template', ref: T.id, data: { off: 1 } });
    await owner('kontenAppPublish', x.id);
    await assert.rejects(owner('kontenAppSave', { id: id(9), kind: 'lain', ref: 'a', data: {} }), /tidak valid/);
    assert.deepEqual((await sql`select data->'tplOff' as o from hq_content_live`)[0].o, [T.id]);
  });

  test('videos: only a silent H.264 MP4 with a JPG, on a new address each time; deleted with the item', async () => {
    const { owner, files } = await setup();
    const b = s => Buffer.from(s, 'latin1').toString('base64'), mp4 = b('\0\0\0\x18ftypisom....moov....avc1....'), jpg = b('\xff\xd8\xff\xe0..');
    await assert.rejects(owner('kontenAppVideo', { video: b('\0\0\0\x18ftypisom..avc1..mp4a'), poster: jpg }), /tanpa suara/);
    await assert.rejects(owner('kontenAppVideo', { video: b('<html>'), poster: jpg }), /MP4/);
    await assert.rejects(owner('kontenAppVideo', { video: mp4, poster: b('GIF89a') }), /JPG/);
    const m = await owner('kontenAppVideo', { video: mp4, poster: jpg }), m2 = await owner('kontenAppVideo', { video: mp4, poster: jpg });
    assert.notEqual(m.v, m2.v);
    const ex = (await owner('kontenAppSource')).ex[0];
    const x = await owner('kontenAppSave', { id: id(1), kind: 'gerakan', ref: ex[0], data: m });
    assert.deepEqual([x.why, x.draft], ['', m]);
    assert.equal((await files.list('konten')).length, 4);
    await owner('kontenAppDelete', x.id);
    assert.equal((await files.list('konten')).length, 2);
  });

  test('no table yet (production before go-live): coaches and clients get exactly the built-in content', async () => {
    const { ask } = await setup();
    await sql.unsafe('drop table kontenapp.hq_content_live');
    const tok = (await ask('coacha', 'adminLogin', '123456')).token;
    assert.equal((await ask('coacha', 'getAdminMore', tok)).lapis, null);
    assert.equal((await ask('coacha', 'getXnkTemplates', tok)).templates.length, 30);
  });
}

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
const Ai = require('../adapters/konten-ai.js');
const { fakeAi, GEM, GROQ } = require('./fake-ai.js');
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
  const own = Object.assign({}, p, { threads: 'Khusus Threads' });   // Threads gets its own text, without the hashtags
  assert.deepEqual([K.text(own), K.text(own, 'threads')], [K.text(p), 'Khusus Threads']);
  assert.deepEqual(K.counts(own).map(x => [x.n, x.overTags]), [[499, true], [499, false], [14, false]]);
  assert.equal(K.notReady(Object.assign({}, own, { networks: ['threads'], caption: '', hashtags: '', nMedia: 0 })), '');
  assert.equal(Object.values(K.PILLARS).reduce((n, x) => n + x[1], 0), 100);
});

test('results: typed numbers, what counts per view, and a comparison only with enough posts', () => {
  assert.deepEqual(['', '0', '1.234', '1,234,567', '12,3 rb', '4.5K', '1,2jt', ' 980 '].map(K.count), [null, 0, 1234, 1234567, 12300, 4500, 1200000, 980]);
  for (const x of ['abc', '12.5', '-3', '1.23.4', '9999jt']) assert.ok(Number.isNaN(K.count(x)), x);
  assert.equal(K.rate({ net: 'instagram', views: 100, saves: 3, shares: null }), .03); assert.equal(K.rate({ net: 'instagram', views: 100, saves: null, shares: null }), null);
  assert.equal(K.rate({ net: 'threads', views: 100, comments: 4, shares: 1 }), .05);
  const P = (id, hookStyle, saves, kind) => ({ id, title: 'P' + id, hook: 'H' + id, hookStyle, pillar: '', kind: kind || 'coach', rows: [{ net: 'instagram', views: 1000, saves, shares: 0 }] });
  const few = K.works([1, 2, 3, 4].map(i => P(i, 'tanya', 10 * i)));
  assert.deepEqual([few.n, few.groups.hook, few.best], [4, [{ key: 'tanya', n: 4, x: null }], []], 'four posts say nothing yet');
  const w = K.works([10, 10, 10, 10, 10].map((s, i) => P(i, 'opini', s)).concat([30, 30, 30, 30, 30].map((s, i) => P(10 + i, 'tanya', s)), [P(20, 'cerita', 900)]));
  assert.deepEqual(w.groups.hook.map(g => [g.key, g.n, g.x && Number(g.x.toFixed(2))]), [['tanya', 5, 1], ['opini', 5, .33], ['cerita', 1, null]], 'one lucky post is no group');
  assert.deepEqual(w.groups.pillar, []); assert.equal(w.best[0].id, 20);
  const top = K.winner(w.groups.hook); assert.deepEqual([top.key, top.over, Math.round(top.x * 100)], ['tanya', 'opini', 300]); assert.deepEqual(K.winner(w.groups.kind), { wait: true }); assert.deepEqual(K.winner([{ key: 'a', x: 1.1 }, { key: 'b', x: 1 }]), { same: true });
  assert.deepEqual(K.works([]), { n: 0, need: 5, groups: { hook: [], formula: [], hour: [], pillar: [], kind: [] }, best: [] });
});

test('the server reads only its own tables and the login keys', () => {
  const js = read('adapters', 'konten.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const tables = [...new Set((js.match(/\b(?:from|into|update|join)\s+([a-z_]+)/g) || []).map(s => s.split(/\s+/)[1]))].filter(t => t !== 'set').sort();
  assert.deepEqual(tables, ['hq_content', 'hq_content_ai_keys', 'hq_content_ai_steps', 'hq_content_ai_usage', 'hq_content_media', 'hq_content_papers', 'hq_content_pictures', 'hq_content_results', 'hq_content_screens', 'hq_content_settings', 'hq_content_subs', 'hq_content_versions', 'hq_content_voice', 'hq_settings']);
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
  const ENC = require('crypto').randomBytes(32).toString('base64');
  const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD';
  const SUB = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  const at = (d, hm) => Date.parse(d + 'T' + hm + ':00+07:00');

  async function setup(o) {
    o = o || {};
    await sql.unsafe('create schema if not exists ' + SCH);
    await applySql(sql, 'set search_path to ' + SCH + ';\n' + [read('adapters', 'schema.sql'), read('adapters', 'hq.sql'), read('adapters', 'konten.sql'), read('adapters', 'konten.sql')].join('\n'));
    await sql.unsafe('update ' + SCH + '.hq_content_ai_steps set main_key = null, backup_key = null, manual = false');
    for (const t of ['hq_content_ai_usage', 'hq_content_ai_keys', 'hq_content_screens', 'hq_content_pictures', 'hq_content_papers', 'hq_content_settings', 'hq_content_voice', 'hq_content_results', 'hq_content_media', 'hq_content', 'hq_content_subs', 'hq_settings']) await sql.unsafe('delete from ' + SCH + '.' + t);
    let t = at('2026-12-23', '10:00'), answer = 'ok';
    const clock = { set: (x) => { t = x; } }, sent = [], files = createMemoryFiles({ now: () => t });
    const P = pure(fs.readFileSync(path.join(__dirname, '..', '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8'));
    const legacy = createHq({ sql, pure: P, now: () => t, rules: rules(P), fetch: async () => { throw new Error('no network'); } });
    const hq2 = createHq2({ sql, pure: P, legacy, now: () => t });
    await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(await legacy.hashSecret('pin-pemilik'))}), ('CONTENT_HELPER_HASH', ${sql.json(await legacy.hashSecret('pin-pembantu'))})`;
    const srv = createKonten({ sql, files, rules: K, write: require('../adapters/konten-write.js'), riset: require('../adapters/konten-riset.js'), papers: o.papers, web: o.web || (async () => { throw new Error('no network'); }), ai: { makeEngine: Ai.makeEngine, names: Ai.aiName, fetch: o.ai || (async () => { throw new Error('no network'); }), encKey: o.noSecret ? '' : ENC }, now: () => t, pushKey: 'PUB', send: async (m) => { sent.push(m); return typeof answer === 'function' ? answer(m) : answer; } });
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
    const { raw, legacy, hq2, owner, helper, clock } = await setup();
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
    // 90 days from the last visit: a login older than a day is renewed, an unused one ends.
    assert.equal((await raw('kontenBoot', owner.tok)).token, undefined, 'fresh login: nothing to renew');
    clock.set(at('2027-03-20', '10:00'));
    const kept = (await raw('kontenBoot', owner.tok)).token;
    assert.ok(kept && kept !== owner.tok);
    clock.set(at('2027-03-24', '10:00'));
    const old = await raw('kontenBoot', owner.tok); assert.deepEqual([old.auth, old.token], [true, undefined], '90 days');
    clock.set(at('2027-06-10', '10:00'));
    assert.ok((await raw('kontenBoot', kept)).token);
    const hqNow = (await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['pin-pemilik'] }))).data.token;
    assert.ok((await hq2.handle(JSON.stringify({ fn: 'hqLogoutAll', args: [hqNow] }))).ok);
    assert.equal((await raw('kontenBoot', kept)).auth, true, 'HQ "Keluar di semua perangkat" ends Konten too');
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

  test('a picture rests after it was used: the AI is not offered the photo of the last posts, and the post being written does not count itself', async () => {
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, () => '{}'), { owner } = await setup({ ai }), names = async (id) => { ai.calls.length = 0; await owner('kontenAiWrite', 'carousel', { id, idea: 'squat', kind: 'coach', count: 4 }).catch(() => null); return ai.calls.map(c => JSON.stringify(c)).join(' '); };
    await owner('kontenAiAdd', GEM(1));
    const foto = await owner('kontenPicAdd', { type: 'foto', name: 'Duduk dumbbell', data: PNG, ok: true }), rest = await owner('kontenPicAdd', { type: 'foto', name: 'Foto lain', data: PNG, ok: true });
    const a = await owner('kontenSave', Object.assign({}, POST, { cid: 'f0', kind: 'coach' })), b = await owner('kontenSave', Object.assign({}, POST, { cid: 'f1', kind: 'coach' }));
    await owner('kontenMediaAdd', a.id, { data: PNG, design: { v: 2, tpl: 's-photo', look: 'd', pic: foto.id, f: { title: 'Satu' } } });
    const other = await names(b.id); assert.match(other, /Foto lain/); assert.doesNotMatch(other, /Duduk dumbbell/);
    assert.match(await names(a.id), /Duduk dumbbell/, 'its own photo stays on offer');
    for (let i = 0; i < 8; i++) { const x = await owner('kontenSave', Object.assign({}, POST, { cid: 'g' + i, kind: 'coach' })); await owner('kontenMediaAdd', x.id, { data: PNG, design: { v: 2, tpl: 's-title', look: 'a', f: { title: 'T' } } }); }
    assert.match(await names(b.id), /Duduk dumbbell/, 'back after eight posts'); void rest;
  });

  test('a client’s numbers (T-4066): the owner only, with consent, Coach posts only, and never in what an AI reads', async () => {
    const { owner, helper } = await setup(), P2 = Object.assign({}, POST, { title: 'Hasil', kind: 'coach' });
    const d = (tpl, points, more) => Object.assign({ v: 2, tpl, look: 'a', f: { title: 'Judul ' + tpl, points: points || '' } }, more), add = (who, id, design) => who('kontenMediaAdd', id, { data: PNG, thumb: '', design });
    const p = await owner('kontenSave', Object.assign({ cid: 'h1' }, P2)), x = await owner('kontenSave', Object.assign({}, P2, { cid: 'h2', kind: 'xnk' })), hers = d('s-result', 'Squat: 41 kg → 97 kg', { ok: true });
    await assert.rejects(add(owner, p.id, d('s-result', 'Squat: 41 kg → 97 kg')), /Klien setuju/);
    await assert.rejects(add(helper, p.id, hers), /hanya untuk pemilik/);
    await assert.rejects(add(owner, x.id, hers), /hanya untuk post Coach/);
    await add(owner, p.id, d('s-title')); await add(owner, p.id, hers); await add(owner, p.id, d('s-move', 'Turun pelan'));
    const r = await add(owner, p.id, d('s-cut', '', { span: { side: 'r', key: 'k1' } }));
    assert.deepEqual(r.media.map(m => m.span), [null, null, null, { side: 'r', key: 'k1' }], 'the page knows which slides share a picture');
    await assert.rejects(owner('kontenSave', Object.assign({ id: p.id }, P2, { kind: 'xnk' })), /tetap post Coach/);
    const c = await owner('kontenSave', Object.assign({ id: p.id }, P2, { caption: 'Caption lain' })), vs = await owner('kontenVersions', p.id);
    assert.equal(vs.length, 1); assert.doesNotMatch(JSON.stringify((await sql`select data from hq_content_versions where post_id = ${p.id}`)[0]), /41 kg|97 kg/, 'never in the history');
    const back = (await helper('kontenVersionBack', p.id, vs[0].id)).post; assert.equal(back.media.filter(m => m.tpl === 's-result').length, 1, 'an older version leaves that slide where it is'); assert.equal(back.media.length, c.media.length);
    const f = await owner('kontenFormulaSave', p.id, 'Punyaku'); assert.deepEqual(f[0].slides.map(s => s[0]), ['title', 'cut']); assert.doesNotMatch(JSON.stringify(f), /41|97|Turun pelan/);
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

  // What the fake AI answers for each step, told apart by the prompt.
  const answers = { carousel: '{"title":"Booking","slides":[{"layout":"phone","headline":"Klien pilih jam","hand":"sendiri","screen":"Jadwal"},{"layout":"title","headline":"Tanpa chat"},{"layout":"end","headline":"COBA GRATIS"}]}',
    caption: '{"caption":"Chat bolak-balik itu capek.","hashtags":"#coachpt #ptindonesia"}', threads: '{"threads":"Siapa yang masih booking lewat chat?"}', slide: '{"headline":"Baru","hand":"nah"}', style: '{"ok":false,"issues":["Agak kaku"]}' };
  const reply = (body) => /Tes singkat|Balas: \{/.test(body) ? (/menulis carousel/.test(body) ? answers.carousel : /menulis ulang SATU/.test(body) ? answers.slide : /menulis caption/.test(body) ? answers.caption : /post Threads/.test(body) ? answers.threads : /pemeriksa fakta/.test(body) ? '{"baris":[{"n":1}]}' : /editor gaya/.test(body) ? answers.style : null) : null;

  test('AI writer: carousel, slide, caption, Threads, style; a helper may write but never sees keys', async () => {
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, reply), { owner, helper, raw } = await setup({ ai });
    assert.deepEqual((await helper('kontenBoot')).ai, []);
    await assert.rejects(helper('kontenAiWrite', 'carousel', { idea: 'booking' }), /[Kk]unci/);
    const info = await owner('kontenAiAdd', GEM(1));
    assert.deepEqual([info.keys[0].ai, info.keys[0].tier, info.keys[0].last4, info.done.label], ['Gemini', 'paid', GEM(1).slice(-4), 'G1']);
    const all = JSON.stringify([info, await owner('kontenAiInfo')]);
    assert.ok(!all.includes(GEM(1)) && !/key_enc|key_hash/.test(all), 'no key and no hash in an answer');
    assert.ok(!(await sql`select key_enc from hq_content_ai_keys`)[0].key_enc.includes('AIza'), 'stored encrypted');
    assert.deepEqual((await helper('kontenBoot')).ai.sort(), ['caption', 'carousel', 'style', 'threads']);
    await owner('kontenStyleSave', { suara: 'aku, santai', larangan: 'gila', cta: 'Coba di xnkcoach.id/daftar' });
    await owner('kontenScreenAdd', { name: 'Jadwal', data: JPG, thumb: JPG });
    const sid = (await helper('kontenScreens'))[0].id;
    const c = await helper('kontenAiWrite', 'carousel', { idea: 'booking tanpa chat', pillar: 'tool', count: 3 });
    assert.deepEqual(c.slides.map(x => [x.layout, x.screen]), [['phone', sid], ['title', ''], ['end', '']]);
    const asked = ai.calls.length;
    assert.ok(asked > 0);
    assert.deepEqual(await helper('kontenAiWrite', 'caption', { idea: 'x' }), { caption: 'Chat bolak-balik itu capek.', hashtags: '#coachpt #ptindonesia', marks: [], issues: [] });
    assert.deepEqual(await helper('kontenAiWrite', 'threads', { idea: 'x' }), { threads: 'Siapa yang masih booking lewat chat?', marks: [], issues: [] });
    assert.deepEqual(await helper('kontenAiWrite', 'slide', { index: 0, slides: [{ layout: 'title', headline: 'Lama' }] }), { headline: 'Baru', hand: 'nah', body: '', joke: '', points: [] });
    assert.deepEqual(await helper('kontenAiWrite', 'style', { caption: 'Ini gila, aku coba di xnkcoach.id/daftar' }), { issues: ['Kata terlarang: "gila"', 'Agak kaku'] });
    await assert.rejects(helper('kontenAiWrite', 'carousel', {}), /idenya/);
    await assert.rejects(helper('kontenAiWrite', 'lain', { idea: 'x' }), /tidak valid/);
    // The slides of a stored post are read from their designs.
    const p = await owner('kontenSave', Object.assign({ cid: 'c1' }, POST));
    await owner('kontenMediaAdd', p.id, { data: PNG, design: { tpl: 's-title', f: { title: 'Dari desain' } } });
    ai.calls.length = 0;
    await helper('kontenAiWrite', 'caption', { idea: 'x', id: p.id });
    const asks = re => ai.calls.filter(x => re.test(x.body)).at(-1).body;   // what the writer was asked; the editor comes after it
    assert.match(asks(/menulis caption/), /Dari desain/);
    // So are its notes; the voice comes from the owner's own words only, never from a draft or from a post that was only approved.
    const facts = await owner('kontenSave', Object.assign({}, POST, { cid: 'c2', status: 'draf', caption: 'Ini masih draf', notes: 'Dipakai 3 coach' }));
    await helper('kontenAiWrite', 'threads', { idea: 'x', id: facts.id });
    assert.match(asks(/menulis post Threads/), /Dipakai 3 coach/); assert.match(asks(/pemeriksa fakta/), /Dipakai 3 coach/, 'the notes prove an app line');
    await helper('kontenSave', Object.assign({}, POST, { cid: 'c3', status: 'siap', caption: 'Ini tulisan helper, sudah disetujui pemilik juga.' })).then(x => owner('kontenApprove', x.id));
    await owner('kontenVoiceAdd', [{ text: 'Tulisanku sendiri, apa adanya.', use: 'threads' }]);
    await helper('kontenAiWrite', 'threads', { idea: 'x' });
    assert.match(asks(/menulis post Threads/), /Tulisan asli penulis.*Tulisanku sendiri/); assert.doesNotMatch(asks(/menulis post Threads/), /Ini masih draf|tulisan helper/);
    // An answer that cannot be read is asked once more, then said plainly.
    answers.caption = 'bukan json';
    ai.calls.length = 0;
    await assert.rejects(helper('kontenAiWrite', 'caption', { idea: 'x' }), /tidak rapi/);
    assert.equal(ai.calls.length, 2);
    // The style check still answers from the owner's rules when the AI is gone.
    assert.deepEqual((await owner('kontenAiRemove', info.keys[0].id)).keys, []);
    assert.deepEqual(await helper('kontenAiWrite', 'style', { caption: 'gila aku xnkcoach.id/daftar' }), { issues: ['Kata terlarang: "gila"', 'Klaim belum sempat dicek ke riset. Coba lagi nanti, atau cek sendiri.'] });
    await sql`insert into hq_content_ai_usage (step_id, ok, at) select 'caption', true, ${new Date(at('2026-12-23', '09:50'))} from generate_series(1, 150)`;
    await assert.rejects(helper('kontenAiWrite', 'caption', { idea: 'x' }), /satu jam/);
    assert.equal((await raw('kontenAiWrite', 'x', 'caption', {})).auth, true);
  });

  test('coach posts: papers found, checked and saved; the caption carries the reference; the owner chooses', async () => {
    const LIMIT = 'Protein supplementation beyond total protein intakes of 1.62 g/kg/day resulted in no further gains in lean mass.', abstractText = 'This review pooled 49 studies with 1863 healthy adults who trained with weights for at least six weeks. ' + LIMIT + ' Nothing else was found.';
    const words = '{"searches":[[["protein"],["resistance training"]]]}', pick = JSON.stringify({ papers: [{ n: 1, answer: 'Cukup 1,6 g per kg.', quotes: [LIMIT, 'Dikarang sendiri oleh AI, tidak ada di abstrak mana pun.'], studies: 49, studiesQuote: 'This review pooled 49 studies with 1863 healthy adults' }] });
    let found = [{ doi: '10.1/a', title: 'Protein: a meta-analysis', authorString: 'Morton RW, A B, C D', pubYear: '2018', journalInfo: { journal: { medlineAbbreviation: 'BJSM' } }, pubTypeList: { pubType: ['Meta-Analysis'] }, abstractText }];
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => (/mencari riset/.test(b) ? words : /membaca abstrak/.test(b) ? pick : /2 pertanyaan pendek/.test(b) ? '{"questions":["Pernah ditanya soal whey?"]}' : /menulis caption/.test(b) ? '{"caption":"Segini cukup. Punyamu berapa?\\n\\nSumber: ngarang","hashtags":"#protein"}' : null));
    const net = async (u, i) => (/ebi\.ac\.uk/.test(u) ? new Response(JSON.stringify({ resultList: { result: found } })) : ai(u, i)); net.calls = ai.calls;
    const { owner, helper } = await setup({ ai: net });
    await owner('kontenAiAdd', GEM(1));
    let p = await helper('kontenSave', { cid: 'r1', title: 'Protein', kind: 'coach', answers: 'Sering ditanya', idea: 'berapa protein' });
    assert.deepEqual([p.kind, p.answers, p.sources], ['coach', 'Sering ditanya', []]);
    assert.deepEqual(await helper('kontenAiWrite', 'ask', { kind: 'coach', idea: 'protein' }), { questions: ['Pernah ditanya soal whey?'] });
    p = await helper('kontenRiset', { id: p.id, title: 'Protein', idea: 'berapa protein' });
    assert.deepEqual([p.found, p.topic, p.sources.length, p.sources[0].strength, p.sources[0].pick, p.sources[0].quotes], [1, true, 1, 'kuat', true, [LIMIT]], 'the invented sentence is gone');
    p = await helper('kontenSave', Object.assign({}, p, { sources: [{ id: 'palsu', pick: true }] }));
    assert.equal(p.sources[0].id, '10.1/a', 'papers never come from the browser');
    const c = await helper('kontenAiWrite', 'caption', { id: p.id, kind: 'coach', idea: 'protein' });
    assert.equal(c.caption, 'Segini cukup. Punyamu berapa?\n\nSumber:\nMorton dkk. (2018). Protein: a meta-analysis. BJSM. https://doi.org/10.1/a');
    assert.match(ai.calls.at(-1).body, /1\.62 g\/kg\/day/); assert.doesNotMatch(ai.calls.at(-1).body, /XNK Coach: aplikasi/);
    assert.equal((await helper('kontenSource', p.id, [])).sources[0].pick, false);
    assert.equal((await helper('kontenAiWrite', 'caption', { id: p.id, kind: 'coach', idea: 'protein' })).caption, 'Segini cukup. Punyamu berapa?', 'a made-up source line is cut even without papers');
    found = [];
    const kept = (await helper('kontenPapers')).papers; assert.deepEqual(kept.map(x => [x.id, x.origin, x.topic, x.abs]), [['10.1/a', 'ai', 'lain', undefined]], 'a strong paper stays in the database');
    await owner('kontenPaperRemove', '10.1/a');
    ai.calls.length = 0;
    p = await owner('kontenRiset', { id: p.id, idea: 'berapa protein' });
    assert.deepEqual([p.found, p.sources], [0, []]);
    const asked = ai.calls.filter(x => /mencari riset/.test(x.body)); assert.deepEqual([asked.length, /hampir tidak menemukan/.test(asked[0].body), /hampir tidak menemukan/.test(asked[1].body)], [2, false, true], 'almost nothing found: one more try with other words');
    assert.equal((await owner('kontenStyleSave', { nama: 'jiz.dan', suara: 'aku' }, 'coach')).style.nama, '@jiz.dan');
    assert.equal((await helper('kontenBoot')).nama, '@jiz.dan');
    const i = await owner('kontenAiInfo'); assert.deepEqual([i.style.suara, i.styleCoach.suara], ['', 'aku']);
  });

  test('the paper database: starter set, own papers first, add by link or question, use in a post', async () => {
    const START = require('../adapters/konten-papers.js'), words = '{"searches":[[["protein"],["muscle","lean mass"]]]}';
    const ABS = 'We included 12 trials with adults who lifted weights three times a week for ten weeks, with the same coach, the same exercises and the same meals. Creatine users gained more lean mass than the placebo group did.', Q = 'Creatine users gained more lean mass than the placebo group did.';
    const row = o => Object.assign({ doi: '10.5555/New', title: 'Creatine: a meta-analysis', authorString: 'Baru A, B C, D E', pubYear: '2025', journalInfo: { journal: { medlineAbbreviation: 'JX' } }, pubTypeList: { pubType: ['Meta-Analysis'] }, abstractText: ABS }, o);
    let net = 'busy', found = [row()];
    const say = () => JSON.stringify({ papers: [{ n: 1, topic: 'suplemen', answer: 'Kreatin menambah massa tanpa lemak.', quotes: [Q], studies: 12, studiesQuote: 'We included 12 trials with adults who lifted weights' }] });
    let pick = say; const seen = [];
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => { if (/membaca abstrak/.test(b)) seen.push(b); return /mencari riset/.test(b) ? words : /membaca abstrak/.test(b) ? pick() : null; });
    const f = async (u, i) => (/ebi\.ac\.uk/.test(u) ? (net === 'busy' ? new Response('', { status: 503 }) : new Response(JSON.stringify({ resultList: { result: found } }))) : ai(u, i));
    const { owner, helper } = await setup({ ai: f, papers: START });
    await owner('kontenAiAdd', GEM(1));
    const first = (await helper('kontenPapers')).papers;
    assert.equal(first.length, START.LIST.length); assert.ok(first.every(x => K.TOPICS[x.topic] && x.answer && x.quotes.length && x.origin === 'awal'));
    assert.deepEqual(first.map(x => x.strength), first.map(x => x.strength).sort((a, b) => ['kuat', 'sedang', 'lemah'].indexOf(a) - ['kuat', 'sedang', 'lemah'].indexOf(b)), 'strongest first');
    // Europe PMC busy: the database still answers, with its own checked sentences.
    const m = START.LIST.filter(x => x.id === '10.1136/bjsports-2017-097608')[0]; pick = () => { const b = seen.at(-1), n = Number(new RegExp('(\\d+)[.)\\]] ' + m.title.slice(0, 40)).exec(b)[1]); return JSON.stringify({ papers: [{ n, answer: 'Protein membantu.', quotes: m.quotes, studies: 0 }] }); };
    let p = await helper('kontenSave', { cid: 'd1', title: 'Protein', kind: 'coach', idea: 'protein buat otot' });
    p = await helper('kontenRiset', { id: p.id, idea: 'protein buat otot' });
    assert.deepEqual([p.sources.length, p.sources[0].id, p.sources[0].studies, p.sources[0].strength, p.sources[0].pick], [1, m.id, 49, 'kuat', true]);
    await assert.rejects(helper('kontenPaperNew', 'https://doi.org/10.5555/new'), /sedang sibuk/);
    // Add by link: read once, then it is there.
    net = 'ok'; pick = say;
    let r = await helper('kontenPaperNew', 'https://doi.org/10.5555/New'); assert.deepEqual([r.ids, r.had, r.papers.length], [['10.5555/new'], false, first.length + 1]);
    const n = r.papers.filter(x => x.id === '10.5555/new')[0]; assert.deepEqual([n.topic, n.studies, n.strength, n.origin, n.quotes], ['suplemen', 12, 'kuat', 'sendiri', [Q]]);
    const calls = seen.length; assert.equal((await helper('kontenPaperNew', '10.5555/NEW')).had, true); assert.equal(seen.length, calls, 'no AI for a paper that is there');
    await assert.rejects(helper('kontenPaperNew', 'https://blog.contoh.id/protein'), /DOI/); await assert.rejects(helper('kontenPaperNew', ' '), /Tempel/);
    found = []; await assert.rejects(helper('kontenPaperNew', '10.5555/kosong'), /tidak ditemukan/);
    // In a post: on, no duplicates, at most six.
    p = await helper('kontenPaperUse', p.id, '10.5555/new'); assert.deepEqual(p.sources.map(x => [x.id, x.pick]), [[m.id, true], ['10.5555/new', true]]);
    assert.equal((await helper('kontenPaperUse', p.id, '10.5555/new')).sources.length, 2);
    for (const x of first.slice(5, 9)) p = await helper('kontenPaperUse', p.id, x.id);
    assert.equal(p.sources.length, 6); await assert.rejects(helper('kontenPaperUse', p.id, first[12].id), /Maksimal 6/); await assert.rejects(helper('kontenPaperUse', p.id, 'palsu'), /tidak ditemukan/);
    // Removed by the owner: the starter set never brings it back; the owner's own link does.
    await assert.rejects(helper('kontenPaperRemove', '10.5555/new'), /Hanya pemilik/);
    assert.equal((await owner('kontenPaperRemove', '10.5555/new')).papers.length, first.length);
    await owner('kontenPaperRemove', first[0].id); await sql`update hq_content_settings set value = ${sql.json('lama')} where key = 'papers'`;
    assert.equal((await owner('kontenPapers')).papers.length, first.length - 1);
    found = [row()]; assert.deepEqual((await owner('kontenPaperNew', '10.5555/new')).ids, ['10.5555/new']);
    // A question: strong papers join, weak ones do not.
    found = [row({ doi: '10.5555/lain' }), row({ doi: '10.5555/lemah', abstractText: ABS + ' The quality of evidence was low.' })];
    pick = () => { const b = seen.at(-1); return JSON.stringify({ papers: [...b.matchAll(/(\d+)[.)\]] Creatine: a meta-analysis/g)].map(x => ({ n: Number(x[1]), topic: 'suplemen', answer: 'Kreatin menambah.', quotes: [Q], studies: 12, studiesQuote: 'We included 12 trials with adults who lifted weights' })) }); };
    r = await helper('kontenPaperNew', 'apakah kreatin aman?'); assert.ok(r.ids.indexOf('10.5555/lain') !== -1 && r.ids.indexOf('10.5555/lemah') === -1);
  });

  test('wave 2: story and hook first, one slide that jumps is written again, a line without proof is kept and marked until the owner decides', async () => {
    const LIMIT = 'Protein supplementation beyond total protein intakes of 1.62 g/kg/day resulted in no further gains in lean mass.', abs = 'This review pooled 49 studies with 1863 healthy adults who trained with weights for at least six weeks. ' + LIMIT + ' Nothing else was found.';
    const found = [{ doi: '10.1/a', title: 'Protein: a meta-analysis', authorString: 'Morton RW, A B, C D', pubYear: '2018', journalInfo: { journal: { medlineAbbreviation: 'BJSM' } }, pubTypeList: { pubType: ['Meta-Analysis'] }, abstractText: abs }];
    const BAD = 'Protein lebih dari itu merusak ginjal.', V = { edit: b => { const l = [...b.matchAll(/(\d+)\. (?:(?!\\n).)*merusak ginjal/g)].map(m => ({ n: Number(m[1]), klaim: true, bukti: '', ganti: 'Lebih dari itu belum tentu perlu.' })); return JSON.stringify({ baris: l.length ? l.slice(0, 1) : [{ n: 1 }], lompat: /Resep ayam/.test(b) ? 2 : 0, kenapa: 'pindah ke resep' }); } };
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => (/menyusun alur/.test(b) ? '{"alur":["Banyak yang kira makin banyak makin besar.","Padahal ada batasnya.","Cukupkan takaranmu."],"hook":[{"gaya":"tanya","teks":"Protein segini cukup nggak?"},{"gaya":"opini","teks":"Protein segunung itu boros"}]}'
      : /mencari sudut pandang/.test(b) ? '{"sudut":[{"dugaan":"Harus tiap hari","sudut":"Menurutku istirahat itu bagian latihan","riset":1}]}' : /mencari riset/.test(b) ? '{"searches":[[["protein"],["resistance training"]]]}' : /membaca abstrak/.test(b) ? JSON.stringify({ papers: [{ n: 1, topic: 'protein', answer: 'Cukup 1,6 g per kg.', quotes: [LIMIT], studies: 49, studiesQuote: 'This review pooled 49 studies with 1863 healthy adults' }] })
      : /menulis carousel/.test(b) ? JSON.stringify({ title: 'Protein', slides: [{ layout: 'title', headline: 'Judul lain' }, { layout: 'title', headline: 'Resep ayam', body: 'Resep ayam enak buat malam.' }, { layout: 'title', headline: 'Ada batasnya', body: BAD }, { layout: 'end', headline: 'Punyamu berapa?' }] })
      : /menulis ulang SATU/.test(b) ? '{"headline":"Banyak belum tentu besar","body":"Ototmu punya batas pakai."}' : /SATU kalimat jadi pengalaman/.test(b) ? '{"kalimat":"Di klienku, protein secukupnya saja."}' : /menulis caption/.test(b) ? JSON.stringify({ caption: 'Cek dulu porsimu hari ini. ' + BAD, hashtags: '#a' }) : /pemeriksa fakta/.test(b) ? V.edit(b) : null));
    const net = async (u, i) => (/ebi\.ac\.uk/.test(u) ? new Response(JSON.stringify({ resultList: { result: found } })) : ai(u, i)); net.calls = ai.calls;
    const { owner, helper } = await setup({ ai: net }); await owner('kontenAiAdd', GEM(1));
    let p = await owner('kontenSave', { cid: 'w2', title: 'Protein', kind: 'coach', idea: 'protein', status: 'draf' });
    const q = { id: p.id, kind: 'coach', idea: 'protein' }, c0 = await owner('kontenAiWrite', 'cerita', q); assert.deepEqual([c0.story.split('\n').length, c0.hooks.map(x => x.style)], [3, ['tanya']], 'no paper chosen: no opinion');
    p = await owner('kontenSave', Object.assign({}, p, { story: c0.story, hook: c0.hooks[0].text, hookStyle: 'tanya', reply: 'Kamu?' })); assert.deepEqual([p.story, p.hook, p.hookStyle, p.reply], [c0.story, 'Protein segini cukup nggak?', 'tanya', 'Kamu?']);
    const old = Object.assign({}, p); ['story', 'hook', 'hookStyle', 'reply'].forEach(k => delete old[k]); assert.equal((await owner('kontenSave', old)).hook, p.hook, 'an older page that does not know the hook never clears it');
    ai.calls.length = 0;
    const c = await owner('kontenAiWrite', 'carousel', Object.assign({ count: 4, story: p.story, hook: p.hook, what: 'carousel' }, q));
    assert.equal(c.slides[0].headline, p.hook); assert.equal(c.slides[1].headline, 'Banyak belum tentu besar', 'the slide that jumped'); assert.equal(ai.calls.filter(x => /menulis ulang SATU/.test(x.body)).length, 1);
    assert.equal(c.slides[2].body, BAD, 'not replaced in silence'); assert.deepEqual(c.slides[2].cek, [{ f: 'body', text: BAD, safe: 'Lebih dari itu belum tentu perlu.', app: false }]);
    p = await owner('kontenMediaAdd', p.id, { data: PNG, design: { v: 2, tpl: 's-title', f: { title: 'Ada batasnya', body: BAD }, cek: c.slides[2].cek } }); assert.equal(p.media[0].cek[0].text, BAD); assert.equal((await owner('kontenBoot')).posts[0].media[0].cek.length, 1);
    // The caption keeps its line too; its mark is stored next to the text.
    const cap = await owner('kontenAiWrite', 'caption', q); assert.ok(cap.caption.includes(BAD)); assert.deepEqual(cap.marks.map(m => [m.f, m.text]), [['caption', BAD]]);
    p = await owner('kontenSave', Object.assign({}, p, { caption: cap.caption })); assert.equal(p.marks.length, 1, 'a save leaves the marks alone');
    // Nothing in the papers says it: still marked. Found: the paper joins the post and the mark goes.
    assert.deepEqual(await owner('kontenAiWrite', 'bukti', { id: p.id, kind: 'coach', text: BAD }), { ok: false }); assert.equal((await owner('kontenBoot')).posts[0].marks.length, 1);
    V.edit = () => JSON.stringify({ baris: [{ n: 1, klaim: true, bukti: 'resulted in no further gains' }] });
    const ok = await owner('kontenAiWrite', 'bukti', { id: p.id, kind: 'coach', text: BAD }); assert.deepEqual([ok.ok, ok.post.marks, ok.post.sources.map(x => [x.id, x.pick])], [true, [], [['10.1/a', true]]]); assert.match(ok.refs, /^Sumber:\nMorton/);
    assert.deepEqual(await owner('kontenAiWrite', 'alami', { id: p.id, kind: 'coach', text: BAD, said: 'klienku makan protein secukupnya', f: 'body' }), { text: 'Di klienku, protein secukupnya saja.' }); await assert.rejects(owner('kontenAiWrite', 'alami', { text: 'x' }), /kamu alami/);
    await assert.rejects(helper('kontenUnmark', p.id, BAD), /Hanya pemilik/);
    const a = (await owner('kontenAiWrite', 'sudut', { kind: 'coach' })).angles; assert.ok(a[0].paper && a[0].by, 'an angle names its paper, and needs no idea first');
    // No answer from the fact check is said out loud.
    V.edit = () => 'maaf'; assert.match((await owner('kontenAiWrite', 'caption', q)).issues.join(), /belum sempat dicek/);
  });

  test('photos and memes: private, only marked photos can be used; the AI sees names, never a picture', async () => {
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, reply), { owner, helper, files } = await setup({ ai });
    await owner('kontenAiAdd', GEM(1));
    const a = await owner('kontenPicAdd', { type: 'foto', name: 'Squat klien', data: PNG, thumb: JPG, ok: false }), b = await owner('kontenPicAdd', { type: 'foto', name: 'Aku di gym', data: PNG, ok: true });
    const m = await helper('kontenPicAdd', { type: 'meme', name: 'Kucing', words: 'kaget', data: PNG }), h = await helper('kontenPicAdd', { type: 'foto', name: 'Dari pembantu', data: PNG, ok: true });
    assert.deepEqual(h.pics.map(x => [x.name, x.ok]).sort(), [['Aku di gym', true], ['Dari pembantu', false], ['Kucing', true], ['Squat klien', false]]);
    await assert.rejects(owner('kontenPicGet', a.id), /belum setuju/); assert.equal((await owner('kontenPicGet', b.id)).data, PNG);
    ai.calls.length = 0;
    await helper('kontenAiWrite', 'carousel', { idea: 'x', kind: 'coach' });
    const sent = ai.calls.map(c => c.body).join(''); assert.match(sent, /Aku di gym/); assert.match(sent, /Kucing/); assert.doesNotMatch(sent, /Squat klien|Dari pembantu|iVBOR|inline_data|image_url/i);
    // The AI is offered the whole library, not only the newest pictures.
    await sql`insert into hq_content_pictures (id, type, name, words, ok, created_at) select 'banyak-' || n, 'meme', 'Meme nomor ' || n, '', true, now() + n * interval '1 second' from generate_series(1, 150) n`;
    ai.calls.length = 0; await helper('kontenAiWrite', 'carousel', { idea: 'x', kind: 'coach' });
    const all = ai.calls.map(c => c.body).join(''); assert.match(all, /Kucing/); assert.match(all, /Meme nomor 1\b/); assert.match(all, /Meme nomor 150/);
    await sql`delete from hq_content_pictures where id like 'banyak-%'`;
    assert.equal((await owner('kontenPicSave', a.id, { name: 'Squat', ok: true })).filter(x => x.id === a.id)[0].ok, true);
    assert.equal((await owner('kontenPicRemove', m.id)).length, 3); assert.equal(await files.get('konten', m.id), null);
    await assert.rejects(owner('kontenPicAdd', { type: 'foto', name: 'x', data: 'data:image/svg+xml;base64,PHN2Zz4=' }), /JPG/);
    const only = await owner('kontenPicAdd', { type: 'meme', name: 'Satu', data: PNG, one: true }); assert.deepEqual([only.pics, only.pic.id, only.pic.name], [undefined, only.id, 'Satu'], 'the page asks for the new picture alone, not for the whole list');
    assert.equal(await helper('kontenOops', { at: 'lepas', said: 'x' }), true);
  });

  test('a picture from another website: only public https addresses, redirects checked, only pictures', async () => {
    const seen = [], bytes = Buffer.from(PNG.split(',')[1], 'base64'), pic = (h) => new Response(bytes, { headers: h || { 'content-type': 'image/png' } }), to = l => new Response(null, { status: 302, headers: { location: l } });
    const world = { 'https://a.example/kucing.png': () => pic(), 'https://a.example/pindah': () => to('/kucing.png'), 'https://a.example/dalam': () => to('http://169.254.169.254/latest'), 'https://a.example/putar': () => to('/putar'),
      'https://a.example/halaman': () => new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }), 'https://a.example/x.svg': () => pic({ 'content-type': 'image/svg+xml' }), 'https://a.example/hilang': () => new Response('', { status: 404 }),
      'https://a.example/besar': () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1024 * 1024)); } }), { headers: { 'content-type': 'image/jpeg' } }) };
    const { owner, helper, raw } = await setup({ web: async (u, i) => { seen.push([u, i]); return world[u] ? world[u]() : Promise.reject(new TypeError('dns')); } });
    assert.equal((await owner('kontenPicUrl', 'https://a.example/kucing.png')).data, PNG); assert.equal((await helper('kontenPicUrl', 'http://a.example/pindah#x')).data, PNG);
    assert.deepEqual(seen.map(x => x[0]), ['https://a.example/kucing.png', 'https://a.example/pindah', 'https://a.example/kucing.png']);
    assert.ok(seen.every(x => x[1].redirect === 'manual' && Object.keys(x[1].headers).sort().join() === 'accept,user-agent' && !/xnk|zan/i.test(JSON.stringify(x[1].headers))));
    seen.length = 0;
    for (const u of ['dalam', 'putar', 'x.svg', 'hilang', 'tidak-ada']) await assert.rejects(owner('kontenPicUrl', 'https://a.example/' + u), /tidak bisa diambil/, u);
    await assert.rejects(owner('kontenPicUrl', 'https://a.example/halaman'), /link halaman/); await assert.rejects(owner('kontenPicUrl', 'https://a.example/besar'), /terlalu besar/);
    assert.ok(seen.every(x => x[0].startsWith('https://a.example/')), 'the inner address was never opened'); seen.length = 0;
    for (const u of ['', 'ftp://a.example/x', 'file:///etc/passwd', 'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://localhost/', 'https://db.internal/', 'https://a.example:8443/', 'https://u:p@a.example/', 'https://x.supabase.co/rest', 'https://satu/']) await assert.rejects(owner('kontenPicUrl', u), /tidak bisa diambil/, u);
    assert.equal(seen.length, 0); assert.equal((await raw('kontenPicUrl', 'x', 'https://a.example/kucing.png')).auth, true);
  });

  test('AI keys: backup, own choice, model, automatic, daily check, no secret on the server', async () => {
    const world = { [GEM(1)]: { tier: 'paid' }, [GROQ(1)]: { tier: 'paid' } }, { srv, owner, clock } = await setup({ ai: fakeAi(world) });
    await owner('kontenAiAdd', GEM(1));
    await assert.rejects(owner('kontenAiAdd', GEM(1)), /sudah ada/);
    let i = await owner('kontenAiAdd', GROQ(1));
    const g = i.keys.find(k => k.label === 'G1'), q = i.keys.find(k => k.label === 'Q1'), step = (x, id) => x.steps.find(s => s.id === id);
    assert.deepEqual([step(i, 'carousel').main, step(i, 'carousel').backup], [g.id, q.id]);
    i = await owner('kontenAiStep', 'carousel', q.id, '');
    assert.deepEqual([step(i, 'carousel').main, step(i, 'carousel').backup], [q.id, '']);
    await assert.rejects(owner('kontenAiStep', 'carousel', q.id, q.id), /berbeda/);
    await assert.rejects(owner('kontenAiStep', 'carousel', 'x', ''), /tidak ditemukan/);
    await assert.rejects(owner('kontenAiStep', 'aneh', q.id, ''), /tidak dikenal/);
    i = await owner('kontenAiModel', g.id, 'gemini-2.5-flash');
    assert.equal(i.keys.find(k => k.label === 'G1').model, 'gemini-2.5-flash');
    assert.equal((await owner('kontenAiAuto', false)).auto, false);
    i = await owner('kontenAiAuto', true);
    assert.deepEqual([i.auto, !!step(i, 'carousel').backup], [true, true], 'automatic again: both keys used');
    world[GROQ(1)].invalid = true;
    clock.set(at('2026-12-24', '10:00')); await srv.tick(); await srv.tick();   // one stale key per tick
    assert.equal((await owner('kontenAiInfo')).keys.find(k => k.label === 'Q1').status, 'error');
    const b = await setup({ noSecret: true });
    assert.equal((await b.owner('kontenAiInfo')).ready, false);
    await assert.rejects(b.owner('kontenAiAdd', GEM(1)), /belum disiapkan/);
    await b.srv.tick();
  });

  test('screens: small JPEG only, renamed by a helper, deleted by the owner; a slide not drawn yet has no file', async () => {
    const { owner, helper, files } = await setup();
    await assert.rejects(helper('kontenScreenAdd', { name: 'x', data: PNG, thumb: JPG }), /terlalu besar|JPG/);
    let l = await helper('kontenScreenAdd', { name: ' Beranda ', data: JPG, thumb: JPG });
    assert.deepEqual([l.length, l[0].name, l[0].data], [1, 'Beranda', undefined]);
    assert.equal((await helper('kontenScreenGet', l[0].id)).data, JPG);
    assert.equal((await helper('kontenScreenName', l[0].id, 'Jadwal'))[0].name, 'Jadwal');
    await assert.rejects(helper('kontenScreenRemove', l[0].id), /pemilik/);
    assert.equal((await owner('kontenScreenRemove', l[0].id)).length, 0);
    const p = await owner('kontenSave', Object.assign({ cid: 'c1', threads: 'Khusus', idea: 'Ide' }, POST));
    assert.deepEqual([p.threads, p.idea], ['Khusus', 'Ide']);
    await sql`insert into hq_content_media (id, content_id, pos, type, design) values ('m1', ${p.id}, 0, '', ${sql.json({ tpl: 's-title', f: { title: 'A' } })})`;
    assert.deepEqual((await owner('kontenMonth', '2026-12')).posts[0].media[0].tpl, 's-title');
    assert.deepEqual(await owner('kontenMediaGet', 'm1'), { id: 'm1', data: '', design: { tpl: 's-title', f: { title: 'A' } }, photo: '' });
    const r = await owner('kontenMediaAdd', p.id, { data: PNG, design: { tpl: 's-title', f: { title: 'A' } }, replace: 'm1' });
    assert.equal(r.nMedia, 1); assert.equal((await files.list('konten')).length, 1);
  });

  test('Kata-kataku: samples in, switched off, removed; the old example box moves in; only the owner', async () => {
    const { owner, helper, raw } = await setup();
    const a = await owner('kontenVoiceAdd', [{ text: 'Santai aja, pelan-pelan juga sampai kok', use: 'chat', origin: 'wa', kind: 'both' }, { text: 'santai aja pelan pelan juga sampai kok!', use: 'caption' }, { text: 'oke' }, { text: 'Hubungi 0812 3456 7890 ya kak', origin: 'edit', kind: 'x', use: 'y' }]);
    assert.equal(a.added, 2, 'the same words once, too short not at all'); assert.ok(!JSON.stringify(a).includes('7890'));
    assert.deepEqual(a.list.map(x => [x.origin, x.use, x.kind]).sort(), [['tempel', 'chat', 'both'], ['wa', 'chat', 'both']]);
    assert.equal((await owner('kontenVoiceAdd', [{ text: 'Santai aja, pelan-pelan juga sampai kok' }])).added, 0);
    const id = a.list[0].id;
    assert.equal((await owner('kontenVoiceSet', id, { active: false })).list.find(x => x.id === id).active, false);
    await assert.rejects(owner('kontenVoiceSet', 'tidak-ada', { active: false }), /tidak ditemukan/); await assert.rejects(owner('kontenVoiceSet', id, { text: 'x' }), /tidak ditemukan/);
    assert.equal((await owner('kontenVoiceRemove', id)).list.length, 1);
    await sql`insert into hq_content_settings (key, value) values ('style_coach', ${sql.json({ suara: 'aku', contoh: 'Contoh lama satu dua tiga\n---\nContoh lama empat lima enam' })})`;
    const b = await owner('kontenVoice'); assert.equal(b.list.filter(x => /Contoh lama/.test(x.text) && x.kind === 'coach').length, 2);
    assert.equal((await owner('kontenVoice')).list.length, 3); assert.equal((await owner('kontenAiInfo')).styleCoach.suara, 'aku');
    for (const fn of ['kontenVoice', 'kontenVoiceAdd', 'kontenVoiceSet', 'kontenVoiceRemove']) assert.match((await raw(fn, helper.tok, [])).error, /Hanya pemilik/);
  });

  test('learning from edits: only the owner’s own rewording, once, and a removed lesson stays away', async () => {
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => /menulis caption/.test(b) ? '{"caption":"Protein itu sangat penting bagi tubuh Anda semua. Simpan post ini dulu.","hashtags":"#a"}' : null), { owner, helper } = await setup({ ai });
    await owner('kontenAiAdd', GEM(1));
    const edits = async () => (await owner('kontenVoice')).list.filter(x => x.origin === 'edit').map(x => [x.before, x.text]);
    const p = await owner('kontenSave', Object.assign({}, POST, { cid: 'e1', caption: '' }));
    const c = await owner('kontenAiWrite', 'caption', { id: p.id, idea: 'protein' });
    await owner('kontenSave', Object.assign({}, p, { caption: c.caption, status: 'siap' })); assert.deepEqual(await edits(), [], 'untouched AI text teaches nothing');
    const mine = Object.assign({}, p, { caption: 'Protein itu penting, tapi santai aja semua. Simpan post ini dulu.', status: 'draf' });
    await owner('kontenSave', mine); assert.deepEqual(await edits(), [], 'a draft is not finished');
    await owner('kontenStatus', p.id, 'siap'); await owner('kontenStatus', p.id, 'terbit');
    const l = await owner('kontenVoice'), pair = l.list.filter(x => x.before); assert.deepEqual(pair.map(x => [x.before, x.text]), [['Protein itu sangat penting bagi tubuh Anda semua', 'Protein itu penting, tapi santai aja semua']]);
    await owner('kontenVoiceRemove', pair[0].id); await owner('kontenStatus', p.id, 'terbit'); assert.ok((await edits()).every(x => !x[0]), 'removed stays removed');
    // A helper's words are never the owner's, however often the owner saves after it.
    const h = await helper('kontenSave', Object.assign({}, POST, { cid: 'e2', caption: 'Helper menulis kalimat ini sendiri dari awal sampai akhir.' }));
    for (let i = 0; i < 2; i++) await owner('kontenSave', Object.assign({}, h, { status: 'siap' }));
    const o = await owner('kontenSave', Object.assign({}, POST, { cid: 'e3', caption: 'Pemilik menulis kalimat ini sendiri dari awal sampai akhir.' }));
    await helper('kontenSave', Object.assign({}, o, { caption: 'Helper mengganti semuanya jadi kalimat buatan helper sendiri.' }));
    for (let i = 0; i < 2; i++) await owner('kontenStatus', o.id, 'siap');
    assert.ok(!JSON.stringify(await edits()).includes('elper'));
    const s = await owner('kontenSave', Object.assign({}, POST, { cid: 'e4', status: 'siap', caption: 'Ini aku ketik sendiri tanpa AI, dari awal sampai akhir.' })); assert.ok((await edits()).some(x => !x[0] && /ketik sendiri/.test(x[1])));
    await owner('kontenDelete', s.id); assert.ok((await edits()).some(x => /ketik sendiri/.test(x[1])), 'the lesson outlives its post');
  });

  test('results: asked after a week, typed by the owner, compared, and the best hooks go to the AI', async () => {
    const asked = [], ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => { if (!/menyusun alur/.test(b)) return null; asked.push(b); return '{"alur":["Satu dua tiga.","Empat lima enam.","Tujuh delapan."],"hook":[{"gaya":"tanya","teks":"Hook nomor 9?"},{"gaya":"tanya","teks":"Cukup nggak segini?"}]}'; });
    const { owner, helper, raw, clock } = await setup({ ai }); await owner('kontenAiAdd', GEM(1));
    const made = []; for (let i = 0; i < 10; i++) made.push(await owner('kontenSave', Object.assign({}, POST, { cid: 'r' + i, title: 'Hasil ' + i, status: 'terbit', kind: 'coach', hook: 'Hook nomor ' + i + '?', hookStyle: i < 5 ? 'opini' : 'tanya' })));
    const draft = await owner('kontenSave', Object.assign({}, POST, { cid: 'rd' }));
    assert.deepEqual((await owner('kontenBoot')).hasil.due, [], 'not on the day itself');
    clock.set(at('2026-12-30', '10:01')); assert.equal((await owner('kontenBoot')).hasil.due.length, 10); assert.equal((await helper('kontenBoot')).hasil, null);
    for (const fn of ['kontenResult', 'kontenResultSave', 'kontenResultSkip']) assert.match((await raw(fn, helper.tok, made[0].id, {})).error, /Hanya pemilik/);
    await assert.rejects(owner('kontenResultSave', draft.id, { instagram: { views: '10' } }), /setelah post terbit/);
    await assert.rejects(owner('kontenResultSave', made[0].id, { instagram: { views: 'banyak' } }), /angka saja/); await assert.rejects(owner('kontenResultSave', made[0].id, { instagram: { saves: '3' } }), /tayangannya/); await assert.rejects(owner('kontenResultSave', made[0].id, {}), /minimal satu/);
    assert.equal((await owner('kontenResultSkip', made[0].id)).due.length, 9, 'skipped: not asked again');
    await owner('kontenResultSave', made[0].id, { instagram: { views: '1.000', saves: '10', likes: '' }, tiktok: { views: '' }, lain: { views: '5' } });
    assert.deepEqual((await owner('kontenResult', made[0].id)).rows, { instagram: { views: 1000, likes: null, comments: null, saves: 10, shares: null, follows: null } });
    let h; for (let i = 1; i < 10; i++) h = await owner('kontenResultSave', made[i].id, { instagram: { views: '1000', saves: String(i < 5 ? 10 : i === 9 ? 90 : 30) } });
    assert.deepEqual([h.due, h.works.n], [[], 10]); assert.deepEqual(h.works.groups.hook.map(g => [g.key, g.x]), [['tanya', 1.5], ['opini', .5]]); assert.equal(h.works.best[0].hook, 'Hook nomor 9?');
    const s = await owner('kontenAiWrite', 'cerita', { kind: 'coach', idea: 'latihan' }); assert.match(asked[0], /paling banyak disimpan dan dibagikan[\s\S]*Hook nomor 9\?/); assert.deepEqual(s.hooks.map(x => x.text), ['Cukup nggak segini?'], 'an old hook is not offered again');
    await owner('kontenAiWrite', 'cerita', { kind: 'xnk', idea: 'jadwal' }); assert.ok(!/paling banyak disimpan/.test(asked[1]), 'only hooks of the same kind of post');
    await owner('kontenStatus', made[9].id, 'draf'); assert.equal((await owner('kontenBoot')).hasil.works.n, 9); await owner('kontenDelete', made[9].id);
    clock.set(at('2027-02-20', '10:00')); assert.deepEqual((await owner('kontenBoot')).hasil.due, [], 'old posts are not asked for');
  });

  test('hook library, simpler words, the sceptic and two captions (T-4063…T-4071)', async () => {
    const ai = fakeAi({ [GEM(1)]: { tier: 'paid' } }, b => /mengganti istilah sulit/.test(b) ? '{"headline":"Otot membesar pelan","body":"Cukup 10 set seminggu untuk semua orang.","points":[]}'
      : /coach senior yang skeptis/.test(b) ? '{"kritik":[{"kalimat":"Cukup 10 set","debat":"Aku 20 set tetap maju.","jawab":"Lebih dari 99 set percuma.","ubah":"Mulai dari 10 set dulu","riset":0}]}'
      : /menulis caption/.test(b) ? '{"caption":"Otot perlu waktu buat tumbuh.\\n\\nMulai pelan-pelan saja dulu. Kamu sudah berapa lama?","pendek":"Otot perlu waktu. Semua orang pasti berhasil dalam sebulan.","cari":["otot"],"hashtags":"#gym"}'
      : /pemeriksa fakta/.test(b) ? (n => JSON.stringify({ baris: n ? [{ n: Number(n[1]), klaim: true, bukti: '', janggal: false, ganti: 'Hasil tiap orang beda.' }] : [{ n: 1, klaim: false, bukti: '', janggal: false, ganti: '' }] }))(/(\d+)\. (?:Cukup 10 set seminggu|Semua orang pasti)/.exec(b)) : null);
    const { owner, helper, raw, clock } = await setup({ ai }); await owner('kontenAiAdd', GEM(1));
    const mk = (cid, hook, status) => owner('kontenSave', Object.assign({}, POST, { cid, title: 'T ' + cid, status, kind: 'coach', hook }));
    const a = await mk('k1', 'Protein segunung itu boros', 'terbit'), b = await mk('k2', 'Kardio tiap hari?', 'terbit'); await mk('k3', 'kardio tiap hari', 'draf'); const c = await mk('k4', '', 'draf');
    await owner('kontenMediaAdd', c.id, { data: PNG, design: { tpl: 's-title', f: { title: 'Judul slide satu' } } });
    clock.set(at('2026-12-31', '10:00')); await owner('kontenResultSave', a.id, { instagram: { views: '1000', saves: '10' }, tiktok: { views: '500' } });
    const l = await owner('kontenHooks');
    assert.deepEqual([l[0].hook, l[0].got], ['Protein segunung itu boros', { views: 1500, saves: 10 }], 'a post with results first'); assert.equal(l.filter(x => /kardio/i.test(x.hook)).length, 1, 'the same hook once'); assert.ok(l.some(x => x.hook === 'Judul slide satu' && !x.got), 'the first slide stands in');
    assert.match((await raw('kontenHooks', helper.tok)).error, /Hanya pemilik/);
    const s = [{ layout: 'cut', headline: 'Hipertrofi itu pelan', body: 'Cukup 10 set per minggu untuk semua orang.', points: [] }], base = { id: b.id, kind: 'coach', title: 'Otot', slides: s, index: 0 };
    const e = await owner('kontenAiWrite', 'mudah', base); assert.equal(e.headline, 'Otot membesar pelan'); assert.deepEqual([e.body, e.cek[0].f, e.cek[0].text], ['Cukup 10 set seminggu untuk semua orang.', 'body', 'Cukup 10 set seminggu untuk semua orang.'], 'a claim without proof is marked, not changed');
    const k = await owner('kontenAiWrite', 'kritik', base); assert.deepEqual([k.points.length, k.points[0].answer, k.points[0].fix], [1, '', 'Mulai dari 10 set dulu']);
    await assert.rejects(owner('kontenAiWrite', 'kritik', { kind: 'coach', title: 'x', slides: [] }), /Isi dulu/);
    const w = await owner('kontenAiWrite', 'caption', { id: b.id, kind: 'coach', idea: 'otot' }); assert.match(w.short, /^Otot perlu waktu\./); assert.deepEqual([w.marks.map(x => x.text), w.cari], [['Semua orang pasti berhasil dalam sebulan.'], ['otot']], 'the short one is checked too');
    await owner('kontenDelete', c.id);
  });

  test('versions: what was replaced can come back, one job makes one version, ten stay, gone with the post', async () => {
    const { owner, helper, raw, clock, files } = await setup(); let t = at('2026-12-23', '10:00'); const later = m => clock.set(t += m * 60e3);
    const slide = (title, mark) => ({ v: 2, tpl: 's-text', look: 'putih', mark: mark || '', f: { title, body: 'Kalimat' } }), list = p => owner('kontenVersions', p.id);
    let p = await owner('kontenSave', Object.assign({}, POST, { cid: 'v1', threads: 'Utas' }));
    p = await owner('kontenMediaAdd', p.id, { data: PNG, design: slide('Satu') }); p = await owner('kontenMediaAdd', p.id, { data: PNG, design: slide('Dua') }); p = await owner('kontenMediaAdd', p.id, { data: PNG });
    const up = p.media[2].id; assert.deepEqual(await list(p), [], 'adding replaces nothing');
    p = await owner('kontenSave', Object.assign({}, p, { notes: 'Catatan', day: '2026-12-25' })); assert.equal((await list(p)).length, 0, 'the plan is not a version');
    p = await owner('kontenMediaAdd', p.id, { data: PNG, design: slide('Satu', '1/3'), replace: p.media[0].id }); assert.equal((await list(p)).length, 0, 'a new number on a slide is the same slide');
    for (const i of [0, 1]) p = await owner('kontenMediaAdd', p.id, { data: PNG, design: slide('Baru ' + i), replace: p.media[i].id });
    assert.deepEqual((await list(p)).map(v => [v.why, v.slides]), [['slide', ['Satu', 'Dua', '']]], 'a carousel written again is one version');
    p = await owner('kontenSave', Object.assign({}, p, { caption: 'Caption kedua' })); assert.equal((await list(p)).length, 1, 'the old words are in the newest version already');
    later(1); p = await owner('kontenSave', Object.assign({}, p, { caption: 'Caption ketiga' })); assert.deepEqual((await list(p)).map(v => v.caption), ['Caption kedua', 'Halo']);
    const first = (await list(p))[1].id; await sql`update hq_content set ai_text = ${sql.json({ caption: 'Halo', threads: '', slides: [] })} where id = ${p.id}`;
    const b = await owner('kontenVersionBack', p.id, first);
    assert.deepEqual([b.lost, b.rest, b.post.caption, b.post.threads], [0, 0, 'Halo', 'Utas']); assert.equal(b.post.media[2].id, up, 'the uploaded picture stayed');
    assert.deepEqual(b.post.media.map(m => m.type === ''), [true, true, false], 'slides come back as designs the page draws');
    assert.equal((await owner('kontenMediaGet', b.post.media[0].id)).design.f.title, 'Satu'); assert.ok(!(await files.get('konten', p.media[0].id)), 'the replaced file is in the trash');
    assert.deepEqual((await sql`select ai_text from hq_content where id = ${p.id}`)[0].ai_text, {}, 'words that came back teach nothing');
    p = (await owner('kontenVersionBack', p.id, (await list(p))[0].id)).post; assert.equal(p.caption, 'Caption ketiga', 'bringing back can be undone');
    p = await owner('kontenMediaRemove', up); later(20); p = await owner('kontenMediaRemove', p.media[1].id);
    const c = await owner('kontenVersionBack', p.id, first); assert.deepEqual([c.lost, c.post.media.length], [1, 2], 'an upload that was deleted cannot come back, and the page is told');
    for (let i = 0; i < 14; i++) { later(11); p = await owner('kontenSave', Object.assign({}, c.post, { caption: 'Ke-' + i })); }
    assert.equal((await list(p)).length, 10); await assert.rejects(owner('kontenVersionBack', p.id, first), /sudah tidak ada/);
    const q = await owner('kontenSave', Object.assign({}, POST, { cid: 'v2' })); await assert.rejects(owner('kontenVersionBack', q.id, (await list(p))[0].id), /sudah tidak ada/, 'only versions of this post');
    await owner('kontenSave', Object.assign({}, p, { status: 'terbit' })); assert.match((await raw('kontenVersionBack', helper.tok, p.id, (await list(p))[0].id)).error, /sudah terbit/);
    await owner('kontenDelete', p.id); assert.equal((await sql`select count(*)::int as n from hq_content_versions`)[0].n, 0);
  });

  test('tables: row level security on, nothing granted to anon', async () => {
    await setup();
    const r = await sql`select relname, relrowsecurity from pg_class where relname like 'hq_content%' and relkind = 'r' and relnamespace = ${SCH}::regnamespace order by relname`;
    assert.deepEqual(r.map(x => [x.relname, x.relrowsecurity]), ['hq_content', 'hq_content_ai_keys', 'hq_content_ai_steps', 'hq_content_ai_usage', 'hq_content_media', 'hq_content_papers', 'hq_content_pictures', 'hq_content_results', 'hq_content_screens', 'hq_content_settings', 'hq_content_subs', 'hq_content_versions', 'hq_content_voice'].map(t => [t, true]));
  });
}

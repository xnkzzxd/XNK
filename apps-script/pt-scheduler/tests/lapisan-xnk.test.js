'use strict';
// T-3554: isi dari Content Manager (XnkLayer) di atas isi bawaan. Lapisan yang rusak, ditarik atau tidak ada = isi bawaan.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const day = d => new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const at = h => new Date(Date.now() - h * 3600000).toISOString();
/** Lapisan baru = eksekusi baru: memo per eksekusi dikosongkan seperti di mesin. */
const put = (env, layer) => { env.context.XnkLayer = layer; vm.runInContext('_exLibIndex_ = null; _tplListMemo_ = null; if (typeof _exMatchIdx_ !== "undefined") _exMatchIdx_ = null;', env.context); };
const tip = (id, o) => Object.assign({ id, tipe: 'tips', untuk: 'semua', judul: 'Judul ' + id, isi: 'Isi.', url: '', kategori: '', sumber: '', sampai: '', dibuat: at(1) }, o);
const MEDIA = 'https://abcdefgh.supabase.co/storage/v1/object/public/xnk-public/konten/d/k' + 'a'.repeat(32);
const lib = env => vm.runInContext('EX_LIB_', env.context);
const more = env => env.call('getPortalMore', env.memberToken(KEY_A));

test('tips: marked Dari XNK, by audience and date, beside the coach’s own content', () => {
  const env = seededEnv(), t = env.adminToken();
  env.call('saveContent', t, { tipe: 'tips', judul: 'Punya coach', isi: 'Isi coach.' });
  const before = j(more(env).content);
  assert.equal(before.length, 1);
  put(env, { v: 3, data: { tips: [tip('a'), tip('k', { untuk: 'klien', dibuat: at(3) }), tip('c', { untuk: 'coach' }), tip('lama', { sampai: day(-1) }), tip('hari', { sampai: day(0), dibuat: at(5) })] } });
  const c = more(env).content;
  assert.deepEqual(c.map(x => x.id).sort(), ['xnk-a', 'xnk-hari', 'xnk-k', before[0].id].sort(), 'no coach-only and no expired tip');
  assert.deepEqual(c.find(x => x.id === before[0].id), before[0], 'the coach’s own item is untouched');
  assert.ok(c.filter(x => x.xnk).every(x => x.untuk === undefined));
  assert.equal(env.sheet('Content').rows.length, 2, 'nothing is written into the coach’s own content');
  // Coach: bell and Konten page.
  const bell = env.call('getNotifCenter', t);
  assert.deepEqual(bell.items.filter(x => x.g === 'xnk').map(x => x.id).sort(), ['xnk-a', 'xnk-c', 'xnk-hari']);
  assert.deepEqual(env.call('getAdminMore', t).lapis.tips.map(x => x.id).sort(), ['xnk-a', 'xnk-c', 'xnk-hari', 'xnk-k']);
  assert.ok(env.call('getPortalBootstrap', env.memberToken(KEY_A)).info.latestAt >= before[0].dibuat);
});

test('a client whose coach locked Info & Tips gets no XNK tips either', () => {
  const env = seededEnv(), t = env.adminToken();
  env.props.CLIENT_LOCK_ENABLED = 'true';
  put(env, { v: 1, data: { tips: [tip('a')] } });
  assert.equal(more(env).content.length, 1);
  env.call('setMemberLocks', t, 'PT-A', ['info']);
  assert.equal(more(env).content, null);
  assert.equal(env.call('getPortalBootstrap', env.memberToken(KEY_A)).info.latestAt, '');
});

test('checks: source for food and health, https links, known audience', () => {
  const env = seededEnv(), T = o => env.call('_xlCheck_', 'tip', '', tip('x', o));
  assert.throws(() => T({ kategori: 'Gizi' }), /butuh sumber/);
  assert.throws(() => T({ kategori: 'Kesehatan' }), /butuh sumber/);
  assert.equal(T({ kategori: 'Gizi', sumber: 'ISSN 2017' }).sumber, 'ISSN 2017');
  assert.throws(() => T({ tipe: 'video' }), /butuh link/);
  assert.throws(() => T({ url: 'javascript:alert(1)' }), /https/);
  assert.throws(() => T({ untuk: 'publik' }), /untuk siapa/);
  assert.throws(() => T({ judul: 'x'.repeat(81) }), /terlalu panjang/);
});

test('exercises: new name, steps, video and hide; the ID and history stay', () => {
  const env = seededEnv(), t = env.adminToken();
  const all = lib(env).filter(x => !x[5]), [a, b, c] = [all[0], all[1], all[2]];
  put(env, { v: 5, data: { ex: { [a[0]]: { n: 'Zebra Press XNK', c: ['Satu.', 'Dua.'] }, [b[0]]: { h: 1 }, [c[0]]: { v: MEDIA, p: MEDIA } } } });
  const L = more(env).lapis;
  assert.deepEqual([L.v, L.ex[a[0]], L.ex[b[0]], L.ex[c[0]]], [5, { n: 'Zebra Press XNK', c: ['Satu.', 'Dua.'] }, { h: 1 }, { v: MEDIA, p: MEDIA }]);
  assert.deepEqual(env.call('getAdminMore', t).lapis.ex, L.ex);
  const r = n => env.call('_exResolve_', '', n);
  assert.equal(r('Zebra Press XNK').exId, a[0]);
  assert.equal(r(a[1]).exId, a[0], 'the old name still finds the same exercise');
  assert.equal(env.call('_exLibOff_', b[0]), true);
  assert.equal(r(b[1]).exId, b[0], 'a hidden exercise keeps its history');
  assert.throws(() => env.call('_xlCheck_', 'gerakan', a[0], { n: b[1] }), /sudah dipakai/);
  assert.throws(() => env.call('_xlCheck_', 'gerakan', 'tidakada', { n: 'X' }), /tidak ada di pustaka/);
  assert.throws(() => env.call('_xlCheck_', 'gerakan', a[0], {}), /Belum ada yang diubah/);
  assert.throws(() => env.call('_xlCheck_', 'gerakan', a[0], { v: 'https://evil.test/x.mp4', p: MEDIA }), /Video belum lengkap/);
});

test('templates: a changed one replaces, a hidden one goes, a new one joins; broken ones fall back to the built-in', () => {
  const env = seededEnv(), t = env.adminToken();
  const base = j(env.call('_tplList_')), ids = () => env.call('getXnkTemplates', t).templates.map(x => x.id);
  assert.equal(base.length, 30);
  const m = Object.assign(j(base[0]), { title: 'Diubah XNK' }), ex = lib(env).find(x => x[1] === 'Bench Press (Barbell)' && !x[5]) || lib(env).find(x => !x[5] && x[10] === 'barbell');
  const baru = { id: 't-baru1', title: 'Baru', level: 'pemula', goal: 'otot', d: [['A', [['ex:' + ex[0], 3], ['SQ', 3]]]] };
  put(env, { v: 2, data: { tpl: [m, baru, { id: base[2].id, title: 'Rusak', level: 'x' }, { id: 't-rusak', title: 'R', level: 'pemula', goal: 'otot', d: [['A', [['ex:tidakada', 3]]]] }], tplOff: [base[1].id] } });
  const now = ids();
  assert.ok(!now.includes(base[1].id) && now.includes('t-baru1') && !now.includes('t-rusak'));
  assert.deepEqual(j(env.call('_tplById_', base[0].id)).title, 'Diubah XNK');
  assert.deepEqual(j(env.call('_tplById_', base[2].id)), base[2], 'a broken change shows the built-in one');
  // The named exercise is what the coach gets when the template is applied.
  env.call('applyXnkTemplate', t, 'PT-A', 't-baru1', 'full');
  const p = env.call('getMemberProgram', t, 'PT-A');
  assert.ok(JSON.stringify(p).includes(ex[0]), 'exercise ' + ex[0]);
  const s = env.call('_xlPreview_', 't-baru1', baru, 'full');
  assert.equal(s.days.length, 1);
  assert.throws(() => env.call('_xlCheck_', 'template', 't-x1', Object.assign({}, baru, { d: [['A', [['ex:tidakada', 3]]]] })), /tidak ada di pustaka/);
  assert.throws(() => env.call('_xlCheck_', 'template', 't-x1', Object.assign({}, baru, { d: [['A', [['SQ', 0]]]] })), /jumlah set/);
  base.forEach(b => assert.deepEqual(j(env.call('_xlCheck_', 'template', b.id, b)), Object.assign({}, b, { days: b.d.length }), b.id));
});

test('every library exercise can stand in a template, and resolves to itself', () => {
  const env = seededEnv(), bad = [];
  const prof = 'full', all = env.context._gymCatalog_(), ctx = { prof, rank: 9, all, eligible: all, avoid: [], tukar: {} };
  lib(env).filter(x => !x[5]).forEach(x => {
    const r = env.context._tplResolve_({ id: 't', title: 'T', level: 'pemula', goal: 'otot', days: 1, d: [['A', [['ex:' + x[0], 3]]]] }, ctx);
    const it = r.days[0] && r.days[0].items[0];
    if (!it || it.ex.exId !== x[0]) bad.push(x[0] + ' ' + x[1]);
  });
  assert.deepEqual(bad.slice(0, 5), [], bad.length + ' exercises');
});

test('no layer, a withdrawn one or a broken one: exactly the built-in content, same version text', () => {
  const env = seededEnv(), t = env.adminToken();
  const plain = seededEnv(), base = j(plain.call('_tplList_'));
  assert.equal(more(env).lapis, null);
  assert.equal(env.call('getAdminMore', t).lapis, null);
  const ver = env.call('_sharedVersion_');
  for (const bad of [null, { v: 0, data: {} }, { v: 4 }, { v: 4, data: 'x' }, 'x']) { put(env, bad); assert.equal(env.call('_sharedVersion_'), ver); assert.equal(more(env).lapis, null); }
  for (const odd of [{}, { tips: 'x', ex: [], tpl: {}, tplOff: 'x' }, { tips: [null, 5, {}], ex: { a: null, b: 7 }, tpl: [null, 'x', {}], tplOff: [null] }]) {
    put(env, { v: 7, data: odd });
    const m = more(env);
    assert.deepEqual([m.content.length, m.lapis], [0, { v: 7, ex: {} }]);
    assert.deepEqual(j(env.call('_tplList_')), base);
    assert.deepEqual(env.call('getAdminMore', t).lapis, { v: 7, ex: {}, tips: [] });
  }
});

test('Terbit and Tarik change the data version of every client and of the panel', () => {
  const env = seededEnv(), t = env.adminToken();
  const v = () => [env.call('getMyDataVer', env.memberToken(KEY_A)).ver, env.call('getMemberDataVer', t, 'PT-A').ver];
  const a = v(); put(env, { v: 1, data: {} });
  const b = v(); put(env, { v: 2, data: {} });
  const c = v();
  [0, 1].forEach(i => assert.equal(new Set([a[i], b[i], c[i]]).size, 3));
});

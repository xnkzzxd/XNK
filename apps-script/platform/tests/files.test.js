// Phase V (T-3120): photos and payment proofs on the new engine go to Supabase Storage (files.js), not Google Drive.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { createMemoryFiles, createStorageFiles } = require('../adapters/files.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, KEY_A, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const GS = gsSource();
const T = 'coach-files';
// 1×1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function seedData() {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  return { sheets, props: Object.assign({}, env.props) };
}
const post = (eng, fn, args) => eng.handle(T, JSON.stringify({ fn, args: args || [] })).then(r => ({ res: JSON.parse(r.text), stats: r.stats }));

async function setup(props) {
  const store = createMemoryStore();
  const data = seedData();
  Object.assign(data.props, props || {});
  await store.put(T, data);
  const files = createMemoryFiles({ base: 'https://x.supabase.co/storage/v1/object/public/xnk-public/' });
  const eng = createEngine(GS, { store, files });
  const admin = (await post(eng, 'adminLogin', [ADMIN_PIN])).res.data.token;
  const login = (await post(eng, 'memberLoginByKey', [KEY_A])).res;
  assert.equal(login.ok, true, JSON.stringify(login));
  return { store, files, eng, admin, member: login.data.token };
}
const box = f => f._box(T);

test('progress photo: private file, read back as a data URL, deleted into the trash', async () => {
  const { files, eng, member } = await setup();
  const up = await post(eng, 'uploadMyProgressPhoto', [member, PNG, 'image/png', 'depan']);
  assert.equal(up.res.ok, true, JSON.stringify(up.res));
  const ids = Object.keys(box(files).files);
  assert.equal(ids.length, 1);
  assert.match(ids[0], /^sb-[0-9a-f-]{36}$/);
  assert.equal(box(files).files[ids[0]].public, false, 'progress photos are never public');
  assert.equal(box(files).files[ids[0]].type, 'image/png');

  const list = (await post(eng, 'getMyProgress', [member])).res.data;
  const photo = (list.photos || [])[0];
  assert.ok(photo && photo.id, JSON.stringify(list.photos));
  assert.equal(JSON.stringify(list).indexOf(ids[0]), -1, 'the file id never reaches the browser');

  const got = await post(eng, 'getMyProgressPhoto', [member, photo.id]);
  assert.equal(got.res.ok, true, JSON.stringify(got.res));
  assert.equal(got.res.data.dataUrl, 'data:image/png;base64,' + PNG);
  assert.equal(got.stats.filePasses, 2, 'the file was loaded, then the request ran again');

  const del = await post(eng, 'deleteMyProgressPhoto', [member, photo.id]);
  assert.equal(del.res.ok, true, JSON.stringify(del.res));
  assert.deepEqual(Object.keys(box(files).files), []);
  assert.deepEqual(Object.keys(box(files).trash), ids);
});

test('coach and client profile photos are public and get a Supabase URL the server accepts', async () => {
  const { files, eng, admin, member } = await setup();
  const c = await post(eng, 'uploadCoachPhoto', [admin, PNG, 'c.png', 'image/png']);
  assert.equal(c.res.ok, true, JSON.stringify(c.res));
  assert.equal(c.res.data.url, 'https://x.supabase.co/storage/v1/object/public/xnk-public/' + T + '/d/' + c.res.data.fileId);
  assert.equal(box(files).files[c.res.data.fileId].public, true);

  const m = await post(eng, 'uploadMemberPhoto', [member, PNG, 'a.png', 'image/png']);
  assert.equal(m.res.ok, true, JSON.stringify(m.res));
  assert.match(m.res.data.url, /\/xnk-public\/coach-files\/d\/sb-/);
  const ok = await post(eng, 'updateMemberPhoto', [member, m.res.data.url]);
  assert.equal(ok.res.ok, true, JSON.stringify(ok.res));
  for (const bad of ['https://evil.example/xnk-public/coach-files/d/sb-1', m.res.data.url + '/../x', 'https://x.supabase.co/storage/v1/object/public/xnk-public/other/d/sb-1']) {
    const r = await post(eng, 'updateMemberPhoto', [member, bad]);
    assert.equal(r.res.ok, false, bad);
  }
  // the share card reads the avatar through the /d/<id> part of the URL
  const share = await post(eng, 'getMyShareData', [member, 'bulan', { avatars: true }]);
  assert.equal(share.res.ok, true, JSON.stringify(share.res).slice(0, 300));
  assert.equal(share.res.data.avatars.me, 'data:image/png;base64,' + PNG);
});

test('payment proof: private, replaced proof goes to the trash', async () => {
  const { files, eng, admin } = await setup({ FIN_ENABLED: 'true' });
  const exp = await post(eng, 'saveExpense', [admin, { amount: 1000, date: '2026-12-01', category: 'Alat', method: 'Tunai' }]);
  assert.equal(exp.res.ok, true, JSON.stringify(exp.res));
  const id = exp.res.data.id;
  const a = await post(eng, 'uploadFinanceProof', [admin, 'expense', id, PNG, 'image/png']);
  assert.equal(a.res.ok, true, JSON.stringify(a.res));
  const first = Object.keys(box(files).files);
  assert.equal(first.length, 1);
  assert.equal(box(files).files[first[0]].public, false);
  const g = await post(eng, 'getFinanceProof', [admin, 'expense', id]);
  assert.equal(g.res.ok, true, JSON.stringify(g.res));
  assert.equal(g.res.data.dataUrl, 'data:image/png;base64,' + PNG);
  await post(eng, 'uploadFinanceProof', [admin, 'expense', id, PNG, 'image/png']);
  assert.equal(Object.keys(box(files).files).length, 1);
  assert.deepEqual(Object.keys(box(files).trash), first);
});

test('a file that is gone reads as missing, and a miss blocks fetch and mail in that pass', async () => {
  const { eng } = await setup();
  const fetched = [];
  const inst = eng.instance({ tenant: T, sheets: {}, props: {}, cache: {}, files: { gone: null } });
  const run = inst.lookup('DriveApp');
  assert.throws(() => run.getFileById('gone').getBlob(), /tidak ditemukan/);
  assert.throws(() => run.getFileById('later-id').getBlob(), /dimuat/);
  const fetchApp = inst.lookup('UrlFetchApp');
  assert.throws(() => fetchApp.fetch('https://example.com'), /dimuat/);
  assert.deepEqual(inst.diff().need, ['later-id']);
  assert.equal(fetched.length, 0);
});

test('Storage REST store: paths, buckets, trash and share', async () => {
  const calls = [], objects = {};
  const res = (status, body, type) => ({ status, ok: status < 300, headers: { get: () => type || null },
    arrayBuffer: async () => (body instanceof Uint8Array ? body.buffer.slice(body.byteOffset, body.byteOffset + body.length) : new ArrayBuffer(0)), text: async () => '' });
  const fake = async (url, opt) => {
    const o = opt || {};
    calls.push((o.method || 'GET') + ' ' + url);
    const m = /\/storage\/v1\/object\/([^/]+)(?:\/(.*))?$/.exec(url);
    const bucket = m[1], p = m[2] && decodeURIComponent(m[2]);
    if (o.method === 'POST') { objects[bucket + ':' + p] = { b: o.body, t: o.headers['content-type'] }; return res(200); }
    if (o.method === 'DELETE') { JSON.parse(o.body).prefixes.forEach(x => delete objects[bucket + ':' + x]); return res(200); }
    const hit = objects[bucket + ':' + p];
    return hit ? res(200, hit.b, hit.t) : res(400);
  };
  const s = createStorageFiles({ url: 'https://p.supabase.co/', key: 'service-key', fetch: fake });
  await s.put('demo', { id: 'sb-abc123', bytes: new Uint8Array([1, 2]), type: 'image/png', public: false });
  assert.ok(objects['xnk-private:demo/d/sb-abc123']);
  const g = await s.get('demo', 'sb-abc123');
  assert.deepEqual([...g.bytes], [1, 2]);
  assert.equal(g.public, false);
  assert.equal(await s.get('demo', 'sb-none00'), null);
  await s.share('demo', 'sb-abc123');
  assert.ok(objects['xnk-public:demo/d/sb-abc123'] && !objects['xnk-private:demo/d/sb-abc123']);
  assert.equal((await s.get('demo', 'sb-abc123')).public, true);
  await s.trash('demo', 'sb-abc123');
  assert.deepEqual(Object.keys(objects), ['xnk-private:demo/trash/sb-abc123'], 'trash is private, never public');
  assert.equal(s.publicBase('demo'), 'https://p.supabase.co/storage/v1/object/public/xnk-public/demo/d/');
  await assert.rejects(() => s.get('../x', 'sb-abc123'), /bad path/);
  await assert.rejects(() => s.get('demo', '../../etc'), /bad path/);
});

test('Storage REST store: list (T-3125b) reads both buckets page by page, only the tenant\'s own folder, no trash', async () => {
  const seen = [];
  const names = { 'xnk-private': Array.from({ length: 1000 }, (_, i) => ({ name: 'p' + String(i).padStart(5, '0') })).concat([{ name: 'p-last1' }]), 'xnk-public': [{ name: 'pub001' }, { name: '.emptyFolderPlaceholder' }] };
  const fake = async (url, o) => {
    const m = /\/storage\/v1\/object\/list\/([^/]+)$/.exec(url);
    const body = JSON.parse(o.body);
    seen.push(m[1] + ' ' + body.prefix + ' ' + body.offset);
    const page = names[m[1]].slice(body.offset, body.offset + body.limit);
    return { ok: true, status: 200, json: async () => page };
  };
  const s = createStorageFiles({ url: 'https://p.supabase.co', key: 'k', fetch: fake });
  const ids = await s.list('demo');
  assert.equal(ids.length, 1002);
  assert.ok(ids.includes('p-last1') && ids.includes('pub001') && !ids.includes('.emptyFolderPlaceholder'));
  assert.deepEqual(seen, ['xnk-private demo/d 0', 'xnk-private demo/d 1000', 'xnk-public demo/d 0']);
  await assert.rejects(() => s.list('../x'), /bad path/);
});

test('purgeTrash: trash older than 30 days is deleted for good, newer trash and live files stay (T-3187)', async () => {
  const now = Date.parse('2026-12-11T00:00:00Z');
  const listed = [
    { name: 'old001', created_at: '2026-11-01T00:00:00Z' },
    { name: 'new001', created_at: '2026-12-01T00:00:00Z' },
    { name: '.emptyFolderPlaceholder', created_at: '2026-01-01T00:00:00Z' },
  ];
  const calls = [];
  const fake = async (u, o) => {
    calls.push([o.method, u, o.body ? JSON.parse(o.body) : null]);
    if (/\/object\/list\//.test(u)) return new Response(JSON.stringify(listed), { status: 200 });
    return new Response('{}', { status: 200 });
  };
  const s = createStorageFiles({ url: 'https://p.supabase.co', key: 'k', fetch: fake });
  assert.equal(await s.purgeTrash('demo', 30, now), 1);
  assert.deepEqual(calls[0][2].prefix, 'demo/trash');
  const del = calls.find(c => c[0] === 'DELETE');
  assert.deepEqual(del[2].prefixes, ['demo/trash/old001']);
  await assert.rejects(() => s.purgeTrash('../x', 30), /bad path/);
  const m = createMemoryFiles({ now: () => now - 40 * 864e5 });
  await m.put('t', { id: 'aaaaaa', bytes: new Uint8Array([1]), type: 'image/png' });
  await m.trash('t', 'aaaaaa');
  assert.equal(await m.purgeTrash('t', 30, now), 1);
  assert.deepEqual(Object.keys(m._box('t').trash), []);
});

// Phase V (T-3125): copy a coach from Apps Script (moveExport in src/Pindah.gs) into the new engine's store.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../adapters/move.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, KEY_A, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const GS = gsSource();
const SECRET = 'm'.repeat(40);
const T = 'coach-move';

function oldSystem() {
  const env = seededEnv();
  env.props.MOVE_SECRET = SECRET;
  env.props.PUSH_GH_TOKEN = 'gh-x';
  env.props.MOVE_PUSHBACK_URL = 'https://x.supabase.co/functions/v1/xnk-engine/a';
  const D = require('vm').runInContext('Date', env.context);
  env.ss.seed('Tes', [['Nama', 'Tanggal', 'Angka', 'Ya'], ['a', new D('2026-12-01T03:04:05Z'), 1.5, true], ['', new D(NaN), 0, false], ['', '', '', '']]);
  ['runReminderTick', 'sendDailyReminderEmail', 'sendDailyReminderEmail'].forEach(h => env.triggers.push({ getHandlerFunction: () => h }));
  env.context.MOVE_EXPORT_ROWS = 3;   // force several pages per sheet
  // Like doPost over the network: arguments and answers are JSON.
  const call = req => Promise.resolve(env.call('moveExport', SECRET, req));
  return { env, call };
}
const post = (eng, fn, args) => eng.handle(T, JSON.stringify({ fn, args: args || [] })).then(r => JSON.parse(r.text));

test('moveExport refuses without MOVE_SECRET, with a short or a wrong secret', () => {
  const env = seededEnv();
  assert.throws(() => env.call('moveExport', '', null), /tidak valid/);
  env.props.MOVE_SECRET = 'short';
  assert.throws(() => env.call('moveExport', 'short', null), /tidak valid/);
  env.props.MOVE_SECRET = SECRET;
  assert.throws(() => env.call('moveExport', 'n'.repeat(40), null), /tidak valid/);
  assert.equal(env.call('moveExport', SECRET, null).sheets.length > 0, true);
});

test('pull → load → verify: every sheet, row and cell, the properties (minus Telegram / GitHub / the move secret) and the triggers', async () => {
  const { env, call } = oldSystem();
  const data = await M.pull(call);
  assert.deepEqual(data.order, env.ss.sheets.map(s => s.name));
  env.ss.sheets.forEach(s => assert.equal(data.counts[s.name], s.getLastRow(), s.name));
  assert.equal(data.props.ADMIN_PIN, ADMIN_PIN);
  ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_IDS', 'PUSH_GH_TOKEN', 'MOVE_SECRET', 'MOVE_PUSHBACK_URL'].forEach(k => assert.equal(k in data.props, false, k));
  assert.deepEqual(data.triggers, [{ h: 'runReminderTick', every: 60 }, { h: 'sendDailyReminderEmail', every: 1440, at: 5 }, { h: 'sendDailyReminderEmail', every: 1440, at: 20 }]);
  const tes = data.sheets.Tes;
  assert.equal(tes[1][1] instanceof Date && tes[1][1].toISOString(), '2026-12-01T03:04:05.000Z');
  assert.equal(isNaN(tes[2][1].getTime()), true);
  assert.deepEqual([tes[1][2], tes[1][3], tes[2][3]], [1.5, true, false]);

  const store = createMemoryStore();
  await M.load(store, T, data);
  const v = await M.verify(store, T, data);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.props.same, true);

  // The copy works: the same PIN and the same client key log in, and the clients are there.
  const eng = createEngine(GS, { store });
  const login = await post(eng, 'adminLogin', [ADMIN_PIN]);
  assert.equal(login.ok, true, JSON.stringify(login));
  const boot = await post(eng, 'getAdminBootstrap', [login.data.token]);
  const old = env.call('getAdminBootstrap', env.call('adminLogin', ADMIN_PIN).token);
  assert.deepEqual(boot.data.members.map(m => m.id).sort(), old.members.map(m => m.id).sort());
  assert.equal((await post(eng, 'memberLoginByKey', [KEY_A])).ok, true);
  assert.deepEqual((await store.load(T)).triggers.map(t => t.h || t), data.triggers.map(t => t.h));
});

test('verify notices a changed cell, a missing row and a changed property', async () => {
  const { call } = oldSystem();
  const data = await M.pull(call);
  const store = createMemoryStore();
  await M.load(store, T, data);
  // A cell differs.
  const d2 = Object.assign({}, data, { sums: Object.assign({}, data.sums, { MemberData: 'x' }) });
  assert.equal((await M.verify(store, T, d2)).ok, false);
  // A row is missing.
  const d3 = Object.assign({}, data, { counts: Object.assign({}, data.counts, { Schedules: data.counts.Schedules + 1 }) });
  const v3 = await M.verify(store, T, d3);
  assert.equal(v3.ok, false);
  assert.equal(v3.sheets.find(s => s.name === 'Schedules').same, false);
  // A property differs.
  const d4 = Object.assign({}, data, { props: Object.assign({}, data.props, { ADMIN_PIN: '000000' }) });
  assert.equal((await M.verify(store, T, d4)).props.same, false);
});

test('a page that does not move forward or loses rows stops the copy', async () => {
  const idx = { sheets: [{ name: 'A', rows: 3, cols: 1 }], props: {}, triggers: [] };
  await assert.rejects(M.pull(req => Promise.resolve(req ? { rows: [['x']], next: 1 } : idx)), /tidak maju/);
  await assert.rejects(M.pull(req => Promise.resolve(req ? { rows: [['x']], next: 0 } : idx)), /tidak cocok/);
});

test('every trigger the server code installs has a schedule in TRIGGER_SPECS', () => {
  const dir = path.join(__dirname, '..', '..', 'pt-scheduler', 'src');
  const handlers = new Set();
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).forEach(f => {
    const re = /newTrigger\('([A-Za-z_]+)'\)/g;
    let m;
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    while ((m = re.exec(src))) handlers.add(m[1]);
  });
  assert.ok(handlers.size >= 5);
  handlers.forEach(h => assert.ok(Array.isArray(M.TRIGGER_SPECS[h]), h + ' has no schedule in adapters/move.js'));
  assert.deepEqual(M.triggersFor(['runPushBack']), { specs: [], unknown: [] }, 'the copy back never runs on the new engine');
  assert.deepEqual(M.triggersFor(['runWarmTick', 'oldThing', 'runWarmTick']), { specs: [{ h: 'runWarmTick', every: 15 }], unknown: ['oldThing'] });
});

// T-3126: the way back. After the move the new engine holds the data; the old project pulls it every night.
test('copy back: the old project pulls the live copy into its own Sheet (changes made on the new engine arrive, secrets and switches stay)', async () => {
  const { env, call } = oldSystem();
  const data = await M.pull(call);
  const store = createMemoryStore();
  await M.load(store, T, data);
  const eng = createEngine(GS, { store });
  // Work on the new engine: a booking by a client, a settings change.
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).data.token;
  const s = require('../../pt-scheduler/tests/fixtures.js').wibSlot(30);
  assert.equal((await post(eng, 'clientBookSchedule', [mt, s])).ok, true);
  await store.commit(T, { sheets: {}, props: { set: { XNK_LIVE: 'true', SOME_SETTING: 'baru', MOVE_SECRET: 'x'.repeat(40) }, del: [] }, cache: { set: {}, del: [] }, files: { put: [], trash: [], share: [] } }, null);
  const snap = await store.load(T);
  const want = snap.sheets.Schedules.length;
  assert.ok(want > env.ss.getSheetByName('Schedules').getLastRow(), 'the new engine has a row the old Sheet lacks');

  // The engine's _export route, as the old project sees it (secret check + live check, then exportPage).
  const calls = [];
  const fetchExport = (url, opt) => {
    const b = JSON.parse(opt.payload);
    calls.push(b.req);
    if (b.secret !== SECRET) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: false, error: 'Permintaan tidak valid.' }) };
    if (snap.props.XNK_LIVE !== 'true') return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: false, error: 'Coach ini belum pindah.' }) };
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, data: M.exportPage(snap, b.req, { rows: 3 }) }) };
  };
  env.context.UrlFetchApp = { fetch: fetchExport };
  env.context.PUSHBACK_HOURS = Array.from({ length: 24 }, (_, i) => i);

  // Off until the owner runs setupPushBack.
  env.props.MOVE_PUSHBACK_URL = '';
  assert.equal(env.call('runPushBack').skipped, 'mati');
  assert.throws(() => env.call('setupPushBack', 'https://abc.supabase.co/functions/v1/xnk-engine/' + T), /pemilik/);
  env.activeUserEmail = env.effectiveUserEmail;   // the owner, in the editor
  assert.throws(() => env.call('setupPushBack', 'https://evil.example.com/x'), /tidak valid/);
  env.call('setupPushBack', 'https://abc.supabase.co/functions/v1/xnk-engine/' + T);
  assert.equal(env.props.MOVE_PUSHBACK_URL, 'https://abc.supabase.co/functions/v1/xnk-engine/' + T);
  env.activeUserEmail = '';

  env.props.HUB_SECRET = 'h'.repeat(40);
  env.props.XNK_READONLY = 'true';
  const r = env.call('runPushBack');
  assert.equal(r.error, undefined, JSON.stringify(r));
  assert.equal(r.left, 0);
  assert.equal(env.ss.getSheetByName('Schedules').getLastRow(), want, 'the booking made on the new engine is in the old Sheet');
  const tes = env.ss.getSheetByName('Tes').getRange(2, 1, 1, 4).getValues()[0];
  assert.equal(tes[1] instanceof Date || Object.prototype.toString.call(tes[1]) === '[object Date]', true, 'dates come back as dates');
  assert.equal(env.props.SOME_SETTING, 'baru', 'settings come back');
  assert.equal(env.props.MOVE_SECRET, SECRET, 'the old project keeps its own secret');
  assert.equal(env.props.XNK_READONLY, 'true', 'and its own read-only switch');
  assert.equal(env.props.XNK_LIVE, undefined);
  ['TELEGRAM_BOT_TOKEN'].forEach(k => assert.notEqual(env.props[k], undefined, k + ' untouched'));
  assert.ok(calls.filter(Boolean).length > 3, 'paged');
  // T-3134: the finished copy is also saved to Drive as tonight's backup, in XNK Backup/<coach>/Malam.
  assert.equal(r.backup.ok, true, JSON.stringify(r.backup));
  assert.equal(env.copies.length, 1);
  assert.equal(env.copies[0].from, env.ss.getId());
  const malam = env.folders.find(f => f.id === env.copies[0].parent);
  const coachDir = env.folders.find(f => f.id === malam.parent);
  assert.deepEqual([env.folders.find(f => f.id === coachDir.parent).name, coachDir.name, malam.name], ['XNK Backup', T, 'Malam']);
  assert.match(env.copies[0].name, new RegExp('^' + T + ' \\d{4}-\\d{2}-\\d{2}$'));
  assert.equal(env.mails.length, 0, 'no alert when all went well');
  // Done for today: the next hourly run does nothing.
  assert.equal(env.call('runPushBack').skipped, 'selesai');

  // A wrong secret or a coach not yet live (rehearsal copy) never writes.
  env.props.MOVE_PUSHBACK_STATE = '';
  snap.props.XNK_LIVE = 'false';
  const before = env.ss.getSheetByName('Schedules').getLastRow();
  assert.match(env.call('runPushBack').error, /belum pindah/);
  assert.equal(env.ss.getSheetByName('Schedules').getLastRow(), before);
});

// T-3134: nightly Drive backup. Last 8 kept, failures and a late copy reach the owner by email at once, once a day.
test('nightly backup: 8 copies kept, a failed copy or an unfinished night alerts the owner once', () => {
  const { env } = oldSystem();
  env.props.MOVE_PUSHBACK_URL = 'https://abc.supabase.co/functions/v1/xnk-engine/' + T;
  for (let i = 0; i < 10; i++) {
    const out = env.call('_pushBackBackup_', env.props.MOVE_PUSHBACK_URL, '2026-12-' + String(10 + i));
    assert.equal(out.ok, true);
  }
  const live = env.copies.filter(c => !c.trashed);
  assert.equal(live.length, 8, 'last 8 kept');
  assert.deepEqual(env.copies.filter(c => c.trashed).map(c => c.name), [T + ' 2026-12-10', T + ' 2026-12-11'], 'oldest go first');
  assert.equal(env.folders.filter(f => f.name === 'Malam').length, 1, 'one folder, reused');
  assert.equal(env.mails.length, 0);

  env.copyError = 'Drive penuh';
  const bad = env.call('_pushBackBackup_', env.props.MOVE_PUSHBACK_URL, '2026-12-20');
  assert.equal(bad.ok, false);
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].body, /gagal/);
  assert.doesNotMatch(JSON.stringify(env.mails[0]), /MOVE_SECRET|0812/);
  assert.equal(JSON.parse(env.props.MOVE_BACKUP_STATE).ok, false);

  // 06:00 WIB with tonight's copy unfinished: one email, not one per hour.
  env.mails.length = 0;
  env.call('_pushBackLate_', env.props.MOVE_PUSHBACK_URL, '2026-12-21', { day: '2026-12-21', done: ['A'], ok: false });
  env.call('_pushBackLate_', env.props.MOVE_PUSHBACK_URL, '2026-12-21', { day: '2026-12-21', done: ['A'], ok: false });
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].body, /belum lengkap/);
  // A finished night stays quiet.
  env.copyError = null;
  env.call('_pushBackBackup_', env.props.MOVE_PUSHBACK_URL, '2026-12-22');
  env.call('_pushBackLate_', env.props.MOVE_PUSHBACK_URL, '2026-12-22', { day: '2026-12-22', done: ['A'], ok: true });
  assert.equal(env.mails.length, 1);
});

// T-3134: restore reads a backup copy through the same moveExport, only after the owner points it there.
test('restore: setupMoveSource makes moveExport read a backup copy (owner only), empty goes back', () => {
  const { env } = oldSystem();
  const id = 'BACKUP_SHEET_ID_0123456789abc';
  const bk = env.context.SpreadsheetApp.openById(id);
  bk.insertSheet('Hanya_Di_Salinan').appendRow(['x']);
  assert.throws(() => env.call('setupMoveSource', id), /pemilik/);
  env.activeUserEmail = env.effectiveUserEmail;
  assert.throws(() => env.call('setupMoveSource', 'bad id!'), /tidak valid/);
  env.call('setupMoveSource', id);
  env.activeUserEmail = '';
  const idx = env.call('moveExport', SECRET, null);
  assert.deepEqual(idx.sheets.map(s => s.name), ['Hanya_Di_Salinan']);
  assert.equal(idx.props.MOVE_EXPORT_SRC, undefined, 'MOVE_* never leaves');
  env.activeUserEmail = env.effectiveUserEmail;
  env.call('setupMoveSource', '');
  env.activeUserEmail = '';
  assert.ok(env.call('moveExport', SECRET, null).sheets.some(s => s.name === 'Schedules'));
});

test('staged pull (T-3127): a copy split over several calls reads each answer once and ends with the same data', async () => {
  const { call } = oldSystem();
  const full = await M.pull(call);
  let reads = 0;
  const counted = req => { reads++; return call(req); };
  const saved = {};
  let clock = 0, steps = 0, data = null;
  while (!data) {
    if (++steps > 500) throw new Error('never finished');
    const stage = JSON.parse(JSON.stringify(saved));   // what the next call loads from move_stage
    const start = clock;
    const fn = M.stagedCall(counted, { stage, until: start + 1, now: () => clock++, save: async (k, v) => { saved[k] = JSON.parse(JSON.stringify(v)); } });
    try { data = await M.pull(fn); } catch (e) { assert.equal(e.later, true); }
  }
  assert.ok(steps > 2, 'took several calls: ' + steps + ' reads ' + reads);
  assert.equal(reads, Object.keys(saved).length, 'every answer read once');
  assert.deepEqual(data.counts, full.counts);
  assert.deepEqual(data.sums, full.sums);
});

test('staged pull: rows added to the old Sheet during a rehearsal copy are left for the next copy (fit), never mixed in', async () => {
  const { env, call } = oldSystem();
  const idx = await call(null);
  const grow = req => { if (req && req.sheet === 'Tes') env.ss.getSheetByName('Tes').appendRow(['baru', '', 2, false]); return call(req); };
  const first = req => (req ? grow(req) : Promise.resolve(idx));
  await assert.rejects(M.pull(first), /tidak cocok/);
  const data = await M.pull(first, { fit: true });
  assert.equal(data.counts.Tes, idx.sheets.find(s => s.name === 'Tes').rows);
});

// ── T-3125b: Drive files follow the coach ────────────────────────────────────────────────────────────────────────
const { createMemoryFiles } = require('../adapters/files.js');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');

function oldWithFiles() {
  const { env, call } = oldSystem();
  const mt = env.memberToken(KEY_A);
  env.call('uploadMyProgressPhoto', mt, PNG, 'image/png', 'depan');
  env.call('uploadMyProgressPhoto', mt, PNG, 'image/png', 'samping');
  const fcall = req => Promise.resolve(JSON.parse(JSON.stringify(env.call('moveFiles', SECRET, req))));
  return { env, call, fcall };
}

test('moveFiles: same secret as moveExport; lists only files the data refers to and refuses any other id', () => {
  const { env } = oldWithFiles();
  assert.throws(() => env.call('moveFiles', 'n'.repeat(40), null), /tidak valid/);
  const idx = env.call('moveFiles', SECRET, null);
  assert.deepEqual(idx.files.map(f => f.kind), ['progres', 'progres']);
  const one = env.call('moveFiles', SECRET, { id: idx.files[0].id });
  assert.equal(one.public, false);
  assert.equal(one.type, 'image/png');
  assert.equal(Buffer.from(one.b64, 'base64').toString('base64'), PNG);
  env.files.push({ getId: () => 'NOT_IN_DATA_1', getBlob: () => null });
  assert.throws(() => env.call('moveFiles', SECRET, { id: 'NOT_IN_DATA_1' }), /tidak valid/);
  // A photo URL in MemberData (Drive …/d/<id>) counts; a file in the trash answers gone.
  env.files[0].setTrashed(true);
  assert.equal(env.call('moveFiles', SECRET, { id: env.files[0].getId() }).gone, true);
});

test('copyFiles: files land in the store under the same id, private stays private; a second run copies nothing', async () => {
  const { env, call, fcall } = oldWithFiles();
  const store = createMemoryStore();
  await M.load(store, T, await M.pull(call));
  const files = createMemoryFiles();
  const r = await M.copyFiles(fcall, files, T);
  assert.deepEqual([r.listed, r.copied, r.had, r.failed, r.missing, r.done], [2, 2, 0, 0, 0, true]);
  const ids = env.call('moveFiles', SECRET, null).files.map(f => f.id);
  for (const id of ids) {
    const f = await files.get(T, id);
    assert.equal(Buffer.from(f.bytes).toString('base64'), PNG);
    assert.equal(f.public, false);
  }
  const again = await M.copyFiles(fcall, files, T);
  assert.deepEqual([again.copied, again.had], [0, 2]);
  // The engine serves the copied photo through the unchanged code (DriveApp.getFileById → Storage).
  const eng = createEngine(GS, { store, files });
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).data.token;
  const ph = await post(eng, 'getMyProgress', [mt]);
  assert.equal(ph.ok, true, JSON.stringify(ph).slice(0, 300));
});

test('copyFiles: stops reading when the time is up (done: false) and goes on where it stopped', async () => {
  const { fcall } = oldWithFiles();
  const files = createMemoryFiles();
  let t = 0;
  const first = await M.copyFiles(fcall, files, T, { until: 1, now: () => ++t });
  assert.equal(first.done, false);
  assert.equal(first.copied < 2, true);
  const rest = await M.copyFiles(fcall, files, T, { until: Infinity });
  assert.equal(rest.done, true);
  assert.equal(first.copied + rest.copied, 2);
});

test('copyFiles: a gone or failing file is counted, never stops the others', async () => {
  const { env, fcall } = oldWithFiles();
  env.files[1].setTrashed(true);
  const files = createMemoryFiles();
  const flaky = req => (req && req.id === env.files[0].getId() ? Promise.reject(new Error('Google sibuk')) : fcall(req));
  const r = await M.copyFiles(flaky, files, T);
  assert.deepEqual([r.copied, r.gone, r.failed, r.missing], [0, 1, 1, 1]);
});

// T-3133: the owner's old Google Form answers live in another spreadsheet (EVAL_SHEET_ID). The copy carries them as one
// extra sheet, the new engine serves it back through openById, and the way back never adds it as a tab.
test('other spreadsheet (old Google Form answers) is copied and read back through openById', async () => {
  const { env, call } = oldSystem();
  const id = require('vm').runInContext('EVAL_SHEET_ID', env.context);
  const form = env.context.SpreadsheetApp.openById(id);
  const D = require('vm').runInContext('Date', env.context);
  form.seed('Form Responses 1', [['Timestamp', 'Email', 'Nama Lengkap', 'Paket', 'Motivasi', 'Keselamatan', 'Kepuasan', 'Komunikasi', 'Profesionalisme'],
    [new D('2026-01-05T03:00:00Z'), '', 'Budi Form', 'Intensif', 5, 5, 4, 5, 5, '', '', '', '', '', 'Latihannya rapi.', 'Ya, boleh']]);
  const oldText = await env.call('getPublicTestimonials');
  assert.match(JSON.stringify(oldText), /Budi/, 'the old system reads the form');
  const data = await M.pull(call);
  const ext = '_xnk_ext:' + id;
  assert.equal(data.counts[ext], 2);
  const store = createMemoryStore();
  await M.load(store, T, data);
  assert.equal((await M.verify(store, T, data)).ok, true);
  const eng = createEngine(GS, { store });
  const r = await post(eng, 'getPublicTestimonials');
  assert.equal(r.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(r.data)), JSON.parse(JSON.stringify(oldText)), 'same testimonials on both systems');
  const snap = await store.load(T);
  const page = M.exportPage(snap, null);
  assert.equal(page.sheets.some(s => s.name === ext), false, 'the way back never writes it as a tab');
});

// ── T-3140: hub coaches (xnk.web.id, Library build) ──────────────────────────────────────────────────────────────
test('T-3140: moveExport names the account the project runs as; hubProps sets the Library build, the coach email and the new address only for a hub coach', async () => {
  const { env, call } = oldSystem();
  env.effectiveUserEmail = 'coach@example.com';
  const own = await M.pull(call);
  assert.equal(own.owner, 'coach@example.com');
  assert.deepEqual(M.hubProps(own, { site: 'https://app.xnkcoach.id/claudia' }), [], 'the owner\'s own coach (no HUB_SECRET): nothing set');
  assert.equal(own.props.XNK_BUILD, undefined);
  env.props.HUB_SECRET = 'h'.repeat(40);
  const hub = await M.pull(call);
  assert.deepEqual(M.hubProps(hub, { site: 'https://app.xnkcoach.id/claudia/' }), ['XNK_BUILD', 'XNK_OWNER_EMAIL', 'SITE_URL']);
  assert.equal(hub.props.XNK_BUILD, 'lib');
  assert.equal(hub.props.XNK_OWNER_EMAIL, 'coach@example.com');
  assert.equal(hub.props.SITE_URL, 'https://app.xnkcoach.id/claudia');
  const kept = await M.pull(call);
  kept.props.XNK_OWNER_EMAIL = 'set@example.com';
  M.hubProps(kept, {});
  assert.equal(kept.props.XNK_OWNER_EMAIL, 'set@example.com', 'an address already set is kept');
  assert.equal(kept.props.SITE_URL, env.props.SITE_URL, 'no new address = SITE_URL as it was');
  const old = await M.pull(call);
  delete old.owner;   // lib-v97: moveExport names no account; the move names it
  assert.deepEqual(M.hubProps(old, { owner: 'coach@example.com' }), ['XNK_BUILD', 'XNK_OWNER_EMAIL']);
  assert.equal(old.props.XNK_OWNER_EMAIL, 'coach@example.com');
  const bad = await M.pull(call);
  assert.throws(() => M.hubProps(bad, { site: 'http://evil' }), /tidak valid/);
  // Loaded and verified like any copy.
  const store = createMemoryStore();
  await M.load(store, T, hub);
  assert.equal((await M.verify(store, T, hub)).ok, true);
});

test('T-3140: after a move the old project stops reminders, emails, warm cache and push (the new engine sends them); copy back still runs', () => {
  const { env } = oldSystem();
  delete env.props.MOVE_PUSHBACK_URL;
  env.props.RMD_ENABLED = 'true';
  const tick = () => env.call('runReminderTick').skipped;
  assert.notEqual(tick(), 'pindah', 'not frozen yet: runs as before');
  env.call('setMovePause', SECRET, { at: '2026-12-20T16:00:00Z', min: 30, to: 'https://app.xnkcoach.id/claudia/klien/', freeze: true });
  assert.notEqual(tick(), 'pindah', 'frozen while copying, copy back not on yet: still runs');
  env.props.MOVE_PUSHBACK_URL = 'https://abc.supabase.co/functions/v1/xnk-engine/claudia';
  assert.equal(tick(), 'pindah');
  env.props.WARM_ENABLED = 'true';
  assert.equal(env.call('runWarmTick').skipped, 'pindah');
  assert.equal(env.context._moveRetired_(), true);
  assert.equal(env.call('runPushTick').skipped, 'pindah');
  const mails = env.mails.length;
  env.call('sendDailyReminderEmail');
  env.call('sendWeeklyReportEmail');
  assert.equal(env.mails.length, mails, 'no daily or weekly email from the old project');
  env.props.HUB_SECRET = 'h'.repeat(40);
  assert.equal(env.context._moveRetired_(), true, 'the same for a hub coach');
  env.call('setMovePause', SECRET, null);
  assert.equal(env.context._moveRetired_(), false, 'way back: unfreezing starts it again');
});

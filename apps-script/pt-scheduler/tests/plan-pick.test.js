'use strict';
// T-3180 (D74, Zan 2026-12-24): paket coach turun dengan klien lebih banyak dari batas baru. 3 hari untuk memilih, lalu
// otomatis (paling baru aktif); sesi yang sudah terjadwal tetap jalan, tanpa booking baru; tanpa tukar sampai paket naik.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, wibSlot } = require('./fixtures');

const SECRET = 'h'.repeat(40);
const j = x => JSON.parse(JSON.stringify(x));
const day = (env, n) => env.call('_addDaysIso_', env.call('_todayWib_'), n);
const holds = env => (env.sheet('ClientHolds') ? env.sheet('ClientHolds').rows.slice(1) : []);
const open = env => holds(env).filter(r => r[2] === 'paket' && r[6] === 'ok' && !r[10]).map(r => r[1]).sort();
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args }) } }).content);

/** 5 klien: D paling baru latihan, lalu E, lalu B (sesi selesai); A dan C belum pernah (tanggal data: C lebih baru). */
function hub() {
  const env = seededEnv();
  env.props.HUB_SECRET = SECRET;
  const md = env.sheet('MemberData');
  md.rows.push(['PT-D', 'Dodi', '6284444444444', '', '1/1/2026', '', 'P1', 'Regular 8', 8, 1, '', '', '1/1/2026', 'd'.repeat(32)],
    ['PT-E', 'Eka', '6285555555555', '', '1/1/2026', '', 'P1', 'Regular 8', 8, 1, '', '', '1/1/2026', 'e'.repeat(32)],
    ['PT-F', 'Selesai', '6286666666666', '', '1/1/2026', '', 'P1', 'Regular 8', 8, 8, '', '', '9/9/2026', 'f'.repeat(32)]);
  const done = (id, m, d) => env.sheet('Schedules').rows.push([id, m, m, '', wibSlot(d).start, wibSlot(d).end, '', 'completed', 'C-1', 'Rizky', '', '']);
  done('X1', 'PT-D', -1); done('X2', 'PT-E', -2); done('X3', 'PT-B', -9);
  const pushes = [];
  env.context._pushEvent_ = e => { pushes.push(e); return 1; };
  return { env, tok: env.adminToken(), pushes };
}
const trialOver = (env, daysAgo) => { env.props.XNK_PLAN = JSON.stringify({ tier: 'pro', trialUntil: day(env, -daysAgo), after: 'free' }); env.call('hubPlan', SECRET, JSON.parse(env.props.XNK_PLAN)); };
const boot = (env, tok) => j(env.call('getAdminBootstrap', tok)).plan;

test('masa coba selesai: hari ke-1 sampai ke-3 coach diminta memilih, semua klien masih jalan', () => {
  const { env, tok } = hub();
  trialOver(env, 1);
  const p = boot(env, tok).pick;
  assert.equal(p.max, 3);
  assert.equal(p.until, day(env, 2), 'hari ini + 2 = tiga hari');
  assert.deepEqual(p.list, ['PT-D', 'PT-E', 'PT-B', 'PT-C', 'PT-A'], 'paling baru aktif dulu; klien selesai tidak ikut');
  assert.equal(open(env).length, 0);
  assert.equal(env.call('runPlanPickJob_', env.call('_todayWib_'), 8), '', 'sebelum 09:00 tidak ada push');
  assert.equal(j(env.call('hubStatus', SECRET)).plan.pick, undefined, 'daftar klien tidak pernah ke HQ');
});

test('masih masa coba, tanpa batas, atau kliennya cukup: tidak ada yang diminta atau ditahan', () => {
  const { env, tok } = hub();
  env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: day(env, 0), after: 'free' });
  assert.equal(boot(env, tok).pick, undefined);
  const b = hub();
  b.env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(boot(b.env, b.tok).pick, undefined);
  assert.equal(b.env.call('runPlanPickJob_', day(b.env, 9), 10), '');
  assert.equal(JSON.parse(b.env.props.XNK_PICK).by, 'cukup', 'ditutup: klien ke-11 di bulan depan tidak membuka pilihan');
  assert.equal(open(b.env).length, 0);
  const c = seededEnv();   // produksi tanpa HUB_SECRET
  c.props.XNK_PLAN = JSON.stringify({ tier: 'free', drop: { at: '2026-01-01', max: 3 } });
  assert.equal(c.call('runPlanPickJob_', c.call('_todayWib_'), 10), '');
});

test('coach memilih: tepat sebanyak batas, sisanya ditahan, dan tidak bisa diubah lagi', () => {
  const { env, tok } = hub();
  trialOver(env, 1);
  assert.throws(() => env.call('savePlanPick', tok, ['PT-A', 'PT-B']), /Pilih 3 klien/);
  assert.throws(() => env.call('savePlanPick', tok, ['PT-A', 'PT-A', 'PT-B']), /Pilih 3 klien/);
  assert.throws(() => env.call('savePlanPick', tok, ['PT-A', 'PT-B', 'PT-F']), /sudah berubah/);
  assert.throws(() => env.call('savePlanPick', env.memberToken(KEY_A), ['PT-A', 'PT-B', 'PT-C']));
  assert.equal(env.call('savePlanPick', tok, ['PT-B', 'PT-C', 'PT-D']).held, 2);
  assert.deepEqual(open(env), ['PT-A', 'PT-E']);
  assert.equal(boot(env, tok).pick, undefined);
  assert.equal(boot(env, tok).clients.used, 3);
  assert.throws(() => env.call('savePlanPick', tok, ['PT-A', 'PT-B', 'PT-C']), /sudah tersimpan/);
  const h = holds(env).find(r => r[1] === 'PT-A');
  for (const [fn, args] of [['endClientHold', [tok, h[0]]], ['deleteClientHold', [tok, h[0]]],
    ['setClientHold', [tok, 'PT-A', { id: h[0], jenis: 'berhenti', mulai: day(env, 0) }]],
    ['addMember', [tok, { name: 'Ani', phone: '6281111111111', packageId: 'P1' }]]]) {
    const r = post(env, fn, args);
    assert.equal(r.ok, false, fn);
    assert.match(r.error, /batas paket/, fn);
  }
  assert.deepEqual(open(env), ['PT-A', 'PT-E']);
});

test('klien yang ditahan: sesi terjadwal tetap jalan, tanpa booking baru dari klien maupun coach', () => {
  const { env, tok } = hub();
  trialOver(env, 1);
  env.call('savePlanPick', tok, ['PT-B', 'PT-C', 'PT-D']);
  assert.ok(env.sheet('Schedules').rows.some(r => r[0] === 'SCH-A1'), 'sesi Ani tidak dihapus');
  assert.equal(env.call('completeSession', tok, 'SCH-A1').status, 'success');
  const s = wibSlot(4);
  assert.throws(() => env.call('addSchedule', tok, { memberId: 'PT-A', memberName: 'Ani', phone: '62', start: s.start, end: s.end, notes: '' }), /batas paket/);
  assert.throws(() => env.call('addRecurringSchedule', tok, { memberId: 'PT-A', memberName: 'Ani', phone: '62', startDate: day(env, 5), time: '10:00', duration: 60 }, { weekdays: [1], occurrences: 2 }), /batas paket/);
  const ani = env.memberToken(KEY_A);
  const r = env.call('clientBookSchedule', ani, { start: s.start, end: s.end, notes: '' }, { soft: true });
  assert.equal(r.code, 'hold');
  const mine = j(env.call('getPortalBootstrap', ani)).hold.current;
  assert.equal(mine.jenis, 'berhenti', 'klien melihat akun nonaktif, bukan soal paket coach (D79)');
  assert.equal(mine.label, 'Nonaktif');
  assert.throws(() => env.call('endMyHold', ani), /Hubungi coach/);
  env.call('addSchedule', tok, { memberId: 'PT-B', memberName: 'Budi', phone: '62', start: s.start, end: s.end, notes: '' });
});

test('tidak memilih: hari ke-4 server menyimpan tiga yang paling baru aktif, sekali saja', () => {
  const { env, tok, pushes } = hub();
  trialOver(env, 1);
  const t = env.call('_todayWib_');
  env.call('runPlanPickJob_', t, 9); env.call('runPlanPickJob_', t, 10);
  env.call('runPlanPickJob_', day(env, 1), 10);
  env.call('runPlanPickJob_', day(env, 2), 10);
  assert.deepEqual(pushes.map(p => p.url), ['/?buka=pilih', '/?buka=pilih'], 'hari pertama dan terakhir');
  assert.equal(env.call('runPlanRemindJob_', t), '', 'tidak dobel dengan push "Paket sekarang Free"');
  assert.equal(open(env).length, 0);
  env.call('runPlanPickJob_', day(env, 3), 0);
  assert.deepEqual(open(env), ['PT-A', 'PT-C']);
  assert.equal(pushes.length, 3);
  assert.equal(env.call('runPlanPickJob_', day(env, 4), 10), '');
  assert.equal(pushes.length, 3);
  assert.equal(boot(env, tok).pick, undefined);
  assert.ok(!pushes.some(p => /Dodi|Ani|628/.test(p.title + p.body)), 'tanpa nama atau nomor klien');
});

test('bukti bayar menunggu konfirmasi: tidak ada yang ditahan sampai diputuskan', () => {
  const { env } = hub();
  trialOver(env, 1);
  env.props.PLAN_PAY_REQ = JSON.stringify({ id: 'p', tier: 'pro30', status: 'menunggu' });
  assert.equal(env.call('runPlanPickJob_', day(env, 3), 10), '');
  assert.equal(open(env).length, 0);
  env.props.PLAN_PAY_REQ = JSON.stringify({ id: 'p', tier: 'pro30', status: 'tolak' });
  assert.ok(env.call('runPlanPickJob_', day(env, 3), 10));
  assert.equal(open(env).length, 2);
});

test('runPushTick menjalankannya walau push mati', () => {
  const { env } = hub();
  trialOver(env, 4);
  assert.ok(env.call('_pushTickRun_', new Date()).pick);
  assert.equal(open(env).length, 2);
});

test('sinkron harian HQ tidak mengulang putaran; paket naik mengaktifkan semua lagi', () => {
  const { env, tok } = hub();
  trialOver(env, 1);
  const at = boot(env, tok).pick.until;
  env.call('hubPlan', SECRET, { tier: 'free' });
  assert.equal(boot(env, tok).pick.until, at, 'HQ mengirim Free sesudah masa coba: batas hari sama');
  env.call('savePlanPick', tok, ['PT-B', 'PT-C', 'PT-D']);
  env.call('hubPlan', SECRET, { tier: 'free', upgradeWa: '62812' });
  assert.equal(boot(env, tok).pick, undefined);
  assert.equal(open(env).length, 2);
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(open(env).length, 0, 'semua aktif lagi');
  assert.equal(boot(env, tok).clients.used, 5);
  assert.equal(boot(env, tok).pick, undefined);
  env.call('hubPlan', SECRET, { tier: 'free' });
  assert.equal(boot(env, tok).pick.max, 3, 'turun lagi = memilih lagi');
  env.call('savePlanPick', tok, ['PT-B', 'PT-C', 'PT-D']);
  env.call('hubPlan', SECRET, { tier: 'gratis' });
  assert.equal(open(env).length, 0, 'Komplimen = tanpa batas');
});

test('paket naik sedikit tetapi klien masih lebih: memilih ulang dengan batas baru', () => {
  const { env, tok } = hub();
  trialOver(env, 1);
  env.call('savePlanPick', tok, ['PT-B', 'PT-C', 'PT-D']);
  env.call('hubPlan', SECRET, { tier: 'free', limits: { clients: 4 } });
  const p = boot(env, tok).pick;
  assert.equal(p.max, 4);
  assert.equal(p.list.length, 5);
});

test('cuti ikut dipilih; nonaktif buatan coach butuh tempat untuk aktif lagi', () => {
  const { env, tok } = hub();
  env.call('setClientHold', tok, 'PT-E', { jenis: 'cuti', mulai: day(env, 0), sampai: day(env, 6) });
  env.call('setClientHold', tok, 'PT-C', { jenis: 'berhenti', mulai: day(env, 0) });
  trialOver(env, 1);
  assert.deepEqual(boot(env, tok).pick.list, ['PT-D', 'PT-E', 'PT-B', 'PT-A']);
  env.call('savePlanPick', tok, ['PT-A', 'PT-B', 'PT-D']);
  assert.deepEqual(open(env), ['PT-E'], 'cuti berakhir sendiri tetapi tetap ditahan');
  const off = holds(env).find(r => r[2] === 'berhenti');
  assert.throws(() => env.call('endClientHold', tok, off[0]), /Batas klien aktif/);
  assert.throws(() => env.call('deleteClientHold', tok, off[0]), /Batas klien aktif/);
  const cuti = holds(env).find(r => r[2] === 'cuti');
  assert.equal(env.call('endClientHold', tok, cuti[0]).status, 'success', 'cuti sendiri boleh diakhiri');
  assert.deepEqual(open(env), ['PT-E']);
});

'use strict';
// T-3187 (D107): hapus akun klien + perbaikan data 3×24 jam. src/HapusAkun.gs, docs/platform/HapusAkun.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B, inDays } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
function setup(o) {
  const env = seededEnv();
  env.props.DATA_REQUESTS_ENABLED = 'true';
  if (o && o.live) env.props.HAPUS_AKUN_LIVE = 'true';
  return { env, ani: env.memberToken(KEY_A), budi: env.memberToken(KEY_B), admin: env.adminToken() };
}
const rows = (env, name) => (env.sheet(name) ? env.sheet(name).rows.slice(1).filter(r => r[0] !== '' && r[0] != null) : []);
const unthrottle = (env, k) => env.context.CacheService.getScriptCache().remove('throttle_' + k);

/** Satu baris di tiap sheet untuk Ani (PT-A) dan Budi (PT-B), plus berkas foto. */
function seedAll(env) {
  const file = id => { const f = { trashed: false, getId: () => id, isTrashed() { return this.trashed; }, setTrashed(t) { this.trashed = t; return this; } }; env.files.push(f); return f; };
  const photo = file('FILE_photo'), proof = file('FILE_proof'), avatar = file('FILE_avatar');
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-A')[5] = 'https://lh3.googleusercontent.com/d/' + avatar.getId();
  const mk = (name, headers, list) => { env.call('getOrCreateSheet_', name, headers); list.forEach(r => env.sheet(name).rows.push(r)); };
  for (const n of ['Progress', 'WorkoutLog', 'WorkoutSessions', 'FoodLog', 'FoodFeedback', 'ExerciseNotes', 'NutritionAdvice', 'Assessments',
    'FitnessTests', 'HealthScreening', 'ProgramLog', 'Tasks', 'ClientHolds', 'RenewalRequests']) {
    mk(n, ['ID', 'Member ID', 'Tanggal', 'Isi'], [[n + '-a1', 'PT-A', '2026-11-01', 'x'], [n + '-b1', 'PT-B', '2026-11-01', 'y'], [n + '-a2', 'PT-A', '2026-11-02', 'z']]);
  }
  mk('ProgressPhotos', ['ID', 'Member ID', 'Tanggal', 'Sisi', 'File ID', 'Dicatat Oleh'], [['PH-1', 'PT-A', '2026-11-01', 'depan', photo.getId(), 'klien']]);
  mk('ProgramItems', ['ID', 'Member ID', 'Template', 'Hari'], [['PI-1', 'PT-A', '', 'A'], ['PI-T', '', 'Full body', 'A']]);
  mk('SessionNotes', ['ID', 'Schedule ID', 'Member ID', 'Tanggal', 'Dilatih', 'Fokus Berikutnya', 'RPE', 'Catatan Pribadi'], [['SN-1', 'SCH-OLD', 'PT-A', '2026-11-01', 'squat', 'x', 7, 'lutut sakit']]);
  mk('PushSubs', ['Sub ID', 'Peran', 'Member ID', 'Endpoint'], [['SUB-A', 'member', 'PT-A', 'https://fcm.googleapis.com/x'], ['SUB-ADM', 'admin', '', 'https://fcm.googleapis.com/y']]);
  mk('PushOutbox', ['ID', 'Kunci', 'Dibuat', 'Sub ID'], [['O-1', 'k', '', 'SUB-A'], ['O-2', 'k2', '', 'SUB-ADM']]);
  mk('SessionRatings', ['ID', 'Schedule ID', 'Member ID', 'Tanggal', 'Bintang', 'Komentar', 'Izin Testimoni', 'Dibuat Pada'], [['R-1', 'SCH-OLD', 'PT-A', '2026-11-01', 5, 'Mantap, Ani di sini', 'ya', '']]);
  mk('PackageEvaluations', ['ID', 'Member ID', 'Paket', 'Tanggal', 'Motivasi', 'Keselamatan', 'Kepuasan', 'Komunikasi', 'Profesionalisme', 'Komentar', 'Izin Testimoni', 'Dibuat Pada'],
    [['E-1', 'PT-A', 'Regular 8', '2026-11-01', 5, 5, 4, 5, 5, 'Coach sabar', 'ya', '']]);
  mk('Members', ['Transaksi ID', 'Member ID', 'Tanggal', 'Jenis Transaksi', 'Paket ID', 'Nama Paket', 'Jumlah Sesi', 'Coach ID', 'Nama Coach', 'Catatan', 'Harga'],
    [['T-1', 'PT-A', '2026-10-01', 'Baru', 'P1', 'Regular 8', 8, 'C-1', 'Rizky', 'Ani bayar tunai', 800000]]);
  mk('Tagihan', ['ID Tagihan', 'Transaksi ID', 'Member ID', 'Nama Klien', 'Paket ID', 'Nama Paket', 'Coach ID', 'Tanggal', 'Total', 'Diskon', 'Status', 'Catatan'],
    [['B-1', 'T-1', 'PT-A', 'Ani Anggraini', 'P1', 'Regular 8', 'C-1', '2026-10-01', 800000, 0, 'lunas', 'cicil 2x']]);
  mk('Pembayaran', ['ID Bayar', 'ID Tagihan', 'Member ID', 'Tanggal', 'Jumlah', 'Metode', 'Kategori', 'Bukti File ID', 'Catatan'],
    [['PAY-1', 'B-1', 'PT-A', '2026-10-01', 800000, 'Tunai', 'Paket', proof.getId(), 'dari Ani']]);
  mk('ClassGroups', ['ID', 'Kode', 'Paket ID', 'Pembuat Member ID', 'Status', 'Dibuat Pada', 'Anggota'], [['G-1', 'ABC123', 'P1', 'PT-A', 'buka', '', 'PT-A,PT-B']]);
  env.sheet('Schedules').rows.push(['SCH-OLD', 'PT-A', 'Ani Anggraini', '6281111111111', inDays(-10), inDays(-9.96), 'catatan lama', 'completed', 'C-1', 'Rizky', inDays(-9.96), '']);
  return { photo, proof, avatar };
}

test('off by default: no button data, requests refused', () => {
  const env = seededEnv();
  const ani = env.memberToken(KEY_A);
  assert.equal(env.call('getPortalBootstrap', ani).dataReq, null);
  assert.equal(env.call('getAdminBootstrap', env.adminToken()).dataRequests, null);
  assert.throws(() => env.call('requestMyDeletion', ani, 'HAPUS'), /belum dinyalakan/);
  assert.throws(() => env.call('requestMyDataFix', ani, 'Nama saya salah eja'), /belum dinyalakan/);
});

test('client asks: must type HAPUS, one open request, can cancel; coach sees it with the deadline', () => {
  const { env, ani, admin } = setup();
  assert.throws(() => env.call('requestMyDeletion', ani, 'hapus aja'), /Ketik HAPUS/);
  const res = env.call('requestMyDeletion', ani, 'hapus');
  assert.equal(res.dataReq.hapus.status, 'minta');
  assert.equal(res.dataReq.hapus.daysLeft, 30);
  unthrottle(env, 'datareq_PT-A');
  env.call('requestMyDeletion', ani, 'HAPUS');
  assert.equal(rows(env, 'DataRequests').length, 1, 'a repeat adds nothing');
  const boot = env.call('getAdminBootstrap', admin).dataRequests;
  assert.equal(boot.live, false);
  assert.deepEqual(boot.items.map(x => [x.name, x.jenis, x.status]), [['Ani', 'hapus', 'minta']]);
  assert.equal(JSON.stringify(boot).indexOf('6281111111111'), -1, 'no phone number');
  const tg = env.fetches.filter(f => /telegram/.test(f.url)).map(f => JSON.parse(f.options.payload).text).join('\n');
  assert.match(tg, /MINTA HAPUS AKUN/);
  assert.doesNotMatch(tg, /Anggraini|6281/, 'first name only');
  const c = env.call('cancelMyDeletion', ani);
  assert.equal(c.dataReq.hapus, null);
  assert.equal(rows(env, 'DataRequests')[0][3], 'batal');
  assert.equal(env.call('getAdminBootstrap', admin).dataRequests.items.length, 0);
});

test('before the owner turns it live, the coach confirm only marks the request ready; nothing is deleted', () => {
  const { env, ani, admin } = setup();
  seedAll(env);
  assert.throws(() => env.call('confirmMemberDeletion', admin, 'PT-A'), /belum meminta/);
  env.call('requestMyDeletion', ani, 'HAPUS');
  const prev = env.call('previewMemberDeletion', admin, 'PT-A');
  assert.equal(prev.live, false);
  assert.equal(prev.counts.WorkoutLog.del, 2);
  assert.equal(prev.counts.Tagihan.anon, 1);
  assert.equal(prev.files, 3, 'progress photo, payment proof, profile photo');
  const res = env.call('confirmMemberDeletion', admin, 'PT-A');
  assert.equal(res.status, 'held');
  assert.equal(rows(env, 'DataRequests')[0][3], 'siap');
  assert.ok(env.memberRow('PT-A'), 'client still there');
  assert.equal(rows(env, 'WorkoutLog').length, 3);
});

test('live deletion: client rows gone, finance and past sessions kept without name, files trashed, others untouched', () => {
  const { env, ani, admin } = setup({ live: true });
  const f = seedAll(env);
  env.call('requestMyDeletion', ani, 'HAPUS');
  const res = env.call('confirmMemberDeletion', admin, 'PT-A');
  assert.equal(res.deleted, true);
  assert.equal(env.memberRow('PT-A'), undefined);
  for (const n of ['Progress', 'WorkoutLog', 'FoodLog', 'HealthScreening', 'Tasks', 'ClientHolds', 'SessionNotes', 'ProgressPhotos']) {
    assert.equal(rows(env, n).filter(r => r.includes('PT-A')).length, 0, n);
  }
  assert.equal(rows(env, 'WorkoutLog').length, 1, 'Budi keeps his row');
  assert.deepEqual(rows(env, 'ProgramItems').map(r => r[0]), ['PI-T'], 'templates stay');
  assert.deepEqual(rows(env, 'PushSubs').map(r => r[0]), ['SUB-ADM']);
  assert.deepEqual(rows(env, 'PushOutbox').map(r => r[0]), ['O-2']);
  // Kept, without the client.
  const bill = rows(env, 'Tagihan')[0];
  assert.equal(bill[8], 800000);
  assert.equal(bill[3], 'Klien dihapus');
  assert.equal(bill[11], '');
  assert.match(bill[2], /^HAPUS-/);
  const pay = rows(env, 'Pembayaran')[0];
  assert.equal(pay[4], 800000);
  assert.equal(pay[7], '');
  assert.equal(pay[8], '');
  assert.equal(pay[2], bill[2], 'one tombstone id across sheets');
  const log = rows(env, 'Members')[0];
  assert.equal(log[10], 800000);
  assert.equal(log[9], '');
  const sched = rows(env, 'Schedules');
  assert.equal(sched.find(r => r[0] === 'SCH-A1'), undefined, 'future session deleted');
  const old = sched.find(r => r[0] === 'SCH-OLD');
  assert.deepEqual([old[2], old[3], old[6], old[7]], ['Klien dihapus', '', '', 'completed']);
  assert.equal(rows(env, 'SessionRatings').length, 0, 'session ratings are removed (owner decision)');
  assert.equal(rows(env, 'PackageEvaluations').length, 0, 'package evaluations are removed');
  assert.equal(rows(env, 'ClassGroups')[0][6], 'PT-B');
  assert.match(rows(env, 'ClassGroups')[0][3], /^HAPUS-/);
  for (const file of [f.photo, f.proof, f.avatar]) assert.equal(file.isTrashed(), true);
  const req = rows(env, 'DataRequests')[0];
  assert.equal(req[3], 'selesai');
  assert.match(req[1], /^HAPUS-/, 'the request keeps no client id');
  assert.ok(JSON.parse(req[9]).WorkoutLog.del === 2);
  // Nothing anywhere still names Ani or her number.
  for (const sh of env.ss.getSheets()) {
    const text = JSON.stringify(sh.getDataRange().getValues());
    assert.equal(/Anggraini|6281111111111|PT-A\b/.test(text), false, sh.getName());
  }
  assert.throws(() => env.call('getPortalBootstrap', ani).profile.id, /./, 'the old token no longer works');
});

test('ratings and reviews go entirely, other clients keep theirs', () => {
  const { env, ani, admin } = setup({ live: true });
  seedAll(env);
  env.sheet('SessionRatings').rows.push(['R-2', 'SCH-B', 'PT-B', '2026-11-02', 4, 'Oke', 'ya', '']);
  env.sheet('PackageEvaluations').rows.push(['E-2', 'PT-B', 'Regular 8', '2026-11-02', 4, 4, 4, 4, 4, 'Baik', 'ya', '']);
  env.call('requestMyDeletion', ani, 'HAPUS');
  const prev = env.call('previewMemberDeletion', admin, 'PT-A');
  assert.equal(prev.counts.SessionRatings.del, 1);
  assert.equal(prev.counts.PackageEvaluations.del, 1);
  env.call('confirmMemberDeletion', admin, 'PT-A');
  assert.deepEqual(rows(env, 'SessionRatings').map(r => r[0]), ['R-2']);
  assert.deepEqual(rows(env, 'PackageEvaluations').map(r => r[0]), ['E-2']);
});

test('day 7 and 25 remind the coach, day 28 emails the owner, day 30 deletes (only when live)', () => {
  const { env, ani } = setup();
  env.call('requestMyDeletion', ani, 'HAPUS');
  const r0 = j(env.call('_dataReqRows_'))[0];
  const at = Date.parse(r0.at), day = n => new Date(at + n * 86400000 + 3600000);
  const step = n => env.call('_dataReqDueStep_', j(env.call('_dataReqRows_'))[0], day(n).getTime());
  assert.equal(step(3), '');
  assert.equal(step(8), 'h7');
  env.call('runDataRequestJob_', { now: day(8) });
  assert.equal(step(9), '', 'sent once');
  assert.equal(step(26), 'h25');
  env.call('runDataRequestJob_', { now: day(29) });
  assert.equal(rows(env, 'DataRequests')[0][10], 'h7,h25,h28', 'a missed step is not sent late');
  env.call('runDataRequestJob_', { now: day(31) });
  assert.ok(env.memberRow('PT-A'), 'not live: kept, owner told');
  env.props.HAPUS_AKUN_LIVE = 'true';
  env.call('runDataRequestJob_', { now: day(31) });
  assert.equal(env.memberRow('PT-A'), undefined);
  assert.equal(rows(env, 'DataRequests')[0][8], 'otomatis-30-hari');
});

test('data fix: text checked, 72-hour deadline, coach closes it; text never goes to Telegram', () => {
  const { env, ani, admin } = setup();
  assert.throws(() => env.call('requestMyDataFix', ani, 'x'), /Tulis data/);
  const res = env.call('requestMyDataFix', ani, 'Tanggal lahir saya 12 Mei 1990');
  assert.equal(res.dataReq.perbaiki.hoursLeft, 72);
  unthrottle(env, 'datafix_PT-A');
  assert.throws(() => env.call('requestMyDataFix', ani, 'Satu lagi ya coach'), /masih ada/i);
  const item = env.call('getAdminBootstrap', admin).dataRequests.items[0];
  assert.equal(item.isi, 'Tanggal lahir saya 12 Mei 1990');
  assert.equal(env.fetches.some(f => /12 Mei 1990/.test(f.options && f.options.payload || '')), false);
  const done = env.call('closeDataRequest', admin, 'PT-A', item.id);
  assert.equal(done.dataRequests.items.length, 0);
  assert.equal(env.call('getPortalBootstrap', ani).dataReq.perbaiki, null);
});

test('a coach only sees and confirms their own clients', () => {
  const { env, ani, budi } = setup();
  env.call('requestMyDeletion', ani, 'HAPUS');
  env.call('requestMyDeletion', budi, 'HAPUS');
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-B')[10] = 'C-1';
  env.call('setCoachPin', env.adminToken(), 'C-1', '135790');
  const coach = env.call('adminLogin', '135790').token;
  const post = (fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args }) } }).content);
  const boot = post('getAdminBootstrap', [coach]).data;
  assert.deepEqual(boot.dataRequests.items.map(x => x.memberId), ['PT-B']);
  assert.equal(post('confirmMemberDeletion', [coach, 'PT-A']).ok, false);
  assert.equal(post('confirmMemberDeletion', [coach, 'PT-B']).data.status, 'held', 'own client goes through');
});

test('every sheet the server creates is weighed for deletion (HAPUS_PLAN or HAPUS_SKIP)', () => {
  const { env } = setup();
  const plan = env.context.HAPUS_PLAN.map(p => p.s).concat(env.context.HAPUS_SKIP);
  const missing = env.context.TIDY_KNOWN_SHEETS.filter(n => plan.indexOf(n) < 0);
  assert.deepEqual(Array.from(missing), [], 'add new sheets to HAPUS_PLAN (client data) or HAPUS_SKIP');
});

test('client copy (Unduh data saya): own rows only, no login key or coach-private notes', () => {
  const off = seededEnv();
  assert.throws(() => off.call('exportMyOwnData', off.memberToken(KEY_A)), /belum dinyalakan/);
  const { env, ani } = setup();
  seedAll(env);
  const r = j(env.call('exportMyOwnData', ani));
  const by = {};
  r.sheets.forEach(s => { by[s.name] = s.rows; });
  assert.ok(by.MemberData && by.MemberData.length === 2, 'profile row');
  assert.equal(by.MemberData[0].indexOf('Kunci Link'), -1, 'login key never leaves the server');
  assert.equal(by.WorkoutLog.length, 3, 'header + two own rows');
  assert.equal(JSON.stringify(r).indexOf('PT-B'), -1, 'no other client');
  assert.equal(by.SessionNotes[0].indexOf('Catatan Pribadi'), -1);
  assert.equal(by.SessionNotes[0].indexOf('RPE'), -1);
  assert.equal(by.ClassGroups, undefined, 'class groups list other clients');
  assert.equal(by.PushSubs, undefined);
  assert.equal(by.Pembayaran[0].indexOf('Bukti File ID'), -1);
  assert.ok(by.SessionRatings, 'own ratings are part of the copy');
  assert.throws(() => env.call('exportMyOwnData', ani), /Tunggu sebentar/, 'throttled');
});

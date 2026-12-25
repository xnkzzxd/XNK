'use strict';
// Coach tetap klien (src/GantiCoach.gs): booking dan seri hanya dengan coach sendiri; perpanjang boleh dengan coach lain setelah disetujui; ganti coach = permintaan ke pemilik.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, wibSlot, KEY_A } = require('./fixtures');

const HEAD = ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'];
function setup(own, coaches) {
  const env = seededEnv();
  env.ss.seed('Coaches', [HEAD].concat(coaches || [['C-1', 'Rizky', '6281', '', '', '', '', true], ['C-2', 'Dewi', '6282', '', '', '', '', true]]));
  const row = env.sheet('MemberData').rows.find(r => r[0] === 'PT-A');
  row[10] = own || ''; row[11] = '';
  const m = env.memberToken(KEY_A);
  const book = (coachId, day) => env.call('clientBookSchedule', m, Object.assign({ coachId }, wibSlot(day || 3)), { soft: true });
  return { env, row, m, book, owner: env.adminToken() };
}
const reqs = env => (env.sheet('CoachRequests') ? env.sheet('CoachRequests').rows.slice(1) : []);

test('booking: own coach only; another coach is refused', () => {
  const { env, book } = setup('C-1');
  const n = env.sheet('Schedules').rows.length;
  assert.throws(() => book('C-2'), /Satu paket untuk satu coach\. Coach Kakak: Rizky/);
  assert.equal(env.sheet('Schedules').rows.length, n);
  assert.equal(book('C-1').coachId, 'C-1');
  assert.equal(book('', 4).coachId, 'C-1', 'no pick = own coach');
});

test('no coach yet: the first booking decides, then it is locked', () => {
  const { row, book } = setup('');
  assert.throws(() => book(''), /coach/i);
  assert.equal(book('C-2').coachId, 'C-2');
  assert.equal(row[10], 'C-2');
  assert.equal(row[11], 'Dewi');
  assert.throws(() => book('C-1', 4), /Satu paket untuk satu coach/);
});

test('own coach no longer active: free pick again', () => {
  const { row, book } = setup('C-9');
  assert.equal(book('C-2').coachId, 'C-2');
  assert.equal(row[10], 'C-2');
});

test('one active coach: nothing changes', () => {
  const { env, m, row, book } = setup('', [['C-1', 'Rizky', '6281', '', '', '', '', true]]);
  assert.notEqual(book('', 9).status, 'conflict');
  assert.equal(row[10], '');
  assert.throws(() => env.call('requestMyCoachChange', m, 'C-1', ''), /Belum ada coach tetap/);
});

test('renewal with another coach: allowed, the coach changes only when it is approved', () => {
  const { env, m, row, owner, book } = setup('C-1');
  const pkg = env.sheet('PriceList').rows[1][0];
  const id = env.call('requestRenewal', m, pkg, 'C-2').request.id;
  assert.equal(row[10], 'C-1', 'nothing changes before the answer');
  assert.throws(() => book('C-2'), /Satu paket/);
  env.call('decideRenewal', owner, id, true);
  assert.equal(row[10], 'C-2');
  assert.equal(row[11], 'Dewi');
  assert.throws(() => book('C-1'), /Satu paket/);
});

test('renewal: rejected or without a pick = the coach stays; an unknown coach is refused', () => {
  const { env, m, row, owner } = setup('C-1');
  const pkg = env.sheet('PriceList').rows[1][0];
  assert.throws(() => env.call('requestRenewal', m, pkg, 'C-9'), /[Cc]oach/);
  env.call('decideRenewal', owner, env.call('requestRenewal', m, pkg, 'C-2').request.id, false);
  assert.equal(row[10], 'C-1');
  env.cache.clear && env.cache.clear();
  const rows = env.sheet('RenewalRequests').rows;
  rows.push(['REN-1', 'PT-A', pkg, 'menunggu', new Date().toISOString(), '', 1000, '']);
  env.call('decideRenewal', owner, 'REN-1', true);
  assert.equal(row[10], 'C-1');
});

test('renewal: moved by the owner while waiting = the request follows, unless it asked for another coach', () => {
  const { env, m, row, owner } = setup('C-1');
  const id = env.call('requestRenewal', m, env.sheet('PriceList').rows[1][0], 'C-1').request.id;
  env.call('setMemberCoach', owner, 'PT-A', 'C-2');
  env.call('decideRenewal', owner, id, true);
  assert.equal(row[10], 'C-2');
});

test('renewal that changes the coach: a coach login cannot approve it', () => {
  const { env, m, row, owner } = setup('C-1');
  const id = env.call('requestRenewal', m, env.sheet('PriceList').rows[1][0], 'C-2').request.id;
  const post = (fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args }) } }).content);
  env.call('setCoachPin', owner, 'C-2', '222222');
  const r = post('decideRenewal', [post('adminLogin', ['222222']).data.token, id, true]);
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /Hanya pemilik/);
  assert.equal(row[10], 'C-1');
});

test('request → owner sees it → moving the client closes it', () => {
  const { env, m, row, owner, book } = setup('C-1');
  const r = env.call('requestMyCoachChange', m, 'C-2', 'Jam lebih cocok');
  assert.equal(r.request.status, 'minta');
  assert.equal(env.call('getPortalBootstrap', m).coachReq.coachId, 'C-2');
  assert.equal(row[10], 'C-1', 'nothing changes before the answer');
  assert.throws(() => book('C-2'), /Satu paket/);
  const seen = env.call('getAdminBootstrap', owner).coachReqs;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].reason, 'Jam lebih cocok');
  env.call('setMemberCoach', owner, 'PT-A', 'C-2');
  assert.equal(row[10], 'C-2');
  assert.equal(reqs(env)[0][5], 'ok');
  assert.equal(env.call('getAdminBootstrap', owner).coachReqs.length, 0);
  assert.equal(env.call('getPortalBootstrap', m).coachReq, null);
  assert.equal(book('C-2').coachId, 'C-2');
});

test('one open request; cancel; reject shows to the client', () => {
  const { env, m, owner, row } = setup('C-1');
  assert.throws(() => env.call('requestMyCoachChange', m, 'C-1', ''), /sudah coach Kakak/);
  assert.throws(() => env.call('requestMyCoachChange', m, 'C-9', ''), /tidak ditemukan/);
  env.call('requestMyCoachChange', m, 'C-2', '');
  env.cache.clear && env.cache.clear();
  assert.throws(() => env.call('requestMyCoachChange', m, 'C-2', ''), /Masih ada permintaan|Tunggu/);
  assert.equal(env.call('cancelMyCoachChange', m).request, null);
  assert.equal(reqs(env)[0][5], 'batal');
  env.sheet('CoachRequests').rows.push(['GCR-1', 'PT-A', 'C-1', 'C-2', '', 'minta', new Date().toISOString(), '']);
  env.call('rejectCoachChange', owner, 'GCR-1');
  assert.equal(row[10], 'C-1');
  assert.equal(env.call('getPortalBootstrap', m).coachReq.status, 'tolak');
  assert.throws(() => env.call('rejectCoachChange', owner, 'GCR-NOPE'), /tidak ditemukan/);
});

test('the reason stays out of push, bell and messages; a coach login sees and decides nothing', () => {
  const { env, m, owner } = setup('C-1');
  env.call('requestMyCoachChange', m, 'C-2', 'RAHASIA-ALASAN');
  env.ss.getSheets().filter(s => s.getName() !== 'CoachRequests').forEach(s => assert.ok(!JSON.stringify(s.getDataRange().getValues()).includes('RAHASIA'), s.getName()));
  assert.ok(!JSON.stringify(env.fetches).includes('RAHASIA'));
  const post = (fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args }) } }).content);
  env.call('setCoachPin', owner, 'C-1', '111111');
  const tok = post('adminLogin', ['111111']).data.token;
  assert.equal((post('getAdminBootstrap', [tok]).data.coachReqs || []).length, 0);
  assert.equal(post('rejectCoachChange', [tok, reqs(env)[0][0]]).ok, false);
});

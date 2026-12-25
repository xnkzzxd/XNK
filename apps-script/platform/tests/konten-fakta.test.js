'use strict';
// The list of what the app does (adapters/konten-fakta.js, T-3659): every line is true today, and it is what proves an app line.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../adapters/konten-fakta.js'), W = require('../adapters/konten-write.js'), Rs = require('../adapters/konten-riset.js');
const ROOT = path.join(__dirname, '..', '..', '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const vm = require('vm');

test('every feature is in the app, on the plan the list says', () => {
  const api = read('apps-script/pt-scheduler/src/Api.gs'), ctx = {};
  vm.runInNewContext(read('apps-script/pt-scheduler/src/Plan.gs') + '\nthis.T = PLAN_TIERS; this.FN = PLAN_FN;', ctx);
  const planOf = fn => { const f = Object.keys(ctx.FN).find(k => ctx.FN[k].includes(fn)); return !f || ctx.T.free.features.includes(f) ? '' : ctx.T.pro30.features.includes(f) ? F.PRO : F.STUDIO; };
  for (const [text, plan, proof] of F.LIST) {
    if (Array.isArray(proof)) { assert.ok(read(proof[0]).includes(proof[1]), text); continue; }
    for (const fn of proof.split(' ')) { assert.match(api, new RegExp('\\b' + fn + '\\b'), text + ' → ' + fn); assert.equal(planOf(fn), plan, text + ' → ' + fn); }
  }
});

test('the numbers on the list are the app\'s own', () => {
  const all = F.TEXTS.join('\n'), lib = JSON.parse(read('exercises/exercises.min.json')).items.filter(x => !x.h);
  assert.ok(all.includes('Library ' + String(lib.length).replace(/(\d)(\d{3})$/, '$1.$2') + ' gerakan'), 'the library has ' + lib.length + ' exercises now: change the list');
  assert.ok(new Set(lib.map(x => x.v).filter(Boolean)).size > 400);
  assert.ok(all.includes(require('../../pt-scheduler/tools/program-templates.json').templates.length + ' template'));
  const dur = read('apps-script/pt-scheduler/src/DurasiSesi.gs');
  assert.match(dur, /SESI_DURASI = \[30, 45, 60, 75, 90, 120\]/); assert.match(dur, /SESI_JEDA = \[0, 5, 10, 15, 30\]/);
  assert.match(read('apps-script/platform/adapters/signup.js'), /TRIAL_DAYS = 14;/);
  assert.match(read('apps-script/pt-scheduler/src/Plan.gs'), /free: \{ name: 'Free', clients: 3,/);
});

const xnk = (caption, more) => W.styleCheck({ cta: 'xnkcoach.id/daftar' }, Object.assign({ kind: 'xnk', caption: caption + '\nxnkcoach.id/daftar' }, more));
test('style check: app lines need no paper, body claims do, also with the app in the sentence', () => {
  for (const t of ['Bikin program latihan klien, tinggal salin.', 'Catat latihan klien bikin sesi lebih rapi.', 'Penting: jadwal latihan klien nggak bentrok lagi.', 'Library 1.486 gerakan latihan, ada videonya.', 'Jadwal latihan 45 menit? Bisa.', 'Gratis 14 hari. Program latihan ikut.']) assert.deepEqual(xnk(t), [], t);
  const claim = 'Klaim kesehatan perlu sumber (cari riset dulu)';
  for (const t of ['Creatine meningkatkan kekuatan otot.', 'Program latihan di XNK bikin otot klien tumbuh.', 'Catat makan di aplikasi membakar lemak.', 'Latihan pagi itu penting.']) assert.deepEqual(xnk(t), [claim], t);
  assert.deepEqual(xnk('Library 5.000 gerakan latihan.'), ['Angka aplikasi yang belum ada di daftar fitur: 5000. Kalau benar, tulis di Catatan']);
  assert.deepEqual(xnk('Library 5.000 gerakan latihan.', { notes: 'Sekarang 5.000 gerakan' }), [], 'the owner\'s notes count');
  assert.deepEqual(xnk('Latihan 14 set per otot seminggu.'), ['Angka tanpa sumber: 14'], 'the 14 of the free trial proves nothing about sets');
});

test('the editor: an app line is proven by the list or the notes, a body line only by a paper', () => {
  const p = { kind: 'xnk', title: 'Booking', notes: 'Dipakai 3 coach di Bandung', sources: [] };
  const one = (t, a, q) => W.judge(q || p, [t], [Object.assign({ n: 1, klaim: true, soal: 'aplikasi', bukti: '' }, a)])[0];
  assert.deepEqual(one('Klien booking sendiri', { bukti: 'Klien booking sendiri di aplikasi' }), { bad: false, to: '', app: true });
  assert.equal(one('Dipakai 3 coach', { bukti: 'Dipakai 3 coach di Bandung' }).bad, false);
  assert.equal(one('Klien bayar otomatis pakai QRIS', { bukti: 'bayar otomatis lewat QRIS' }).bad, true, 'words that are not on the list');
  assert.equal(one('Library 9.000 gerakan', { bukti: 'gerakan latihan, lebih dari 400' }).bad, true, 'another number');
  assert.equal(one('Program di aplikasi bikin otot tumbuh', { bukti: 'Klien booking sendiri di aplikasi' }).bad, true, 'a body claim stays a body claim, whatever the AI calls it');
  assert.equal(one('Klien booking sendiri', { bukti: 'Klien booking sendiri di aplikasi' }, { kind: 'coach', sources: [] }).bad, true, 'Coach posts: papers only, as before');
  assert.deepEqual(W.unproven(['Klien bayar otomatis'], [{ bad: true, app: true, to: '' }]), ['"Klien bayar otomatis" belum ada di daftar fitur. Kalau benar, tulis di Catatan']);
  const e = W.editPrompt(p, ['a']).prompt; assert.match(e, /Klien booking sendiri di aplikasi/); assert.match(e, /Dipakai 3 coach/); assert.match(e, /"soal"/);
  assert.doesNotMatch(W.editPrompt({ kind: 'coach' }, ['a']).prompt, /"soal"|Daftar fitur/);
  assert.match(W.searchPrompt({ kind: 'xnk', idea: 'booking' }).prompt, /tidak butuh riset/); assert.doesNotMatch(W.searchPrompt({ idea: 'protein' }).prompt, /tidak butuh riset/);
  assert.ok(Rs.holds(F.TEXTS[1], 'Klien booking sendiri'));
});

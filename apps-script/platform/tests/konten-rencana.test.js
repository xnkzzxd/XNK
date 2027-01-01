'use strict';
// Season calendar and post → tip of the Content Manager (konten/rencana-data.js, T-4068 and T-4075).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const C = require('../konten/rencana-data');

test('season dates are the ones of the reminder table, each with its source', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'pt-scheduler', 'src', 'ReminderTeks.gs'), 'utf8');
  const T = new Function(src + '; return RMD_HOLIDAYS;')();
  const of = k => C.SEASONS.filter(s => s.key === k);
  for (const s of C.SEASONS) assert.ok(s.src && s.from <= s.to && /^\d{4}-\d\d-\d\d$/.test(s.from), s.name + ' ' + s.from);
  assert.deepStrictEqual(of('lebaran').map(s => s.from), Object.keys(T.dates).filter(d => T.dates[d] === 'idul-fitri' && d >= '2027').sort());
  assert.deepStrictEqual(of('ramadan').map(s => [s.from, s.to]), T.ramadan.filter(r => r[0] >= '2027'));
  for (const s of of('tahunbaru')) assert.strictEqual(T.fixed[s.from.slice(5)], 'tahun-baru');
  assert.ok(C.SEASONS.filter(s => s.key !== 'tahunbaru').every(s => s.about), 'dates by the Islamic calendar say "kira-kira"');
  assert.ok(!C.SEASONS.some(s => /sekolah/i.test(s.name)), 'school holidays have no source here');
});

test('a season shows from two weeks before until its last day; a used idea is gone', () => {
  assert.strictEqual(C.now('2027-01-24'), null);
  assert.strictEqual(C.now('2027-01-25').key, 'ramadan');
  assert.strictEqual(C.now('2027-02-23').key, 'ramadan');
  assert.strictEqual(C.now('2027-02-24').key, 'lebaran');
  assert.strictEqual(C.now('2027-03-10').key, 'lebaran');
  assert.strictEqual(C.now('2027-03-11'), null);
  assert.strictEqual(C.now('2035-06-01'), null);
  const s = C.now('2027-02-01'), l = C.ideas(s, []);
  assert.ok(l.length >= 1 && l.length <= 3);
  assert.deepStrictEqual(C.ideas(s, [l[0].origin]), l.slice(1));
  for (const k of Object.keys(C.IDEAS)) { assert.ok(C.IDEAS[k].length <= 3); for (const x of C.IDEAS[k]) assert.ok(['coach', 'xnk'].includes(x[0]) && !/\d+\s*%|terbukti/i.test(x[1]), x[1]); }
  assert.deepStrictEqual(C.inMonth('2027-03').map(x => x.key), ['ramadan', 'lebaran']);
  assert.strictEqual(C.on('2027-03-09').key, 'ramadan');
});

test('a post becomes a tip without hashtags, invitations, prices and addresses; the source moves to its field', () => {
  const t = C.tip({ title: 'Protein', hook: 'Berapa protein sehari?', sources: [], caption: 'Cukup 1,6 g per kg berat badan. Berat 60 kg jadi 96 g.\n\nAku dulu juga bingung.\n\nFollow @jiz.dan buat tips lain. Cuma Rp 59.000 sebulan!\nLatihan bareng? Chat WA aku ya.\n#protein #gym\n\nSumber: Morton dkk. 2018, Br J Sports Med (meta-analisis)' });
  assert.deepStrictEqual(t, { judul: 'Berapa protein sehari?', isi: 'Cukup 1,6 g per kg berat badan. Berat 60 kg jadi 96 g.\n\nAku dulu juga bingung.\n\nLatihan bareng?', sumber: 'Morton dkk. 2018, Br J Sports Med (meta-analisis)' });
  assert.deepStrictEqual(C.personal(t), ['Aku dulu juga bingung.']);
  assert.deepStrictEqual(C.personal({ judul: 'Tidur', isi: 'Tidur tujuh jam.\nKlienku juga begitu.' }), ['Klienku juga begitu.']);
  assert.deepStrictEqual(C.personal({ judul: 'Tidur', isi: 'Tidur tujuh jam. Simpan di kulkas itu bukan tidur.' }), []);
  const p = C.tip({ title: 'x', caption: 'a. ' + 'kata '.repeat(900), sources: [{ pick: true, by: 'Morton dkk.', year: 2018 }, { by: 'Lain' }] });
  assert.ok(p.isi.length <= 2000); assert.strictEqual(p.sumber, 'Morton dkk. 2018');
});

test('voice: asked once before the first use, kept nowhere, hidden in wrappers', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'konten', 'rencana.js'), 'utf8');
  assert.ok(/get\(RCVK\) !== '1'/.test(js) && /XNKFiles/.test(js) && /chrome\.webview/.test(js) && /; wv\\\)/.test(js));
  assert.ok(!/MediaRecorder|getUserMedia|fetch\(/.test(js));
});

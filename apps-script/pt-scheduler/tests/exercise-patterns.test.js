'use strict';
// Fase AI (T-2902): pola gerakan → otot utama / pendukung bersumber (docs/gerakan/Otot.md, tools/exercise-patterns.json).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { TABLE, patternOf, musclesOf } = require('../tools/exercise-patterns');

const ROOT = path.join(__dirname, '..', '..', '..');
const LIB = JSON.parse(fs.readFileSync(path.join(ROOT, 'exercises', 'exercises.min.json'), 'utf8')).items;
const DOC = fs.readFileSync(path.join(ROOT, 'docs', 'gerakan', 'Otot.md'), 'utf8');
const MUSCLES = ['abs', 'pectorals', 'biceps', 'glutes', 'delts', 'triceps', 'upper back', 'lats', 'calves', 'quads', 'forearms',
  'hamstrings', 'spine', 'traps', 'adductors', 'abductors', 'serratus anterior', 'levator scapulae', 'cardiovascular system'];
const byId = {};
LIB.forEach(function(x) { byId[x.id] = x; });

test('every pattern uses library muscle names, a known basis and sources listed in Otot.md', () => {
  Object.keys(TABLE.patterns).forEach(function(k) {
    const p = TABLE.patterns[k];
    p.main.concat(p.help).forEach(function(m) { assert.ok(MUSCLES.indexOf(m) !== -1, k + ': ' + m); });
    p.help.forEach(function(m) { assert.ok(p.main.indexOf(m) === -1, k + ': helper is also main'); });
    assert.ok(['mri', 'emg', 'ulasan', 'pola', 'dataset', 'pedoman', 'peregangan'].indexOf(p.basis) !== -1, k + ': basis');
    assert.ok(p.src.length > 0, k + ': no source');
    p.src.forEach(function(s) { assert.ok(DOC.indexOf('**' + s + '**') !== -1, k + ': source ' + s + ' missing in Otot.md'); });
    // Pola tanpa studi tidak boleh mengarang otot pendukung.
    if (p.basis === 'dataset') assert.deepEqual(p.help, [], k + ': dataset basis has helpers');
    assert.ok(DOC.indexOf('| ' + k + ' ') !== -1 || DOC.indexOf('| ' + k + ' (') !== -1, k + ': row missing in Otot.md');
  });
});

test('rules, byTarget and ganti only name existing patterns; every rule regex compiles', () => {
  TABLE.rules.forEach(function(r) {
    assert.ok(TABLE.patterns[r.p], 'rule → ' + r.p);
    if (r.re) new RegExp(r.re);
    if (r.not) new RegExp(r.not);
    assert.ok(r.re || r.t, 'rule without re or t: ' + r.p);
  });
  Object.keys(TABLE.byTarget).forEach(function(t) { assert.ok(TABLE.patterns[TABLE.byTarget[t]]); });
  Object.keys(TABLE.ganti).forEach(function(id) { assert.ok(byId[id], 'ganti id ' + id); assert.ok(TABLE.patterns[TABLE.ganti[id]]); });
  assert.ok(TABLE.patterns[TABLE.fallback]);
});

test('the whole library gets a pattern and at least one main muscle (except cardio and stretches without a target)', () => {
  let lain = 0;
  LIB.forEach(function(it) {
    const m = musclesOf(it);
    assert.ok(TABLE.patterns[m.p], it.id + ' ' + it.n);
    if (m.p === 'lain') lain++;
    if (!m.noVolume) assert.ok(m.main.length > 0, it.id + ' ' + it.n + ' has no main muscle');
  });
  // Cadangan target saja harus tetap kecil; naik = aturan perlu ditambah (lihat --list).
  assert.ok(lain <= 60, 'too many exercises without a pattern: ' + lain);
});

test('common lifts land on the right pattern', () => {
  const want = {
    '0739': 'leg-press', '2330': 'v-pull', '0861': 'h-pull', '0585': 'knee-ext', '0596': 'fly', '0493': 'push-up', '0662': 'push-up',
    '0025': 'h-press', '0289': 'h-press', '0043': 'squat', '1760': 'squat', '0085': 'hinge', '1459': 'hinge', '0027': 'bent-row',
    '0293': 'bent-row', '1457': 'v-press', '0405': 'v-press', '0652': 'v-pull', '0334': 'lateral-raise', '0868': 'curl',
    '0201': 'triceps-ext', '0597': 'hip-abd', '0605': 'calf', '0599': 'leg-curl', '0276': 'anti-ext', '1350': 'h-pull',
  };
  Object.keys(want).forEach(function(id) {
    assert.ok(byId[id], 'missing library id ' + id);
    assert.equal(patternOf(byId[id]).p, want[id], id + ' ' + byId[id].n);
  });
});

test('name traps: leverage machines are not skills, throw-down leg raises are not throws, pulley is not a high pull', () => {
  LIB.forEach(function(it) {
    const p = patternOf(it).p;
    const n = (it.n + ' ' + it.r).toLowerCase();
    if (p === 'skill') assert.ok(!/^lever |\blever seated|lever lying/.test(it.r), it.n);
    if (/throw down/.test(n)) assert.notEqual(p, 'power', it.n);
    if (/pulley/.test(n)) assert.notEqual(p, 'olympic', it.n);
    if (/stretch/.test(n)) assert.equal(p, 'stretch', it.n);
  });
});

test('gym catalog rows with a library ID match the pattern muscles, except the changes named in Otot.md', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'LatihanKatalog.gs'), 'utf8');
  const rows = src.match(/\['gym:[^\]]+\]/g).map(function(s) { return Function('return ' + s)(); });
  // Disetujui di Otot.md ("What changes against the gym catalog"); T-2913 menyamakan katalog, lalu daftar ini kosong.
  const PENDING = { 'gym:db-row': 1, 'gym:bb-row': 1, 'gym:db-lateral-raise': 1, 'gym:pull-up': 1 };
  const set = function(a) { return a.slice().sort().join(','); };
  rows.forEach(function(r) {
    if (!r[2] || !byId[r[2]]) return;
    const m = musclesOf(byId[r[2]]);
    assert.equal(set(m.main), set(String(r[5]).split(',').filter(Boolean)), r[1] + ' main');
    if (PENDING[r[0]]) return;
    assert.equal(set(m.help), set(String(r[6]).split(',').filter(Boolean)), r[1] + ' helpers');
  });
});

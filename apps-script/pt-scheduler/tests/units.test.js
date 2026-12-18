// Phase AM (Wave 4c, W7): kg / lb and cm / in per person. Data stays kg and cm; pounds are saved as kg with 2 decimals
// (Zan 2026-12-18) so 135 lb shows back as 135 lb. Without a choice every helper returns its input unchanged.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { seededEnv } = require('./fixtures');

function browser(store) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Scripts.html'), 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  store = store || {};
  const ctx = { window: {}, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { querySelectorAll: () => [] }, Intl, store };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;this.api = { unitW, unitL, setUnits, wOut, wIn, wU, lOut, lIn, lU, mOut, mIn, mU, unitText, escapeHtml };', ctx);
  return ctx;
}

test('browser: kg / cm by default returns every value untouched (same type)', () => {
  const u = browser().api;
  assert.equal(u.wU(), 'kg');
  assert.equal(u.lU(), 'cm');
  assert.equal(u.wOut('62.5'), '62.5');
  assert.equal(u.wIn('62,5'), '62,5');
  assert.equal(u.wOut(''), '');
  assert.equal(u.lOut(80), 80);
  assert.equal(u.mU('rep'), 'rep');
});

test('browser: lb and in convert both ways; 135 lb round-trips', () => {
  const c = browser({ xnk_uw: 'lb', xnk_ul: 'in' });
  const u = c.api;
  assert.equal(u.wU(), 'lb');
  assert.equal(u.wIn(135), 61.23);
  assert.equal(u.wOut(61.23), 135);
  assert.equal(u.wOut(100), 220.5);
  assert.equal(u.wOut(''), '');
  assert.equal(u.lIn(70), 177.8);
  assert.equal(u.lOut(177.8), 70);
  assert.equal(u.mU('kg'), 'lb');
  assert.equal(u.mU('cm'), 'in');
  assert.equal(u.mOut(80, 'cm'), 31.5);
  u.setUnits('kg', 'cm');
  assert.equal(c.store.xnk_uw, undefined);
  assert.equal(c.store.xnk_ul, undefined);
});

test('server: a workout set typed in lb keeps 2 decimals; kg keeps the 0.5 kg step', () => {
  const env = seededEnv();
  const bench = (sets, extra) => Object.assign({ gerakan: 'Bench press', sets: sets }, extra || {});
  const kg = JSON.parse(JSON.stringify(env.call('_parseWorkoutEntries_', [bench([{ berat: 61.23, rep: 5 }])])));
  assert.equal(kg[0].sets[0].berat, 61);
  const lb = JSON.parse(JSON.stringify(env.call('_parseWorkoutEntries_', [bench([{ berat: 61.23, rep: 5 }], { u: 'lb' })])));
  assert.equal(lb[0].sets[0].berat, 61.23);
});

test('server: a program target typed in lb keeps 2 decimals', () => {
  const env = seededEnv();
  const day = u => [{ hari: 'A', items: [{ gerakan: 'Bench press', set: 3, jenis: 'beban', repMin: 5, repMax: 8, kg: 61.23, u: u, skema: [] }] }];
  const a = JSON.parse(JSON.stringify(env.call('_parseProgramDays_', day(undefined))));
  const b = JSON.parse(JSON.stringify(env.call('_parseProgramDays_', day('lb'))));
  const kgOf = r => (r.days || r)[0].items[0].kg;
  assert.equal(kgOf(a), 61);
  assert.equal(kgOf(b), 61.23);
});

test('server: body weight typed in lb keeps 2 decimals, kg keeps 0.1', () => {
  const env = seededEnv();
  assert.equal(env.call('_parseMeasures_', { berat: '72.57' }).berat, 72.6);
  assert.equal(env.call('_parseMeasures_', { berat: '72.57', u: 'lb' }).berat, 72.57);
  assert.equal(env.call('_parseMeasures_', { pinggang: '80.27', u: 'lb' }).pinggang, 80.3);
});

test('browser: sentences in kg / cm read in lb / in; without a choice the text is untouched', () => {
  const d = browser().api;
  assert.equal(d.unitText('Turun 3,6 kg · Pinggang turun 5 cm'), 'Turun 3,6 kg · Pinggang turun 5 cm');
  assert.equal(d.escapeHtml('Squat 55 kg'), 'Squat 55 kg');
  const u = browser({ xnk_uw: 'lb', xnk_ul: 'in' }).api;
  assert.equal(u.unitText('Turun 3,6 kg · Pinggang turun 5 cm'), 'Turun 7,9 lb · Pinggang turun 2 in');
  assert.equal(u.unitText('Volume 1.500 kg'), 'Volume 3.307 lb');
  assert.equal(u.unitText('Bench 60kg x 8'), 'Bench 132,3lb x 8');
  assert.equal(u.unitText('Sembunyikan beban (kg)'), 'Sembunyikan beban (kg)');
  assert.equal(u.unitText('Naik dari 40 ke 66,8 kg.'), 'Naik dari 88,2 ke 147,3 lb.');
  assert.equal(u.unitText('60–70 kg'), '132,3–154,3 lb');
  assert.equal(u.escapeHtml('Rekor baru: Squat 55 kg'), 'Rekor baru: Squat 121,3 lb');
  const w = browser({ xnk_uw: 'lb' }).api;
  assert.equal(w.unitText('80 kg, 90 cm'), '176,4 lb, 90 cm');
});

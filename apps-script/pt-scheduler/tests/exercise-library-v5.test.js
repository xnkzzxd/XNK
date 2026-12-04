'use strict';
// Fase AI Rilis 2a (T-2905…T-2909): pustaka gerakan v5 = dataset lama + daftar Hevy + video/poster milik kita.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..');
const LIB = JSON.parse(fs.readFileSync(path.join(ROOT, 'exercises', 'exercises.min.json'), 'utf8'));
const HOWTO = JSON.parse(fs.readFileSync(path.join(ROOT, 'exercises', 'howto.min.json'), 'utf8'));
const V4 = require('./exercise-v4-ids.json');
const HEVY = require('../tools/exercise-hevy');
const media = require('../tools/hevy-media');
const { seededEnv } = require('./fixtures');

const by = new Map(LIB.items.map(x => [x.id, x]));
const main = id => { const x = by.get(id); return x && x.h ? by.get(x.h) : x; };

test('every v4 ID still resolves to a shown exercise (history, PRs, programs and catalog keep working)', () => {
  assert.equal(LIB.v, 5);
  V4.forEach(id => { const m = main(id); assert.ok(m && !m.h, id); });
  LIB.items.filter(x => x.h).forEach(x => assert.ok(by.get(x.h) && !by.get(x.h).h, x.id + ' points at a shown item'));
});

test('Hevy items: title is the shown name, the old name stays searchable, every active title with media is in', () => {
  const list = JSON.parse(fs.readFileSync(HEVY.FILE, 'utf8'));
  const rows = HEVY.plan(list);
  assert.ok(rows.length >= 440, 'about 450 active Hevy exercises');
  rows.forEach(r => { const x = by.get(r.id); assert.ok(x, r.id); assert.equal(x.n, r.h.title, r.id); assert.equal(x.v, r.gid, r.id); assert.ok(!x.h, r.id); });
  assert.equal(by.get('7744').n, 'Face Pull');
  assert.equal(by.get('x016').h, '7744', 'the XNK Face Pull joins the Hevy one');
  assert.equal(by.get('0001').o, '3/4 Sit Up');
  const shown = LIB.items.filter(x => !x.h);
  assert.equal(new Set(shown.map(x => x.n.toLowerCase())).size, shown.length, 'no two shown items share a name');
  // Archived Hevy exercises and ones without media are not added.
  list.filter(h => h.archived || !h.media).forEach(h => assert.ok(!rows.some(r => r.h.id === h.id), h.title));
});

test('media: every v key has its own mp4 + jpg, no orphan files; steps only for library items', () => {
  assert.deepEqual(media.check(), []);
  Object.keys(HOWTO).forEach(id => { assert.ok(by.get(id) && by.get(id).v, id); assert.ok(HOWTO[id].length && HOWTO[id].every(s => typeof s === 'string' && s && !/^\d+\./.test(s)), id); });
  assert.ok(Object.keys(HOWTO).length > 300);
});

test('new items get a pattern and muscles from our sourced table (not from Hevy)', () => {
  const P = require('../tools/exercise-patterns');
  LIB.items.filter(x => x.v && !x.g && !x.h).forEach(x => {
    assert.ok(x.p && P.TABLE.patterns[x.p], x.id + ' ' + x.n);
    const m = x.m || LIB.pm[x.p];
    assert.ok(m && (m[0].length || ['cardio', 'stretch'].includes(x.p)), x.id + ' ' + x.n + ' has a main muscle');
  });
});

test('server copy knows the new items and the old names', () => {
  const env = seededEnv();
  const j = x => JSON.parse(JSON.stringify(x));
  const fp = j(env.call('_exResolve_', '', 'Face Pull', '', ''));
  assert.deepEqual([fp.exId, fp.src], ['7744', 'pustaka']);
  assert.deepEqual(j(env.call('_exMuscles_', 'x016')), j(env.call('_exMuscles_', '7744')), 'duplicate uses its main exercise');
});

test('device key, media base and service worker agree on v5', () => {
  const p07 = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '07-beranda-coach-e3-hari-ini-target-statist.part'), 'utf8');
  assert.match(p07, /EX_KEY = 'xnk_ex_lib_v5'/);
  assert.match(p07, /'xnk_ex_lib_v4'\]\.forEach/, 'the v4 copy is removed from the device');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'tools', 'sw-app.template.js'), 'utf8');
  assert.match(sw, /MEDIA_BASE = 'https:\/\/xnk\.my\.id\/exercises\/media\/'/);
  assert.ok(!JSON.stringify(LIB).includes('xnk.my.id'), 'no site address inside the library (the hub serves its own copy)');
  assert.ok(!/\.mp4/.test(sw.match(/MEDIA_BASE\) === 0 &&[^)]*\)/)[0]) , 'video is never stored by the worker');
});

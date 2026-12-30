'use strict';
// Atur dashboard (T-3830): layout per login, and the pure row maths of part 58.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args }) } }).content);
const part = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '58-atur-dashboard.part'), 'utf8');
const DEF = ['next', 'tiles', 'today', 'new', 'care', 'stats', 'target', 'workouts', 'reviews'];

test('dash: nothing saved = null; the default layout is stored as nothing', () => {
  const env = seededEnv(), tok = env.adminToken();
  assert.equal(env.call('getAdminBootstrap', tok).dash, null);
  assert.equal(env.call('saveDashLayout', tok, { o: DEF, h: [], a: [] }).dash, null);
  assert.equal(env.props.DASH_LAYOUT, undefined);
  env.props.DASH_LAYOUT = '{broken';
  assert.equal(env.call('getAdminBootstrap', tok).dash, null);
});

test('dash: order, off and added cards are kept; unknown and double names are dropped, missing cards return', () => {
  const env = seededEnv(), tok = env.adminToken();
  const r = j(env.call('saveDashLayout', tok, { o: ['today', 'today', '<b>', 'next'], h: ['t:money', 'tiles', 'target', 'care'], a: ['reviews', 'care'] }));
  assert.deepEqual(r.dash, { o: ['today', 'next', 'tiles', 'new', 'care', 'stats', 'target', 'workouts', 'reviews'], h: ['t:money', 'care'], a: ['reviews'] });
  assert.deepEqual(j(env.call('getAdminBootstrap', tok).dash), r.dash);
  env.call('saveDashLayout', tok, null);
  assert.equal(env.call('getAdminBootstrap', tok).dash, null);
});

test('dash: a coach login has its own layout; a client token is refused', () => {
  const env = seededEnv(), owner = env.adminToken();
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'],
    ['C-1', 'Rizky', '6281112223334', '', '', '', '', true], ['C-2', 'Dewi', '6281112229999', '', '', '', '', true]]);
  env.call('setCoachPin', owner, 'C-1', '111111');
  const tok = post(env, 'adminLogin', ['111111']).data.token;
  env.call('saveDashLayout', owner, { h: ['stats'] });
  assert.equal(post(env, 'getAdminBootstrap', [tok]).data.dash, null);
  assert.deepEqual(post(env, 'saveDashLayout', [tok, { h: ['next'] }]).data.dash.h, ['next']);
  assert.ok(env.props['DASH_LAYOUT_C-1']);
  assert.deepEqual(j(env.call('getAdminBootstrap', owner).dash.h), ['stats']);
  assert.throws(() => env.call('saveDashLayout', env.memberToken(KEY_A), { h: ['next'] }));
});

test('dash: server and browser use the same card names', () => {
  const env = seededEnv();
  for (const n of ['DASH_CARDS', 'DASH_EXTRA', 'DASH_TILES']) {
    const m = part.match(new RegExp('const ' + n + ' = (\\[[^\\]]+\\])'));
    assert.deepEqual(eval(m[1]), j(env.context[n]), n);
  }
});

test('dash: laptop rows never leave a hole, and the default is the old Dashboard', () => {
  const src = part.slice(part.indexOf('function dashRows'), part.indexOf('function dashGridHtml'));
  const rows = new Function('DASH_WIDE', 'DASH_FULL', src + '; return dashRows;')({ tiles: 1, today: 1 }, { stats: 1 });
  assert.deepEqual(rows(DEF.slice(0, 6)), [['span-5', ['next']], ['span-7', ['tiles']], ['span-7', ['today']], ['span-5', ['new', 'care']], ['span-12', ['stats']]]);
  let seed = 7;
  const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let t = 0; t < 3000; t++) {
    const keys = DEF.slice().sort(() => rnd(3) - 1).filter(() => rnd(3));
    const r = rows(keys);
    assert.deepEqual(r.flatMap(x => x[1]), keys);
    let w = 0;
    for (const x of r) { if (x[0] === 'cols') { assert.equal(w, 0); continue; } w += Number(x[0].slice(5)); assert.ok(w <= 12, keys.join()); if (w === 12) w = 0; }
    assert.equal(w, 0, keys.join());
  }
});

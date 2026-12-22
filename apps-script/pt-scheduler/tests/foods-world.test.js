'use strict';
// Phase AM Wave 5 (Zan 2026-12-18): about 1,500 common USDA SR Legacy foods (public domain) beside TKPI, for
// coaches outside Indonesia. The browser list and the server copy are generated from one extract.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { seededEnv, KEY_A } = require('./fixtures');

const WORLD = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../foods/foods-world.min.json'), 'utf8'));

test('the world list and NutrisiDunia.gs are current with the USDA extract', () => {
  execFileSync(process.execPath, [path.join(__dirname, '../tools/build-foods-usda.js'), '--check'], { stdio: 'pipe' });
});

test('about 1,500 common foods, no brands, small enough for phones, staples present', () => {
  assert.ok(WORLD.total >= 1400 && WORLD.total <= 1600, String(WORLD.total));
  assert.equal(WORLD.items.length, WORLD.total);
  assert.ok(JSON.stringify(WORLD).length < 300000, 'under 300 KB');
  assert.match(WORLD.source, /USDA FoodData Central/);
  const { branded } = require('../tools/build-foods-usda.js');
  for (const f of WORLD.items) {
    assert.match(f.id, /^U\d+$/);
    assert.equal(branded(f.n), false, f.n);
    assert.ok(f.kal >= 0 && f.p >= 0 && f.l >= 0 && f.k >= 0, f.n);
    assert.ok(f.por.length >= 1 && f.por.every(p => p[0] && p[1] > 0), f.n);
    assert.equal(f.u, 1);
  }
  const has = re => WORLD.items.some(f => re.test(f.n));
  for (const re of [/^Rice, white, .*cooked/, /^Chicken, breast, meat only, cooked/, /^Egg, whole, cooked/, /^Bananas, raw/,
    /^Beverages, coffee, brewed/, /^Beans, black, mature seeds, cooked/, /^Milk, whole/, /^Oil, olive/]) assert.ok(has(re), String(re));
  assert.equal(branded('Pillsbury Golden Layer Buttermilk Biscuits'), true);
  assert.equal(branded("KELLOGG'S, EGGO, waffles"), true);
  assert.equal(branded('Beef, Australian, imported'), false);
});

test('a client logs a world food; the server copies the USDA numbers', () => {
  const env = seededEnv();
  const f = WORLD.items.find(x => /^Bananas, raw/.test(x.n));
  env.context.CacheService.getScriptCache().remove('throttle_foodlog_PT-A');
  const r = JSON.parse(JSON.stringify(env.call('logMyFood', env.memberToken(KEY_A), { waktu: 'sarapan', id: f.id, gram: 120 })));
  const it = r.items[0];
  assert.equal(it.nama, f.n);
  assert.equal(it.kal, Math.round(f.kal * 1.2));
  assert.equal(it.p, Math.round(f.p * 1.2 * 10) / 10);
  assert.equal(env.sheet('FoodLog').rows[1][12], 'usda');
  assert.throws(() => env.call('logMyFood', env.memberToken(KEY_A), { waktu: 'sarapan', id: 'U0', gram: 100 }), /tidak dikenal|terlalu cepat/);
});

test('browser: the world list loads only outside Indonesia; word search only for world foods', () => {
  const part = fs.readFileSync(path.join(__dirname, '../parts/app/12-program-otomatis-fase-u-t-1607.part'), 'utf8');
  assert.match(part, /const world = !!\(window\.worldOn && window\.worldOn\(\)\);/);
  assert.match(part, /world \? \(foodWorld \? foodWorld : libGet\(WORLD_URL, WORLD_KEY, 1\)/);
  assert.match(part, /return f\.u \? q\.split\(\/\\s\+\/\)\.every/);
});

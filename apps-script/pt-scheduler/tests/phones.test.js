// Phase AM (Wave 4d): phone numbers outside Indonesia. One country per coach account (COACH_COUNTRY): local numbers
// get its calling code, a number typed with + or 00 is always international. Indonesian accounts keep the old rules.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { seededEnv } = require('./fixtures');

test('Indonesian account: numbers normalise and store exactly as before', () => {
  const env = seededEnv();
  for (const [raw, want] of [['081234567890', '6281234567890'], ['81234567890', '6281234567890'], ['+62 812-3456-7890', '6281234567890'], ['6281234567890', '6281234567890']]) {
    assert.equal(env.call('_normalizePhone_', raw), want, raw);
    assert.equal(env.call('_phoneStore_', raw), want, raw);
  }
  assert.equal(env.call('_phoneOk_', '1234567890'), false, 'a bare foreign-looking number is still refused');
  assert.equal(env.call('_rmdNormalizePhone_', '081234567890'), '6281234567890');
  assert.equal(env.call('_locInfo_'), null);
});

test('Indonesian account: a + number from abroad logs in and keeps its country', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  env.call('addMember', tok, { name: 'Tom', phone: '+81 90-1234-5678', goal: 'x', totalSessions: 8, usedSessions: 0 });
  const row = env.sheet('MemberData').rows.find(r => r[1] === 'Tom');
  assert.equal(row[2], '+819012345678', 'stored with + so it is never read as an Indonesian 8… number');
  assert.equal(env.call('memberLoginByPhone', '+81 90 1234 5678').member.name, 'Tom');
  assert.equal(env.call('memberLoginByPhone', '0081 9012345678').member.name, 'Tom');
  assert.throws(() => env.call('memberLoginByPhone', '819012345678'), /tidak ditemukan/, 'without + it is an Indonesian 8… number');
  assert.equal(env.call('_rmdNormalizePhone_', row[2]), '819012345678');
});

test('UK account: local numbers get +44; other countries need +', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  assert.throws(() => env.call('setCoachCountry', tok, 'XX'), /Negara tidak dikenal/);
  const r = env.call('setCoachCountry', tok, 'GB');
  assert.equal(r.dial, '44');
  assert.deepEqual(env.call('_locInfo_'), { cur: 'IDR', cc: 'GB', dial: '44', ccSet: 'manual' });
  for (const [raw, want] of [['07911 123456', '447911123456'], ['7911123456', '447911123456'], ['447911123456', '447911123456'], ['+1 415 555 1234', '14155551234'], ['+62 812 3456 7890', '6281234567890']]) {
    assert.equal(env.call('_normalizePhone_', raw), want, raw);
  }
  assert.equal(env.call('_phoneStore_', '07911 123456'), '+447911123456');
  assert.equal(env.call('_phoneStore_', '+62 812 3456 7890'), '+6281234567890');
  env.call('addMember', tok, { name: 'Amy', phone: '07911 123456', goal: 'x', totalSessions: 8, usedSessions: 0 });
  assert.equal(env.call('memberLoginByPhone', '07911123456').member.name, 'Amy');
  assert.equal(env.call('memberLoginByPhone', '+44 7911 123456').member.name, 'Amy');
  assert.equal(env.call('_rmdNormalizePhone_', '+447911123456'), '447911123456');
  env.call('setCoachCountry', tok, 'ID');
  assert.equal(env.props.COACH_COUNTRY, undefined);
});

test('automatic country: once, never Indonesia, a hand choice wins', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  assert.equal(env.call('setCoachCountry', tok, 'ID', { auto: true }).skipped, true);
  assert.equal(env.call('setCoachCountry', tok, 'US', { auto: true }).ccSet, 'auto');
  assert.equal(env.props.COACH_COUNTRY, 'US');
  assert.equal(env.call('setCoachCountry', tok, 'GB', { auto: true }).skipped, true, 'only once');
  env.call('setCoachCountry', tok, 'AU');
  assert.equal(env.props.COACH_COUNTRY_SET, 'manual');
});

test('browser: sanitizePhone and phoneIn follow the account country', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Scripts.html'), 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { querySelectorAll: () => [] }, Intl };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;this.api = { sanitizePhone, phoneIn };', ctx);
  const { sanitizePhone, phoneIn } = ctx.api;
  assert.equal(sanitizePhone('081234567890'), '6281234567890');
  assert.equal(sanitizePhone('+819012345678'), '819012345678');
  assert.equal(phoneIn('081234567890'), '6281234567890');
  assert.equal(phoneIn('+44 7911 123456'), '+447911123456');
  // A field whose country box was changed (data-dial) gives local numbers that code.
  assert.equal(phoneIn({ value: '07911 123456', dataset: { dial: '44' } }), '+447911123456');
  assert.equal(phoneIn({ value: '447911123456', dataset: { dial: '44' } }), '+447911123456');
  assert.equal(phoneIn({ value: '+1 415 555 1234', dataset: { dial: '44' } }), '+14155551234');
  assert.equal(phoneIn({ value: '081234567890', dataset: {} }), '6281234567890');
  ctx.window.XNK_DIAL = '1';
  assert.equal(sanitizePhone('415 555 1234'), '14155551234');
  assert.equal(sanitizePhone('14155551234'), '14155551234');
  assert.equal(sanitizePhone('+6281234567890'), '6281234567890');
});

test('country lists: browser and server use the same calling codes', () => {
  const grab = (file, re) => { const s = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'); return s.match(re)[1]; };
  const a = grab('src/Lokal.gs', /var PHONE_DIAL = \(function \(\) \{\n  var o = \{\};\n  '([^']+)'/);
  const b = grab('parts/app/41-bahasa.part', /const CC_DIAL = .*?return o; \}\)\('([^']+)'\);/);
  assert.equal(a, b);
  assert.match(a, /(^|,)ID:62(,|$)/);
  assert.match(a, /(^|,)GB:44(,|$)/);
});

test('melatih online (T-3406): setCoachOnline menyimpan COACH_ONLINE dan loc.online ikut di bootstrap', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  env.call('setCoachOnline', tok, true);
  assert.equal(env.props.COACH_ONLINE, 'true');
  assert.equal(env.call('_locInfo_').online, true);
  env.call('setCoachOnline', tok, false);
  assert.ok(!('COACH_ONLINE' in env.props));
  assert.equal(env.call('_locInfo_'), null);
});

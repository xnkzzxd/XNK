// Phase AM (Wave 4b): coach time zone. The server side runs on the engine (platform/tests/timezone.test.js); here:
// the setting, the zone list kept in step with the screen, the WIB default, and the browser helpers in Scripts.html.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { seededEnv } = require('./fixtures');

const listIn = (file, name) => {
  const s = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const i = s.indexOf(name + ' = [');
  return JSON.parse(s.slice(s.indexOf('[', i), s.indexOf('];', i) + 1).replace(/'/g, '"'));
};

test('zone list: server and Pengaturan offer the same zones, all known to Intl', () => {
  const a = listIn('src/Lokal.gs', 'COACH_TZ_LIST'), b = listIn('parts/app/41-bahasa.part', 'TZ_LIST');
  assert.deepEqual(a, b);
  assert.equal(a[0], 'Asia/Jakarta');
  a.forEach(z => assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: z }), z));
});

test('server: WIB helpers unchanged without COACH_TZ; setCoachTimeZone checks the zone', () => {
  const env = seededEnv();
  const off = env.call('_tzOffMs_', Date.now());
  assert.equal(off, 25200000);
  assert.equal(env.call('_tzAt_', '2026-12-17', '09:00'), Date.parse('2026-12-17T09:00:00+07:00'));
  assert.equal(env.call('_tzIso_', '2026-12-17', '09:00'), '2026-12-17T09:00:00+07:00');
  assert.equal(env.call('_hourFloor_', Date.parse('2026-12-17T09:40:00+07:00')), Date.parse('2026-12-17T09:00:00+07:00'));
  assert.equal(env.call('_locInfo_'), null);
  const token = env.adminToken();
  assert.throws(() => env.call('setCoachTimeZone', token, 'Mars/Olympus'), /Zona waktu tidak dikenal/);
  env.call('setCoachTimeZone', token, 'Europe/London');
  assert.equal(env.props.COACH_TZ, 'Europe/London');
  env.call('setCoachTimeZone', token, 'Asia/Jakarta');
  assert.equal(env.props.COACH_TZ, undefined);
});

function browser(tz) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Scripts.html'), 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const store = tz ? { xnk_tz: tz } : {};
  const ctx = { window: {}, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { querySelectorAll: () => [] }, Intl, store };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;this.api = { coachTz, tzOffMs, tzAt, tzDay, tzHour, tzHourFloor, tzLabel, setCurFrom };', ctx);
  return ctx;
}

test('browser: Jakarta stays +07:00; New York follows daylight saving; bootstrap loc sets and clears the zone', () => {
  const j = browser().api;
  assert.equal(j.coachTz(), 'Asia/Jakarta');
  assert.equal(j.tzAt('2026-12-17', '09:00').toISOString(), '2026-12-17T02:00:00.000Z');
  assert.equal(j.tzLabel(), ' WIB');
  const ny = browser('America/New_York');
  const n = ny.api;
  assert.equal(n.tzAt('2026-01-15', '09:30').toISOString(), '2026-01-15T14:30:00.000Z');
  assert.equal(n.tzAt('2026-07-01', '09:00').toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(n.tzDay(Date.UTC(2026, 11, 18, 3)), '2026-12-17');
  assert.equal(n.tzHour(Date.UTC(2026, 11, 17, 13, 5)), 8);
  assert.equal(n.tzLabel(), '');
  const k = browser('Asia/Kolkata').api;
  assert.equal(k.tzHourFloor(Date.parse('2026-01-01T04:10:00Z')), Date.parse('2026-01-01T03:30:00Z'));
  n.setCurFrom(null);
  assert.equal(n.coachTz(), 'Asia/Jakarta');
  assert.equal(ny.store.xnk_tz, undefined);
  n.setCurFrom({ cur: 'USD', tz: 'Europe/London' });
  assert.equal(ny.store.xnk_tz, 'Europe/London');
});

test('server: automatic zone only once, never an Indonesian zone, a hand choice always wins', () => {
  const env = seededEnv();
  const token = env.adminToken();
  for (const z of ['Asia/Jakarta', 'Asia/Makassar', 'UTC']) {
    assert.equal(env.call('setCoachTimeZone', token, z, { auto: true }).skipped, true, z);
  }
  assert.equal(env.props.COACH_TZ_SET, undefined);
  assert.equal(env.call('_locInfo_'), null);
  const r = env.call('setCoachTimeZone', token, 'America/New_York', { auto: true });
  assert.equal(r.tzSet, 'auto');
  assert.equal(env.props.COACH_TZ, 'America/New_York');
  assert.equal(env.call('setCoachTimeZone', token, 'Europe/London', { auto: true }).skipped, true);
  env.call('setCoachTimeZone', token, 'Asia/Jakarta');
  assert.equal(env.props.COACH_TZ, undefined);
  assert.equal(env.props.COACH_TZ_SET, 'manual');
  assert.equal(env.call('_locInfo_').tzSet, 'manual');
  assert.equal(env.call('setCoachTimeZone', token, 'America/Chicago', { auto: true }).skipped, true);
});

test('browser: device zone guess (list, same-offset city, Indonesia and UTC skipped)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'parts/app/41-bahasa.part'), 'utf8');
  const list = src.slice(src.indexOf('const TZ_LIST'), src.indexOf("'UTC'];") + 7);
  const fn = src.slice(src.indexOf('function tzOffAt'), src.indexOf('let tzAutoDone'));
  const ctx = { window: {}, Intl, Date };
  vm.runInNewContext(list + '\n' + fn, ctx);
  const g = ctx.window.tzGuess;
  assert.equal(g('America/New_York'), 'America/New_York');
  assert.equal(g('Europe/Warsaw'), 'Europe/Amsterdam');   // same offsets, same continent
  assert.equal(g('America/Detroit'), 'America/New_York');
  for (const z of ['Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura', 'UTC', 'Etc/GMT', '', 'Antarctica/Troll']) {
    assert.equal(g(z), '', z);
  }
});

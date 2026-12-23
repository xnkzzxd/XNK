'use strict';
// T-3500: daftar Klien — siapa "aktif" dan siapa "selesai" (clientGroup di parts/app/05).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const part = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '05-form-jadwal-booking-ubah-reschedule.part'), 'utf8');
const src = part.match(/  function clientGroup\(m, hasUpcoming\) \{[\s\S]*?\n  \}\n/)[0];
const make = held => new Function('window', 'remainingOf', src + 'return clientGroup;')(
  { holdOn: id => held.includes(id) },
  m => Math.max(0, (Number(m.totalSessions) || 0) - (Number(m.usedSessions) || 0)));
const m = (total, used, id) => ({ id: id || 'PT-1', totalSessions: total, usedSessions: used });

test('clientGroup: sessions left → aktif; package used up → selesai', () => {
  const g = make([]);
  assert.strictEqual(g(m(8, 3), false), 'aktif');
  assert.strictEqual(g(m(8, 8), false), 'selesai');
});
test('clientGroup: used up but a booking is ahead → aktif', () => {
  assert.strictEqual(make([])(m(8, 8), true), 'aktif');
});
test('clientGroup: unlimited quota (empty total) → aktif', () => {
  assert.strictEqual(make([])(m('', 12), false), 'aktif');
});
test('clientGroup: on hold → aktif', () => {
  assert.strictEqual(make(['PT-1'])(m(8, 8), false), 'aktif');
});
test('clientGroup: brand new client with no session yet → aktif', () => {
  assert.strictEqual(make([])(m(8, 0), false), 'aktif');
});

// Phase V (T-3133): the move-night state machine (adapters/cutover.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../adapters/cutover.js');

function deps(over) {
  const calls = [];
  let t = Date.parse('2026-12-13T16:00:00Z');
  const d = Object.assign({
    calls, mails: [],
    now: () => t,
    until: Infinity,
    pause: async (on) => { calls.push('pause:' + on); },
    importStep: async () => { calls.push('import'); return { ok: true, done: true, sheets: 40, rows: 7400 }; },
    filesStep: async () => { calls.push('files'); return { ok: true, done: true, copied: 6, listed: 6, failed: 0 }; },
    check: async () => { calls.push('check'); return { ok: true }; },
    setLive: async () => { calls.push('live'); },
    redirect: async () => { calls.push('redirect'); return { ok: true }; },
  }, over || {});
  d.mail = async (m) => { d.mails.push(m); };
  d.tick = (ms) => { t += ms; };
  return d;
}

async function runAll(s, d) {   // the cron calls again every minute until finished or stopped
  for (let i = 0; i < 10 && !s.done && !s.error; i++) s = await C.run(s, d);
  return s;
}

test('cutover: waits until the time, then runs every step once and mails one "done" note', async () => {
  const d = deps();
  let s = C.fresh('2026-12-13T16:05:00Z');
  s = await C.run(s, d);
  assert.equal(s.step, 'pause'); assert.equal(d.calls.length, 0, 'nothing before the time');
  d.tick(5 * 60000);
  s = await C.run(s, d);
  assert.equal(s.step, 'files', 'import and files never share one call');
  s = await C.run(s, d);
  assert.equal(s.done, true);
  assert.deepEqual(d.calls, ['pause:true', 'import', 'files', 'check', 'live', 'redirect']);
  assert.equal(d.mails.length, 1); assert.match(d.mails[0].subject, /selesai/);
  s = await C.run(s, d);
  assert.equal(d.calls.length, 6, 'a finished move does nothing again');
});

test('cutover: a staged import continues on the next call', async () => {
  let n = 0;
  const d = deps({ importStep: async () => (++n < 3 ? { ok: true, done: false } : { ok: true, done: true, rows: 1 }) });
  let s = C.fresh('2026-12-13T16:00:00Z');
  s = await C.run(s, d); assert.equal(s.step, 'import');
  s = await C.run(s, d); assert.equal(s.step, 'import');
  s = await runAll(s, d); assert.equal(s.done, true);
  assert.equal(d.calls.filter((c) => c === 'pause:true').length, 1);
});

test('cutover: a failed check switches the old system back on, stops and mails the owner', async () => {
  const d = deps({ check: async () => ({ ok: false, why: 'MemberData kosong' }) });
  const s = await runAll(C.fresh('2026-12-13T16:00:00Z'), d);
  assert.equal(s.done, false);
  assert.deepEqual(s.error && [s.error.step, s.error.back], ['check', true]);
  assert.deepEqual(d.calls, ['pause:true', 'import', 'files', 'pause:false']);
  assert.match(d.mails[0].subject, /berhenti di langkah check/);
  assert.match(d.mails[0].text, /Sistem lama dinyalakan lagi/);
  const again = await C.run(s, d);
  assert.equal(d.calls.length, 4, 'a stopped move stays stopped');
  assert.equal(again.error.step, 'check');
});

test('cutover: a failure after "live" keeps the old system read-only', async () => {
  const d = deps({ redirect: async () => ({ ok: false, error: '401' }) });
  const s = await runAll(C.fresh('2026-12-13T16:00:00Z'), d);
  assert.equal(s.error.step, 'redirect'); assert.equal(s.error.back, false);
  assert.ok(!d.calls.includes('pause:false'));
  assert.match(d.mails[0].text, /sistem lama tetap baca saja/);
});

test('cutover: stops at the time budget and goes on next call', async () => {
  const d = deps();
  d.until = d.now() + 1;
  d.importStep = async () => { d.tick(5); return { ok: true, done: true, rows: 1 }; };
  let s = await C.run(C.fresh('2026-12-13T16:00:00Z'), d);
  assert.equal(s.step, 'files');
  d.until = Infinity;
  s = await C.run(s, d);
  assert.equal(s.done, true);
});

test('T-3140: pushBack runs right after live; its failure only shows in the note, the move goes on', async () => {
  const d = deps({ pushBack: async () => { d.calls.push('pushBack'); throw new Error('Jalankan setupMoveSecret dulu.'); } });
  const s = await runAll(C.fresh('2026-12-13T16:00:00Z'), d);
  assert.equal(s.done, true);
  assert.deepEqual(d.calls, ['pause:true', 'import', 'files', 'check', 'live', 'pushBack', 'redirect']);
  assert.match(d.mails[0].text, /salinan balik belum menyala: Jalankan setupMoveSecret/);
  const ok = deps({ pushBack: async () => { ok.calls.push('pushBack'); } });
  const s2 = await runAll(Object.assign(C.fresh('2026-12-13T16:00:00Z'), { dry: true }), ok);
  assert.equal(s2.done, true);
  assert.doesNotMatch(ok.mails[0].text, /salinan balik/);
  assert.match(ok.mails[0].text, /^DRY RUN/);
});

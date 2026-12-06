#!/usr/bin/env node
// Phase V (T-3124): time every API function on the new engine, to find the slow ones before the owner's move (Wave 6).
//   node apps-script/platform/tools/measure.js [--runs 5] [--out docs/platform/Speed.md]
//   XNK_PG_URL=postgres://… also times them on Postgres (real reads and saves).
// Data: the demo sample data (same as xnk.my.id/demo/), so numbers compare between runs. Every read function is tried
// with simple arguments (token, client id, month …); writes are a fixed set of everyday actions. The time is the whole
// engine request (load, run the unchanged server code, save), the median of warm runs, plus the first (cold) run.
// Supabase Edge Functions allow 2 s CPU per request: anything near that is flagged.
'use strict';
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('./gs-source.js');
const { demoSeed } = require('./build-worker.js');
const G = require('../adapters/google.js');
const L = require('../../pt-scheduler/tests/api-lists.js');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNS = Number(arg('--runs', 5));
const OUT = arg('--out', '');
const SLOW_MS = 300, LIMIT_MS = 2000;
const TENANT = 'measure';
const DEMO_PIN = '123456', DEMO_KEY = 'd'.repeat(32);

// Not timed: they need a secret, reach outside (Telegram, GitHub), change the PIN, or are writes allowed in read-only mode.
const SKIP = new Set(['pushRelayPull', 'pushRelayAck', 'hubStatus', 'hubExport', 'hubPushKey', 'hubSiteUrl', 'hubReadonly', 'hubPlan',
  'changeAdminPin', 'sendTelegramTest', 'sendReminderTest', 'installReminderTrigger', 'saveAdminPush', 'removeAdminPush', 'setAdminPushPrefs',
  'saveMyPush', 'removeMyPush', 'setMyPushPrefs', 'memberLoginByPhone', 'markSchedulesAsRead', 'markBadgesSeen', 'markGuideSeen', 'markNotifSeen']);

function median(a) { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }

async function makeEngine(store) {
  const seed = demoSeed();
  const sheets = {};
  Object.keys(seed.sheets).forEach(n => { sheets[n] = seed.sheets[n].map(r => G.decodeRow(r)); });
  if (store.drop) await store.drop(TENANT);
  await store.put(TENANT, { sheets, props: Object.assign({}, seed.props, { FIN_ENABLED: 'true' }) });   // finance pages too
  return createEngine(gsSource(), { store });
}

async function timeIt(eng, fn, args) {
  const body = JSON.stringify({ fn, args });
  const t0 = process.hrtime.bigint();
  const r = await eng.handle(TENANT, body);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  let ok = false, error = '';
  try { const j = JSON.parse(r.text); ok = !!j.ok; error = j.ok ? '' : String(j.error || ''); } catch (e) { error = 'bukan JSON'; }
  return { ms, ok, error, stats: r.stats };
}

async function measure(store, label) {
  const eng = await makeEngine(store);
  const call = async (fn, args) => JSON.parse((await eng.handle(TENANT, JSON.stringify({ fn, args }))).text);
  const A = (await call('adminLogin', [DEMO_PIN])).data.token;
  const M = (await call('memberLoginByKey', [DEMO_KEY])).data.token;
  const now = new Date(Date.now() + 7 * 3600000);
  const month = now.getUTCMonth() + 1, year = now.getUTCFullYear();
  const role = fn => (L.ADMIN.includes(fn) ? 'admin' : L.MEMBER.includes(fn) ? 'member' : 'public');
  const tries = fn => ({
    admin: [[A], [A, 'PT-1'], [A, month, year], [A, 'PT-1', 'bulan'], [A, {}]],
    member: [[M], [M, 'bulan'], [M, {}]],
    public: [[], [{}], ['PT-1'], [DEMO_PIN], [DEMO_KEY]],
  })[role(fn)];

  const rows = [];
  const reads = L.API_FUNCTIONS.filter(f => L.READ_OK.includes(f) && !SKIP.has(f));
  for (const fn of reads) {
    let args = null, first = null;
    for (const a of tries(fn)) { const r = await timeIt(eng, fn, a); if (r.ok) { args = a; first = r; break; } }
    if (!args) { rows.push({ fn, kind: 'baca', skipped: 'butuh isian khusus' }); continue; }
    const warm = [];
    for (let i = 0; i < RUNS; i++) warm.push((await timeIt(eng, fn, args)).ms);
    rows.push({ fn, kind: 'baca', cold: first.ms, ms: median(warm) });
  }
  // Everyday writes, each run once on fresh demo data (a write changes what the next one sees).
  const boot = (await call('getPortalBootstrap', [M])).data || {};
  const byCoach = boot.openSlotsByCoach || {}, firstCoach = boot.coaches && boot.coaches[0] ? boot.coaches[0].id : '';
  const coachId = byCoach[firstCoach] ? firstCoach : '';
  const days = coachId ? (boot.openSlotsByCoach[coachId] || []) : (boot.openSlots || []);
  let slot = null;
  days.some(d => (d.hours || []).some(h => { if (h.free > 0 && !h.past && !h.off) { const hh = String(h.hour).padStart(2, '0'), h2 = String(h.hour + 1).padStart(2, '0'); slot = { start: d.date + 'T' + hh + ':00', end: d.date + 'T' + h2 + ':00', coachId }; return true; } return false; }));
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const writes = [
    ['clientBookSchedule', [M, slot || {}]],
    ['saveMyMeasurement', [M, { berat: 70 }]],
    ['logMyFood', [M, { waktu: 'siang', custom: { nama: 'Bakso', kal: 300 }, jumlah: 1, tanggal: today }]],
    ['logMyWorkout', [M, '', [{ gerakan: 'Squat', sets: [{ berat: 40, rep: 8 }] }], { cid: 'm-1' }]],
    ['addTask', [A, { memberId: 'PT-1', title: 'Jalan kaki', category: 'aktivitas', description: '', dueDate: '', repeat: 'none' }]],
    ['saveMemberMeasurement', [A, 'PT-1', { berat: 71 }]],
    ['requestRenewal', [M, 'P2']],
  ];
  for (const [fn, args] of writes) {
    const r = await timeIt(eng, fn, args);
    rows.push(r.ok ? { fn, kind: 'tulis', cold: r.ms, ms: r.ms } : { fn, kind: 'tulis', skipped: r.error.slice(0, 60) });
  }
  return { label, rows };
}

function report(results) {
  const lines = ['# Phase V · speed of every API function on the new engine (T-3124)', '',
    'Made by `apps-script/platform/tools/measure.js` on the demo sample data. Time = one whole engine request (load, run, save) in milliseconds: the first (cold) run, and the median of ' + RUNS + ' warm runs. Warm runs often hit the server\'s own result cache (versioned keys), as a second open does in real use; the cold run is what a screen costs after its data changed. Sorted by the larger of the two. Edge Functions allow 2,000 ms of CPU per request; above ' + SLOW_MS + ' ms is marked slow. Live numbers from the test project are in STATUS.md.', ''];
  results.forEach(res => {
    const top = r => Math.max(r.ms, r.cold);
    const timed = res.rows.filter(r => !r.skipped).sort((a, b) => top(b) - top(a));
    const slow = timed.filter(r => top(r) >= SLOW_MS);
    lines.push('## ' + res.label, '', 'Timed ' + timed.length + ' functions; ' + slow.length + ' slow (≥ ' + SLOW_MS + ' ms); slowest ' + (timed[0] ? timed[0].fn + ' ' + Math.round(top(timed[0])) + ' ms' : '-') + '.', '');
    lines.push('| Function | Kind | Warm ms | Cold ms | Note |', '| --- | --- | ---: | ---: | --- |');
    timed.forEach(r => lines.push('| `' + r.fn + '` | ' + r.kind + ' | ' + Math.round(r.ms) + ' | ' + Math.round(r.cold) + ' | ' + (top(r) >= LIMIT_MS ? '**over the limit**' : top(r) >= SLOW_MS ? 'slow' : '') + ' |'));
    const sk = res.rows.filter(r => r.skipped);
    if (sk.length) lines.push('', 'Not timed (need special input): ' + sk.map(r => '`' + r.fn + '`').join(', ') + '.');
    lines.push('');
  });
  return lines.join('\n');
}

(async () => {
  const results = [await measure(createMemoryStore(), 'Memory store (code time only)')];
  if (process.env.XNK_PG_URL) {
    const postgres = require('postgres');
    const { createPgStore } = require('../adapters/pg-store.js');
    const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {} });
    await sql.unsafe(fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    results.push(await measure(createPgStore(sql), 'Postgres store (with database reads and saves)'));
    await sql.end();
  }
  const md = report(results);
  if (OUT) { fs.writeFileSync(OUT, md + '\n'); console.log('wrote ' + OUT); } else console.log(md);
})().catch(e => { console.error(e); process.exit(1); });

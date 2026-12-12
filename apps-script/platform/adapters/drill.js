'use strict';
// Phase V (T-3187, D108): monthly restore drill on xnk-test. Once a WIB month (from DRILL_HOUR on the first day the
// job runs), one coach's newest nightly Drive copy (XNK Backup/<coach>/Malam, made by the old project's runPushBack)
// is restored into the throwaway tenant DRILL_TENANT through the same _import path a real restore uses, every sheet's
// row count and checksum is compared, the copy's age is checked, the tenant is dropped again and the owner gets one
// email with the result. Coaches take turns (sorted by name). The copy is staged over several cron calls like a move.
// Only counts, sheet names, the coach name and dates go into the email: never a cell, a property or a client name.
// Pure orchestration; the worker passes the I/O in deps.

const DRILL_TENANT = 'restore-test';
const DRILL_HOUR = 9;          // WIB: nightly copies finish by 06:00 (PUSHBACK_ALERT_HOUR)
const DRILL_MAX_CALLS = 30;    // staged import calls before the drill gives up for the month
const DRILL_STALE_DAYS = 2;    // newest nightly copy older than this = the nightly backup has stopped
const DAY_MS = 86400000;

/** WIB day, month and hour of a moment (Jakarta is UTC+7). */
function wib(now) {
  const d = new Date(now + 7 * 3600 * 1000);
  const day = d.toISOString().slice(0, 10);
  return { day, month: day.slice(0, 7), hour: d.getUTCHours() };
}

/** Next coach after `last` in name order (wraps); first one when last is unknown. */
function pick(coaches, last) {
  const list = Array.from(new Set(coaches || [])).sort();
  if (!list.length) return '';
  const i = list.indexOf(last);
  return list[(i + 1) % list.length];
}

const wibTime = ms => new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' WIB';

/**
 * Email text. x = { month, coach, ok, error?, backup?: {name, created}, ageDays?, sheets?, rows?, clients?,
 * bad?: [sheet names], propsSame?, calls? }.
 */
function report(x) {
  const lines = ['Latihan pulihkan bulan ' + x.month + (x.coach ? ' · coach ' + x.coach : '') + ': ' + (x.ok ? 'berhasil.' : 'GAGAL.'), ''];
  if (x.error) lines.push('Masalah: ' + x.error, '');
  if (x.backup) {
    lines.push('Salinan Drive: ' + x.backup.name + ' (dibuat ' + wibTime(Date.parse(x.backup.created)) + ', ' + x.ageDays + ' hari lalu)');
    if (x.ageDays > DRILL_STALE_DAYS) lines.push('! Salinan terbaru lebih tua dari ' + DRILL_STALE_DAYS + ' hari: cadangan malam berhenti?');
  }
  if (x.sheets != null) {
    lines.push('Dipulihkan: ' + x.sheets + ' sheet, ' + Number(x.rows || 0).toLocaleString('en-US') + ' baris, ' + (x.clients || 0) + ' klien');
    lines.push('Cek isi per sheet (jumlah baris + checksum): ' + (x.bad && x.bad.length ? 'beda di ' + x.bad.join(', ') : 'semua sama'));
    lines.push('Script Properties: ' + (x.propsSame ? 'sama' : 'beda'));
  }
  lines.push('', 'Dipulihkan ke proyek xnk-test (tenant ' + DRILL_TENANT + '), lalu dihapus lagi. Data asli dan situs tidak disentuh.',
    'Cara memulihkan sungguhan: docs/platform/Restore.md.');
  return { subject: 'XNK: latihan pulihkan ' + x.month + (x.ok ? ' · berhasil' : ' · GAGAL'), text: lines.join('\n') };
}

/** Is a new drill due? st = saved state. */
function due(st, w) {
  return w.hour >= DRILL_HOUR && !(st && st.month === w.month && st.done);
}

/**
 * One cron call. st = saved state or null. deps = {
 *   now(), coaches() → [slug] (coaches whose move secret is in Vault), importStep(coach) → _import answer
 *   ({ok, done, verify, rows, sheets, clients, backup, error}), drop() (removes DRILL_TENANT), mail({subject, text}),
 *   force (run even when this month is done) }.
 * Returns { state, did: 'skip' | 'wait' | 'done' }.
 */
async function run(st, deps) {
  const now = deps.now();
  const w = wib(now);
  let s = st && st.month === w.month ? Object.assign({}, st) : null;
  if (deps.force && s && s.done) s = Object.assign({}, s, { done: false, coach: pick(await deps.coaches(), s.coach), calls: 0, started: now });
  if (!deps.force && !due(s, w)) return { state: st, did: 'skip' };
  if (!s) {
    const coaches = await deps.coaches();
    s = { month: w.month, coach: pick(coaches, st && st.coach), calls: 0, started: now, done: false };
    if (!s.coach) return finish(s, { month: w.month, ok: false, error: 'Belum ada coach dengan xnk_move_<coach> di Vault xnk-test.' }, deps);
  }
  let r;
  try { r = await deps.importStep(s.coach); } catch (e) { r = { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
  s.calls = (s.calls || 0) + 1;
  if (r && r.ok && r.done === false) {
    if (s.calls < DRILL_MAX_CALLS) return { state: s, did: 'wait' };
    r = { ok: false, error: 'Salinan belum selesai setelah ' + s.calls + ' panggilan.' };
  }
  const x = { month: s.month, coach: s.coach, calls: s.calls, ok: !!(r && r.ok) };
  if (r && r.error) x.error = String(r.error);
  if (r && r.backup && r.backup.created) {
    x.backup = { name: String(r.backup.name || ''), created: String(r.backup.created) };
    x.ageDays = Math.max(0, Math.floor((now - Date.parse(r.backup.created)) / DAY_MS));
    if (x.ageDays > DRILL_STALE_DAYS) x.ok = false;
  }
  if (r && r.verify) {
    x.sheets = r.sheets;
    x.rows = r.rows;
    x.clients = r.clients;
    x.bad = (r.verify.sheets || []).filter(v => !v.same).map(v => v.name);
    x.propsSame = !!(r.verify.props && r.verify.props.same);
  }
  return finish(s, x, deps);
}

async function finish(s, x, deps) {
  try { await deps.drop(); } catch (e) { /* the tenant is replaced next month anyway */ }
  await deps.mail(report(x));
  return { state: Object.assign({}, s, { done: true, ok: x.ok, at: deps.now() }), did: 'done' };
}

module.exports = { DRILL_TENANT, DRILL_HOUR, DRILL_MAX_CALLS, DRILL_STALE_DAYS, wib, pick, report, due, run };

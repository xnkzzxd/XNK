'use strict';
// Phase V (T-3133): move night as one state machine, so it runs by itself (pg_cron calls the engine's
// <tenant>/_cutover every minute) and needs nobody awake. Each call does the next steps that fit in its time budget and
// keeps its state in the tenant's props (XNK_CUTOVER). Owner decisions D111: no go/no-go stop; repoint automatically
// when every check passes; the owner is emailed only on a failure (and one short "done" note).
//   pause    → old system read-only (setMovePause freeze on the coach's Apps Script)
//   import   → fresh live copy (staged, repeat while not done)
//   files    → photos and proofs (repeat while not done)
//   check    → copy verified + the engine answers for this coach
//   live     → tenant marked live (XNK_LIVE=true): rehearsal rules off, nightly way back allowed; deps.pushBack (when
//              given, T-3140) then switches the old project's nightly copy back on (a failure there only alerts)
//   redirect → old addresses start redirecting (GitHub dispatch; skipped = owner/Claude flips moved.json)
//   done
// A failure before `live` switches the old system back on (freeze off) and stops: the coach keeps working on the old
// system, nothing is lost. A failure from `live` on keeps the old system read-only (the new one is the truth) and only
// alerts. The pure function never touches the network: every effect comes in `deps`.
const STEPS = ['pause', 'import', 'files', 'check', 'live', 'redirect', 'done'];

function fresh(at) { return { v: 1, at: at, step: 'pause', log: [], error: null, done: false, rounds: 0 }; }

/**
 * Run as many steps as fit. state = earlier state or null (null + opts.at = a new move).
 * deps: pause(bool), importStep(), filesStep(), check(), setLive(), redirect(), mail({subject, text}), now(), until (ms)
 */
async function run(state, deps) {
  const s = JSON.parse(JSON.stringify(state));
  if (s.done || s.error) return s;
  const now = () => deps.now();
  if (now() < Date.parse(s.at)) return s;   // not yet
  s.rounds++;
  const note = (info) => s.log.push(Object.assign({ step: s.step, t: new Date(now()).toISOString() }, info || {}));
  const next = () => { s.step = STEPS[STEPS.indexOf(s.step) + 1]; };
  let heavy = false;   // import and files each read for up to 90 s: at most one of them per call (edge limit 150 s)
  try {
    while (!s.done && now() < deps.until) {
      if ((s.step === 'import' || s.step === 'files') && heavy) break;
      if (s.step === 'import' || s.step === 'files') heavy = true;
      if (s.step === 'pause') { await deps.pause(true); note(); next(); continue; }
      if (s.step === 'import') {
        const r = await deps.importStep();
        if (r.ok === false && r.done !== false) throw new Error('salinan gagal: ' + (r.error || 'verify'));
        if (!r.done) { note({ more: true }); break; }
        note({ sheets: r.sheets, rows: r.rows }); next(); continue;
      }
      if (s.step === 'files') {
        const r = await deps.filesStep();
        if (r.ok === false && r.error) throw new Error('file gagal: ' + r.error);
        if (!r.done) { note({ more: true, copied: r.copied }); break; }
        if (r.failed) throw new Error(r.failed + ' file gagal disalin');
        note({ copied: r.copied, listed: r.listed, gone: r.gone, big: r.big }); next(); continue;
      }
      if (s.step === 'check') {
        const r = await deps.check();
        if (!r.ok) throw new Error('pemeriksaan gagal: ' + (r.why || ''));
        note(r.info || {}); next(); continue;
      }
      if (s.step === 'live') {
        await deps.setLive();
        let pb = null;
        if (deps.pushBack) { try { await deps.pushBack(); pb = 'ok'; } catch (e) { pb = String((e && e.message) || e).slice(0, 200); } }
        note(pb == null ? {} : { pushBack: pb }); next(); continue;
      }
      if (s.step === 'redirect') {
        const r = await deps.redirect();
        if (r && r.ok === false) throw new Error('redirect gagal: ' + (r.error || ''));
        note({ skipped: !!(r && r.skipped) }); next(); continue;
      }
      if (s.step === 'done') {
        s.done = true; note();
        await deps.mail({ subject: 'XNK: pindah selesai', text: summary(s) }).catch(() => {});
      }
    }
  } catch (e) {
    const before = STEPS.indexOf(s.step) < STEPS.indexOf('live');
    s.error = { step: s.step, msg: String((e && e.message) || e).slice(0, 300), back: before };
    note({ error: s.error.msg });
    if (before) { try { await deps.pause(false); } catch (e2) { s.error.unfreeze = String((e2 && e2.message) || e2).slice(0, 200); } }
    await deps.mail({ subject: 'XNK: pindah berhenti di langkah ' + s.step, text: summary(s) }).catch(() => {});
  }
  return s;
}

function summary(s) {
  const lines = s.log.map((l) => l.t.slice(11, 16) + ' UTC  ' + l.step + (l.error ? '  GAGAL: ' + l.error : '') +
    (l.pushBack && l.pushBack !== 'ok' ? '  salinan balik belum menyala: ' + l.pushBack : '') +
    (l.rows != null ? '  ' + l.rows + ' baris' : '') + (l.copied != null && !l.more ? '  ' + l.copied + ' file' : ''));
  const tail = s.error
    ? (s.error.back ? 'Sistem lama dinyalakan lagi; klien tetap memakai alamat lama. Tidak ada data yang hilang.' : 'Data sudah di sistem baru; sistem lama tetap baca saja.')
    : 'Semua langkah lolos.';
  return (s.dry ? 'DRY RUN: sistem lama tidak dibekukan, tidak ada pengalihan.\n\n' : '') + lines.join('\n') + '\n\n' + tail;
}

module.exports = { STEPS, fresh, run, summary };

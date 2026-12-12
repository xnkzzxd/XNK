'use strict';
// Nightly backup of coaches who live only on the engine (signed up on xnkcoach.id; no Apps Script copy, so no
// runPushBack and no Drive copy of their own). Supabase Free keeps no backups, so the old XNK HQ project (the "Google
// helper", xnk-pusat/src/Pusat.gs runPusatNight) pulls each of them once a night and keeps the copy in the owner's Drive:
// XNK Backup/<coach>/Malam/<coach> <date>.json.gz, 8 kept, like the moved coaches' nightly copies (D47).
//
// Engine side (worker/index.ts):
//   POST .../xnk-engine/_backup           {secret}  → {ok, coaches: [slug]}   who to back up tonight
//   POST .../xnk-engine/<coach>/_backup   {secret}  → application/gzip of backupDump (move.js): the whole store
// Both are guarded by Vault xnk_backup = {"exec": <old HQ /exec>, "secret": <NIGHT_SECRET of the old HQ>}.
// Restore and the monthly drill read the copy back through the same helper (pusatNight, moveExport's answer shape),
// so _import needs nothing new: a coach without its own xnk_move_<coach> entry is read from there (source()).
// Pure; no I/O here.

/**
 * Coaches to back up: every tenant on the engine except demo copies, the drill's restore-test, rehearsal copies and
 * coaches that still have their own Apps Script project (Vault xnk_move_<coach>: their runPushBack copies them).
 * tenants = [{id, rehearsal}], moved = [slug with xnk_move_<slug>].
 */
function coaches(tenants, moved, drillTenant) {
  const own = new Set(moved || []);
  return Array.from(new Set((tenants || [])
    .filter(t => t && /^[a-z0-9-]{2,40}$/.test(t.id) && !/^demo/.test(t.id) && t.id !== (drillTenant || 'restore-test') && !t.rehearsal && !own.has(t.id))
    .map(t => t.id))).sort();
}

/** Constant-time compare of the secret a caller sent with the one in Vault (min 32 characters). */
function secretOk(want, got) {
  const w = String(want || ''), g = String(got == null ? '' : got);
  if (w.length < 32 || g.length !== w.length) return false;
  let d = 0;
  for (let i = 0; i < w.length; i++) d |= w.charCodeAt(i) ^ g.charCodeAt(i);
  return d === 0;
}

/** Vault xnk_backup → {exec, secret} or null when missing or not valid. */
function config(raw) {
  if (!raw) return null;
  let c;
  try { c = JSON.parse(raw); } catch (e) { return null; }
  if (!c || !/^https:\/\/script\.google\.com\//.test(String(c.exec)) || String(c.secret || '').length < 32) return null;
  return { exec: String(c.exec), secret: String(c.secret) };
}

/**
 * Where _import reads coach `src` from. Its own old project (Vault xnk_move_<src>) when it has one: moveExport, live
 * Sheet or one of its nightly copies. Otherwise the helper's nightly copies (Vault xnk_backup): pusatNight with the
 * coach named, and only a nightly copy can be read ({backup: 'latest' | id}); there is no live Sheet.
 * Returns {exec, fn, args(req)} or {error}.
 */
function source(src, moveRaw, backupRaw, backup) {
  if (moveRaw) {
    let c;
    try { c = JSON.parse(moveRaw); } catch (e) { c = null; }
    if (!c || !/^https:\/\/script\.google\.com\//.test(String(c.exec)) || String(c.secret).length < 32) return { error: 'Isi Vault tidak valid.' };
    return { exec: String(c.exec), fn: 'moveExport', args: r => [c.secret, r] };
  }
  const b = config(backupRaw);
  if (!b) return { error: 'Belum ada xnk_move_' + src + ' di Vault.' };
  if (!backup) return { error: 'Coach ini hanya punya cadangan malam: kirim {"backup": "latest"} atau ID salinan.' };
  return { exec: b.exec, fn: 'pusatNight', args: r => [b.secret, Object.assign({ coach: src }, r || {})] };
}

/** gzip bytes of a JSON-able value (CompressionStream: Deno and Node 18+). */
async function gzipJson(value) {
  const text = JSON.stringify(value);
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return { bytes: new Uint8Array(await new Response(stream).arrayBuffer()), size: text.length };
}

module.exports = { coaches, secretOk, config, source, gzipJson };

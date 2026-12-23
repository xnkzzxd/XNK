'use strict';
// Phase V (T-3125): copy one coach from Apps Script into the new engine's store.
// pull()   reads the whole spreadsheet, the Script Properties and the trigger names through the coach's own
//          moveExport (src/Pindah.gs, guarded by MOVE_SECRET) — straight from Google into the engine.
// load()   writes it into the store in one transaction (store.put replaces the tenant).
// verify() reads it back and compares row counts and a checksum of every cell, sheet by sheet.
// Only counts and checksums ever leave these functions: no cell, property or name is logged or answered.
// exportPage() (T-3126) is the way back: the coach's old Apps Script project pulls the new store every night
// (runPushBack in src/Pindah.gs) and writes it into its own Sheet. It answers data, so the engine route that calls
// it checks the coach's MOVE_SECRET and serves only a coach marked live (XNK_LIVE=true).
const G = require('./google.js');

// Apps Script does not tell a trigger's schedule, only its handler. The schedules below are the ones the code installs
// (newTrigger(...) in src); tests/move.test.js fails when src installs a handler that is missing here.
const TRIGGER_SPECS = {
  runReminderTick: [{ h: 'runReminderTick', every: 60 }],
  runWarmTick: [{ h: 'runWarmTick', every: 15 }],
  runPushTick: [{ h: 'runPushTick', every: 10 }],
  sendDailyReminderEmail: [{ h: 'sendDailyReminderEmail', every: 1440, at: 5 }, { h: 'sendDailyReminderEmail', every: 1440, at: 20 }],
  sendWeeklyReportEmail: [{ h: 'sendWeeklyReportEmail', at: 7, day: 'MONDAY' }],
  runPushBack: [],   // the old project's nightly copy back (T-3126): never runs on the new engine
};

/** Engine trigger specs for the handler names Apps Script reported (unknown handlers are returned separately). */
function triggersFor(handlers) {
  const seen = new Set(), specs = [], unknown = [];
  (handlers || []).forEach(h => {
    if (seen.has(h)) return;
    seen.add(h);
    if (TRIGGER_SPECS[h]) TRIGGER_SPECS[h].forEach(s => specs.push(Object.assign({}, s)));
    else unknown.push(h);
  });
  return { specs, unknown };
}

/** FNV-1a over the stored form of every row, so both sides hash exactly what the engine keeps. */
function checksum(rows) {
  return G.fnv((rows || []).map(r => JSON.stringify(G.encodeRow(G.trimRow(r || [])))).join('\n'));
}

/**
 * Read a coach through moveExport.
 * call(req) = one moveExport call (req null = the index); returns the parsed answer or throws.
 * Returns { sheets: {name: rows(decoded)}, order, props, triggers, unknownTriggers, counts, sums, at }.
 */
async function pull(call, opts) {
  const D = opts && opts.Date;
  const fit = !!(opts && opts.fit);
  // T-3187 (D108): {backup: 'latest' | id} reads one of the coach's nightly Drive copies; every page then names the
  // copy the index chose, so a new copy made halfway never mixes in.
  const want = opts && opts.backup ? String(opts.backup) : '';
  const idx = await call(want ? { backup: want } : null);
  if (!idx || !Array.isArray(idx.sheets)) throw new Error('Jawaban ekspor tidak dikenal.');
  if (want && !(idx.backup && idx.backup.id)) throw new Error('Jawaban ekspor tidak dikenal.');
  const extra = want ? { backup: String(idx.backup.id) } : {};
  const sheets = {}, order = [], counts = {}, sums = {};
  for (const s of idx.sheets) {
    const rows = [];
    let from = 1, guard = 0;
    if (s.rows > 0) {
      for (;;) {
        const page = await call(Object.assign({ sheet: s.name, from }, extra));
        (page.rows || []).forEach(r => rows.push(G.decodeRow(r, D)));
        if (!page.next) break;
        if (page.next <= from || ++guard > 10000) throw new Error('Ekspor tidak maju.');
        from = page.next;
      }
    }
    if (fit && rows.length > Number(s.rows || 0)) rows.length = Number(s.rows || 0);   // rows added while copying (rehearsal)
    if (rows.length !== Number(s.rows || 0)) throw new Error('Jumlah baris tidak cocok saat menyalin.');
    sheets[s.name] = rows;
    order.push(s.name);
    counts[s.name] = rows.length;
    sums[s.name] = checksum(rows);
  }
  const t = triggersFor(idx.triggers);
  return { sheets, order, props: idx.props || {}, triggers: t.specs, unknownTriggers: t.unknown, counts, sums, at: idx.at || '', backup: idx.backup || null,
    owner: typeof idx.owner === 'string' ? idx.owner : '' };
}

/**
 * T-3140: props a hub coach (xnk.web.id, Library build) needs on the engine, set on the pulled props before load.
 * A hub coach is one with HUB_SECRET (XNK HQ talks to it); the owner's own coach never has one.
 *   XNK_BUILD=lib        the engine runs the Library build for this coach (T-3188)
 *   XNK_OWNER_EMAIL      who Apps Script ran as (moveExport's `owner`): recipient of the coach's own emails
 *   SITE_URL             opts.site = the coach's new address (app.xnkcoach.id/<slug>), used in WhatsApp texts and QR codes
 * Returns the names it set (no values).
 */
function hubProps(data, opts) {
  const p = data.props || (data.props = {});
  if (String(p.HUB_SECRET || '').length < 32) return [];
  const set = ['XNK_BUILD'];
  p.XNK_BUILD = 'lib';
  // data.owner comes from moveExport (XNK after PR 304); an older Library (lib-v97) sends none, so the move may name it.
  const mail = String(data.owner || (opts && opts.owner) || '').trim();
  if (!p.XNK_OWNER_EMAIL && /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(mail)) { p.XNK_OWNER_EMAIL = mail; set.push('XNK_OWNER_EMAIL'); }
  const site = String((opts && opts.site) || '').replace(/\/+$/, '');
  if (site) {
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[a-z0-9-]+)*$/.test(site)) throw new Error('Alamat baru coach tidak valid.');
    p.SITE_URL = site; set.push('SITE_URL');
  }
  return set;
}

/**
 * Staged pull (T-3127): a real coach takes longer to read than one Edge Function call may run (150 s on Free), so the
 * import is split over several calls. Each moveExport answer is saved (save(key, answer)) and reused by the next call
 * (stage = answers saved before); once the clock passes `until`, the next unsaved read throws an error with
 * `later: true` and the caller answers "not done yet". The index is staged too, so every call reads the same sheet list.
 */
function stagedCall(call, opts) {
  const stage = opts.stage || {};
  const now = opts.now || Date.now;
  let fetched = 0;
  const fn = async req => {
    const key = req && req.sheet != null ? String(req.sheet) + '\u0001' + Number(req.from) : '';
    if (Object.prototype.hasOwnProperty.call(stage, key)) return stage[key];
    if (now() > opts.until) { const e = new Error('Salinan belum selesai.'); e.later = true; throw e; }
    const ans = await call(req);
    fetched++;
    stage[key] = ans;
    await opts.save(key, ans);
    return ans;
  };
  fn.fetched = () => fetched;
  fn.staged = () => Object.keys(stage).length;
  return fn;
}

/** Write a pulled coach into the store (replaces whatever the tenant held). */
async function load(store, tenant, data) {
  const sheets = {};
  data.order.forEach(n => { sheets[n] = data.sheets[n]; });   // keeps the spreadsheet's sheet order
  await store.put(tenant, { sheets, props: data.props, triggers: data.triggers });
}

/** Compare the store with what was pulled. Returns { ok, sheets: [{name, rows, want, sum, same}], props: {n, same} }. */
async function verify(store, tenant, data) {
  const snap = await store.load(tenant);
  const out = [];
  let ok = true;
  const names = Array.from(new Set(data.order.concat(snap.order || Object.keys(snap.sheets || {}))));
  names.forEach(n => {
    const rows = (snap.sheets || {})[n];
    const have = rows ? rows.length : -1;
    const same = !!rows && have === data.counts[n] && checksum(rows) === data.sums[n];
    if (!same) ok = false;
    out.push({ name: n, rows: have, want: data.counts[n] == null ? -1 : data.counts[n], same });
  });
  const pk = Object.keys(data.props).sort();
  const sp = snap.props || {};
  const propsSame = pk.length === Object.keys(sp).length && pk.every(k => String(sp[k]) === String(data.props[k]));
  if (!propsSame) ok = false;
  return { ok, sheets: out, props: { n: pk.length, same: propsSame }, triggers: data.triggers.length, unknownTriggers: data.unknownTriggers };
}

// Not written back to the old project: its own move / read-only switches and secrets, and the settings only the new
// engine uses. Everything else in Script Properties comes back, so the way back keeps today's settings.
const PUSHBACK_SKIP = /^(TELEGRAM_|PUSH_GH_TOKEN$|MOVE_|XNK_READONLY|XNK_LEFT$|XNK_LIVE$|HUB_SECRET$|NOTIF_PUSH_ALERTS$|NOTIF_EMAIL_REMINDERS$)/;
const EXPORT_ROWS = 2000, EXPORT_BYTES = 4000000;

/**
 * One answer of the nightly copy back, same shape as moveExport.
 * No req.sheet: the index {at, sheets: [{name, rows, sum}], props}. With {sheet, from}: rows from `from`
 * (1 = header row), stored form (dates as {$d}), at most EXPORT_ROWS rows and about EXPORT_BYTES; next = 0 at the end.
 */
function exportPage(snap, req, lim) {
  const maxRows = (lim && lim.rows) || EXPORT_ROWS, maxBytes = (lim && lim.bytes) || EXPORT_BYTES;
  const sheets = snap.sheets || {};
  if (!req || req.sheet == null || req.sheet === '') {
    const props = {};
    Object.keys(snap.props || {}).sort().forEach(k => { if (!PUSHBACK_SKIP.test(k)) props[k] = String(snap.props[k]); });
    return {
      at: new Date().toISOString(),
      // Copies of other spreadsheets (G.EXT_PREFIX, T-3133) stay here: the way back never adds them as tabs.
      sheets: Object.keys(sheets).filter(n => n.indexOf(G.EXT_PREFIX) !== 0).map(n => ({ name: n, rows: sheets[n].length, sum: checksum(sheets[n]) })),
      props,
    };
  }
  const from = req.from == null ? 1 : Number(req.from);
  if (typeof req.sheet !== 'string' || !Number.isInteger(from) || from < 1) throw new Error('Permintaan tidak valid.');
  const rows = sheets[req.sheet];
  if (!rows) throw new Error('Sheet tidak ditemukan.');
  const out = [];
  let size = 0;
  for (let i = from - 1; i < rows.length && out.length < maxRows; i++) {
    const r = G.encodeRow(G.trimRow(rows[i] || []));
    const len = JSON.stringify(r).length + 1;
    if (out.length && size + len > maxBytes) break;
    out.push(r);
    size += len;
  }
  const next = from + out.length;
  return { rows: out, last: rows.length, next: next > rows.length ? 0 : next };
}

/** T-3552: does this export answer complete the copy? True for the last page of the last sheet that has rows. */
function exportDone(snap, req, page) {
  if (!req || !req.sheet || !page || page.next !== 0) return false;
  const sheets = snap.sheets || {};
  const names = Object.keys(sheets).filter(n => n.indexOf(G.EXT_PREFIX) !== 0 && sheets[n].length > 0);
  return names.length > 0 && names[names.length - 1] === req.sheet;
}

/**
 * Files (T-3125b): copy every Drive file the coach's data refers to into the engine's file store, under the same id,
 * so DriveApp.getFileById keeps working unchanged. call(req) = one moveFiles call (src/Pindah.gs): req null = the list.
 * Files already in the store are skipped, so the copy can run again and again (also after the move night); it stops
 * reading once the clock passes `until` and answers done: false. Answers counts only (never a name or a byte).
 */
async function copyFiles(call, files, tenant, opts) {
  const o = opts || {};
  const now = o.now || Date.now;
  const idx = await call(null);
  if (!idx || !Array.isArray(idx.files)) throw new Error('Jawaban berkas tidak dikenal.');
  const have = new Set(await files.list(tenant));
  const res = { listed: idx.files.length, had: 0, copied: 0, gone: 0, big: 0, failed: 0, bytes: 0, done: true, kinds: {} };
  for (const ref of idx.files) {
    res.kinds[ref.kind] = (res.kinds[ref.kind] || 0) + 1;
    if (have.has(ref.id)) { res.had++; continue; }
    if (o.until && now() > o.until) { res.done = false; continue; }
    let f;
    try { f = await call({ id: ref.id }); } catch (e) { res.failed++; continue; }
    if (!f || f.id !== ref.id) { res.failed++; continue; }
    if (f.gone) { res.gone++; continue; }
    if (f.big) { res.big++; continue; }
    const bytes = Uint8Array.from(atob(String(f.b64 || '')), c => c.charCodeAt(0));
    if (bytes.length !== Number(f.size)) { res.failed++; continue; }
    await files.put(tenant, { id: ref.id, bytes, type: f.type || 'application/octet-stream', name: f.name || ref.id, public: !!f.public });
    res.copied++;
    res.bytes += bytes.length;
  }
  res.missing = res.listed - res.had - res.copied - res.gone - res.big;
  return res;
}

/**
 * Nightly backup of a coach that lives only on the engine (signed up on xnkcoach.id, no Apps Script copy). XNK HQ's
 * Google helper (xnk-pusat/src/Pusat.gs, runPusatNight) asks for it once a night and keeps it in the owner's Drive
 * (XNK Backup/<coach>/Malam, 8 kept). Unlike exportPage nothing is left out: every sheet (copies of other spreadsheets
 * too), every property and the trigger names, rows in the stored form (dates as {$d}), so a restore through _import
 * gives back exactly this store. counts/sums let the helper and a restore check the copy.
 */
function backupDump(snap, tenant, now) {
  const sheets = {}, counts = {}, sums = {};
  const all = snap.sheets || {};
  const order = (snap.order && snap.order.length ? snap.order : Object.keys(all)).filter(n => all[n]);
  order.forEach(n => {
    sheets[n] = all[n].map(r => G.encodeRow(G.trimRow(r || [])));
    counts[n] = all[n].length;
    sums[n] = checksum(all[n]);
  });
  const props = {};
  Object.keys(snap.props || {}).sort().forEach(k => { props[k] = String(snap.props[k]); });
  const triggers = Array.from(new Set((snap.triggers || []).map(t => String(t && t.h || '')).filter(Boolean)));
  const rows = Object.values(counts).reduce((a, b) => a + b, 0);
  return { v: 1, coach: String(tenant || ''), at: new Date(now == null ? Date.now() : now).toISOString(), order, sheets, props, triggers, counts, sums, rows };
}

module.exports = { hubProps, TRIGGER_SPECS, triggersFor, checksum, pull, stagedCall, load, verify, exportPage, exportDone, PUSHBACK_SKIP, copyFiles, backupDump };

'use strict';
// Phase AM (T-3401): keeps the English catalog i18n/en.json in step with the app's visible Indonesian text.
//   node apps-script/pt-scheduler/tools/i18n-extract.js           add new segments (English ""), keep the rest
//   node apps-script/pt-scheduler/tools/i18n-extract.js --report  only print counts, write nothing
// Segments no longer in the app stay in the file (another build, e.g. the Library, may still use them) and are
// listed by --report as unused. Never edit the order by hand: keys are written sorted.
const fs = require('fs');
const path = require('path');
const STATIC = require('./build-static.js');
const I18N = require('./i18n.js');

const FILE = path.join(__dirname, '..', 'i18n', 'en.json');
const SFILE = path.join(__dirname, '..', 'i18n', 'server-en.json');
const PFILE = path.join(__dirname, '..', 'i18n', 'push-en.json');   // push-only English (src/TeksEn.gs)
const GSDATA = path.join(__dirname, '..', 'src', 'TeksEnData.gs');   // wave 3: server text (tools/i18n-server.js)
const KEEP = path.join(__dirname, '..', 'i18n', 'keep.json');

function load(f, dflt) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return dflt; } }

function segments() {
  const all = new Map();
  for (const site of ['app', 'landing']) {
    for (const [k, n] of I18N.extract(STATIC.build({ site, exec: 'https://example.test/exec' }))) all.set(k, (all.get(k) || 0) + n);
  }
  // The Library build (hub and signed-up coaches) adds its own texts through TEXT_SWAPS; the brand is the coach's own name.
  const BRAND = 'Coach Contoh';
  const T = require(path.join(__dirname, '..', '..', 'xnk-library', 'tools', 'build-tenant.js'));
  for (const [k, n] of I18N.extract(T.build({ exec: 'https://example.supabase.co/functions/v1/xnk-engine/contoh', brand: BRAND }, { engine: true }).files)) {
    if (!k.includes(BRAND)) all.set(k, (all.get(k) || 0) + n);
  }
  return all;
}

function sorted(obj) {
  const out = {};
  for (const k of Object.keys(obj).sort((a, b) => a.localeCompare(b, 'id'))) out[k] = obj[k];
  return out;
}

if (require.main === module) {
  const report = process.argv.includes('--report');
  const cat = load(FILE, {});
  const keep = new Set(load(KEEP, []));
  const segs = segments();
  let added = 0;
  for (const k of segs.keys()) if (!keep.has(k) && !(k in cat)) { cat[k] = ''; added++; }
  const todo = Object.keys(cat).filter(k => segs.has(k) && !cat[k]).length;
  const unused = Object.keys(cat).filter(k => !segs.has(k)).length;
  console.log(`segments in the app: ${segs.size} · new: ${added} · untranslated: ${todo} · in the catalog but unused: ${unused}`);
  if (!report) fs.writeFileSync(FILE, JSON.stringify(sorted(cat), null, 1) + '\n');
  const srv = require('./i18n-server.js').segments();
  const scat = load(SFILE, {});
  let sAdded = 0;
  for (const m of [srv.exact, srv.tpl]) for (const k of m.keys()) if (!keep.has(k) && !(k in scat)) { scat[k] = ''; sAdded++; }
  const sAll = new Set([...srv.exact.keys(), ...srv.tpl.keys()]);
  const sTodo = Object.keys(scat).filter(k => sAll.has(k) && !scat[k]).length;
  console.log(`server text: ${sAll.size} · new: ${sAdded} · untranslated: ${sTodo} · unused: ${Object.keys(scat).filter(k => !sAll.has(k)).length}`);
  if (!report) fs.writeFileSync(SFILE, JSON.stringify(sorted(scat), null, 1) + '\n');
  // Push in English (src/TeksEn.gs): server text + push-only entries.
  if (!report) fs.writeFileSync(GSDATA, require('./i18n-server.js').gsData(scat, load(PFILE, {})));
}

module.exports = { segments, load, FILE, SFILE, PFILE, GSDATA, KEEP };

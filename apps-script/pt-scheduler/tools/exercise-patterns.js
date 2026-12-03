#!/usr/bin/env node
// Fase AI (T-2902): pola gerakan untuk tiap item pustaka → otot utama / pendukung bersumber (docs/gerakan/Otot.md).
// Murni dan deterministik; dipakai test dan nanti build pustaka (T-2913, field `m`).
// Usage: node tools/exercise-patterns.js [exercises.min.json]   → ringkasan per pola + item yang jatuh ke cadangan target.
'use strict';
const fs = require('fs');
const path = require('path');

const TABLE = require('./exercise-patterns.json');
const RULES = TABLE.rules.map(function(r) {
  return { p: r.p, re: r.re ? new RegExp(r.re) : null, not: r.not ? new RegExp(r.not) : null, t: r.t || null };
});

/** Item pustaka {id, n, r, t} → { p: kunci pola, via: 'ganti'|'aturan'|'target'|'kosong' }. */
function patternOf(item) {
  // T-2911: gerakan XNK (id x…) membawa polanya sendiri dari tools/exercise-extra.json.
  if (/^x\d/.test(String(item.id || '')) && item.p && TABLE.patterns[item.p]) return { p: item.p, via: 'xnk' };
  if (TABLE.ganti[item.id]) return { p: TABLE.ganti[item.id], via: 'ganti' };
  const name = (String(item.n || '') + ' | ' + String(item.r || '')).toLowerCase();
  const t = item.t || '';
  for (const r of RULES) {
    if (r.t && r.t.indexOf(t) === -1) continue;
    if (r.re && !r.re.test(name)) continue;
    if (r.not && r.not.test(name)) continue;
    if (!r.re && !r.t) continue;
    return { p: r.p, via: 'aturan' };
  }
  if (TABLE.byTarget[t]) return { p: TABLE.byTarget[t], via: 'target' };
  return { p: TABLE.fallback || '', via: 'kosong' };
}

/** Item → { p, via, main:[...], help:[...], src:[...], basis }. Peregangan memakai target sebagai otot utama. */
function musclesOf(item) {
  const m = patternOf(item);
  const pat = TABLE.patterns[m.p];
  if (!pat) return { p: '', via: m.via, main: item.t ? [item.t] : [], help: [], src: [], basis: 'dataset' };
  // useTarget (skill / power / lain) dan peregangan: otot utama = target dataset.
  const main = pat.main.length ? pat.main.slice() : (item.t && item.t !== 'cardiovascular system' ? [item.t] : []);
  return { p: m.p, via: m.via, main: main, help: pat.help.filter(function(x) { return main.indexOf(x) === -1; }),
    src: pat.src.slice(), basis: pat.basis, noVolume: !!pat.noVolume };
}

module.exports = { TABLE: TABLE, patternOf: patternOf, musclesOf: musclesOf };

if (require.main === module) {
  const file = process.argv.slice(2).find(function(a) { return a.indexOf('--') !== 0; }) || path.join(__dirname, '..', '..', '..', 'exercises', 'exercises.min.json');
  const items = JSON.parse(fs.readFileSync(file, 'utf8')).items;
  const count = {}, byVia = {}, fallback = [];
  items.forEach(function(it) {
    const m = patternOf(it);
    count[m.p] = (count[m.p] || 0) + 1;
    byVia[m.via] = (byVia[m.via] || 0) + 1;
    if (m.via !== 'aturan' && m.via !== 'ganti') fallback.push(it.id + ' ' + it.n + ' [' + it.t + '] → ' + m.p);
  });
  console.log('items', items.length, JSON.stringify(byVia));
  console.log(JSON.stringify(count));
  if (process.argv.indexOf('--list') !== -1) fallback.forEach(function(x) { console.log(x); });
}

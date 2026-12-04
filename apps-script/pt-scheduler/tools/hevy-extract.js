#!/usr/bin/env node
// Fase AI Rilis 2a (T-2905): ambil daftar gerakan dari bundle web publik Hevy (izin pemilik dari Hevy, 2026-12-04).
// Hanya MEMBACA teks bundle sebagai data: mencari objek {"id":"…","title":…} lalu JSON.parse; bundle tidak pernah dijalankan.
// Bundle mentah tidak disimpan di repo; hasilnya (kolom yang kita pakai saja) masuk tools/vendor/hevy/templates.json.
// Usage: node tools/hevy-extract.js <_app-*.js> [out.json]
'use strict';
const fs = require('fs');
const path = require('path');

const MEDIA_RE = /^https:\/\/d2l9nsnmtah87f\.cloudfront\.net\/exercise-assets\/([A-Za-z0-9()_.,'+-]+)\.mp4$/;

/** Ubah escape string JS (\xNN, \' …) jadi JSON sah. */
function jsToJson(txt) {
  return txt.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)/g, function (m, e) {
    if (e[0] === 'x' && e.length === 3) return '\\u00' + e.slice(1);
    if (e.length > 1 || '"\\/bfnrt'.indexOf(e) !== -1) return m;
    return e;
  });
}

/** Cari semua objek template gerakan di teks bundle (murni). */
function scan(s) {
  const out = [];
  let i = 0;
  while ((i = s.indexOf('{"id":"', i)) !== -1) {
    let d = 0, j = i, inStr = false;
    for (; j < s.length; j++) {
      const c = s[j];
      if (inStr) { if (c === '\\') j++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') d++; else if (c === '}') { d--; if (!d) break; }
    }
    try {
      const o = JSON.parse(jsToJson(s.slice(i, j + 1)));
      if (o && typeof o.title === 'string' && o.muscle_group !== undefined && o.equipment_category !== undefined) out.push(o);
    } catch (e) { /* bukan objek data */ }
    i = j + 1;
  }
  return out;
}

/** Sisakan kolom yang kita pakai. Instruksi: bahasa Inggris, langkah tanpa nomor. */
function slim(o) {
  const m = MEDIA_RE.exec(String(o.url || ''));
  const en = String(((o.localised_instructions || {}).en) || '').replace(/\\n/g, '\n');
  const steps = en.split('\n').map(function (l) { return l.replace(/^\s*\d+\s*\\?\.\s*/, '').trim(); }).filter(Boolean).slice(0, 8);
  return {
    id: String(o.id), title: String(o.title).trim(), priority: o.priority || 0,
    muscle: o.muscle_group || '', other: (o.other_muscles || []).slice(), type: o.exercise_type || '',
    equip: o.equipment_category || '', media: m ? m[1] : '', tag: o.manual_tag || '', archived: !!o.is_archived,
    steps: steps,
  };
}

function extract(text) {
  const seen = {};
  return scan(text).filter(function (o) { return !o.is_custom && !seen[o.id] && (seen[o.id] = 1); })
    .map(slim).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
}

if (require.main === module) {
  const src = process.argv[2];
  if (!src) { console.error('Usage: node tools/hevy-extract.js <_app-*.js> [out.json]'); process.exit(1); }
  const out = process.argv[3] || path.join(__dirname, 'vendor', 'hevy', 'templates.json');
  const list = extract(fs.readFileSync(src, 'utf8'));
  fs.writeFileSync(out, JSON.stringify(list, null, 0).replace(/\},\{/g, '},\n{') + '\n');
  console.log(list.length + ' templates → ' + out);
}
module.exports = { extract, scan, slim, jsToJson, MEDIA_RE };

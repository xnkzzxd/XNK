#!/usr/bin/env node
// Fase U (T-1601): nama gerakan ala Hevy, "<Gerakan> (<Alat>)", untuk semua gerakan library.
// Nama mentah dari dataset (huruf kecil, kadang rusak: "sled 45в° leg press") disimpan di field `r` untuk pencarian;
// `n` menjadi nama tampilan. Nama ditulis sendiri mengikuti pola itu, bukan salinan database Hevy.
// Usage: node tools/exercise-names.js [exercises.min.json]   (menulis ulang file itu; idempoten, selalu dari `r`)
'use strict';
const fs = require('fs');
const path = require('path');

const OVERRIDES = require('./exercise-names-override.json');
// T-1635: GIF kedua untuk gerakan yang sama (sudut kamera / model / mesin lain) → id gerakan utamanya. Item itu diberi field `h`,
// memakai nama gerakan utama dan disembunyikan dari pencarian; ID-nya tetap ada supaya program dan riwayat lama tetap tampil.
const DUPES = require('./exercise-dupes.json');
// GIF dataset yang tidak cocok dengan gerakannya: id → id gerakan yang GIF-nya dipakai (mis. Lat Pulldown memakai GIF pulldown duduk).
const MEDIA = require('./exercise-media.json');

// Label alat di akhir nama. Alat tanpa label (berat badan, kardio, dll.) tidak diberi kurung.
const EQUIP_LABEL = {
  'barbell': 'Barbell', 'olympic barbell': 'Barbell', 'ez barbell': 'EZ Bar', 'trap bar': 'Trap Bar',
  'dumbbell': 'Dumbbell', 'cable': 'Cable', 'leverage machine': 'Machine', 'sled machine': 'Machine',
  'smith machine': 'Smith Machine', 'band': 'Band', 'resistance band': 'Band', 'kettlebell': 'Kettlebell',
  'weighted': 'Weighted', 'medicine ball': 'Medicine Ball', 'stability ball': 'Stability Ball', 'bosu ball': 'Bosu Ball',
  'assisted': 'Assisted',
};
// Kata alat di depan nama mentah yang dibuang (labelnya pindah ke kurung). Urut dari yang terpanjang.
const LEAD = ['resistance band', 'olympic barbell', 'ez-barbell', 'ez barbell', 'ez bar', 'medicine ball', 'stability ball', 'bosu ball',
  'smith machine', 'trap bar', 'kettlebell', 'dumbbell', 'barbell', 'weighted', 'assisted', 'cable', 'lever', 'sled', 'smith', 'band'];
const SMALL = { a: 1, an: 1, and: 1, on: 1, of: 1, to: 1, with: 1, the: 1, in: 1, behind: 1, at: 1, or: 1, from: 1, into: 1, for: 1 };
const UPPER = { ez: 'EZ', rdl: 'RDL', jm: 'JM', ii: 'II', pov: 'POV' };
// Ejaan yang dibakukan (sebelum Title Case).
const FIX = [
  [/в°/g, '°'], [/\bv\.\s*(\d)/g, '$1'], [/\bpush-up\b/g, 'push up'], [/\bpush-ups\b/g, 'push ups'], [/\bsit-up\b/g, 'sit up'],
  [/\bsit-ups\b/g, 'sit ups'], [/\bpull-up\b/g, 'pull up'], [/\bchin-up\b/g, 'chin up'], [/\blateral pulldown\b/g, 'lat pulldown'],
  [/\bt bar\b/g, 't-bar'], [/\. /g, ' - '], [/\bexercise ball\b/g, 'stability ball'], [/\bv bar\b/g, 'v-bar'],
  // T-1634: salah ketik dataset dan ejaan yang diseragamkan (Bicep Curl, Triceps, bentuk tunggal).
  [/\brevers\b/g, 'reverse'], [/\bsitted\b/g, 'seated'], [/\bside bent\b/g, 'side bend'], [/\bbiceps curl\b/g, 'bicep curl'], [/\btricep\b/g, 'triceps'],
  [/\bsz-bar\b/g, 'ez bar'], [/\bkickbacks\b/g, 'kickback'], [/\btwists\b/g, 'twist'], [/\bsquats\b/g, 'squat'], [/\bthrusts\b/g, 'thrust'], [/\bfarmers\b/g, "farmer's"],
  [/\bskull crusher\b/g, 'skullcrusher'], [/\brope attachment\b/g, 'rope'], [/\bglute-ham\b/g, 'glute ham'], [/\bstep-up\b/g, 'step up'], [/\s+/g, ' '],
];

function titleWord(w, i) {
  if (!w) return w;
  const low = w.toLowerCase();
  if (UPPER[low]) return UPPER[low];
  if (i > 0 && SMALL[low]) return low;
  return w.split('-').map(function (p) { return UPPER[p] || (p.charAt(0).toUpperCase() + p.slice(1)); }).join('-');
}
function titleCase(s) { return s.split(' ').map(titleWord).join(' '); }

/** Murni: nama tampilan dari satu item library ({r|n, q}). */
function displayName(item) {
  if (OVERRIDES[item.id]) return OVERRIDES[item.id];
  let s = String(item.r || item.n || '').toLowerCase().trim();
  FIX.forEach(function (f) { s = s.replace(f[0], f[1]); });
  // Sudut kamera dan jenis kelamin model GIF bukan bagian nama gerakan.
  s = s.replace(/\s*\((?:back|side|front) pov\)/g, '').replace(/\s*\((?:male|female)\)/g, '').trim();
  for (let i = 0; i < LEAD.length; i++) {
    if (s.indexOf(LEAD[i] + ' ') === 0) { s = s.slice(LEAD[i].length + 1); break; }
  }
  // Isi kurung jadi " - keterangan" (gaya "Lat Pulldown - Close Grip (Cable)").
  const extra = [];
  s = s.replace(/\s*\(([^)]*)\)/g, function (_, x) { if (x.trim()) extra.push(x.trim()); return ''; }).trim();
  // T-1634: keterangan di ekor nama ("… with rope", "… on stability ball") ikut jadi " - keterangan", tanpa kata "with" / "on"
  // (kecuali posisi tubuh: "On Knees", "On Hip", "On Toes").
  if (/(^| )lying on floor /.test(s)) s = 'floor ' + s.replace(' on floor ', ' ');      // "rope lying on floor triceps extension"
  const tail = /^(.+?) (with|on) (.+)$/.exec(s);
  if (tail && !/^(and|to)$/.test(tail[1].split(' ').pop())) { s = tail[1]; extra.unshift((tail[2] === 'on' ? 'on ' : '') + tail[3]); }
  else if (/^.+ floor$/.test(s)) s = 'floor ' + s.replace(/ floor$/, '');       // "crunch floor" → "Floor Crunch"
  for (let i = 0; i < extra.length; i++) {
    extra[i] = extra[i].replace(/^with /, '').replace(/^(?:a|an|the) /, '');
    if (!/^on (knees?|hips?|toes|heels)\b/.test(extra[i])) extra[i] = extra[i].replace(/^on /, '').replace(/^(?:a|an|the) /, '');
  }
  // Sudut di depan pindah ke kurung: "45° leg press" → "Leg Press (45°)".
  const ang = /^(\d+°)\s+(.*)$/.exec(s);
  if (ang) s = ang[2];
  let out = titleCase(s);
  if (ang) out += ' (' + ang[1] + ')';
  if (extra.length) out += ' - ' + extra.map(titleCase).join(', ');
  const lbl = EQUIP_LABEL[item.q];
  // Sled bersudut ("Leg Press (45°)") sudah jelas mesin; label alat tidak ditambah.
  if (lbl && !(ang && item.q === 'sled machine') && out.toLowerCase().indexOf(lbl.toLowerCase()) === -1) out += ' (' + lbl + ')';
  return out.slice(0, 80);
}

// T-1637 (aturan owner: nama polos dulu, rincian belakangan): nama dengan lima kata atau lebih dipendekkan. Kata posisi / sisi /
// pegangan di depan pindah ke belakang sebagai " - rincian", jadi nama dimulai dengan gerakannya:
// "Seated Reverse Grip One Arm Overhead Triceps Extension" → "Overhead Triceps Extension - Seated, Reverse Grip, One Arm".
const MODS = ['side lying', 'reverse grip', 'reverse-grip', 'close grip', 'close-grip', 'wide grip', 'wide-grip', 'hammer grip', 'neutral grip', 'parallel grip',
  'straight back', 'palms down', 'palms up', 'over bench', 'one arm', 'single arm', 'one leg', 'single leg', 'two arm', 'two arms', 'standing', 'seated', 'lying',
  'kneeling', 'prone', 'supine', 'incline', 'decline', 'alternate', 'alternating', 'underhand', 'overhand', 'twisting', 'rope', 'bodyweight', 'floor'];
const LONG_WORDS = 5;
/** Murni: nama panjang → { n, dropStanding } (nama baru, dan versi tanpa "Standing" untuk dicoba bila bebas); null bila tidak berubah. */
function shorten(name) {
  const eq = (/ \([^)]*\)$/.exec(name) || [''])[0], body = name.slice(0, name.length - eq.length), parts = body.split(' - ');
  let words = parts[0].split(' ');
  if (words.length < LONG_WORDS) return null;
  const mods = [];
  for (;;) {
    const low = words.join(' ').toLowerCase();
    const m = MODS.find(function (k) { return low.indexOf(k + ' ') === 0; });
    if (!m || words.length - m.split(' ').length < 2) break;
    const n = m.split(' ').length;
    // "Incline Bench Row" adalah nama gerakannya; hanya "Incline Bench Press" yang boleh jadi "Bench Press - Incline".
    if (/^(incline|decline)$/.test(m) && /^bench$/i.test(words[n] || '') && !/^press$/i.test(words[n + 1] || '')) break;
    mods.push(words.slice(0, n).join(' ')); words = words.slice(n);
  }
  if (!mods.length) return null;
  if (/^to$/i.test(words[0]) && words.length > 2) words = words.slice(1);
  const head = words.join(' ').replace(/^./, function (ch) { return ch.toUpperCase(); });
  const make = function (list) { const tail = list.concat(parts.slice(1)); return head + (tail.length ? ' - ' + tail.join(', ') : '') + eq; };
  // "Standing" dan "Bodyweight" tidak menambah arti bila namanya tetap unik tanpa keduanya.
  const rest = mods.filter(function (x) { return !/^(standing|bodyweight)$/i.test(x); });
  return { n: make(mods), short: rest.length < mods.length ? make(rest) : '' };
}

/** Murni: beri nama semua item. Duplikat (DUPES) memakai nama gerakan utama + field `h`; "… 2" tanpa versi pertama kehilangan
 *  angkanya; nama kembar yang tersisa dibedakan dengan angka (2, 3, …) sesuai urutan id. */
function applyNames(items) {
  const NUM = / (\d+)(?=( \(| - |$))/;
  const out = items.map(function (x) {
    const r = x.r || x.n, y = Object.assign({}, x, { r: r, n: displayName(Object.assign({}, x, { r: r })) });
    delete y.h;
    return y;
  });
  const byId = {}; out.forEach(function (x) { byId[x.id] = x; });
  const hidden = {}; Object.keys(DUPES).forEach(function (id) { if (byId[id] && byId[DUPES[id]] && !DUPES[DUPES[id]]) hidden[id] = DUPES[id]; });
  const shown = out.filter(function (x) { return !hidden[x.id]; });
  const count = function () { const c = {}; shown.forEach(function (x) { const k = x.n.toLowerCase(); c[k] = (c[k] || 0) + 1; }); return c; };
  // "v. 2" di dataset tanpa versi pertama (atau versi pertamanya duplikat tersembunyi): angka dibuang bila namanya bebas.
  let c = count();
  shown.forEach(function (x) {
    if (OVERRIDES[x.id] || !/\bv\. ?\d/.test(x.r) || !NUM.test(x.n)) return;
    const base = x.n.replace(NUM, '');
    if (!c[base.toLowerCase()]) { c[x.n.toLowerCase()]--; x.n = base; c[base.toLowerCase()] = 1; }
  });
  // Nama panjang (T-1637): pakai bentuk pendek bila namanya bebas; "Standing" dibuang bila itu pun bebas.
  shown.forEach(function (x) {
    if (OVERRIDES[x.id]) return;
    const sh = shorten(x.n);
    if (!sh) return;
    const pick = sh.short && !c[sh.short.toLowerCase()] ? sh.short : (!c[sh.n.toLowerCase()] ? sh.n : '');
    if (pick) { c[x.n.toLowerCase()]--; x.n = pick.slice(0, 80); c[x.n.toLowerCase()] = 1; }
  });
  // "Bodyweight …" di depan nama dibuang bila nama pendeknya bebas (alat berat badan memang tanpa kurung).
  shown.forEach(function (x) {
    if (OVERRIDES[x.id] || !/^Bodyweight /.test(x.n)) return;
    const base = x.n.replace(/^Bodyweight /, '');
    if (!c[base.toLowerCase()]) { c[x.n.toLowerCase()]--; x.n = base; c[base.toLowerCase()] = 1; }
  });
  const srcG = {}; items.forEach(function (x) { srcG[x.id] = x.g; });
  Object.keys(MEDIA).forEach(function (id) { if (byId[id] && srcG[MEDIA[id]]) byId[id].g = srcG[MEDIA[id]]; });
  const seen = {};
  shown.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }).forEach(function (x) {
    const k = x.n.toLowerCase();
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] > 1) x.n = (x.n.replace(/ \(([^)]*)\)$/, '') + ' ' + seen[k] + (/ \(([^)]*)\)$/.test(x.n) ? x.n.match(/ \([^)]*\)$/)[0] : '')).slice(0, 80);
  });
  Object.keys(hidden).forEach(function (id) { byId[id].h = hidden[id]; byId[id].n = byId[hidden[id]].n; });
  return out;
}

/**
 * Fase AI (T-2911…T-2913): gerakan XNK (tools/exercise-extra.json) ditambahkan di akhir, lalu tiap item mendapat
 * `p` (pola, tools/exercise-patterns.json), `m` = [otot utama[], otot pendukung[]] dan `a` (kata cari Indonesia).
 * Duplikat tersembunyi (`h`) memakai otot gerakan utamanya. Item XNK membawa `c` (3 cue gerakan) dan tidak punya `g` (GIF).
 */
function enrich(items) {
  const PAT = require('./exercise-patterns');
  const EXTRA = require('./exercise-extra.json').items;
  const ALIAS = require('./exercise-alias-id.json').byPattern;
  const out = items.filter(function (x) { return !/^x\d/.test(String(x.id)); });
  EXTRA.forEach(function (e) {
    out.push({ id: e.id, n: e.n, r: e.n.toLowerCase(), b: e.b, q: e.q, t: e.t, p: e.p, a: e.a, c: e.c.slice(0, 3) });
  });
  const byId = {};
  out.forEach(function (x) { byId[x.id] = x; });
  out.forEach(function (x) {
    const src = x.h && byId[x.h] ? byId[x.h] : x;
    const mm = PAT.musclesOf(src);
    x.p = mm.p;
    x.m = [mm.main, mm.help];
    const own = (EXTRA.find(function (e) { return e.id === x.id; }) || {}).a || '';
    const words = [own, ALIAS[mm.p] || ''].join(', ').split(',').map(function (w) { return w.trim(); }).filter(Boolean);
    const uniq = words.filter(function (w, i) { return words.indexOf(w) === i; });
    if (uniq.length) x.a = uniq.join(', '); else delete x.a;
  });
  return out;
}

/** Kecilkan JSON perangkat: otot `pm` dan kata cari `pa` per pola sekali di atas; item hanya menyimpan `m` bila berbeda
 *  dari polanya dan `a` hanya kata miliknya sendiri. Aplikasi membuka lagi lewat exUnpack (parts/app/07). */
function pack(d) {
  const PAT = require('./exercise-patterns');
  const ALIAS = require('./exercise-alias-id.json').byPattern;
  const EXTRA = require('./exercise-extra.json').items;
  const own = {}; EXTRA.forEach(function (e) { if (e.a) own[e.id] = e.a; });
  const pm = {}, pa = {};
  Object.keys(PAT.TABLE.patterns).forEach(function (k) { const p = PAT.TABLE.patterns[k]; pm[k] = [p.main, p.help]; if (ALIAS[k]) pa[k] = ALIAS[k]; });
  const items = d.items.map(function (x) {
    const y = Object.assign({}, x);
    if (y.m && pm[y.p] && JSON.stringify(y.m) === JSON.stringify(pm[y.p])) delete y.m;
    if (own[y.id]) y.a = own[y.id]; else delete y.a;
    return y;
  });
  return Object.assign({}, d, { pm: pm, pa: pa, items: items });
}

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, '..', '..', '..', 'exercises', 'exercises.min.json');
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  build(d);
  fs.writeFileSync(file, JSON.stringify(pack(d)));
  const how = path.join(path.dirname(file), 'howto.min.json');
  fs.writeFileSync(how, JSON.stringify(require('./exercise-hevy').howto(d.items)));
  console.log('steps → ' + how + ' (' + fs.statSync(how).size + ' bytes)');
  console.log(d.items.length + ' names → ' + file + ' (' + fs.statSync(file).size + ' bytes)');
  const gs = path.join(__dirname, '..', 'src', 'LatihanData.gs');
  fs.writeFileSync(gs, serverData(d.items));
  console.log('server index → ' + gs + ' (' + fs.statSync(gs).size + ' bytes)');
}
/** Fase AI Rilis 2a: dari pustaka (baru dibaca atau dataset) ke v5. Hanya item dataset (punya GIF `g`) yang dibawa;
 *  gerakan XNK dan item Hevy dibuat ulang tiap kali, jadi perintah ini bisa diulang. */
function build(d) {
  const HEVY = require('./exercise-hevy');
  const base = d.items.filter(function (x) { return x.g; }).map(function (x) {
    const y = Object.assign({}, x); delete y.o; delete y.v; delete y.k; delete y.m; delete y.a; delete y.p; return y;
  });
  const res = HEVY.merge(enrich(applyNames(base)));
  d.v = 5;
  delete d.vbase; // aplikasi menghitung alamat media dari alamat pustaka (hub: /_lib/exercises/media/)
  d.credit = 'Exercises Dataset (MIT) · media © Gym visual';
  d.items = res.items;
  if (require.main === module) {
    fs.writeFileSync(path.join(__dirname, 'vendor', 'hevy', 'muscle-diff.txt'), res.report.diff.join('\n') + '\n');
    console.log('Hevy: ' + res.report.matched + ' cocok, ' + res.report.added + ' baru, ' + res.report.superseded.length + ' item lama jadi duplikat');
  }
  return d;
}

/** Isi src/LatihanData.gs: daftar ringkas pustaka untuk server (cocokkan nama gerakan manual, otot). */
function serverData(items) {
  const rows = items.map(function (x) { const m = x.m || [[], []]; return [x.id, x.n, x.r, x.b, x.t, x.h || '', x.p || '', m[0].join(','), m[1].join(','), x.a || '', x.q || '']; });
  return '// GENERATED by tools/exercise-names.js from exercises/exercises.min.json. Do not edit by hand.\n' +
    '// [id, nama tampilan, nama mentah, bagian tubuh, otot target, id gerakan utama bila duplikat, pola, otot utama, otot pendukung, kata cari, alat]\n' +
    '// per gerakan pustaka (Fase U T-1603; Fase AI T-2913: pola dan otot dari tools/exercise-patterns.json).\n' +
    'const EX_LIB_ = ' + JSON.stringify(rows) + ';\n';
}

module.exports = { displayName, applyNames, enrich, pack, build, shorten, serverData, EQUIP_LABEL, DUPES, MEDIA };

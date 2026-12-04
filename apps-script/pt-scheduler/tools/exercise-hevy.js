#!/usr/bin/env node
// Fase AI Rilis 2a (T-2907): gabungkan daftar gerakan Hevy (tools/vendor/hevy/templates.json, T-2905) ke pustaka.
// Murni: dipanggil oleh tools/exercise-names.js setelah enrich. Aturan (docs/gerakan/Design.md §Rilis 2a):
//  - media Hevy "<gid>1201-…" → kunci media `gid` (4 angka = ID Gym visual = ID pustaka kita; 5 angka = media milik Hevy).
//  - gid sudah ada di pustaka → item itu: nama tampilan = judul Hevy, nama lama tetap dicari lewat `r` / `o`, `v` = gid.
//  - gid 4 angka belum ada → item baru dengan ID itu; gid 5 angka → ID `hv<gid>`.
//  - dua judul Hevy dengan media yang sama → prioritas Hevy tertinggi memegang ID, sisanya `hv<id Hevy kecil>`.
//  - item lama lain (termasuk gerakan XNK x0xx) yang namanya sama dengan judul Hevy → `h` ke item Hevy (riwayat menyatu).
// Otot tetap dari tabel pola kita (exercise-patterns.json); judul baru tidak mengubah pola item yang sudah ada.
'use strict';
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'vendor', 'hevy', 'templates.json');
const SKIP = require('./exercise-hevy-skip.json');
const SAME = require('./exercise-hevy-same.json');

// Kelompok otot Hevy → bagian tubuh + otot target gaya dataset (untuk item baru saja).
const MUSCLE = {
  chest: ['chest', 'pectorals'], upper_back: ['back', 'upper back'], lats: ['back', 'lats'], lower_back: ['back', 'spine'],
  traps: ['back', 'traps'], biceps: ['upper arms', 'biceps'], triceps: ['upper arms', 'triceps'], shoulders: ['shoulders', 'delts'],
  forearms: ['lower arms', 'forearms'], abdominals: ['waist', 'abs'], glutes: ['upper legs', 'glutes'],
  quadriceps: ['upper legs', 'quads'], hamstrings: ['upper legs', 'hamstrings'], calves: ['lower legs', 'calves'],
  abductors: ['upper legs', 'abductors'], adductors: ['upper legs', 'adductors'], neck: ['neck', 'levator scapulae'],
  cardio: ['cardio', 'cardiovascular system'], full_body: ['cardio', 'cardiovascular system'], other: ['waist', 'abs'],
};
// Otot Hevy → otot target kita (laporan beda otot).
const MUSCLE_T = { chest: 'pectorals', upper_back: 'upper back', lats: 'lats', lower_back: 'spine', traps: 'traps', biceps: 'biceps',
  triceps: 'triceps', shoulders: 'delts', forearms: 'forearms', abdominals: 'abs', glutes: 'glutes', quadriceps: 'quads',
  hamstrings: 'hamstrings', calves: 'calves', abductors: 'abductors', adductors: 'adductors', neck: 'levator scapulae', cardio: 'cardiovascular system' };

// Kata pertama nama file media (gaya Gym visual) → alat; lebih tepat dari "machine" Hevy (kabel, Smith, tuas).
const STEM_EQUIP = { Cable: 'cable', Smith: 'smith machine', Lever: 'leverage machine', Sled: 'sled machine', Assisted: 'assisted',
  EZ: 'ez barbell', Trap: 'trap bar', Band: 'band', Resistance: 'band', Weighted: 'weighted', Suspender: 'suspension',
  Suspension: 'suspension', Medicine: 'medicine ball', Kettlebell: 'kettlebell', Dumbbell: 'dumbbell', Barbell: 'barbell' };

/** Alat Hevy (+ judul, + nama file media) → nilai `q` dataset. */
function equipOf(h) {
  const t = h.title.toLowerCase();
  const w = String(h.media || '').split('-')[1] || '';
  if (/\(smith machine\)/.test(t)) return 'smith machine';
  if (/\(cable\)|cable/.test(t)) return 'cable';
  if (/\(ez bar\)|ez bar/.test(t)) return 'ez barbell';
  if (/trap bar/.test(t)) return 'trap bar';
  if (/\(assisted\)|assisted/.test(t)) return 'assisted';
  if (/^sled /.test(t)) return 'sled machine';
  if (STEM_EQUIP[w] && !(h.equip === 'none' && /^(Weighted)$/.test(w))) return STEM_EQUIP[w];
  return ({ machine: 'leverage machine', none: 'body weight', barbell: 'barbell', dumbbell: 'dumbbell', kettlebell: 'kettlebell',
    plate: 'weighted', resistance_band: 'band', suspension: 'suspension', other: 'body weight' })[h.equip] || 'body weight';
}

/** Nama → kunci banding (huruf kecil, tanpa tanda baca, "dumbbells" = "dumbbell"). */
function norm(s) {
  return String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(\w+?)s\b/g, '$1').trim();
}

/** Media "07441201-Cable-…" → "0744"; "108271201-…" → "10827"; selain itu ''. */
function gidOf(media) {
  const m = /^(\d{8,9})-/.exec(String(media || ''));
  return m && /1201$/.test(m[1]) ? m[1].slice(0, -4) : '';
}

/** Daftar Hevy aktif → [{h, gid, id}] dengan ID pustaka yang dipakai. */
function plan(list) {
  const act = list.filter(function (h) { return !h.archived && gidOf(h.media) && !SKIP[h.id]; });
  const byGid = {};
  act.forEach(function (h) { (byGid[gidOf(h.media)] = byGid[gidOf(h.media)] || []).push(h); });
  const out = [];
  Object.keys(byGid).sort().forEach(function (gid) {
    const hs = byGid[gid].slice().sort(function (a, b) {
      return (b.priority - a.priority) || (a.title.length - b.title.length) || (a.id < b.id ? -1 : 1);
    });
    hs.forEach(function (h, i) {
      const id = i ? 'hv' + h.id.toLowerCase() : (gid.length === 4 ? gid : 'hv' + gid);
      out.push({ h: h, gid: gid, id: id });
    });
  });
  return out;
}

/** Gabungkan ke item pustaka (sudah enrich). Mengembalikan { items, report }. */
function merge(items, list) {
  const PAT = require('./exercise-patterns');
  const ALIAS = require('./exercise-alias-id.json').byPattern;
  const rows = plan(list || JSON.parse(fs.readFileSync(FILE, 'utf8')));
  const out = items.map(function (x) { return Object.assign({}, x); });
  const byId = {};
  out.forEach(function (x) { byId[x.id] = x; });
  const report = { matched: 0, added: 0, superseded: [], diff: [] };
  const hevyIds = {}, swapMain = {};
  rows.forEach(function (r) {
    const h = r.h;
    let x = byId[r.id];
    if (x) {
      report.matched++;
      if (x.n !== h.title) x.o = x.n; // nama tampilan lama: tetap dicari
      x.n = h.title;
      if (x.h) swapMain[x.id] = x.h; // duplikat dataset yang dipakai Hevy: gerakan utamanya jadi duplikat
      delete x.h;
    } else {
      // Seluruh badan dengan beban (angkatan olimpiade, sled): paha, bukan kardio.
      const mt = h.muscle === 'full_body' && /weight/.test(h.type) ? ['upper legs', 'quads'] : (MUSCLE[h.muscle] || ['waist', 'abs']);
      x = { id: r.id, n: h.title, r: h.title.toLowerCase(), b: mt[0], q: equipOf(h), t: mt[1] };
      const mm = PAT.musclesOf(x);
      x.p = mm.p;
      x.m = [mm.main, mm.help];
      const al = ALIAS[mm.p];
      if (al) x.a = al;
      out.push(x);
      byId[x.id] = x;
      report.added++;
    }
    x.v = r.gid;
    if (h.tag) x.k = h.tag.slice(0, 80);
    hevyIds[x.id] = h;
    const mt = MUSCLE_T[h.muscle];
    const mm = x.m || [[], []];
    if (mt && mm[0].indexOf(mt) === -1 && mm[1].indexOf(mt) === -1) report.diff.push(x.id + '\t' + x.n + '\tHevy: ' + h.muscle + '\tkita: ' + (x.p || '-') + ' [' + mm[0].join(',') + ' | ' + mm[1].join(',') + ']');
  });
  Object.keys(swapMain).forEach(function (id) {
    const old = byId[swapMain[id]];
    if (!old || hevyIds[old.id]) return;
    if (old.n !== byId[id].n) old.o = old.o || old.n;
    old.h = id;
    report.superseded.push(old.id + ' → ' + id + ' ' + byId[id].n);
  });
  // Item lama dengan nama sama dengan judul Hevy → duplikat tersembunyi dari item Hevy.
  const titleTo = {};
  Object.keys(hevyIds).forEach(function (id) { titleTo[norm(byId[id].n)] = id; });
  out.forEach(function (x) {
    if (hevyIds[x.id] || x.h) return;
    const to = (SAME[x.id] && hevyIds[SAME[x.id]]) ? SAME[x.id] : titleTo[norm(x.n)];
    if (!to) return;
    const main = byId[to];
    x.h = to;
    if (x.n !== main.n) x.o = x.o || x.n;
    x.n = main.n;
    x.p = main.p; x.m = main.m;
    report.superseded.push(x.id + ' → ' + to + ' ' + main.n);
  });
  // Duplikat yang menunjuk ke item yang kini tersembunyi: ikut ke item utamanya.
  out.forEach(function (x) { if (x.h && byId[x.h] && byId[x.h].h) x.h = byId[x.h].h; });
  // Duplikat tersembunyi memakai nama tampilan item utamanya (yang mungkin baru saja berganti ke judul Hevy).
  out.forEach(function (x) { if (x.h && byId[x.h]) { x.n = byId[x.h].n; x.p = byId[x.h].p; x.m = byId[x.h].m; } });
  return { items: out, report: report };
}

/** Langkah cara gerak (bahasa Inggris) per ID → exercises/howto.min.json. */
function howto(items, list) {
  const rows = plan(list || JSON.parse(fs.readFileSync(FILE, 'utf8')));
  const ids = {};
  items.forEach(function (x) { ids[x.id] = 1; });
  const o = {};
  rows.forEach(function (r) { if (ids[r.id] && r.h.steps.length) o[r.id] = r.h.steps; });
  return o;
}

module.exports = { merge, plan, howto, gidOf, equipOf, norm, MUSCLE, FILE };

#!/usr/bin/env node
// Fase AI Rilis 2a (T-2906): video gerakan milik kita dari media publik Hevy (izin pemilik dari Hevy, 2026-12-04).
// Per kunci media (`v` di pustaka): unduh mp4 + thumbnail sekali, lalu simpan versi kita sendiri:
//   exercises/media/<v>.mp4 = 480 px, h264 crf 28, 24 fps, tanpa suara, faststart (±40 KB)
//   exercises/media/<v>.jpg = poster persegi 320 px (±12 KB)
// Butuh ffmpeg + jaringan; dijalankan dengan tangan, hasilnya di-commit. CI hanya memeriksa (--check).
// Usage: node tools/hevy-media.js [--check] [--cache <dir>] [--only <v,v>]
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const { plan } = require('./exercise-hevy');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = path.join(ROOT, 'exercises', 'media');
const CDN = 'https://d2l9nsnmtah87f.cloudfront.net/';

/** Kunci media → stem file Hevy (prioritas tertinggi dulu, sama dengan plan). */
function stems() {
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'vendor', 'hevy', 'templates.json'), 'utf8'));
  const o = {};
  plan(list).forEach(function (r) { if (!o[r.gid]) o[r.gid] = r.h.media; });
  return o;
}

/** Kunci media yang dipakai pustaka (field v). */
function usedKeys() {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'exercises', 'exercises.min.json'), 'utf8'));
  const k = {};
  d.items.forEach(function (x) { if (x.v) k[x.v] = 1; });
  return Object.keys(k).sort();
}

function get(url, file) {
  return new Promise(function (ok, bad) {
    https.get(url, function (res) {
      if (res.statusCode !== 200) { res.resume(); return bad(new Error(res.statusCode + ' ' + url)); }
      const w = fs.createWriteStream(file + '.part');
      res.pipe(w);
      w.on('finish', function () { fs.renameSync(file + '.part', file); ok(file); });
      w.on('error', bad);
    }).on('error', bad);
  });
}

function ff(args) { execFileSync('ffmpeg', ['-v', 'error', '-y'].concat(args), { stdio: 'inherit' }); }

async function one(key, stem, cache) {
  const mp4 = path.join(OUT, key + '.mp4'), jpg = path.join(OUT, key + '.jpg');
  if (fs.existsSync(mp4) && fs.existsSync(jpg)) return 'ada';
  const srcV = path.join(cache, key + '.src.mp4'), srcT = path.join(cache, key + '.src.jpg');
  if (!fs.existsSync(srcV)) await get(CDN + 'exercise-assets/' + encodeURI(stem) + '.mp4', srcV);
  if (!fs.existsSync(srcT)) await get(CDN + 'exercise-thumbnails/' + encodeURI(stem) + '_thumbnail@3x.jpg', srcT).catch(function () {});
  if (!fs.existsSync(mp4)) ff(['-i', srcV, '-an', '-vf', 'scale=480:-2:flags=lanczos,fps=24', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '28',
    '-pix_fmt', 'yuv420p', '-profile:v', 'main', '-movflags', '+faststart', '-map_metadata', '-1', mp4]);
  // Poster selalu persegi 320 px (latar putih), supaya gambar kecil bulat di daftar tidak memotong figurnya.
  const sq = 'scale=320:320:force_original_aspect_ratio=decrease:flags=lanczos,pad=320:320:(ow-iw)/2:(oh-ih)/2:white';
  if (fs.existsSync(srcT)) ff(['-i', srcT, '-vf', sq, '-q:v', '5', '-map_metadata', '-1', jpg]);
  else ff(['-ss', '0.5', '-i', srcV, '-frames:v', '1', '-vf', sq, '-q:v', '5', '-map_metadata', '-1', jpg]);
  return 'baru';
}

/** Periksa: tiap kunci v punya mp4 + jpg, dan tidak ada berkas yatim. Mengembalikan daftar masalah. */
function check() {
  const keys = usedKeys(), want = {};
  const bad = [];
  keys.forEach(function (k) {
    want[k + '.mp4'] = want[k + '.jpg'] = 1;
    ['.mp4', '.jpg'].forEach(function (e) { if (!fs.existsSync(path.join(OUT, k + e))) bad.push('kurang ' + k + e); });
  });
  if (fs.existsSync(OUT)) fs.readdirSync(OUT).forEach(function (f) { if (!want[f]) bad.push('yatim ' + f); });
  return bad;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.indexOf('--check') !== -1) {
    const bad = check();
    bad.forEach(function (b) { console.error(b); });
    console.log(bad.length ? bad.length + ' masalah' : 'media lengkap');
    process.exit(bad.length ? 1 : 0);
  }
  const ci = argv.indexOf('--cache');
  const cache = ci !== -1 ? argv[ci + 1] : path.join(require('os').tmpdir(), 'hevy-media');
  const oi = argv.indexOf('--only');
  const only = oi !== -1 ? argv[oi + 1].split(',') : null;
  fs.mkdirSync(cache, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const st = stems();
  const keys = usedKeys().filter(function (k) { return !only || only.indexOf(k) !== -1; });
  let i = 0, n = 0;
  const fail = [];
  async function worker() {
    while (i < keys.length) {
      const k = keys[i++];
      try { if (await one(k, st[k], cache) === 'baru') n++; } catch (e) { fail.push(k + ': ' + e.message); }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  fail.forEach(function (f) { console.error(f); });
  console.log(n + ' baru, ' + fail.length + ' gagal, ' + keys.length + ' kunci → ' + OUT);
  process.exit(fail.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { check, usedKeys, stems };

// ── Impor latihan dari Hevy (2026-12-15, permintaan pemilik) ────────────────────────────────────────────────────────
// Coach memilih file workouts.csv dari Hevy (Profile → Settings → Export & Import Data → Export Workouts) untuk satu klien.
// Server membaca CSV, mengelompokkan per hari, mencocokkan nama gerakan ke pustaka (nama Hevy = nama pustaka v5), lalu
// menulis WorkoutLog + WorkoutSessions sekaligus di bawah satu lock. Hari yang sudah punya catatan latihan dilewati
// (tidak pernah ditimpa), jadi impor ulang file yang sama tidak menggandakan apa pun.
// Langkah 1 { dry:true } hanya menghitung; langkah 2 menulis.

const HEVY = { maxChars: 4000000, maxDays: 2000 };
const HEVY_SET_KIND = { normal: '', warmup: 'w', dropset: 'drop', failure: 'gagal' };
const HEVY_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };

/** Murni: teks CSV (RFC 4180: kutip ganda, koma, baris baru di dalam kutip) → array baris. */
function _csvRows_(text) {
  const s = String(text == null ? '' : text).replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

/**
 * Murni: waktu Hevy → { tanggal: 'yyyy-MM-dd', jam: 'HH:mm' } atau null. Jam dinding apa adanya (zona HP klien).
 * Bentuk: "Dec 15, 2026, 7:10 AM", "15 Dec 2026, 07:10", "2026-12-15 07:10:00".
 */
function _hevyTime_(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  let y, mo, d;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
  else {
    const name = s.match(/([A-Za-z]{3})[a-z]*\.?/);
    const yr = s.match(/\b(\d{4})\b/);
    mo = name ? HEVY_MON[name[1].toLowerCase()] : 0;
    if (!mo || !yr) return null;
    y = +yr[1];
    const day = s.replace(yr[0], ' ').replace(/\d{1,2}:\d{2}(:\d{2})?/, ' ').match(/\b(\d{1,2})\b/);
    d = day ? +day[1] : 0;
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  let jam = '';
  const t = s.replace(/^\d{4}-\d{1,2}-\d{1,2}/, '').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if (t) {
    let hh = +t[1];
    const ap = (t[3] || '').toLowerCase();
    if (ap === 'pm' && hh < 12) hh += 12;
    if (ap === 'am' && hh === 12) hh = 0;
    if (hh <= 23) jam = (hh < 10 ? '0' : '') + hh + ':' + t[2];
  }
  const p = function(n) { return (n < 10 ? '0' : '') + n; };
  return { tanggal: y + '-' + p(mo) + '-' + p(d), jam: jam };
}

function _hevyNum_(v) {
  const s = String(v == null ? '' : v).trim().replace(',', '.');
  if (!s) return '';
  const n = Number(s);
  return isFinite(n) ? n : '';
}

/**
 * Murni: CSV Hevy → { days:[{ tanggal, judul, mulai, selesai, cid, entries:[{ gerakan, catatan, sets }] }] lama → baru, rows }.
 * Dua latihan di hari yang sama digabung; gerakan yang muncul dua kali di satu hari digabung setnya.
 * Lempar error Indonesia bila bukan file Hevy.
 */
function _hevyParse_(text) {
  if (String(text == null ? '' : text).length > HEVY.maxChars) throw new Error('File terlalu besar (maks 4 MB).');
  const rows = _csvRows_(text);
  if (rows.length < 2) throw new Error('File kosong.');
  const head = rows[0].map(function(x) { return String(x).trim().toLowerCase(); });
  const col = function(n) { return head.indexOf(n); };
  const C = { title: col('title'), start: col('start_time'), end: col('end_time'), ex: col('exercise_title'), note: col('exercise_notes'), idx: col('set_index'), type: col('set_type'),
    kg: col('weight_kg'), lbs: col('weight_lbs'), reps: col('reps'), km: col('distance_km'), mi: col('distance_miles'), sec: col('duration_seconds'), rpe: col('rpe') };
  if (C.start < 0 || C.ex < 0 || C.reps < 0) throw new Error('Ini bukan file workouts.csv dari Hevy.');
  const byDay = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], at = function(k) { return C[k] >= 0 ? r[C[k]] : ''; };
    const st = _hevyTime_(at('start'));
    const name = String(at('ex') || '').trim();
    if (!st || !name) continue;
    const en = _hevyTime_(at('end'));
    const d = byDay[st.tanggal] || (byDay[st.tanggal] = { tanggal: st.tanggal, judul: [], starts: {}, mulai: '', selesai: '', ex: {}, order: [] });
    const title = String(at('title') || '').trim();
    if (!d.starts[at('start')]) {
      d.starts[at('start')] = true;
      if (title && d.judul.indexOf(title) === -1) d.judul.push(title);
      if (st.jam && (!d.mulai || st.jam < d.mulai)) d.mulai = st.jam;
      if (en && en.tanggal === st.tanggal && en.jam && en.jam > d.selesai) d.selesai = en.jam;
    }
    const k = name.toLowerCase();
    const e = d.ex[k] || (d.ex[k] = { gerakan: name, catatan: '', sets: [] });
    if (!d.order.length || d.order.indexOf(k) === -1) d.order.push(k);
    const note = String(at('note') || '').trim();
    if (note && e.catatan.indexOf(note) === -1) e.catatan = (e.catatan ? e.catatan + ' · ' : '') + note;
    let kg = _hevyNum_(at('kg'));
    if (kg === '' && C.lbs >= 0) { const lb = _hevyNum_(at('lbs')); if (lb !== '') kg = lb * 0.45359237; }
    let km = _hevyNum_(at('km'));
    if (km === '' && C.mi >= 0) { const mi = _hevyNum_(at('mi')); if (mi !== '') km = mi * 1.609344; }
    const rep = _hevyNum_(at('reps')), sec = _hevyNum_(at('sec')), rpe = _hevyNum_(at('rpe'));
    const set = {
      berat: kg === '' || kg <= 0 ? '' : Math.round(kg * 2) / 2,
      rep: rep === '' ? '' : Math.round(rep),
      durasi: sec === '' || sec <= 0 ? '' : Math.round(sec),
      jarak: km === '' || km <= 0 ? '' : Math.round(km * 1000),
      rpe: rpe === '' || rpe < 1 ? '' : Math.min(10, Math.round(rpe)),
      jenis: HEVY_SET_KIND[String(at('type') || '').trim().toLowerCase()] || ''
    };
    if (set.berat === '' && set.rep === '' && set.durasi === '' && set.jarak === '') continue;   // set kosong di Hevy
    e.sets.push({ i: Number(at('idx')) || e.sets.length, s: set });
  }
  const days = Object.keys(byDay).sort().map(function(t) {
    const d = byDay[t];
    const toIso = function(jam) { return jam ? t + 'T' + jam + ':00+07:00' : ''; };
    return {
      tanggal: t, judul: d.judul.join(' + ').slice(0, WORKOUT_LIMITS.hari), mulai: toIso(d.mulai), selesai: toIso(d.selesai), cid: 'hevy-' + t.replace(/-/g, ''),
      entries: d.order.map(function(k) { return d.ex[k]; }).filter(function(e) { return e.sets.length; })
        .map(function(e) { return { gerakan: e.gerakan, catatan: e.catatan, sets: e.sets.map(function(x) { return x.s; }) }; })
    };
  }).filter(function(d) { return d.entries.length; });
  if (days.length > HEVY.maxDays) throw new Error('Maksimal ' + HEVY.maxDays + ' hari latihan sekali impor.');
  return { days: days, rows: rows.length - 1 };
}

/**
 * Murni-ish: satu hari Hevy → entri bersih (_parseWorkoutEntries_) dengan Exercise ID dari pustaka bila namanya cocok.
 * Gerakan yang jatuh ke ID yang sama digabung; lebih dari batas gerakan / set dipotong (cut = true).
 */
function _hevyEntries_(day, unknown) {
  const by = {}, order = [];
  let cut = false;
  day.entries.forEach(function(e) {
    const res = _exResolve_('', e.gerakan, '', '');
    const sure = res.exId && (res.src === 'pustaka' || res.src === 'cocok' || res.src === 'alias');
    if (!sure) unknown[e.gerakan] = true;
    const exId = sure ? res.exId : '';
    const key = _workoutKey_(exId, e.gerakan);
    const cur = by[key];
    if (cur) { cur.sets = cur.sets.concat(e.sets); if (e.catatan) cur.catatan = (cur.catatan ? cur.catatan + ' · ' : '') + e.catatan; return; }
    by[key] = { exId: exId, gerakan: String(e.gerakan).slice(0, WORKOUT_LIMITS.name), bodyPart: res.bodyPart, target: String(res.target || '').slice(0, WORKOUT_LIMITS.target), catatan: e.catatan, sets: e.sets.slice() };
    order.push(key);
  });
  if (order.length > WORKOUT_LIMITS.exercises) { cut = true; order.length = WORKOUT_LIMITS.exercises; }
  const list = order.map(function(k, n) {
    const e = by[k];
    if (e.sets.length > WORKOUT_LIMITS.sets) { cut = true; e.sets = e.sets.slice(0, WORKOUT_LIMITS.sets); }
    e.catatan = String(e.catatan || '').slice(0, WORKOUT_LIMITS.note);
    e.sets.forEach(function(s) {
      if (s.berat !== '' && s.berat > WORKOUT_LIMITS.berat) s.berat = WORKOUT_LIMITS.berat;
      if (s.rep !== '' && s.rep > WORKOUT_LIMITS.rep) s.rep = WORKOUT_LIMITS.rep;
      if (s.durasi !== '' && s.durasi > WORKOUT_LIMITS.durasi) s.durasi = WORKOUT_LIMITS.durasi;
      if (s.jarak !== '' && s.jarak > WORKOUT_LIMITS.jarak) s.jarak = WORKOUT_LIMITS.jarak;
    });
    e.n = n + 1;
    return e;
  });
  return { entries: _parseWorkoutEntries_(list), cut: cut };
}

/**
 * Admin: impor workouts.csv dari Hevy untuk satu klien.
 * opts.dry = true → hanya hitung. Jawaban: { status, dry, total, baru, ada, masaDepan, sets, dari, sampai, gerakan, tidakDikenal:[nama], dipotong,
 * days:[{ tanggal, judul, gerakan, set, ada }] (terbaru dulu, maks 60) } + workout (setelah tulis).
 */
function importHevyWorkouts(token, memberId, csv, opts) {
  requireAdmin_(token);
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const dry = !!(opts && opts.dry);
  const parsed = _hevyParse_(csv);
  if (!parsed.days.length) throw new Error('Tidak ada latihan di file ini.');
  const today = _todayWib_(), unknown = {}, names = {};
  const plan = parsed.days.map(function(d) {
    d.entries.forEach(function(e) { names[e.gerakan.toLowerCase()] = true; });
    const r = _hevyEntries_(d, unknown);
    return { day: d, entries: r.entries, cut: r.cut, future: d.tanggal > today };
  });
  const existing = function() {
    const has = {};
    _sheetRowsMemo_('WorkoutLog').forEach(function(r) { if (r[0] && String(r[1]).trim() === id) has[_isoDateCell_(r[2])] = true; });
    return has;
  };
  const summary = function(has) {
    const fresh = plan.filter(function(p) { return !p.future && !has[p.day.tanggal]; });
    return {
      status: 'success', dry: dry, total: plan.length,
      baru: fresh.length, ada: plan.filter(function(p) { return !p.future && has[p.day.tanggal]; }).length, masaDepan: plan.filter(function(p) { return p.future; }).length,
      sets: fresh.reduce(function(n, p) { return n + p.entries.reduce(function(x, e) { return x + e.sets.length; }, 0); }, 0),
      dari: plan[0].day.tanggal, sampai: plan[plan.length - 1].day.tanggal, gerakan: Object.keys(names).length,
      tidakDikenal: Object.keys(unknown).sort().slice(0, 50), dipotong: fresh.filter(function(p) { return p.cut; }).length,
      days: plan.slice().reverse().slice(0, 60).map(function(p) { return { tanggal: p.day.tanggal, judul: p.day.judul, gerakan: p.entries.length, set: p.entries.reduce(function(x, e) { return x + e.sets.length; }, 0), ada: !!has[p.day.tanggal] || p.future }; }),
      fresh: fresh
    };
  };
  if (dry) { const s = summary(existing()); delete s.fresh; return s; }
  const out = _locked_(function() {
    const sheet = _workoutSheet_();
    const has = {};
    sheet.getDataRange().getValues().slice(1).forEach(function(r) { if (r[0] && String(r[1]).trim() === id) has[_isoDateCell_(r[2])] = true; });
    const s = summary(has);
    const now = new Date().toISOString(), stamp = new Date().getTime(), wl = [], ws = [];
    s.fresh.forEach(function(p, di) {
      p.entries.forEach(function(e, ei) {
        e.sets.forEach(function(st, si) {
          wl.push(['WKL-' + stamp + '-h' + di + '-' + ei + '-' + si, id, p.day.tanggal, '', p.day.judul, e.n, e.exId, e.gerakan, e.bodyPart, e.target, si + 1, st.berat, st.rep, st.durasi, st.jarak, st.rpe, si === 0 ? e.catatan : '', 'hevy', now, st.jenis || '', '']);
        });
      });
      let dur = '';
      if (p.day.mulai && p.day.selesai) dur = Math.max(0, Math.min(6 * 3600, Math.round((new Date(p.day.selesai).getTime() - new Date(p.day.mulai).getTime()) / 1000)));
      ws.push(['WKS-' + stamp + '-h' + di, id, p.day.tanggal, '', p.day.judul, p.day.mulai ? new Date(p.day.mulai).toISOString() : '', p.day.selesai ? new Date(p.day.selesai).toISOString() : '', dur, '', 'Impor dari Hevy', 'hevy', now, p.day.cid]);
    });
    if (wl.length) { _ensureRoomRows_(sheet, wl.length); sheet.getRange(sheet.getLastRow() + 1, 1, wl.length, WORKOUT_HEADERS.length).setValues(wl); }
    if (ws.length) {
      const ss = _workoutSessionSheet_();
      _ensureRoomRows_(ss, ws.length);
      ss.getRange(ss.getLastRow() + 1, 1, ws.length, WORKOUT_SESSION_HEADERS.length).setValues(ws);
    }
    delete s.fresh;
    return s;
  });
  if (out.baru) _bumpMember_(id);
  out.workout = _workoutFor_(m.row);
  return out;
}

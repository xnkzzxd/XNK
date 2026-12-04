// Fase AI Rilis 3 (T-2920…T-2922): level latihan, saran naik / turun level, tes level, flag kelompok khusus.
// Aturan dan angka: docs/gerakan/Level.md (sumber [X]–[AZ] di docs/gerakan/Sumber.md; angka bertanda owner = keputusan owner).
// Fungsi murni (_levelCheck_, _levelFromTest_, _lvScore_) tidak menyentuh SpreadsheetApp. Level TIDAK PERNAH berubah sendiri:
// saran disimpan dan baru berlaku setelah klien atau coach menekan Terima. Tes level yang diambil langsung MENETAPKAN level
// (keputusan owner), kecuali hasil klien saat coach sudah mengetes dalam 30 hari terakhir.

const LV = {
  order: ['pemula-banget', 'pemula', 'menengah', 'lanjutan'],
  // Level.md §1: batas umur latihan (bulan) — owner.
  minMonths: { 'pemula-banget': 0, pemula: 3, menengah: 12, lanjutan: 36 },
  // Level.md §2.
  consistWeeks: 6, consistOf: 8, testValidDays: 183, downWeeks: 26, raguDays: 28, raguShare: 0.5, raguMinEntries: 4, gapDays: 28,
  // Level.md §3.
  coachWinsDays: 30, minItems: 2, ageSenior: 60,
  // Level.md §3a: skor = jumlah batas yang dicapai (0–3).
  pushup: { m: [10, 21, 41], f: [3, 11, 21] },
  kursi: [22, 33, 39],
  // Level.md §3b [AX]: batas "di bawah rata-rata" duduk-berdiri 30 detik, umur 60+ (Rikli & Jones, dimuat CDC STEADI); [mulai umur, pria, wanita].
  kursiSenior: [[60, 14, 12], [65, 12, 11], [70, 12, 10], [75, 11, 10], [80, 10, 9], [85, 8, 8], [90, 7, 4]],
  plank: [30, 60, 120],
  // Level.md §3c: rasio e1RM / berat badan; perempuan 0,7 × (owner).
  angkat: { 'gym:lat-pulldown': [0.5, 0.8, 1.0], 'gym:db-bench-press': [0.15, 0.3, 0.4], 'gym:goblet-squat': [0.25, 0.4, 0.6] },
  womenFactor: 0.7, liftRepMin: 3, liftRepMax: 8
};
// Tes baru di sheet FitnessTests (kolom tidak berubah). 'level' = hasil tes (0–3); angkat-<gym id> = e1RM kg.
const LV_TEST_IDS = { pushup: 'pushup-max', kursi: 'kursi-30', plank: 'plank', level: 'level' };
const LV_FLAGS = ['rumahan', 'lansia'];   // disimpan; remaja / hamil / lansia > 65 dihitung dari umur dan tag gizi

function _lvRank_(level) { const i = LV.order.indexOf(level); return i < 0 ? 0 : i; }
function _lvScore_(v, borders) { const n = Number(v); if (!(n >= 0)) return null; return borders.filter(function(b) { return n >= b; }).length; }

/** 60+: di bawah batas rata-rata umur dan jenis kelamin = 0, selain itu 1 (tidak ada batas atas bersumber, jadi tidak pernah lebih dari 1). */
function _lvKursiSenior_(v, age, female) {
  let row = LV.kursiSenior[0];
  LV.kursiSenior.forEach(function(r) { if (age >= r[0]) row = r; });
  return Number(v) < row[female ? 2 : 1] ? 0 : 1;
}

/**
 * Murni (T-2921b): hasil tes level. items = { pushupMax, pushupLutut, kursi30, plank, angkat:[{id, kg, rep}] },
 * ctx = { sex:'m'|'f', age, bodyKg, light, level (level sekarang = perkiraan umur latihan), active:{gym id: true} }.
 * → { ok, level, rank, scores:{pushup?, kursi?, plank?, angkat?}, used, caps:[kode], why } atau { ok:false, why }.
 */
function _levelFromTest_(items, ctx) {
  items = items || {}; ctx = ctx || {};
  const f = ctx.sex === 'f';
  const scores = {}, caps = [];
  const push = _lvScore_(items.pushupMax, f ? LV.pushup.f : LV.pushup.m);
  if (push !== null && items.pushupMax !== '' && items.pushupMax != null) scores.pushup = items.pushupLutut ? Math.min(push, 1) : push;
  const kursi = items.kursi30 === '' || items.kursi30 == null ? null : _lvScore_(items.kursi30, LV.kursi);
  if (kursi !== null) scores.kursi = Number(ctx.age) >= LV.ageSenior ? _lvKursiSenior_(items.kursi30, Number(ctx.age), f) : kursi;
  const plank = items.plank === '' || items.plank == null ? null : _lvScore_(items.plank, LV.plank);
  if (plank !== null) scores.plank = plank;
  // Cek angkat: dilewati di mode ringan; hanya gerakan katalog yang aktif; 3–8 rep; e1RM Epley ÷ berat badan.
  const lifts = [];
  if (!ctx.light && Number(ctx.bodyKg) > 0) {
    (items.angkat || []).forEach(function(a) {
      const b = LV.angkat[a && a.id];
      const kg = Number(a && a.kg), rep = Number(a && a.rep);
      if (!b || !(kg > 0) || !(rep >= LV.liftRepMin && rep <= LV.liftRepMax)) return;
      if (ctx.active && !ctx.active[a.id]) return;
      const ratio = kg * (1 + rep / 30) / Number(ctx.bodyKg);
      lifts.push(_lvScore_(ratio, b.map(function(x) { return f ? x * LV.womenFactor : x; })));
    });
  }
  if (lifts.length) scores.angkat = Math.floor(_lvMedian_(lifts));
  const nonLift = ['pushup', 'kursi', 'plank'].filter(function(k) { return scores[k] !== undefined; });
  const used = nonLift.length + (scores.angkat !== undefined ? 1 : 0);
  if (used < LV.minItems || !nonLift.length) return { ok: false, scores: scores, used: used, why: 'Isi minimal dua tes (cek angkat tidak boleh sendirian).' };
  let rank = Math.floor(_lvMedian_(nonLift.map(function(k) { return scores[k]; }).concat(scores.angkat !== undefined ? [scores.angkat] : [])));
  const ageCap = _lvRank_(ctx.level) + 1;
  if (rank > ageCap) { rank = ageCap; caps.push('umur-latihan'); }
  if (Number(ctx.age) >= LV.ageSenior && rank > 1) { rank = 1; caps.push('usia-60'); }
  if (ctx.light && rank > 0) { rank = 0; caps.push('ringan'); }
  rank = Math.max(0, Math.min(LV.order.length - 1, rank));
  return { ok: true, level: LV.order[rank], rank: rank, scores: scores, used: used, caps: caps,
    why: 'Median of ' + used + ' test scores' + (caps.length ? ', capped (' + caps.join(', ') + ')' : '') + ' (docs/gerakan/Level.md §3).' };
}

function _lvMedian_(a) {
  const s = a.slice().sort(function(x, y) { return x - y; });
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Murni (T-2921): saran naik / turun satu level, atau null. ctx = { level, light, hold, months, weeksLogged (0–8 dari 8 minggu penuh
 * terakhir), blockTop (tinjauan blok: volume di batas atas + beban naik dengan Form OK), lastTest:{rank, days}|null,
 * daysSinceLastLog, ragu:{share, entries}, lastSuggestDays }.
 */
function _levelCheck_(ctx) {
  ctx = ctx || {};
  if (!ctx.level || ctx.light || ctx.hold) return null;
  if (ctx.lastSuggestDays != null && ctx.lastSuggestDays < LV.gapDays) return null;
  const rank = _lvRank_(ctx.level);
  if (rank > 0 && Number(ctx.daysSinceLastLog) >= LV.downWeeks * 7) {
    return { dir: 'down', from: ctx.level, to: LV.order[rank - 1], src: '[AV]',
      why: 'No logged training for ' + LV.downWeeks + ' weeks: start one level lower and build back up (Grgic 2018 detraining review [AV]).' };
  }
  const r = ctx.ragu || {};
  if (rank > 0 && Number(r.entries) >= LV.raguMinEntries && Number(r.share) >= LV.raguShare) {
    return { dir: 'down', from: ctx.level, to: LV.order[rank - 1], src: 'Rule 9a',
      why: 'Form was marked unsure on most lifts for 4 weeks: one level lower until the technique is solid (Form OK gate, Rule 9a).' };
  }
  if (rank >= LV.order.length - 1 || !ctx.blockTop) return null;
  if (Number(ctx.weeksLogged) < LV.consistWeeks) return null;
  const next = LV.order[rank + 1];
  if (Number(ctx.months) < LV.minMonths[next]) return null;
  if (ctx.lastTest && ctx.lastTest.days <= LV.testValidDays && ctx.lastTest.rank < rank) return null;
  return { dir: 'up', from: ctx.level, to: next, src: '[A], [L]',
    why: 'Weekly sets at the top of your range for a full block, load up with good form, and training ' + LV.consistWeeks + ' of the last ' + LV.consistOf + ' weeks (ACSM 2009 [A]; Pelland 2026 [L]).' };
}

// ── Data dari sheet ───────────────────────────────────────────────────────────

function _lvSaranOf_(row) {
  try { const x = JSON.parse(String(row[PG_COLS.saran - 1] || '')); return x && typeof x === 'object' && x.to ? x : null; } catch (e) { return null; }
}
function _lvFlagsOf_(row) {
  return String(row[PG_COLS.flags - 1] || '').split(',').map(function(s) { return s.trim(); }).filter(function(f) { return LV_FLAGS.indexOf(f) !== -1; });
}
/** Flag aktif untuk generator / template: tersimpan (rumahan, lansia 60–65 dari coach) + dari umur dan tag gizi. */
function _lvFlags_(row) {
  const out = _lvFlagsOf_(row);
  const s = _pgSafetyFor_(row);
  if (s.lansia && out.indexOf('lansia') === -1) out.push('lansia');
  if (s.remaja) out.push('remaja');
  if (s.hamil) out.push('hamil');
  return out;
}

/** Tes level terbaru dari FitnessTests: { rank, tanggal, oleh, days } atau null. */
function _lvLastTest_(id, today) {
  let best = null;
  _sheetRowsMemo_('FitnessTests').forEach(function(r) {
    if (String(r[1]).trim() !== id || String(r[3]) !== LV_TEST_IDS.level) return;
    const t = _isoDateCell_(r[2]);
    if (!best || t > best.tanggal) best = { rank: Number(r[4]) || 0, tanggal: t, oleh: String(r[5] || '') };
  });
  if (best) best.days = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(best.tanggal + 'T00:00:00Z')) / 86400000);
  return best;
}

/** Konteks _levelCheck_ dari baris MemberData dan grup latihan (_workoutGroup_). */
function _lvCtxFor_(row, g, blockTop) {
  const id = String(row[0]).trim();
  const p = _pgProfileFrom_(row);
  const today = _todayWib_();
  const days = (g && g.days) || [];
  const wkNow = _isoWeekStart_(today), weeks = {};
  days.forEach(function(d) { weeks[_isoWeekStart_(d.tanggal)] = true; });
  let logged = 0;
  for (let i = 1; i <= LV.consistOf; i++) if (weeks[_addDaysIso_(wkNow, -7 * i)]) logged++;
  const first = days.length ? days[days.length - 1].tanggal : '';
  const months = (first ? (Date.parse(today + 'T00:00:00Z') - Date.parse(first + 'T00:00:00Z')) / (86400000 * 30.44) : 0) + (LV.minMonths[p.level] || 0);
  const since = _addDaysIso_(today, -LV.raguDays);
  let n = 0, ragu = 0;
  days.forEach(function(d) { if (d.tanggal >= since) d.items.forEach(function(it) { if (it.form) { n++; if (it.form === 'ragu') ragu++; } }); });
  const sar = _lvSaranOf_(row);
  const hold = !!(_holdMapToday_() || {})[id];
  return {
    level: p.level, light: _pgSafetyFor_(row).light, hold: hold, months: months, weeksLogged: logged, blockTop: !!blockTop,
    lastTest: _lvLastTest_(id, today), daysSinceLastLog: days.length ? _pgAbsenceDays_(days, today) : 0,
    ragu: { share: n ? ragu / n : 0, entries: n },
    lastSuggestDays: sar && sar.at ? Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(String(sar.at).slice(0, 10) + 'T00:00:00Z')) / 86400000) : null
  };
}

/** Simpan saran baru (dipanggil job harian di dalam lock-nya sendiri). Saran yang masih menunggu tidak ditimpa. */
function _lvSuggest_(id, sug) {
  let wrote = false;
  _locked_(function() {
    const m = _memberRowOrThrow_(id);
    const cur = _lvSaranOf_(m.row);
    if (cur && cur.status === 'baru') return;
    _pgWrite_(m, { saran: Object.assign({}, sug, { at: _todayWib_(), status: 'baru' }) });
    wrote = true;
  });
  if (wrote) _pgHubEvent_(id, sug.dir === 'up' ? 'saran-naik' : 'saran-turun', { level: sug.to });
  return wrote;
}

/** Tetapkan level (Terima saran / tes level): blok mulai lagi dari 1, program otomatis dibuat ulang bila aktif. */
function _lvApply_(id, level, extra) {
  _locked_(function() {
    const v = Object.assign({ level: level, blokKe: 1, blokMulai: _todayWib_() }, extra || {});
    const m = _memberRowOrThrow_(id);
    const p = _pgProfileFrom_(m.row);
    if (p.hari && !_pgDaysOk_(level, p.hari)) v.hari = 4;   // 5–6 hari hanya untuk Menengah ke atas
    _pgWrite_(m, v);
  });
  const p = _pgProfileFrom_(_memberRowOrThrow_(id).row);
  const cur = _programDays_(id);
  if (_pgEnabled_() && p.auto && (!cur.days.length || /^auto:/.test(cur.sumber || ''))) _pgGenerate_(id, {});
  _bumpMember_(id);
}

function _lvDecide_(id, accept) {
  const row = _memberRowOrThrow_(id).row;
  const s = _lvSaranOf_(row);
  if (!s || s.status !== 'baru') throw new Error('Tidak ada saran level yang menunggu.');
  const done = Object.assign({}, s, { status: accept ? 'terima' : 'tolak', decided: _todayWib_() });
  if (accept) _lvApply_(id, s.to, { saran: done });
  else { _locked_(function() { _pgWrite_(_memberRowOrThrow_(id), { saran: done }); }); _bumpMember_(id); }
}

/** Simpan tes level (baris FitnessTests per item + baris 'level') lalu tetapkan level. oleh = 'coach' | 'klien'. */
function _lvSaveTest_(id, data, oleh) {
  data = data || {};
  const row = _memberRowOrThrow_(id).row;
  const today = _todayWib_();
  const tanggal = _validProgressDate_(data.tanggal, today, null);
  const np = _nutProfileFrom_(row);
  const weights = _readProgress_(id).filter(function(e) { return Number(e.berat) > 0; });
  const bodyKg = weights.length ? Number(weights[weights.length - 1].berat) : 0;
  const active = {};
  _gymCatalog_().forEach(function(x) { if (x.aktif) active[x.id] = true; });
  const num = function(v, min, max, label) { if (v === '' || v == null) return ''; return _parseMeasure_(String(v).replace(',', '.'), min, max, label); };
  const items = {
    pushupMax: num(data.pushupMax, 0, 300, 'Push-up maks'), pushupLutut: !!data.pushupLutut,
    kursi30: num(data.kursi30, 0, 80, 'Duduk-berdiri 30 detik'), plank: num(data.plank, 0, 3600, 'Plank'),
    angkat: (Array.isArray(data.angkat) ? data.angkat : []).slice(0, 3).map(function(a) {
      if (!LV.angkat[a && a.id]) throw new Error('Gerakan cek angkat tidak dikenal.');
      return { id: a.id, kg: num(a.kg, 0, 500, 'Beban'), rep: num(a.rep, 1, 30, 'Repetisi') };
    }).filter(function(a) { return a.kg !== '' && a.rep !== ''; })
  };
  const safety = _pgSafetyFor_(row);
  const p = _pgProfileFrom_(row);
  const res = _levelFromTest_(items, { sex: np.jk === 'P' ? 'f' : 'm', age: _nutAgeOf_(np, today), bodyKg: bodyKg, light: safety.light, level: p.level || 'pemula-banget', active: active });
  if (!res.ok) throw new Error('Isi minimal dua tes (cek angkat tidak boleh sendirian).');
  const last = _lvLastTest_(id, today);
  const coachWins = oleh === 'klien' && last && last.oleh === 'coach' && last.days <= LV.coachWinsDays;
  const vals = {};
  if (items.pushupMax !== '') vals[LV_TEST_IDS.pushup] = items.pushupMax;
  if (items.kursi30 !== '') vals[LV_TEST_IDS.kursi] = items.kursi30;
  if (items.plank !== '') vals[LV_TEST_IDS.plank] = items.plank;
  items.angkat.forEach(function(a) { vals['angkat-' + String(a.id).replace(/^gym:/, '')] = Math.round(a.kg * (1 + a.rep / 30) * 2) / 2; });
  if (!coachWins) vals[LV_TEST_IDS.level] = res.rank;
  _locked_(function() {
    const sheet = _careSheet_('FitnessTests', FITNESS_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    const rows = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    Object.keys(vals).forEach(function(tid) {
      let found = 0;
      for (let i = 1; i < rows.length; i++) if (String(rows[i][1]).trim() === id && _isoDateCell_(rows[i][2]) === tanggal && String(rows[i][3]) === tid) { found = i + 1; break; }
      if (found) { sheet.getRange(found, 5).setValue(vals[tid]); sheet.getRange(found, 6).setValue(oleh); sheet.getRange(found, 7).setValue(now); }
      else _appendRow_(sheet, ['FIT-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), id, tanggal, tid, vals[tid], oleh, now]);
    });
  });
  if (_readMemo_) delete _readMemo_.FitnessTests;
  if (!coachWins) _lvApply_(id, res.level);
  else _bumpMember_(id);
  return { level: res.level, rank: res.rank, scores: res.scores, used: res.used, caps: res.caps, why: res.why, set: !coachWins,
    note: coachWins ? 'Hasil tes coach 30 hari terakhir tetap dipakai.' : '' };
}

/** Bagian level untuk programGen: saran yang menunggu, tes terakhir, flag. Klien tidak menerima alasan kesehatan. */
function _lvPartFor_(row) {
  const id = String(row[0]).trim();
  const s = _lvSaranOf_(row);
  const t = _lvLastTest_(id, _todayWib_());
  return { saran: s && s.status === 'baru' ? { dir: s.dir, from: s.from, to: s.to, why: s.why, src: s.src, at: s.at } : null,
    tes: t ? { level: LV.order[t.rank] || '', tanggal: t.tanggal, oleh: t.oleh } : null, flags: _lvFlags_(row), simpan: _lvFlagsOf_(row) };
}

// ── Publik ────────────────────────────────────────────────────────────────────

/** Klien: terima / tolak saran level. */
function answerLevelSuggestion(memberToken, accept) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  _lvDecide_(id, !!accept);
  const fresh = _memberRowOrThrow_(id).row;
  return _bumpAfter_(id, { programGen: _programGenFor_(fresh, false), program: _programFor_(fresh) });
}

/** Admin: terima / tolak saran level klien. */
function decideLevelSuggestion(token, memberId, accept) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  _lvDecide_(id, !!accept);
  return _bumpAfter_(id, _pgWithProgram_(token, id, getProgramGenPreview(token, id)));
}

/** Klien: tes level mandiri. */
function saveMyLevelTest(memberToken, data) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  if (!_throttle_('lvt_' + id, 3)) throw new Error('Tunggu sebentar sebelum menyimpan lagi.');
  const r = _lvSaveTest_(id, data, 'klien');
  const fresh = _memberRowOrThrow_(id).row;
  return _bumpAfter_(id, Object.assign(r, { programGen: _programGenFor_(fresh, false) }));
}

/** Admin: tes level oleh coach (hasil coach menang atas hasil klien 30 hari). */
function saveLevelTest(token, memberId, data) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const r = _lvSaveTest_(id, data, 'coach');
  return _bumpAfter_(id, Object.assign(r, { preview: _pgWithProgram_(token, id, getProgramGenPreview(token, id)) }));
}

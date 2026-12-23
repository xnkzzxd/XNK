// Fase AI Rilis 6 (T-2950…T-2953): tukar gerakan seperti tukar menu di Gizi (docs/gerakan/Design.md, Release 6).
// Peringkat murni _exSubstitutes_: pola sama dulu, lalu otot yang sama (utama 1, pendukung 0,5), alat yang ada, tanpa
// tag pantangan. Klien menukar di detail rutinitas atau di logger ("Hari ini saja" tidak ke server; "Seterusnya" ke sini).
// Program coach / Template XNK: tukar langsung berlaku dan coach diberi tahu (Kembalikan, Kunci gerakan ini).
// Program otomatis: tukar disimpan dan dipakai lagi setiap kali program disusun ulang. Rutinitas sendiri: ditulis ulang saja.
// Penyimpanan: MemberData kolom 52 "Tukar Klien" = JSON { list:[…], pinned:[kunci gerakan] } (bertahan saat program ditulis ulang).

const TUKAR_REASONS = ['suka', 'sakit', 'alat', 'sulit'];   // tidak suka · sakit / nyeri · alat dipakai / tidak ada · terlalu sulit
const TUKAR_MAX = 5;
const TUKAR_KEEP = 30;
// Sakit / nyeri → tag sendi ini masuk Pantangan Gerakan klien (coach melepasnya di Atur program). Pola dari tools/exercise-patterns.json.
const TUKAR_JOINT = {
  lutut: ['squat', 'leg-press', 'lunge', 'knee-ext', 'jump'],
  'punggung-bawah': ['hinge', 'deadlift', 'bent-row', 'back-ext', 'swing', 'olympic'],
  bahu: ['v-press', 'lateral-raise', 'front-raise', 'upright-row', 'dip', 'h-press', 'incline-press', 'push-up']
};
const TUKAR_JOINT_EN = { lutut: 'knees', 'punggung-bawah': 'lower back', bahu: 'shoulders' };
// Pola kasar katalog gym yang membebani sendi itu.
const TUKAR_JOINT_COARSE = { lutut: ['lutut'], 'punggung-bawah': [], bahu: ['dorong-v'] };
const TUKAR_SKIP_PATTERNS = ['stretch', 'skill', 'power', 'lain', 'olympic', 'cardio'];
const TUKAR_EASY_EQUIP = ['leverage machine', 'cable', 'assisted', 'sled machine'];
// Nama gerakan yang jarang dipakai klien gym umum / butuh keterampilan: turun peringkat (masih bisa dicari di pencarian gerakan).
const TUKAR_RARE_WORDS = /\b(muscle up|gorilla|potty|l-pull|archer|typewriter|one arm|single arm|pistol|sissy|kipping|clap|plyo|jump|inner|outer|isometric|negative|partial|hold|on knees|bosu|roller)\b/i;
const TUKAR_PROFILE_EQUIP = {
  katalog: ['barbell', 'olympic barbell', 'dumbbell', 'cable', 'leverage machine', 'sled machine', 'assisted', 'body weight'],
  full: ['barbell', 'olympic barbell', 'dumbbell', 'cable', 'leverage machine', 'sled machine', 'assisted', 'body weight', 'smith machine', 'ez barbell', 'kettlebell', 'band'],
  dumbbell: ['dumbbell', 'body weight', 'band', 'resistance band', 'stability ball', 'weighted'],
  badan: ['body weight', 'band', 'resistance band', 'stability ball']
};

/** Murni: pola gerakan → tag sendi (atau ''). */
function _tukarJointOf_(pola) {
  const k = Object.keys(TUKAR_JOINT).find(function(t) { return TUKAR_JOINT[t].indexOf(pola) !== -1; });
  return k || '';
}

/** Otot + pola satu gerakan program {exId, gerakan}: pustaka (lewat resolver) atau baris katalog bernama sama. */
function _tukarInfo_(it, catalog) {
  const r = _exResolve_(it.exId, it.gerakan, '', '');
  const meta = _exLibIdx_().meta;
  const id = r.exId || r.like || '';
  const m = id ? meta[id] : null;
  if (m && m.mu.length) return { exId: r.exId || '', like: id, pola: m.p, utama: m.mu, pendukung: m.he, q: m.q, nama: m.n };
  const g = (catalog || []).find(function(x) { return x.nama.toLowerCase() === String(it.gerakan || '').trim().toLowerCase(); });
  if (g) { const mu = g.exId ? _exMuscles_(g.exId) : null; return { exId: g.exId || '', like: g.exId || '', pola: mu ? mu.pola : '', utama: g.utama, pendukung: g.pendukung, q: '', nama: g.nama }; }
  return { exId: '', like: '', pola: '', utama: r.target ? [r.target] : [], pendukung: [], q: '', nama: String(it.gerakan || '') };
}

/**
 * Murni (dengan EX_LIB_ konstanta): 5 pengganti terbaik. from = _tukarInfo_, ctx = { prof: 'katalog'|'full'|'dumbbell'|'badan',
 * eligible (katalog aktif boleh), avoid:[tag], reason, rank }. → [{exId, gerakan, why, utama, pendukung, gym}].
 */
function _exSubstitutes_(from, ctx) {
  ctx = ctx || {};
  const avoid = ctx.avoid || [];
  const meta = _exLibIdx_().meta;
  const mainF = from.utama || [], helpF = from.pendukung || [];
  if (!mainF.length) return [];
  const blockedPola = {};
  const joint = ctx.reason === 'sakit' ? _tukarJointOf_(from.pola) : '';
  avoid.forEach(function(t) { (TUKAR_JOINT[t] || []).forEach(function(p) { blockedPola[p] = true; }); });
  // Sakit / nyeri: pengganti tidak memakai pola dengan sendi yang sama (lutut, punggung bawah, bahu).
  if (joint) TUKAR_JOINT[joint].forEach(function(p) { blockedPola[p] = true; });
  const score = function(p, mu, he) {
    let s = 0;
    mu.forEach(function(m) { if (mainF.indexOf(m) !== -1) s += 1; else if (helpF.indexOf(m) !== -1) s += 0.5; });
    he.forEach(function(m) { if (mainF.indexOf(m) !== -1) s += 0.5; else if (helpF.indexOf(m) !== -1) s += 0.25; });
    const hitsMain = mu.some(function(m) { return mainF.indexOf(m) !== -1; });
    if (!hitsMain && p !== from.pola && !(joint && s > 0)) return -1;
    return (p && p === from.pola ? 3 : 0) + s / Math.max(1, mainF.length);
  };
  const why = function(p, mu) {
    const hit = mu.filter(function(m) { return mainF.indexOf(m) !== -1; });
    const head = joint ? 'Easier on the ' + TUKAR_JOINT_EN[joint] : (p && p === from.pola ? 'Same pattern' : 'Same muscles');
    return head + (hit.length ? ' · hits ' + hit.slice(0, 2).join(' + ') : '');
  };
  const out = [], seen = {};
  const fromId = from.exId || from.like || '';
  seen['ex:' + fromId] = true;
  // Katalog gym dulu (alatnya pasti ada).
  (ctx.prof === 'katalog' ? ctx.eligible || [] : []).forEach(function(g) {
    if (g.pola === 'kardio' || g.pola === 'keseimbangan') return;
    if (g.exId && seen['ex:' + g.exId]) return;
    if (g.nama.toLowerCase() === String(from.nama || '').toLowerCase()) return;
    const mu = g.exId ? _exMuscles_(g.exId) : null, p = mu ? mu.pola : '';
    if (blockedPola[p] || (joint && TUKAR_JOINT_COARSE[joint].indexOf(g.pola) !== -1)) return;
    const sc = score(p, g.utama, g.pendukung);
    if (sc < 0) return;
    let s = sc + 3.5;   // alat pasti ada di gym: di atas pustaka
    if (ctx.reason === 'sulit') s += (PGEN_LEVEL_RANK[g.level] || 0) < (ctx.rank || 0) ? 0.6 : 0;
    seen[g.exId ? 'ex:' + g.exId : 'gym:' + g.id] = true;
    out.push({ s: s, exId: g.exId || '', gerakan: g.nama, why: why(p, g.utama), utama: g.utama, pendukung: g.pendukung, gym: g.id });
  });
  const allow = TUKAR_PROFILE_EQUIP[ctx.prof] || TUKAR_PROFILE_EQUIP.full;
  Object.keys(meta).forEach(function(id) {
    const m = meta[id];
    if (m.h || m.off || seen['ex:' + id] || !m.mu.length) return;
    if (TUKAR_SKIP_PATTERNS.indexOf(m.p) !== -1 || blockedPola[m.p]) return;
    if (allow && allow.indexOf(m.q) === -1) return;
    if (/\bstretch\b/i.test(m.n)) return;
    const sc = score(m.p, m.mu, m.he);
    if (sc < (joint ? 0.5 : 1)) return;   // pustaka: minimal satu otot utama yang sama (sakit: boleh otot pendukung)
    let s = sc;
    if (ctx.reason === 'sulit') s += TUKAR_EASY_EQUIP.indexOf(m.q) !== -1 ? 0.5 : -0.5;
    if (TUKAR_RARE_WORDS.test(m.n)) s -= 1;
    if (/\)$/.test(m.n)) s += 0.2;   // nama umum bergaya "Gerakan (Alat)"
    if (ctx.reason === 'alat' && m.q === from.q) s -= 0.5;   // alat yang sama sedang dipakai / tidak ada
    s -= Math.min(0.3, m.n.length / 200);   // nama pendek = gerakan umum
    out.push({ s: s, exId: id, gerakan: m.n, why: why(m.p, m.mu), utama: m.mu, pendukung: m.he, gym: '' });
  });
  out.sort(function(a, b) { return b.s - a.s || (a.gerakan < b.gerakan ? -1 : 1); });
  return out.slice(0, TUKAR_MAX).map(function(x) { delete x.s; return x; });
}

// ── Penyimpanan ───────────────────────────────────────────────────────────────

function _tukarOf_(row) {
  try {
    const x = JSON.parse(String(row[PG_COLS.tukarKlien - 1] || ''));
    return { list: Array.isArray(x && x.list) ? x.list : [], pinned: Array.isArray(x && x.pinned) ? x.pinned : [] };
  } catch (e) { return { list: [], pinned: [] }; }
}
function _tukarWrite_(m, v) {
  _ensureProgramProfileColumns_(m.sheet);
  m.sheet.getRange(m.rowNum, PG_COLS.tukarKlien).setNumberFormat('@').setValue(JSON.stringify({ list: v.list.slice(-TUKAR_KEEP), pinned: v.pinned }));
}
/** Peta tukar aktif untuk program otomatis: kunci gerakan asal → gerakan baru. */
function _tukarAutoMap_(row) {
  const map = {};
  _tukarOf_(row).list.forEach(function(x) { if (x.kind === 'auto' && x.status === 'aktif') map[x.fromKey] = x.to; });
  return map;
}

/** Profil alat untuk pengganti: di rumah = badan, selain itu katalog gym. */
function _tukarCtx_(row, reason) {
  const p = _pgProfileFrom_(row), safety = _pgSafetyFor_(row);
  const level = safety.light ? 'pemula-banget' : (p.level || 'pemula');
  const avoid = (p.pantangan || []).concat(safety.hamil ? ['hamil'] : []);
  const prof = _lvFlagsOf_(row).indexOf('rumahan') !== -1 ? 'badan' : 'katalog';
  return { prof: prof, eligible: _pgenEligible_(_gymCatalog_(), level, avoid), avoid: avoid, reason: reason || '', rank: PGEN_LEVEL_RANK[level] || 0 };
}

/** Pilihan tukar untuk semua gerakan program coach + rutinitas sendiri (logger tanpa sinyal). { options: { kunci browser: {k, pin, o:[opsi]} } }. */
function _tukarOptionsFor_(row, days, own) {
  const ctx = _tukarCtx_(row, '');
  const t = _tukarOf_(row);
  const catalog = ctx.eligible;
  const out = {};
  (days || []).concat(own || []).forEach(function(d) {
    d.items.forEach(function(it) {
      // Kunci browser = ID / nama apa adanya (browser tidak bisa menjalankan resolver); k = kunci riwayat server.
      const bk = it.exId ? 'ex:' + String(it.exId) : 'nm:' + String(it.gerakan || '').trim().toLowerCase();
      if (out[bk] || it.jenis === 'waktu' || it.jenis === 'jarak') return;
      const key = _exKeyOf_(it.exId, it.gerakan);
      out[bk] = { k: key, pin: t.pinned.indexOf(key) !== -1, o: _exSubstitutes_(_tukarInfo_(it, catalog), ctx) };
    });
  });
  return { options: out };
}

/** Program otomatis: terapkan tukar klien ke hari hasil generator (dipanggil sesudah _pgenProgram_). */
function _tukarApplyAuto_(days, map) {
  if (!map || !Object.keys(map).length) return days;
  return days.map(function(d) {
    return { hari: d.hari, items: d.items.map(function(it) {
      const to = map[_exKeyOf_(it.exId, it.gerakan)];
      return to ? Object.assign({}, it, { gerakan: to.gerakan, exId: to.exId || '' }) : it;
    }) };
  });
}

// ── Klien ─────────────────────────────────────────────────────────────────────

/** Klien: 5 pengganti untuk satu gerakan (juga gerakan di luar program). item = {exId, gerakan}; reason opsional. */
function getMySwapOptions(memberToken, item, reason) {
  const row = requireMember_(memberToken).row;
  item = item || {};
  const r = TUKAR_REASONS.indexOf(reason) !== -1 ? reason : '';
  const ctx = _tukarCtx_(row, r);
  return { options: _exSubstitutes_(_tukarInfo_({ exId: item.exId, gerakan: item.gerakan }, ctx.eligible), ctx) };
}

/**
 * Klien: tukar seterusnya. where = { hari, own } (hari program coach / rutinitas sendiri), from = {exId, gerakan},
 * to = {exId, gerakan} (harus salah satu pilihan server), reason = TUKAR_REASONS atau ''.
 */
function swapMyExercise(memberToken, where, from, to, reason) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  where = where || {}; from = from || {}; to = to || {};
  const hari = String(where.hari || '').trim();
  const own = !!where.own;
  const why = TUKAR_REASONS.indexOf(reason) !== -1 ? reason : '';
  const fromKey = _exKeyOf_(from.exId, from.gerakan);
  if (!hari) throw new Error('Hari program tidak ditemukan.');
  const ctx = _tukarCtx_(row, why);
  const info = _tukarInfo_({ exId: from.exId, gerakan: from.gerakan }, ctx.eligible);
  const same = function(o) { return (to.exId && o.exId === String(to.exId)) || (!to.exId && o.gerakan === String(to.gerakan || '')); };
  // Pilihan yang tampil sebelum alasan dipilih (daftar tanpa alasan) tetap sah, kecuali alasan "sakit" menutup sendinya.
  let pick = _exSubstitutes_(info, ctx).find(same);
  if (!pick && why !== 'sakit') pick = _exSubstitutes_(info, _tukarCtx_(row, '')).find(same);
  if (!pick) throw new Error('Gerakan pengganti tidak tersedia.');
  if (!_throttle_('tk_' + id, 2)) throw new Error('Tunggu sebentar sebelum menukar lagi.');
  const res = _locked_(function() {
    const m = _memberRowOrThrow_(id);
    const st = _tukarOf_(m.row);
    if (own) {
      const list = _programDays_(id, null, true).days;
      const d = list.find(function(x) { return x.hari === hari; });
      if (!d) throw new Error('Rutinitas tidak ditemukan.');
      let n = 0;
      d.items = d.items.map(function(it) { if (_exKeyOf_(it.exId, it.gerakan) !== fromKey) return it; n++; return Object.assign({}, it, { gerakan: pick.gerakan, exId: pick.exId }); });
      if (!n) throw new Error('Gerakan tidak ada di rutinitas ini.');
      _ownWrite_(id, list);
      return { kind: 'own' };
    }
    if (st.pinned.indexOf(fromKey) !== -1) throw new Error('Gerakan ini dikunci coach. Tanyakan ke coach untuk menggantinya.');
    const cur = _programDays_(id);
    const d = cur.days.find(function(x) { return x.hari === hari; });
    if (!d || !d.items.some(function(it) { return _exKeyOf_(it.exId, it.gerakan) === fromKey; })) throw new Error('Gerakan tidak ada di program ini.');
    const auto = /^auto:/.test(cur.sumber || '');
    const rec = { id: 'TK-' + new Date().getTime(), at: _todayWib_(), hari: hari, kind: auto ? 'auto' : 'coach', fromKey: fromKey,
      from: { exId: String(from.exId || ''), gerakan: String(from.gerakan || '').slice(0, 80) }, to: { exId: pick.exId, gerakan: pick.gerakan }, reason: why, status: 'aktif' };
    // Program otomatis: semua hari dengan gerakan itu; program coach: hari yang dipilih saja.
    const days = cur.days.map(function(x) {
      if (!auto && x.hari !== hari) return x;
      return { hari: x.hari, items: x.items.map(function(it) { return _exKeyOf_(it.exId, it.gerakan) === fromKey ? Object.assign({}, it, { gerakan: pick.gerakan, exId: pick.exId }) : it; }) };
    });
    _programWrite_(id, null, days, { sumber: cur.sumber || '' });
    st.list = st.list.filter(function(x) { return !(x.status === 'aktif' && x.fromKey === fromKey && (auto || x.hari === hari)); });
    st.list.push(rec);
    // Sakit / nyeri: sendi gerakan asal masuk pantangan (program otomatis melewatinya) sampai coach melepasnya.
    const joint = why === 'sakit' ? _tukarJointOf_(_tukarInfo_(from, ctx.eligible).pola) : '';
    if (joint) {
      const p = _pgProfileFrom_(m.row);
      if ((p.pantangan || []).indexOf(joint) === -1) _pgWrite_(m, { pantangan: (p.pantangan || []).concat([joint]) });
    }
    _tukarWrite_(m, st);
    return { kind: rec.kind, joint: joint };
  });
  if (res.kind !== 'own') _pgHubEvent_(id, 'tukar', { gerakan: pick.gerakan, alasan: why });
  _bumpMember_(id);
  const fresh = _memberRowOrThrow_(id).row;
  return { status: 'success', kind: res.kind, joint: res.joint || '', to: { exId: pick.exId, gerakan: pick.gerakan }, program: _programFor_(fresh) };
}

// ── Coach ─────────────────────────────────────────────────────────────────────

/** Bagian `swaps` untuk halaman klien (coach): tukar aktif 60 hari terakhir + kunci. */
function _tukarAdminFor_(row) {
  const t = _tukarOf_(row), since = _addDaysIso_(_todayWib_(), -60);
  return { list: t.list.filter(function(x) { return x.kind !== 'own' && x.at >= since; }).reverse(), pinned: t.pinned };
}

/** Admin: kembalikan satu tukar klien (gerakan asal kembali ke program bila masih ada). */
function undoClientSwap(token, memberId, swapId) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  _locked_(function() {
    const m = _memberRowOrThrow_(id);
    const st = _tukarOf_(m.row);
    const rec = st.list.find(function(x) { return x.id === String(swapId); });
    if (!rec || rec.status !== 'aktif') throw new Error('Tukar ini sudah tidak aktif.');
    rec.status = 'kembali';
    const cur = _programDays_(id);
    const toKey = _exKeyOf_(rec.to.exId, rec.to.gerakan);
    const days = cur.days.map(function(x) {
      if (rec.kind === 'coach' && x.hari !== rec.hari) return x;
      return { hari: x.hari, items: x.items.map(function(it) { return _exKeyOf_(it.exId, it.gerakan) === toKey ? Object.assign({}, it, { gerakan: rec.from.gerakan, exId: rec.from.exId }) : it; }) };
    });
    _programWrite_(id, null, days, { sumber: cur.sumber || '' });
    _tukarWrite_(m, st);
  });
  _bumpMember_(id);
  const fresh = _memberRowOrThrow_(id).row;
  return { swaps: _tukarAdminFor_(fresh), program: getMemberProgram(token, id) };
}

/** Admin: kunci / buka satu gerakan (kunci riwayat ex:<id> / nm:<nama>) supaya klien tidak bisa menukarnya. */
function setExerciseSwapLock(token, memberId, exKey, on) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const key = String(exKey || '').trim();
  if (!/^(ex|nm):.{1,80}$/.test(key)) throw new Error('Gerakan tidak valid.');
  _locked_(function() {
    const m = _memberRowOrThrow_(id);
    const st = _tukarOf_(m.row);
    st.pinned = st.pinned.filter(function(k) { return k !== key; });
    if (on) st.pinned.push(key);
    if (st.pinned.length > 100) throw new Error('Terlalu banyak gerakan dikunci.');
    _tukarWrite_(m, st);
  });
  return _bumpAfter_(id, { swaps: _tukarAdminFor_(_memberRowOrThrow_(id).row) });
}

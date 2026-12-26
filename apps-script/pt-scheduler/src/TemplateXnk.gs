// Fase AI (T-2930, T-2931): Template XNK — 30 program siap pakai (docs/gerakan/Template.md), data di TemplateData.gs
// (dibuat tools/build-templates.js). Slot = pola gerakan + pilihan per profil alat; set / rep / istirahat / RIR tidak
// disimpan di template: _pgenDose_ menghitungnya dari level dan tujuan, jadi angkanya tetap satu tempat (PGEN).
// Coach: lihat, pakai untuk klien, salin jadi template sendiri. Klien: Jelajahi (mati sampai pemilik menyalakan).
// Program otomatis (auto:2) mulai dari template yang paling cocok, lalu aturan 5 / 9a / 14 generator berjalan seperti biasa.

const TPL_PROFILES = ['full', 'katalog', 'dumbbell', 'badan'];
const TPL_SPECIAL = ['hamil', 'remaja', 'lansia'];   // urutan prioritas bila klien punya lebih dari satu
const TPL_EXPLORE_PROP = 'TPL_XNK_EXPLORE';
const TPL_EQUIP_PROP = 'TPL_XNK_EQUIP';
const TPL_INTERVAL_NOTE = '3 min easy, then 6 × (1 min hard, 1 min easy). Hard = breathing fast, talking is difficult.';
const TPL_STEADY_NOTE = 'Moderate pace: you can still talk.';

// Fase AO (T-3554): template dari Content Manager di atas yang bawaan (LapisanXnk.gs). Dihitung sekali per eksekusi.
let _tplListMemo_ = null;
function _tplList_() { return _tplListMemo_ || (_tplListMemo_ = _xlTemplates_(typeof TPL_XNK_ === 'undefined' ? [] : TPL_XNK_.templates)); }
function _tplById_(id) { return _tplList_().find(function(t) { return t.id === String(id || '').trim(); }) || null; }
function _tplProfilesOf_(t) { return t.equip && t.equip.length ? t.equip.slice() : TPL_PROFILES.slice(); }
function _tplRank_(level) { return PGEN_LEVEL_RANK[level] || 0; }
function _tplEquipDefault_() {
  const v = String(PropertiesService.getScriptProperties().getProperty(TPL_EQUIP_PROP) || '').trim();
  return TPL_PROFILES.indexOf(v) !== -1 ? v : 'katalog';
}
function _tplExploreOn_() { return String(PropertiesService.getScriptProperties().getProperty(TPL_EXPLORE_PROP) || '') === 'true'; }

/** Murni-ish (EX_LIB_ konstanta): satu gerakan pustaka sebagai objek gerakan generator. */
function _tplLibEx_(id, jenis, slot) {
  const meta = _exLibIdx_().meta;
  let m = meta[id];
  if (m && m.h && meta[m.h]) m = meta[m.h];
  const mu = _exMuscles_(id) || { utama: m && m.t ? [m.t] : [], pendukung: [] };
  return { id: 'lib:' + id, exId: id, nama: m ? m.n : id, pola: slot.c, utama: mu.utama, pendukung: mu.pendukung,
    jenis: jenis === 'waktu' ? 'waktu' : (jenis === 'badan' ? 'badan' : 'beban'), unilateral: slot.f === 'lunge', hindari: [] };
}

/**
 * Satu slot → gerakan, atau null (tidak ada alat). ctx = { prof, rank, all (katalog lengkap), eligible (katalog aktif
 * yang boleh), avoid (tag pantangan), tukar }. Profil katalog: baris yang disebut slot, lalu pola halus sama, lalu
 * (selain isolasi) pola kasar sama — seperti _pgenPick_. Profil lain: pilihan pertama yang levelnya boleh.
 */
function _tplResolveSlot_(code, ctx, used) {
  const s = _tplSlot_(code);
  if (!s) return null;
  // used = gerakan yang sudah ada di hari ini: pilihan berikutnya didahulukan (SQ + LP di rumah = dua gerakan, bukan satu).
  const pass = [true, false];
  for (let k = 0; k < 2; k++) { const ex = _tplResolveSlotOnce_(s, ctx, pass[k] ? used || {} : {}); if (ex) return ex; }
  return null;
}
function _tplResolveSlotOnce_(s, ctx, used) {
  const free = function(id) { return !used[id]; };
  if (ctx.prof === 'katalog') {
    const ok = ctx.eligible || [];
    if (s.c !== 'isolasi' && s.c !== 'kardio' && s.c !== 'keseimbangan' && ctx.tukar && ctx.tukar[s.c]) {
      const pref = ok.find(function(g) { return g.id === ctx.tukar[s.c] && g.pola === s.c && free(g.id); });
      if (pref) return pref;
    }
    const want = [];
    ['full', 'dumbbell', 'badan'].forEach(function(p) { (s[p] || []).forEach(function(ch) { if (ch[1] <= ctx.rank) want.push(ch[0]); }); });
    let g = null;
    for (let i = 0; i < want.length && !g; i++) g = ok.find(function(x) { return free(x.id) && (x.id === want[i] || (x.exId && x.exId === want[i])); }) || null;
    if (!g) g = ok.find(function(x) { if (!x.exId || !free(x.id)) return false; const mu = _exMuscles_(x.exId); return !!mu && mu.pola === s.f; }) || null;
    if (!g && s.c !== 'isolasi') g = ok.find(function(x) { return free(x.id) && x.pola === s.c; }) || null;
    return g;
  }
  const list = s[ctx.prof] || [];
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (ch[1] > ctx.rank || _exLibOff_(ch[0]) || !free(ch[0].indexOf('gym:') === 0 ? ch[0] : 'lib:' + ch[0])) continue;
    if (ch[0].indexOf('gym:') === 0) {
      const row = (ctx.all || []).find(function(x) { return x.id === ch[0]; });
      if (!row || (row.hindari || []).some(function(t) { return ctx.avoid.indexOf(t) !== -1; })) continue;
      return row;
    }
    // Gerakan pustaka yang punya baris katalog ikut aturan Hindari Bila baris itu (mis. hamil).
    const twin = (ctx.all || []).find(function(x) { return x.exId === ch[0]; });
    if (twin && (twin.hindari || []).some(function(t) { return ctx.avoid.indexOf(t) !== -1; })) continue;
    return _tplLibEx_(ch[0], ch[2], s);
  }
  return null;
}

/**
 * Template → hari dengan gerakan terpilih (set blok 1 dari template). Gerakan yang sama dua kali di satu hari digabung
 * (setnya dijumlah, maks PGEN.maxSetsPerExercise). → { days:[{hari, items:[{ex, pola, iso, sets, cardioMin, kind, code}]}], dropped:[…] }
 */
function _tplResolve_(t, ctx) {
  const dropped = [];
  const days = t.d.map(function(day) {
    const items = [], used = {};
    day[1].forEach(function(sl) {
      const code = sl[0], n = Number(sl[1]) || 1, s = _tplSlot_(code);
      const ex = _tplResolveSlot_(code, ctx, used);
      if (ex) used[ex.id] = true;
      if (!ex) { dropped.push({ hari: day[0], slot: code, pola: s ? s.c : '' }); return; }
      if (s.c === 'kardio') { items.push({ ex: ex, pola: 'kardio', iso: false, sets: 1, cardioMin: n, kind: s.kind || 'steady', code: code }); return; }
      const same = items.find(function(it) { return it.ex.id === ex.id; });
      if (same) { same.sets = Math.min(PGEN.maxSetsPerExercise, same.sets + n); return; }
      items.push({ ex: ex, pola: s.c, iso: s.r !== 'compound', sets: Math.min(PGEN.maxSetsPerExercise, n), code: code });
    });
    return { hari: day[0], items: items };
  });
  return { days: days, dropped: dropped };
}

/** Hari terpilih → bentuk _parseProgramDays_ (dosis dari _pgenDose_; hari "Volume" template undulasi memakai dosis otot). */
function _tplFormat_(days, level, goal, light, t) {
  return days.map(function(d) {
    const g = t && t.undulate && /volume/i.test(d.hari) ? 'otot' : goal;
    return { hari: d.hari, items: d.items.map(function(it) {
      if (it.pola === 'kardio' || it.ex.pola === 'kardio') {
        const interval = it.kind === 'interval' && !light;
        return { gerakan: it.ex.nama, exId: it.ex.exId || '', set: 1, jenis: 'waktu', repMin: (it.cardioMin || 10) * 60, catatan: interval ? TPL_INTERVAL_NOTE : TPL_STEADY_NOTE };
      }
      const dz = _pgenDose_(it.ex, level, g, light, it.iso);
      return { gerakan: it.ex.nama, exId: it.ex.exId || '', set: it.sets, jenis: it.ex.jenis === 'badan' ? 'badan' : 'beban', repMin: dz.repMin, repMax: dz.repMax, rest: dz.rest,
        catatan: 'Leave ' + dz.rir + ' reps in reserve. Full range of motion.' + (it.ex.unilateral ? ' Sets count per side.' : '') };
    }) };
  }).filter(function(d) { return d.items.length; });
}

/** Set fractional per otot per minggu, set langsung per otot, menit per hari. */
function _tplStats_(days, level, goal, light) {
  const volume = _pgenVolume_(days);
  const direct = {};
  days.forEach(function(d) { d.items.forEach(function(it) { if (it.pola === 'kardio') return; it.ex.utama.forEach(function(m) { direct[m] = (direct[m] || 0) + it.sets; }); }); });
  const minutes = days.map(function(d) { return _pgenMinutes_({ items: d.items.map(function(it) { return Object.assign({}, it, { ex: it.pola === 'kardio' ? Object.assign({}, it.ex, { pola: 'kardio' }) : it.ex }); }) }, level, goal, light); });
  const round = function(o) { const r = {}; Object.keys(o).sort().forEach(function(k) { r[k] = Math.round(o[k] * 10) / 10; }); return r; };
  return { volume: round(volume), direct: direct, minutes: minutes, maxExercises: Math.max.apply(null, days.map(function(d) { return d.items.filter(function(it) { return it.pola !== 'kardio'; }).length; }).concat([0])) };
}

/**
 * Murni: pilih template untuk program otomatis (Template.md §3). c = { level, light, special:[hamil|remaja|lansia],
 * rumahan, goal, days, focus, durasi, prof }. → template atau null (generator lama dipakai).
 */
function _tplPick_(c) {
  const level = c.light ? 'pemula-banget' : c.level;
  const special = TPL_SPECIAL.filter(function(f) { return (c.special || []).indexOf(f) !== -1; });
  let list = _tplList_().filter(function(t) {
    if (_tplProfilesOf_(t).indexOf(c.prof) === -1) return false;
    const tf = t.flags || [];
    if (tf.indexOf('minimal') !== -1 && !(Number(c.durasi) > 0 && Number(c.durasi) <= 30)) return false;   // dosis minimal hanya untuk sesi ≤ 30 menit
    const ts = tf.filter(function(f) { return TPL_SPECIAL.indexOf(f) !== -1; });
    if (special.length) return ts.length > 0 && ts.some(function(f) { return special.indexOf(f) !== -1; });
    if (ts.length) return false;
    if (tf.indexOf('rumahan') !== -1 && !c.rumahan) return false;
    return true;
  });
  if (special.length) {   // kelompok khusus: prioritas hamil > remaja > lansia; hari terdekat ke bawah
    const f = special.find(function(x) { return list.some(function(t) { return (t.flags || []).indexOf(x) !== -1; }); });
    list = list.filter(function(t) { return (t.flags || []).indexOf(f) !== -1; });
  } else {
    let r = _tplRank_(level);
    let lv = [];
    while (r >= 0 && !lv.length) { const L = GYM_LEVELS[r]; lv = list.filter(function(t) { return t.level === L; }); r--; }
    list = lv;
    if (c.rumahan && list.some(function(t) { return (t.flags || []).indexOf('rumahan') !== -1; })) list = list.filter(function(t) { return (t.flags || []).indexOf('rumahan') !== -1; });
    const goals = [c.goal].concat(c.goal === 'kekuatan' || c.goal === 'fatloss' ? ['otot'] : [], ['bugar', 'otot']);
    for (let i = 0; i < goals.length; i++) { const gl = list.filter(function(t) { return t.goal === goals[i]; }); if (gl.length) { list = gl; break; } }
  }
  const want = Number(c.days) || 2;
  const fit = list.filter(function(t) { return t.days <= want; });
  if (!fit.length) return null;
  const best = Math.max.apply(null, fit.map(function(t) { return t.days; }));
  list = fit.filter(function(t) { return t.days === best; });
  const focus = c.focus || [];
  if (focus.length) {
    const ff = list.filter(function(t) { return (t.focus || []).some(function(m) { return focus.indexOf(m) !== -1; }); });
    list = ff.length ? ff : list.filter(function(t) { return !(t.focus || []).length; }).concat(ff);
  } else {
    const nf = list.filter(function(t) { return !(t.focus || []).length; });
    if (nf.length) list = nf;
  }
  const size = function(t) { return Math.max.apply(null, t.d.map(function(d) { return d[1].filter(function(s) { return _tplSlot_(s[0]).c !== 'kardio'; }).length; })); };
  list.sort(function(a, b) { return size(a) - size(b); });
  return list[0] || null;
}

/** Satu kalimat "kenapa" untuk template terpilih (bahasa Inggris seperti why generator). */
function _tplWhy_(t, c) {
  const bits = [];
  if ((c.special || []).length) bits.push('built for ' + (t.flags || []).filter(function(f) { return TPL_SPECIAL.indexOf(f) !== -1; }).join(', ').replace('lansia', 'older adults').replace('remaja', 'teens').replace('hamil', 'pregnancy'));
  else bits.push('matches your level, goal and ' + t.days + ' days a week');
  return 'Template: ' + t.title + ' — ' + bits.join('; ') + (t.src && t.src.length ? ' [' + t.src.join('][') + ']' : '') + ' (docs/gerakan/Template.md).';
}

// ── Admin ─────────────────────────────────────────────────────────────────────

/** Ringkasan satu template (tanpa hari) untuk daftar. */
function _tplMeta_(t) {
  return { id: t.id, title: t.title, level: t.level, goal: t.goal, days: t.days, flags: t.flags || [], equip: _tplProfilesOf_(t), focus: t.focus || [],
    src: t.src || [], note: t.note || '', check: !!t.check, exercises: t.d.reduce(function(a, d) { return Math.max(a, d[1].filter(function(s) { return _tplSlot_(s[0]).c !== 'kardio'; }).length); }, 0) };
}

/** Pratinjau satu template untuk satu profil alat: hari dengan dosis, set per otot, menit, yang tidak ada alatnya. */
function _tplPreview_(t, prof, light) {
  const all = _gymCatalog_();
  const avoid = (t.flags || []).indexOf('hamil') !== -1 ? ['hamil'] : [];
  const ctx = { prof: prof, rank: _tplRank_(t.level), all: all, eligible: _pgenEligible_(all, t.level, avoid), avoid: avoid, tukar: {} };
  const r = _tplResolve_(t, ctx);
  const lt = !!light || (t.flags || []).some(function(f) { return TPL_SPECIAL.indexOf(f) !== -1; });
  const st = _tplStats_(r.days, t.level, t.goal, lt);
  return { id: t.id, equip: prof, days: _tplFormat_(r.days, t.level, t.goal, lt, t), dropped: r.dropped, volume: st.volume, minutes: st.minutes, light: lt };
}

function _tplProfileOk_(t, equip) {
  const prof = String(equip || '').trim() || _tplEquipDefault_();
  if (TPL_PROFILES.indexOf(prof) === -1) throw new Error('Pilihan alat tidak dikenal.');
  if (_tplProfilesOf_(t).indexOf(prof) === -1) throw new Error('Template ini tidak tersedia untuk pilihan alat itu.');
  return prof;
}

/** Admin: daftar Template XNK (+ pratinjau bila opts.id). Coach boleh melihat (COACH_FNS). */
function getXnkTemplates(token, opts) {
  requireAdmin_(token);
  opts = opts || {};
  const out = { templates: _tplList_().map(_tplMeta_), equip: _tplEquipDefault_(), explore: _tplExploreOn_(), profiles: TPL_PROFILES.slice() };
  if (opts.id) {
    const t = _tplById_(opts.id);
    if (!t) throw new Error('Template tidak ditemukan.');
    out.preview = _tplPreview_(t, _tplProfileOk_(t, opts.equip), false);
  }
  return out;
}

/** Admin: pakai Template XNK untuk satu klien (Sumber = tpl:<id>). Program yang ada hanya diganti dengan opts.replace. */
function applyXnkTemplate(token, memberId, id, equip, opts) {
  requireAdmin_(token);
  opts = opts || {};
  const m = _memberRowOrThrow_(memberId);
  const mid = String(m.row[0]).trim();
  const t = _tplById_(id);
  if (!t) throw new Error('Template tidak ditemukan.');
  const prof = _tplProfileOk_(t, equip);
  const cur = _programDays_(mid);
  if (cur.days.length && !opts.replace) throw new Error('Klien sudah punya program. Konfirmasi untuk menggantinya.');
  const light = _pgSafetyFor_(m.row).light;
  const pv = _tplPreview_(t, prof, light);
  if (!pv.days.length) throw new Error('Tidak ada alat untuk template ini.');
  _programWrite_(mid, null, pv.days, { sumber: 'tpl:' + t.id });
  _kabarProgram_(mid, cur.days, pv.days);   // Fase AS
  return _bumpAfter_(mid, Object.assign(getMemberProgram(token, mid), { template: { id: t.id, title: t.title, equip: prof }, dropped: pv.dropped }));
}

/** Admin (pemilik): salin Template XNK jadi template coach biasa (bisa diubah, tanpa tautan balik). */
function copyXnkTemplate(token, id, equip, name) {
  requireAdmin_(token);
  const t = _tplById_(id);
  if (!t) throw new Error('Template tidak ditemukan.');
  const pv = _tplPreview_(t, _tplProfileOk_(t, equip), false);
  if (!pv.days.length) throw new Error('Tidak ada alat untuk template ini.');
  return _bumpAfter_('*', saveProgramTemplate(token, String(name || '').trim() || t.title, pv.days));
}

/** Admin (pemilik): pengaturan Template XNK — profil alat bawaan dan tampil di Jelajahi klien (mati bawaan, aturan 5). */
function saveXnkTemplateSettings(token, s) {
  requireAdmin_(token);
  s = s || {};
  const props = PropertiesService.getScriptProperties();
  if (s.equip !== undefined) {
    if (TPL_PROFILES.indexOf(String(s.equip)) === -1) throw new Error('Pilihan alat tidak dikenal.');
    if (s.equip === 'katalog') props.deleteProperty(TPL_EQUIP_PROP); else props.setProperty(TPL_EQUIP_PROP, String(s.equip));
  }
  if (s.explore !== undefined) { if (s.explore) props.setProperty(TPL_EXPLORE_PROP, 'true'); else props.deleteProperty(TPL_EXPLORE_PROP); }
  return _bumpAfter_('*', { equip: _tplEquipDefault_(), explore: _tplExploreOn_() });   // Jelajahi semua klien
}

// ── Jelajahi klien ────────────────────────────────────────────────────────────

/** Template XNK untuk Jelajahi satu klien (hanya bila pemilik menyalakannya): level klien, kelompok khusus klien. */
function _tplExploreFor_(row) {
  if (!row || !_tplExploreOn_()) return [];
  const p = _pgProfileFrom_(row), safety = _pgSafetyFor_(row);
  const flags = _lvFlags_(row);
  const special = TPL_SPECIAL.filter(function(f) { return flags.indexOf(f) !== -1; });
  const level = safety.light ? 'pemula-banget' : (p.level || 'pemula');
  const prof = _tplEquipDefault_();
  return _tplList_().filter(function(t) {
    const ts = (t.flags || []).filter(function(f) { return TPL_SPECIAL.indexOf(f) !== -1; });
    if (special.length ? !ts.some(function(f) { return special.indexOf(f) !== -1; }) : (ts.length || t.level !== level)) return false;
    if ((t.flags || []).indexOf('rumahan') !== -1 && flags.indexOf('rumahan') === -1) return false;
    return _tplProfilesOf_(t).indexOf(flags.indexOf('rumahan') !== -1 && (t.flags || []).indexOf('rumahan') !== -1 ? 'badan' : prof) !== -1;
  }).map(function(t) {
    const pv = _tplPreview_(t, flags.indexOf('rumahan') !== -1 && (t.flags || []).indexOf('rumahan') !== -1 ? 'badan' : prof, safety.light);
    return { name: t.title, xnk: t.id, level: t.level, goal: t.goal, src: t.src || [], note: t.note || '', days: pv.days };
  }).filter(function(t) { return t.days.length; });
}

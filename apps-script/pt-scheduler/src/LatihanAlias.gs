// Fase U (T-1603): otot untuk gerakan yang diketik manual di log latihan, dan nama manual yang sama dengan pustaka.
// Semua terjadi SAAT BACA: baris WorkoutLog / ProgramItems tidak pernah ditulis ulang.
// Urutan: (1) nama persis sama dengan gerakan pustaka (setelah _exNorm_) → digabung ke Exercise ID itu (riwayat, PR,
// saran beban jadi satu); (2) alias yang disimpan coach (sheet ExerciseAlias); (3) tebakan otot dari kata kunci
// (_exGuessMuscles_) — tebakan hanya mengisi bagian tubuh/otot yang kosong, tidak pernah menggabung riwayat.
// Data pustaka: EX_LIB_ di LatihanData.gs (dibangkitkan tools/exercise-names.js).

const EX_TARGETS = ['abs', 'quads', 'lats', 'calves', 'pectorals', 'glutes', 'hamstrings', 'adductors', 'abductors', 'triceps', 'biceps',
  'delts', 'forearms', 'traps', 'upper back', 'spine', 'serratus anterior', 'levator scapulae', 'cardiovascular system'];
const EX_TARGET_PART = { abs: 'waist', quads: 'upper legs', lats: 'back', calves: 'lower legs', pectorals: 'chest', glutes: 'upper legs',
  hamstrings: 'upper legs', adductors: 'upper legs', abductors: 'upper legs', triceps: 'upper arms', biceps: 'upper arms', delts: 'shoulders',
  forearms: 'lower arms', traps: 'back', 'upper back': 'back', spine: 'back', 'serratus anterior': 'chest', 'levator scapulae': 'neck',
  'cardiovascular system': 'cardio' };
const EX_ALIAS_HEADERS = ['Kunci', 'Nama', 'Exercise ID', 'Body Part', 'Target', 'Diubah Pada'];
const EX_ALIAS_MAX = 300;

// Ejaan yang disamakan sebelum dibandingkan (kata per kata).
const EX_NORM_WORDS = { kabel: 'cable', mesin: 'machine', lever: 'machine', leverage: 'machine', sled: 'machine', db: 'dumbbell', dumbel: 'dumbbell',
  bb: 'barbell', barbel: 'barbell', pushup: 'push up', pushups: 'push up', pullup: 'pull up', pullups: 'pull up', situp: 'sit up', situps: 'sit up',
  chinup: 'chin up', pulldowns: 'pulldown', rows: 'row', curls: 'curl', raises: 'raise', presses: 'press', extensions: 'extension', squats: 'squat',
  lunges: 'lunge', crunches: 'crunch', flyes: 'fly', flys: 'fly', flies: 'fly', thrusts: 'thrust', ups: 'up', deadlifts: 'deadlift', dips: 'dip' };

/** Murni: kunci pembanding nama gerakan (huruf kecil, tanpa tanda baca, sinonim alat, urutan kata tidak berpengaruh). */
function _exNorm_(name) {
  let s = String(name == null ? '' : name).toLowerCase().replace(/в°/g, '°');
  s = s.replace(/\bpull\s+down\b/g, 'pulldown').replace(/\bpush-?\s*ups?\b/g, 'push up').replace(/\bpull-?\s*ups?\b/g, 'pull up')
    .replace(/\bsit-?\s*ups?\b/g, 'sit up').replace(/\bchin-?\s*ups?\b/g, 'chin up').replace(/\bt-?\s*bar\b/g, 'tbar');
  s = s.replace(/[^a-z0-9°]+/g, ' ').trim();
  if (!s) return '';
  const words = {};
  s.split(' ').forEach(function(w) { String(EX_NORM_WORDS[w] || w).split(' ').forEach(function(x) { if (x) words[x] = true; }); });
  return Object.keys(words).sort().join(' ');
}

let _exLibIndex_ = null;
/** Indeks pustaka: kunci _exNorm_ (nama tampilan dan mentah) → id; kunci yang dipakai dua gerakan berbeda dibuang (ambigu). */
function _exLibIdx_() {
  if (_exLibIndex_) return _exLibIndex_;
  const byKey = {}, meta = {};
  (typeof EX_LIB_ === 'undefined' ? [] : EX_LIB_).forEach(function(x) {
    meta[x[0]] = { n: x[1], b: x[3], t: x[4], h: x[5] || '', p: x[6] || '', mu: x[7] ? String(x[7]).split(',') : [], he: x[8] ? String(x[8]).split(',') : [], a: x[9] || '', q: x[10] || '' };
    if (x[5]) return;   // T-1635: duplikat tersembunyi memakai nama gerakan utamanya; nama itu tetap milik gerakan utama
    [x[1], x[2]].forEach(function(nm) {
      const k = _exNorm_(nm);
      if (!k) return;
      if (byKey[k] === undefined) byKey[k] = x[0]; else if (byKey[k] !== x[0]) byKey[k] = null;
    });
  });
  _exLibIndex_ = _xlApplyIdx_({ byKey: byKey, meta: meta });   // T-3554: nama baru / sembunyi dari Content Manager
  return _exLibIndex_;
}
/** Gerakan yang disembunyikan Content Manager: tidak ditawarkan lagi (cari, tukar, template); program dan riwayat tetap. */
function _exLibOff_(id) { const m = _exLibIdx_().meta[id]; return !!(m && m.off); }

// Tebakan otot dari kata kunci, urut dari yang paling spesifik. Diuji di tests/exercise-alias.test.js.
const EX_GUESS_RULES = [
  [/\b(treadmill|run|running|jog|jogging|lari|bike|cycling|sepeda|elliptical|stepper|stairmaster|walk|walking|jalan|rowing machine|ergometer|skierg|jump rope|skipping)\b/, 'cardiovascular system'],
  [/\b(calf|calves|betis)\b/, 'calves'],
  [/\b(hip thrust|glute bridge|bridge|glute|glutes|bokong|donkey kick|frog pump)\b/, 'glutes'],
  [/\babduct/, 'abductors'],
  [/\badduct/, 'adductors'],
  [/\b(leg curl|hamstring|hamstrings|rdl|romanian|stiff leg|good morning|nordic)\b/, 'hamstrings'],
  [/\b(squat|leg press|lunge|split squat|step up|leg extension|sissy|hack|wall sit|paha)\b/, 'quads'],
  [/\b(deadlift)\b/, 'glutes'],
  [/\b(back extension|hyperextension|superman)\b/, 'spine'],
  [/\b(rear delt|reverse fly|face pull)\b/, 'delts'],
  [/\b(shrug)\b/, 'traps'],
  [/\b(pulldown|pull down|pull up|chin up|lat|lats|straight arm|pullover)\b/, 'lats'],
  [/\b(row|rowing|dayung|punggung)\b/, 'upper back'],
  [/\b(tricep|triceps|pushdown|push down|skull|kickback|french press|close grip bench)\b/, 'triceps'],
  [/\b(curl|bicep|biceps|preacher|hammer)\b/, 'biceps'],
  [/\b(shoulder press|overhead press|military|lateral raise|side raise|front raise|arnold|upright row|bahu|delt|delts)\b/, 'delts'],
  [/\b(bench|chest|dada|push up|fly|pec|dip|dips|crossover)\b/, 'pectorals'],
  [/\b(crunch|sit up|plank|abs|perut|leg raise|knee raise|twist|dead bug|hollow|ab wheel|rollout|mountain climber|v up|bicycle)\b/, 'abs'],
  [/\b(wrist|forearm|grip|farmer)\b/, 'forearms'],
];

/** Murni: tebak otot target dan bagian tubuh dari nama gerakan bebas; null bila tidak ada kata kunci yang cocok. */
function _exGuessMuscles_(name) {
  const s = ' ' + String(name == null ? '' : name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  for (let i = 0; i < EX_GUESS_RULES.length; i++) {
    if (EX_GUESS_RULES[i][0].test(s)) { const t = EX_GUESS_RULES[i][1]; return { target: t, bodyPart: EX_TARGET_PART[t] }; }
  }
  return null;
}

/** T-2913: otot utama / pendukung gerakan pustaka (duplikat → gerakan utamanya); null bila tidak dikenal. */
function _exMuscles_(exId) {
  const meta = _exLibIdx_().meta;
  let m = meta[String(exId || '').trim()];
  if (m && m.h && meta[m.h]) m = meta[m.h];
  if (!m || !m.mu.length) return null;
  return { utama: m.mu.slice(), pendukung: m.he.slice(), pola: m.p };
}

// ── T-2960: pencocok nama bebas → gerakan pustaka (salah ketik, kata Indonesia, urutan kata, alat) ──────────────
// Murni dan deterministik. "yakin" hanya bila skor tinggi DAN jelas di atas calon kedua; alat yang berbeda tidak pernah yakin.
const EX_MATCH = { sure: 0.8, gap: 0.12, loose: 0.5 };
const EX_EQUIP_WORDS = { barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', smith: 'smith machine', band: 'band',
  kettlebell: 'kettlebell', kb: 'kettlebell', ez: 'ez barbell', trap: 'trap bar', karet: 'band', bodyweight: 'body weight', badan: 'body weight' };
const EX_ITEM_EQUIP = { 'barbell': 'barbell', 'olympic barbell': 'barbell', 'ez barbell': 'ez barbell', 'trap bar': 'trap bar', 'dumbbell': 'dumbbell',
  'cable': 'cable', 'leverage machine': 'machine', 'sled machine': 'machine', 'smith machine': 'smith machine', 'band': 'band', 'resistance band': 'band',
  'kettlebell': 'kettlebell', 'body weight': 'body weight' };
// Kata Indonesia yang sering diketik coach → kata nama pustaka (selain kata cari `a`).
const EX_ID_WORDS = { jongkok: 'squat', tekan: 'press', dorong: 'press', tarik: 'pull', dayung: 'row', angkat: 'raise', samping: 'lateral', depan: 'front',
  dada: 'chest', bahu: 'shoulder', kaki: 'leg', betis: 'calf', perut: 'crunch', papan: 'plank', duduk: 'seated', berdiri: 'standing', miring: 'incline' };

// Alat yang jarang dimaksud bila coach tidak menyebut alat.
const EX_RARE_EQUIP = { 'smith machine': 1, 'band': 1, 'ez barbell': 1, 'trap bar': 1, 'kettlebell': 1 };
// Salah ketik yang sering (kata pendek di bawah 5 huruf tidak ikut pencocokan longgar _exLev1_).
const EX_TYPO_WORDS = { cabel: 'cable', kable: 'cable', dumbell: 'dumbbell', dumbel: 'dumbbell', barbel: 'barbell', pres: 'press', pressa: 'press',
  pulldwon: 'pulldown', puldown: 'pulldown', squad: 'squat', skuat: 'squat', deadlif: 'deadlift', lunge: 'lunge', lunges: 'lunge', curls: 'curl', rows: 'row' };
// Frasa Indonesia → nama pustaka, dipakai sebelum kata per kata ("angkat panggul" bukan "raise").
const EX_ID_PHRASES = [['angkat panggul', 'hip thrust'], ['angkat pinggul', 'hip thrust'], ['jembatan panggul', 'glute bridge'], ['angkat betis', 'calf raise'],
  ['angkat kaki', 'leg raise'], ['tekuk kaki', 'leg curl'], ['luruskan kaki', 'leg extension'], ['tarik ke bawah', 'pulldown'], ['tarik bawah', 'pulldown'],
  ['push up lutut', 'kneeling push up'], ['pushup lutut', 'kneeling push up'], ['lari di tempat', 'run'], ['rdl', 'romanian deadlift'], ['sldl', 'stiff leg deadlift'], ['ohp', 'overhead press'], ['jalan cepat', 'brisk walk']];

function _exLev1_(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 5) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}

let _exMatchIdx_ = null;
function _exMatchIndex_() {
  if (_exMatchIdx_) return _exMatchIdx_;
  const list = [];
  (typeof EX_LIB_ === 'undefined' ? [] : EX_LIB_).forEach(function(x) {
    if (x[5]) return;
    // Tiap nama (tampilan, mentah) dinilai sendiri, supaya kata tambahan di nama mentah tidak menurunkan skor.
    const ns = [x[1], x[2]].map(function(nm) {
      const seen = {};
      return _exNorm_(nm).split(' ').filter(function(w) { if (!w || EX_EQUIP_WORDS[w] || seen[w] || /^\d+°?$/.test(w)) return false; seen[w] = true; return true; });
    }).filter(function(w) { return w.length; });
    const alias = {};
    String(x[9] || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function(w) { if (w.length > 2) alias[w] = true; });
    list.push({ id: x[0], ns: ns, a: alias, eq: '' });
  });
  // Alat item dari nama tampilan "(Dumbbell)" atau kata alat di nama mentah.
  const eqOf = {};
  EX_LIB_.forEach(function(x) {
    const s = (String(x[1]) + ' ' + String(x[2])).toLowerCase();
    const m = /\(([^)]*)\)\s*$/.exec(String(x[1]));
    let e = m ? String(m[1]).toLowerCase() : '';
    if (e === 'machine' || /^\d+°$/.test(e)) e = 'machine';
    else if (e === 'ez bar') e = 'ez barbell';
    else if (e === 'smith machine') e = 'smith machine';
    else if (!EX_ITEM_EQUIP[e]) {
      // Tanpa kurung: kata alat di nama ("Seated Cable Row" = cable), lalu mesin / band, lalu berat badan.
      const hit = s.split(/[^a-z]+/).map(function(w) { return EX_EQUIP_WORDS[w]; }).filter(function(w) { return w && w !== 'body weight'; })[0];
      e = /\bsmith\b/.test(s) ? 'smith machine' : (hit || (/\b(lever|sled|machine)\b/.test(s) ? 'machine' : (e ? e : 'body weight')));
    }
    eqOf[x[0]] = EX_ITEM_EQUIP[e] || e;
  });
  list.forEach(function(it) { it.eq = eqOf[it.id] || ''; });
  _exMatchIdx_ = list;
  return list;
}

/** Murni: nama bebas → { id, score, sure, second } (id kosong bila tidak ada yang mirip). */
function _exMatch_(name) {
  let raw = ' ' + String(name == null ? '' : name).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  EX_ID_PHRASES.forEach(function(p) { raw = raw.split(' ' + p[0] + ' ').join(' ' + p[1] + ' '); });
  const qEq = {};
  let words = _exNorm_(raw).split(' ').filter(Boolean);
  words = words.map(function(w) { return EX_TYPO_WORDS[w] || EX_ID_WORDS[w] || w; });
  words = words.filter(function(w) { if (EX_EQUIP_WORDS[w]) { qEq[EX_EQUIP_WORDS[w]] = true; return false; } return !/^\d+°?$/.test(w); });
  const want = Object.keys(qEq);
  if (!words.length) return { id: '', score: 0, sure: false, second: 0 };
  let best = null, second = 0;
  _exMatchIndex_().forEach(function(it) {
    let score = 0;
    it.ns.forEach(function(iw) {
      let hit = 0;
      const used = {};
      words.forEach(function(w) {
        if (iw.indexOf(w) !== -1 && !used[w]) { hit += 1; used[w] = true; return; }
        const fz = iw.find(function(x) { return !used[x] && _exLev1_(w, x); });
        if (fz) { hit += 0.85; used[fz] = true; return; }
        if (it.a[w]) hit += 0.6;
      });
      score = Math.max(score, 2 * hit / (words.length + iw.length));
    });
    if (!score) return;
    if (want.length) score *= want.indexOf(it.eq) !== -1 ? 1 : 0.55;
    else if (EX_RARE_EQUIP[it.eq]) score *= 0.85;   // tanpa alat disebut: alat umum dulu ("leg press" bukan Smith)
    if (!best || score > best.score) { if (best) second = Math.max(second, best.score); best = { id: it.id, score: score }; }
    else if (score > second) second = score;
  });
  if (!best) return { id: '', score: 0, sure: false, second: 0 };
  const r = function(x) { return Math.round(x * 100) / 100; };
  const sure = best.score >= EX_MATCH.sure && best.score - second >= EX_MATCH.gap && (!want.length || want.indexOf((_exMatchIndex_().find(function(x) { return x.id === best.id; }) || {}).eq) !== -1);
  return { id: best.id, score: r(best.score), sure: sure, second: r(second) };
}

let _exMatchMemo_ = {};
function _exMatchCached_(name) {
  const k = _exNorm_(name);
  if (!k) return { id: '', score: 0, sure: false, second: 0 };
  if (!_exMatchMemo_[k]) _exMatchMemo_[k] = _exMatch_(name);
  return _exMatchMemo_[k];
}

let _exAliasMemo_ = null;
/** Alias coach: kunci _exNorm_ → { exId, bodyPart, target, nama }. */
function _exAliasMap_() {
  if (_exAliasMemo_) return _exAliasMemo_;
  const out = {};
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ExerciseAlias');
    if (sh && sh.getLastRow() >= 2) {
      sh.getDataRange().getValues().slice(1).forEach(function(r) {
        const k = String(r[0] || '').trim();
        if (k) out[k] = { nama: String(r[1] || ''), exId: String(r[2] || ''), bodyPart: String(r[3] || ''), target: String(r[4] || '') };
      });
    }
  } catch (e) {}
  _exAliasMemo_ = out;
  return out;
}

/**
 * Hasil gabungan untuk satu gerakan: { exId, bodyPart, target, src, like, score }. Hanya mengisi yang kosong.
 * src: ''|'pustaka' (nama persis)|'alias' (coach)|'cocok' (T-2961: pencocok yakin, digabung)|'mirip' (tidak digabung; otot dari
 * gerakan termirip `like`)|'tebakan' (kata kunci).
 */
function _exResolve_(exId, gerakan, bodyPart, target) {
  const idx = _exLibIdx_();
  let id = String(exId == null ? '' : exId).trim(), bp = String(bodyPart || ''), tg = String(target || ''), src = '', like = '', score = 0;
  if (!id) {
    const k = _exNorm_(gerakan);
    const lib = k ? idx.byKey[k] : null;
    const al = k && !lib ? _exAliasMap_()[k] : null;
    if (lib) { id = lib; src = 'pustaka'; }
    else if (al) {
      if (al.exId && idx.meta[al.exId]) id = al.exId;
      if (!bp) bp = al.bodyPart;
      if (!tg) tg = al.target;
      if (al.exId && idx.meta[al.exId]) like = al.exId;
      src = 'alias';
    } else if (k) {
      const mt = _exMatchCached_(gerakan);
      score = mt.score;
      if (mt.sure) { id = mt.id; src = 'cocok'; }
      else if (mt.id && mt.score >= EX_MATCH.loose && idx.meta[mt.id]) {
        like = mt.id;
        const lm = idx.meta[mt.id];
        if (!bp) bp = lm.b;
        if (!tg) tg = lm.mu[0] || lm.t;
        src = 'mirip';
      }
    }
  }
  // T-1638: GIF kedua untuk gerakan yang sama (duplikat tersembunyi) memakai Exercise ID gerakan utamanya, jadi riwayat,
  // rekor dan saran beban menyatu. Hanya saat baca; baris sheet tetap menyimpan ID aslinya.
  if (id && idx.meta[id] && idx.meta[id].h && idx.meta[idx.meta[id].h]) id = idx.meta[id].h;
  const m = id ? idx.meta[id] : null;
  if (m) { if (!bp) bp = m.b; if (!tg) tg = m.t; }
  if (!bp || !tg) {
    const g = _exGuessMuscles_(gerakan);
    if (g) { if (!bp) bp = g.bodyPart; if (!tg && (!m || !m.t)) tg = g.target; if (!src) src = 'tebakan'; }
  }
  return { exId: id, bodyPart: bp, target: tg, src: src, like: like || id, score: score };
}

/** Kunci riwayat setelah penggabungan (dipakai di baca dan di tulis-ulang satu hari). */
function _exKeyOf_(exId, gerakan) { return _workoutKey_(_exResolve_(exId, gerakan, '', '').exId, gerakan); }

/** Salinan baris WorkoutLog dengan Exercise ID / Body Part / Target terisi (G, I, J). Baris sheet tidak diubah. */
function _exResolveRow_(r) {
  const rid = String(r[6] || '').trim();
  if (rid && String(r[8] || '') && String(r[9] || '') && !((_exLibIdx_().meta[rid] || {}).h)) return r;
  const res = _exResolve_(r[6], r[7], r[8], r[9]);
  const c = r.slice();
  c[6] = res.exId; c[8] = res.bodyPart; c[9] = res.target;
  return c;
}

function _exAliasSheet_() { return getOrCreateSheet_('ExerciseAlias', EX_ALIAS_HEADERS); }

/**
 * Admin: semua nama gerakan manual (tanpa Exercise ID) di WorkoutLog, dengan hasil gabung/tebakan saat ini.
 * { items:[{ kunci, nama, sets, klien, terakhir, exId, bodyPart, target, src }], targets }. Tanpa data klien selain jumlah.
 */
function getManualExercises(token) {
  requireAdmin_(token);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('WorkoutLog');
  const by = {};
  if (sh && sh.getLastRow() >= 2) {
    sh.getDataRange().getValues().slice(1).forEach(function(r) {
      if (!r[0] || String(r[6] || '').trim() || !String(r[7] || '').trim()) return;
      const k = _exNorm_(r[7]);
      if (!k) return;
      const tgl = _isoDateCell_(r[2]);
      const it = by[k] || (by[k] = { kunci: k, nama: String(r[7]).trim(), sets: 0, members: {}, terakhir: '' });
      it.sets++;
      it.members[String(r[1]).trim()] = true;
      if (tgl >= it.terakhir) { it.terakhir = tgl; it.nama = String(r[7]).trim(); }
    });
  }
  const items = Object.keys(by).map(function(k) {
    const it = by[k], res = _exResolve_('', it.nama, '', '');
    const mm = _exMuscles_(res.like);
    return { kunci: k, nama: it.nama, sets: it.sets, klien: Object.keys(it.members).length, terakhir: it.terakhir,
      exId: res.exId, bodyPart: res.bodyPart, target: res.target, src: res.src,
      // T-2962: gerakan pustaka termirip (untuk "Terima"), skornya, dan ototnya.
      saran: res.like || '', saranNama: res.like && _exLibIdx_().meta[res.like] ? _exLibIdx_().meta[res.like].n : '', skor: res.score,
      yakin: res.src === 'cocok', utama: mm ? mm.utama : (res.target ? [res.target] : []), pendukung: mm ? mm.pendukung : [] };
  }).sort(function(a, b) { return b.sets - a.sets || (a.nama < b.nama ? -1 : 1); });
  return { items: items, targets: EX_TARGETS.slice() };
}

/**
 * Admin: simpan alias gerakan manual. list = [{ nama, exId?, target?, hapus? }] (maks 50 per panggilan).
 * exId = gerakan pustaka yang sama (riwayat digabung); tanpa exId cukup otot target. Bagian tubuh dihitung dari target/pustaka.
 */
function saveExerciseAlias(token, list) {
  requireAdmin_(token);
  if (!Array.isArray(list) || !list.length || list.length > 50) throw new Error('Daftar gerakan tidak valid.');
  const idx = _exLibIdx_();
  const clean = list.map(function(x) {
    const nama = String(x && x.nama || '').trim().slice(0, 80), kunci = _exNorm_(nama);
    if (!kunci) throw new Error('Nama gerakan wajib diisi.');
    if (x.hapus) return { kunci: kunci, hapus: true };
    const exId = String(x.exId || '').trim();
    if (exId && !idx.meta[exId]) throw new Error('Gerakan pustaka "' + exId + '" tidak ditemukan.');
    const target = String(x.target || '').trim();
    if (target && EX_TARGETS.indexOf(target) === -1) throw new Error('Otot "' + target + '" tidak dikenal.');
    if (!exId && !target) throw new Error('Pilih gerakan pustaka atau otot untuk "' + nama + '".');
    const m = exId ? idx.meta[exId] : null;
    const t = target || (m ? m.t : '');
    return { kunci: kunci, nama: nama, exId: exId, target: t, bodyPart: EX_TARGET_PART[t] || (m ? m.b : '') };
  });
  _locked_(function() {
    const sh = _exAliasSheet_();
    const rows = sh.getDataRange().getValues();
    const at = {};
    for (let i = 1; i < rows.length; i++) at[String(rows[i][0])] = i + 1;
    const now = new Date().toISOString();
    const dels = [];
    let count = rows.length - 1;
    clean.forEach(function(c) {
      if (c.hapus) { if (at[c.kunci]) dels.push(at[c.kunci]); return; }
      const row = [c.kunci, c.nama, c.exId, c.bodyPart, c.target, now];
      if (at[c.kunci]) sh.getRange(at[c.kunci], 1, 1, row.length).setValues([row]);
      else {
        if (++count > EX_ALIAS_MAX) throw new Error('Maksimal ' + EX_ALIAS_MAX + ' alias gerakan.');
        _appendRow_(sh, row);
        at[c.kunci] = sh.getLastRow();
      }
    });
    dels.sort(function(a, b) { return b - a; }).forEach(function(r) { sh.deleteRow(r); });
  });
  _exAliasMemo_ = null;
  _bumpMember_('*');
  return getManualExercises(token);
}


/* Kartu bagikan (Phase T + T2 + T3). Gambar dan video dibuat di browser (Canvas) dan tidak pernah diunggah.
   App.html memanggil window.shareOpen(kind, src, opts); src berisi data yang sudah dihitung server.
   Periode lain (minggu, bulan, …) datang dari src.loadPeriod(period) → getMyShareData / getMemberShareData. */
(function () {
  'use strict';
  const W = 1080, GOLD = '#F5C400', GOLD2 = '#F59E0B';
  const SIZES = { story: 1920, portrait: 1350, kotak: 1080 };
  const PREF_KEY = 'xnk_share_prefs', NUDGE_KEY = 'xnk_share_nudge';
  const AXES = ['back', 'legs', 'chest', 'arms', 'core', 'shoulders'];
  const PART_GROUP = { 'back': 'back', 'upper legs': 'legs', 'lower legs': 'legs', 'chest': 'chest', 'shoulders': 'shoulders', 'neck': 'shoulders', 'waist': 'core', 'upper arms': 'arms', 'lower arms': 'arms' };
  const GROUP_PARTS = { back: ['back'], legs: ['upper legs', 'lower legs'], chest: ['chest'], shoulders: ['shoulders', 'neck'], core: ['waist'], arms: ['upper arms', 'lower arms'] };
  const MEASURES = ['berat', 'pinggang', 'perut', 'dada', 'lenganKanan', 'lenganKiri', 'pahaKanan', 'pahaKiri', 'pinggul'];
  const KINDS = ['latihan', 'exercises', 'record', 'progres', 'ukuran', 'konsistensi', 'badges', 'atlet', 'perjalanan', 'gizi', 'rekap', 'foto', 'badge'];
  const PERIOD_KINDS = { latihan: 1, exercises: 1, gizi: 1, ukuran: 1 };
  const PERIODS = ['hari', 'minggu', 'bulan', '3bulan'];

  // ── Bahasa kartu (EN bawaan, ID pilihan) ─────────────────────────────────────
  const L = {
    en: {
      dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      monLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      duration: 'Duration', volume: 'Volume', sets: 'Sets', reps: 'Reps', records: 'Records', exercises: 'Exercises', workouts: 'Workouts', sessions: 'Sessions',
      coachSessions: 'PT sessions', streak: 'Streak', bestStreak: 'Best streak', badges: 'Badges', thisMonth: 'This month', calories: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat',
      avgKcal: 'Avg calories', onTarget: 'On target', daysLogged: 'Days logged', mealDays: 'Meals logged', bestSet: 'Best set', e1rm: 'Est. 1RM', vsPrev: 'vs previous', improvement: 'Improvement',
      workout: 'Workout', myProgress: 'My progress', nutrition: 'Nutrition', newBadge: 'New badge', badgeWall: 'Badges', consistency: 'Consistency', body: 'Body', progressPics: 'Progress',
      monthlyRecap: 'Monthly recap', weeklyVolume: 'Weekly volume', week: 'week', weeks: 'weeks', wk: 'wk', days: 'days', more: 'more', of: 'of', coachedBy: 'Coached by', before: 'Before', after: 'After',
      today: 'Today', thisWeek: 'This week', thisMonthP: 'This month', last3: 'Last 3 months', perDay: '/day', sessionsPerWeek: 'Sessions per week', dailyKcal: 'Calories per day',
      vs: { session: 'vs last session', minggu: 'vs last week', bulan: 'vs last month', '3bulan': 'vs previous 3 months', day: 'vs day before', month: 'vs last month' }, sinceStart: 'since start', ofTarget: 'of target', pickPhoto: 'Pick a photo', noData: 'No data yet',
      parts: { back: 'Back', legs: 'Legs', chest: 'Chest', arms: 'Arms', core: 'Core', shoulders: 'Shoulders' },
      m: { berat: 'Weight', pinggang: 'Waist', perut: 'Belly', dada: 'Chest', lenganKanan: 'Right arm', lenganKiri: 'Left arm', pahaKanan: 'Right thigh', pahaKiri: 'Left thigh', pinggul: 'Hips' },
      badge: { sesi: n => n + ' sessions', streak: n => n + '-week streak', catat: n => n + ' days logged', pr: n => n === 1 ? 'First PR' : n + ' PRs' }
    },
    id: {
      dow: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'], mon: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
      monLong: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
      duration: 'Durasi', volume: 'Volume', sets: 'Set', reps: 'Rep', records: 'Rekor', exercises: 'Gerakan', workouts: 'Latihan', sessions: 'Sesi',
      coachSessions: 'Sesi PT', streak: 'Streak', bestStreak: 'Streak terbaik', badges: 'Badge', thisMonth: 'Bulan ini', calories: 'Kalori', protein: 'Protein', carbs: 'Karbo', fat: 'Lemak',
      avgKcal: 'Rata-rata kalori', onTarget: 'Sesuai target', daysLogged: 'Hari dicatat', mealDays: 'Makan dicatat', bestSet: 'Set terbaik', e1rm: 'Estimasi 1RM', vsPrev: 'vs sebelumnya', improvement: 'Peningkatan',
      workout: 'Latihan', myProgress: 'Progresku', nutrition: 'Gizi', newBadge: 'Badge baru', badgeWall: 'Badge', consistency: 'Konsistensi', body: 'Tubuh', progressPics: 'Progres',
      monthlyRecap: 'Rekap bulanan', weeklyVolume: 'Volume per minggu', week: 'minggu', weeks: 'minggu', wk: 'mgg', days: 'hari', more: 'lagi', of: 'dari', coachedBy: 'Dilatih oleh', before: 'Sebelum', after: 'Sesudah',
      today: 'Hari ini', thisWeek: 'Minggu ini', thisMonthP: 'Bulan ini', last3: '3 bulan terakhir', perDay: '/hari', sessionsPerWeek: 'Sesi per minggu', dailyKcal: 'Kalori per hari',
      vs: { session: 'vs sesi lalu', minggu: 'vs minggu lalu', bulan: 'vs bulan lalu', '3bulan': 'vs 3 bulan sebelumnya', day: 'vs hari sebelumnya', month: 'vs bulan lalu' }, sinceStart: 'sejak awal', ofTarget: 'dari target', pickPhoto: 'Pilih foto', noData: 'Belum ada data',
      parts: { back: 'Punggung', legs: 'Kaki', chest: 'Dada', arms: 'Lengan', core: 'Perut', shoulders: 'Bahu' },
      m: { berat: 'Berat', pinggang: 'Pinggang', perut: 'Perut', dada: 'Dada', lenganKanan: 'Lengan kanan', lenganKiri: 'Lengan kiri', pahaKanan: 'Paha kanan', pahaKiri: 'Paha kiri', pinggul: 'Pinggul' },
      badge: { sesi: n => n + ' sesi', streak: n => 'Streak ' + n + ' minggu', catat: n => n + ' hari dicatat', pr: n => n === 1 ? 'Rekor pertama' : n + ' rekor' }
    }
  };
  let T = L.en;

  // ── Pilihan tampilan (perangkat ini saja) ────────────────────────────────────
  const PRESETS = {
    minimal: { style: 'teks', align: 'tengah', scale: 'm', corner: 'bulat', frame: false, graphNone: true },
    bold: { style: 'teks', align: 'kiri', scale: 'l', corner: 'bulat', frame: false, graphNone: true },
    strava: { style: 'grafik', align: 'kiri', scale: 'm', corner: 'bulat', frame: false },
    hevy: { style: 'gelap', align: 'kiri', scale: 'm', corner: 'bulat', frame: false },
    polos: { style: 'terang', align: 'kiri', scale: 'm', corner: 'kotak', frame: true }
  };
  const DEF = { v: 2, preset: 'strava', style: 'grafik', size: 'story', ink: 'putih', align: 'kiri', pos: 'bawah', scale: 'm', corner: 'bulat', frame: false, lang: 'en', name: null, fmt: 'png', anim: 'minimal', dur: 6, fx: 'polos',
    foot: { date: true, logo: true, me: false, coach: true, coachPic: false, qr: false }, k: {} };
  const KDEF = { order: [], off: [], graph: '', period: 'hari', cmp: 'prev', body: false, measures: [], bodyVal: false, hideKg: false, title: '', blur: 'none', blurH: 24 };
  let P = null;
  function loadPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) {}
    const out = JSON.parse(JSON.stringify(DEF));
    if (p.v !== 2) {   // pilihan lama (Phase T): gaya, ukuran, warna, posisi, nama
      ['style', 'size', 'ink', 'pos'].forEach(function (k) { if (p[k]) out[k] = p[k]; });
      if (p.name != null) out.name = p.name;
      if (out.style === 'foto') out.style = 'grafik';
      return out;
    }
    Object.keys(DEF).forEach(function (k) { if (p[k] != null) out[k] = k === 'foot' ? Object.assign(out.foot, p.foot) : p[k]; });
    if (out.style === 'foto') out.style = 'grafik';
    return out;
  }
  function hasPrefs() { try { return !!localStorage.getItem(PREF_KEY); } catch (e) { return false; } }
  function savePrefs() {
    try {
      const p = JSON.parse(JSON.stringify(P));
      if (st.src && st.src.admin) p.name = st.prevName;   // nama coach tidak menimpa nama klien di perangkat yang sama
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch (e) {}
  }
  // Satu objek per kartu yang sama terus (dulu tiap panggilan membuat objek baru, sehingga isian yang ditulis ke objek lama hilang).
  function kp(kind) {
    kind = kind || st.kind;
    const cur = P.k[kind];
    if (!cur || typeof cur !== 'object') { P.k[kind] = JSON.parse(JSON.stringify(KDEF)); return P.k[kind]; }
    Object.keys(KDEF).forEach(function (x) { if (cur[x] === undefined) cur[x] = Array.isArray(KDEF[x]) ? KDEF[x].slice() : KDEF[x]; });
    return cur;
  }

  // ── format ───────────────────────────────────────────────────────────────────
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => Number(v || 0).toLocaleString(P && P.lang === 'id' ? 'id-ID' : 'en-US', { maximumFractionDigits: d || 0 });
  const kg = v => num(Math.round(Number(v) * 10) / 10, 1);
  const iso = d => String(d || '').slice(0, 10);
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '±');
  function fmtDate(s) {
    const p = iso(s).split('-').map(Number); if (p.length !== 3 || !p[0]) return '';
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return T.dow[d.getUTCDay()] + ', ' + p[2] + ' ' + T.mon[p[1] - 1] + ' ' + p[0];
  }
  function fmtShort(s) { const p = iso(s).split('-').map(Number); return p[0] ? p[2] + ' ' + T.mon[p[1] - 1] : ''; }
  function fmtRange(a, b) { if (!a) return ''; if (a === b) return fmtDate(a); return fmtShort(a) + ' – ' + fmtShort(b) + ' ' + iso(b).slice(0, 4); }
  function fmtDur(sec) {
    const m = Math.round(Number(sec) / 60); if (!(m > 0)) return '';
    return m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'min';
  }
  function periodLabel(k) { return { hari: T.today, minggu: T.thisWeek, bulan: T.thisMonthP, '3bulan': T.last3 }[k] || ''; }

  // ── data kartu (hanya memilih dan memformat; angka sudah dihitung server) ─────
  function groupParts(day) {
    const o = {};
    ((day && day.items) || []).forEach(function (it) {
      const g = PART_GROUP[it.bodyPart]; if (!g) return;
      it.sets.forEach(function (s) { if (s.jenis !== 'w') o[g] = (o[g] || 0) + (Number(s.berat) || 0) * (Number(s.rep) || 0); });
    });
    return o;
  }
  function dayTotals(day) {
    let vol = 0, sets = 0, reps = 0, dur = 0;
    ((day && day.items) || []).forEach(function (it) { it.sets.forEach(function (s) { dur += Number(s.durasi) || 0; if (s.jenis === 'w') return; sets++; reps += Number(s.rep) || 0; vol += (Number(s.berat) || 0) * (Number(s.rep) || 0); }); });
    return { vol: Math.round(vol), sets: sets, reps: reps, dur: dur };
  }
  function bestSet(sets) {
    let best = null, be = -1;
    (sets || []).forEach(function (s) {
      if (s.jenis === 'w') return;
      const w = Number(s.berat) || 0, r = Number(s.rep) || 0;
      const e = w > 0 ? w * (1 + Math.min(r, 12) / 30) : r || (Number(s.durasi) || 0) / 60;
      if (e > be) { be = e; best = s; }
    });
    return best;
  }
  function setText(s, hideKg) {
    if (!s) return '';
    const w = Number(s.berat) || 0, r = Number(s.rep) || 0;
    if (w > 0 && r > 0) return hideKg ? '× ' + r : kg(w) + ' kg × ' + r;
    if (r > 0) return r + ' ' + T.reps.toLowerCase();
    if (Number(s.durasi) > 0) return fmtDur(s.durasi) || s.durasi + 's';
    return '';
  }
  function workoutDay(src) {
    const w = src.workout || {}, date = iso(src.date);
    const day = (w.days || []).find(d => d.tanggal === date) || (w.days || [])[0];
    const sess = (w.stats && w.stats.sessions) || [];
    const ses = sess.find(x => day && x.tanggal === day.tanggal) || {};
    const prev = day ? (sess.find(x => x.tanggal < day.tanggal && ses.hari && x.hari === ses.hari) || sess.find(x => x.tanggal < day.tanggal)) : null;
    return { w: w, day: day, ses: ses, prev: prev };
  }
  const stat = (id, l, v, x) => Object.assign({ id: id, l: l, v: v }, x || {});
  // Perbandingan: {prev:[sekarang, sebelumnya], pct:true} | start: teks | target: angka
  const cmpPrev = (cur, prev, pct, unit) => (prev == null || prev === '' || !isFinite(prev) ? null : { cur: Number(cur) || 0, prev: Number(prev) || 0, pct: !!pct, unit: unit || '' });
  function bodyText(m, ch, val, unit) {
    if (val != null && ch == null) return kg(val) + ' ' + unit;
    return sign(ch) + kg(Math.abs(ch)) + ' ' + unit;
  }
  function measureUnit(k) { return k === 'berat' ? 'kg' : 'cm'; }
  function bodyStats(src, k, per) {
    // per = data periode (server) atau null → perubahan sejak catatan pertama dari progress.summary
    const out = [], prog = src.progress || {};
    (k.measures.length ? k.measures : ['berat', 'pinggang']).forEach(function (m) {
      const unit = measureUnit(m);
      if (per && per.body && per.body[m]) {
        const b = per.body[m];
        if (k.bodyVal && b.last != null) out.push(stat('m:' + m, T.m[m], kg(b.last) + ' ' + unit, { cmp: { start: b.start && b.start.change != null ? bodyText(m, b.start.change, null, unit) : '' } }));
        else if (b.change != null) out.push(stat('m:' + m, T.m[m], bodyText(m, b.change, null, unit), { cmp: { start: b.start && b.start.change != null ? bodyText(m, b.start.change, null, unit) : '' } }));
        return;
      }
      const s = (prog.summary || {})[m];
      if (!s) return;
      if (k.bodyVal) out.push(stat('m:' + m, T.m[m], kg(s.last.nilai) + ' ' + unit, { cmp: { start: s.count >= 2 ? bodyText(m, s.change, null, unit) : '' } }));
      else if (s.count >= 2) out.push(stat('m:' + m, T.m[m], bodyText(m, s.change, null, unit)));
    });
    return out;
  }
  function measureSeries(src, m, per) {
    if (per && per.body && per.body[m]) return per.body[m].pts.map(p => p.v);
    return ((src.progress || {}).entries || []).map(e => Number(e[m])).filter(v => v > 0);
  }
  function measuresWithData(src) {
    const s = (src.progress || {}).summary || {};
    return MEASURES.filter(m => s[m]);
  }
  function badgeLabel(b) { const f = T.badge[b.kind]; return f ? f(b.need) : String(b.label || ''); }

  function buildLatihan(src, k, per, ex) {
    const hideKg = k.hideKg;
    if (per) {
      const w = per.workout || {};
      if (!w.workoutDays) return null;
      const pv = (per.compare && per.compare.prev && per.compare.prev.workout) || {};
      const stats = [
        stat('workouts', T.workouts, String(w.workoutDays), { cmp: { prev: cmpPrev(w.workoutDays, pv.workoutDays) } }),
        stat('duration', T.duration, fmtDur(w.durasi) || '–', { cmp: { prev: w.durasi ? cmpPrev(Math.round(w.durasi / 60), Math.round((pv.durasi || 0) / 60), true) : null } }),
        stat('volume', T.volume, num(w.volume) + ' kg', { kg: true, cmp: { prev: cmpPrev(w.volume, pv.volume, true) } }),
        stat('sets', T.sets, String(w.sets), { cmp: { prev: cmpPrev(w.sets, pv.sets) } }),
        stat('reps', T.reps, num(w.reps), { cmp: { prev: cmpPrev(w.reps, pv.reps, true) } }),
        stat('records', T.records, String(w.prs || 0), { medal: true, cmp: { prev: cmpPrev(w.prs, pv.prs) } }),
        stat('sessions', T.coachSessions, String(per.sessionsDone || 0), { cmp: { prev: cmpPrev(per.sessionsDone, per.compare && per.compare.prev.sessionsDone), target: per.period.key === 'bulan' ? per.compare.target.sessions : 0 } })
      ];
      const card = { kind: ex ? 'exercises' : 'latihan', title: periodLabel(per.period.key) || T.workout, date: fmtRange(per.period.from, per.period.to), stats: stats, vsKey: per.period.key, fname: 'workout-' + per.period.key + '-' + per.period.to, graphs: {} };
      if (ex) {
        const rows = (w.exercises || []).map(e => ({ n: e.gerakan, v: setText(e.best, hideKg) + (e.sets > 1 ? '  · ' + e.sets + ' ' + T.sets.toLowerCase() : ''), pr: e.pr }));
        card.graphs.list = { type: 'list', rows: rows.slice(0, 8), more: Math.max(0, rows.length - 8) };
      } else {
        card.graphs.radar = { type: 'radar', vals: AXES.map(a => Number((w.parts || {})[a]) || 0) };
        card.graphs.bodymap = { type: 'bodymap', parts: w.parts || {} };
        card.graphs.partbars = { type: 'hbars', rows: AXES.map(a => [T.parts[a], Number((w.parts || {})[a]) || 0]).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]) };
      }
      return card;
    }
    const o = workoutDay(src), day = o.day;
    if (!day) return null;
    const t = dayTotals(day), ses = o.ses, prev = o.prev || null;
    const parts = ses.parts && Object.keys(ses.parts).length ? ses.parts : groupParts(day);
    const dur = Number(ses.durasi) || t.dur;
    const stats = [
      stat('duration', T.duration, fmtDur(dur) || '–', { cmp: { prev: prev && prev.durasi && dur ? cmpPrev(Math.round(dur / 60), Math.round(prev.durasi / 60), true) : null } }),
      stat('volume', T.volume, num(ses.volume || t.vol) + ' kg', { kg: true, cmp: { prev: prev ? cmpPrev(ses.volume || t.vol, prev.volume, true) : null } }),
      stat('sets', T.sets, String(ses.sets || t.sets), { cmp: { prev: prev ? cmpPrev(ses.sets || t.sets, prev.sets) : null } }),
      stat('records', T.records, String(ses.prs || 0), { medal: true }),
      stat('exercises', T.exercises, String(day.items.length), { cmp: { prev: prev ? cmpPrev(day.items.length, prev.exercises) : null } }),
      stat('reps', T.reps, num(t.reps))
    ];
    const card = { kind: ex ? 'exercises' : 'latihan', title: ses.hari || T.workout, date: fmtDate(day.tanggal), stats: stats, vsKey: 'session', fname: 'workout-' + day.tanggal, graphs: {}, defOff: ['reps', 'exercises'] };
    if (ex) {
      const pts = {}; (((o.w.stats || {}).exercises) || []).forEach(function (e) { pts[e.key] = e.points || []; });
      const rows = day.items.filter(it => bestSet(it.sets)).map(function (it) {
        const p = pts[it.key] || [], i = p.findIndex(x => x.tanggal === day.tanggal);
        let pr = false;
        if (i > 0) { const before = Math.max.apply(null, p.slice(0, i).map(x => x.e1rm || 0)); pr = (p[i].e1rm || 0) > before && before > 0; }
        const work = it.sets.filter(s => s.jenis !== 'w').length;
        return { n: it.gerakan, v: setText(bestSet(it.sets), hideKg) + (work > 1 ? '  · ' + work + ' ' + T.sets.toLowerCase() : ''), pr: pr };
      });
      card.graphs.list = { type: 'list', rows: rows.slice(0, 8), more: Math.max(0, rows.length - 8) };
    } else {
      card.graphs.radar = { type: 'radar', vals: AXES.map(a => Number(parts[a]) || 0) };
      card.graphs.bodymap = { type: 'bodymap', parts: parts };
      card.graphs.partbars = { type: 'hbars', rows: AXES.map(a => [T.parts[a], Number(parts[a]) || 0]).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]) };
    }
    return card;
  }
  function buildRecord(src, k) {
    const exs = ((src.workout || {}).stats || {}).exercises || [];
    const ex = exs.find(e => e.key === src.exKey) || exs.find(e => e.pr && e.pr.tanggal === iso(src.date)) || exs.find(e => e.pr) || exs[0];
    if (!ex || !ex.points || !ex.points.length) return null;
    const pr = ex.pr || ex.points[ex.points.length - 1], pts = ex.points.filter(p => p.e1rm > 0);
    if (!pts.length) return null;
    const prev = pts.length > 1 ? pts[pts.length - 2].e1rm : 0, last = pts[pts.length - 1], first = pts[0];
    const s = [];
    if (k.hideKg) {
      s.push(stat('best', T.bestSet, '× ' + pr.rep, { medal: true }));
      if (first.e1rm > 0 && pts.length > 1) s.push(stat('impr', T.improvement, sign(last.e1rm - first.e1rm) + Math.round(Math.abs(last.e1rm - first.e1rm) / first.e1rm * 100) + '%'));
    } else {
      s.push(stat('best', T.bestSet, kg(pr.berat) + ' kg × ' + pr.rep, { medal: true }), stat('e1rm', T.e1rm, kg(pr.e1rm) + ' kg', { kg: true }));
      if (prev && last) s.push(stat('vsprev', T.vsPrev, sign(last.e1rm - prev) + kg(Math.abs(last.e1rm - prev)) + ' kg', { kg: true }));
      if (pts.length > 2) s.push(stat('impr', T.improvement, sign(last.e1rm - first.e1rm) + Math.round(Math.abs(last.e1rm - first.e1rm) / first.e1rm * 100) + '%'));
    }
    const lifts = exs.filter(e => (e.points || []).filter(p => p.e1rm > 0).length >= 2).sort((a, b) => b.points.length - a.points.length).slice(0, 3)
      .map(e => ({ n: e.gerakan, pts: e.points.filter(p => p.e1rm > 0).map(p => p.e1rm), last: k.hideKg ? '' : kg(e.points[e.points.length - 1].e1rm) + ' kg' }));
    const g = { line: { type: 'line', pts: pts.map(p => p.e1rm) } };
    if (lifts.length) g.lifts = { type: 'lines', series: lifts };
    return { kind: 'record', title: ex.gerakan, date: fmtDate(pr.tanggal), stats: s, graphs: g, fname: 'record-' + pr.tanggal };
  }
  function buildProgres(src, k) {
    const p = src.progress || {}, sh = src.share || {}, mo = sh.month || {}, pm = sh.prevMonth || {};
    const earned = (p.badges || []).filter(b => b.earned);
    const stats = [
      stat('streak', T.streak, (p.streak || 0) + ' ' + (p.streak === 1 ? T.week : T.weeks), { cmp: { start: '' } }),
      stat('sessions', T.sessions, String(p.completed || 0)),
      stat('month', T.thisMonth, String(mo.sessions || 0) + (mo.target ? '/' + mo.target : ''), { cmp: { prev: mo.label ? cmpPrev(mo.sessions, pm.sessions) : null, target: mo.target || 0 } }),
      stat('badges', T.badges, earned.length + '/' + (p.badges || []).length)
    ];
    if (k.body) bodyStats(src, k, null).forEach(s => stats.push(s));
    const g = {};
    if ((p.badges || []).length) g.badges = { type: 'badges', list: p.badges };
    const m0 = (k.measures[0] || 'berat'), ser = measureSeries(src, m0, null);
    if (k.body && ser.length >= 2) g.bodyline = { type: 'line', pts: ser, cap: T.m[m0] };
    return { kind: 'progres', title: T.myProgress, date: fmtDate(src.today), stats: stats, graphs: g, vsKey: 'month', fname: 'progress-' + iso(src.today) };
  }
  function buildUkuran(src, k, per) {
    const avail = measuresWithData(src);
    if (!avail.length) return null;
    const kk = Object.assign({}, k, { measures: k.measures.length ? k.measures.filter(m => avail.indexOf(m) !== -1) : avail.slice(0, 4) });
    if (!kk.measures.length) kk.measures = avail.slice(0, 4);
    const stats = bodyStats(src, kk, per);
    const series = kk.measures.map(m => ({ n: T.m[m], pts: measureSeries(src, m, per), last: '' })).filter(s => s.pts.length >= 2);
    const pairs = kk.measures.map(function (m) {
      if (per && per.body && per.body[m]) { const b = per.body[m]; return b.first != null && b.last != null ? { n: T.m[m], a: b.first, b: b.last, unit: measureUnit(m) } : null; }
      const s = ((src.progress || {}).summary || {})[m];
      return s && s.count >= 2 ? { n: T.m[m], a: s.first.nilai, b: s.last.nilai, unit: measureUnit(m) } : null;
    }).filter(Boolean);
    const g = {};
    if (series.length) g.lines = { type: 'lines', series: series, noVals: !kk.bodyVal };
    if (pairs.length) g.pairs = { type: 'pairs', rows: pairs, noVals: !kk.bodyVal };
    const title = per ? periodLabel(per.period.key) : T.body;
    return { kind: 'ukuran', title: title === T.today ? T.body : title, date: per && per.period.key !== 'hari' ? fmtRange(per.period.from, per.period.to) : fmtDate(src.today), stats: stats, graphs: g, fname: 'body-' + iso(src.today) };
  }
  function buildGizi(src, k, per) {
    const n = src.nutrition || {}, t = n.target || {};
    if (per && per.period.key !== 'hari') {
      const x = per.nutrition || {};
      if (!x.days) return null;
      const pv = (per.compare && per.compare.prev && per.compare.prev.nutrition) || {};
      const stats = [
        stat('avg', T.avgKcal, num(x.avgKal) + ' kcal', { cmp: { prev: cmpPrev(x.avgKal, pv.days ? pv.avgKal : null, true), target: x.target } }),
        stat('protein', T.protein, num(x.avgP) + ' g' + T.perDay, { cmp: { prev: cmpPrev(x.avgP, pv.days ? pv.avgP : null, true), target: per.compare.target.protein } }),
        stat('carbs', T.carbs, num(x.avgK) + ' g' + T.perDay), stat('fat', T.fat, num(x.avgL) + ' g' + T.perDay),
        stat('logged', T.daysLogged, String(x.days), { cmp: { prev: cmpPrev(x.days, pv.days) } }),
        stat('ontarget', T.onTarget, x.onTarget + ' ' + T.days, { cmp: { prev: cmpPrev(x.onTarget, pv.onTarget) } })
      ];
      const g = { kcalbars: { type: 'bars', vals: x.daily.map(d => d.kal), target: x.target, cap: T.dailyKcal } };
      if (x.target) g.macro = { type: 'macro', kal: x.avgKal, target: x.target, bars: [[T.protein, x.avgP, per.compare.target.protein], [T.carbs, x.avgK, 0], [T.fat, x.avgL, 0]] };
      return { kind: 'gizi', title: periodLabel(per.period.key) || T.nutrition, date: fmtRange(per.period.from, per.period.to), stats: stats, graphs: g, vsKey: per.period.key, fname: 'nutrition-' + per.period.key + '-' + per.period.to, defOff: ['carbs', 'fat'] };
    }
    if (!t.ok) return null;
    const e = (n.log && n.log.totals) || { kal: 0, p: 0, l: 0, k: 0 };
    return { kind: 'gizi', title: T.nutrition, date: fmtDate(src.today), fname: 'nutrition-' + iso(src.today),
      stats: [stat('kcal', T.calories, num(e.kal) + ' kcal', { cmp: { target: t.kal } }), stat('protein', T.protein, num(e.p) + ' g', { cmp: { target: t.protein } }), stat('carbs', T.carbs, num(e.k) + ' g', { cmp: { target: t.karbo } }), stat('fat', T.fat, num(e.l) + ' g', { cmp: { target: t.lemak } })],
      graphs: { macro: { type: 'macro', kal: e.kal, target: t.kal, bars: [[T.protein, e.p, t.protein], [T.carbs, e.k, t.karbo], [T.fat, e.l, t.lemak]] } } };
  }
  function buildRekap(src) {
    const sh = src.share || {}, m = sh.month, pm = sh.prevMonth || {}; if (!m) return null;
    const p = String(m.label).split('-').map(Number);
    const weeks = (((src.workout || {}).stats || {}).weeks || []).map(w => w.volume || 0);
    const days = ((sh.activity || {}).days || []).filter(d => d.d.slice(0, 7) === m.label);
    const g = { heat: { type: 'heat', mode: 'month', month: m.label, cells: days } };
    if (weeks.some(v => v > 0)) g.weekbars = { type: 'bars', vals: weeks, cap: T.weeklyVolume };
    return { kind: 'rekap', title: T.monLong[p[1] - 1] + ' ' + p[0], date: T.monthlyRecap, fname: 'recap-' + m.label, vsKey: 'month', graphs: g,
      stats: [stat('sessions', T.sessions, m.sessions + (m.target ? '/' + m.target : ''), { cmp: { prev: cmpPrev(m.sessions, pm.sessions), target: m.target } }), stat('workouts', T.workouts, String(m.workoutDays), { cmp: { prev: cmpPrev(m.workoutDays, pm.workoutDays) } }),
        stat('volume', T.volume, num(m.volume) + ' kg', { kg: true, cmp: { prev: cmpPrev(m.volume, pm.volume, true) } }), stat('records', T.records, String(m.prs), { medal: true, cmp: { prev: cmpPrev(m.prs, pm.prs) } }), stat('meals', T.mealDays, m.foodDays + ' ' + T.days)] };
  }
  function buildBadges(src) {
    const p = src.progress || {}, list = p.badges || [];
    if (!list.length) return null;
    const earned = list.filter(b => b.earned).length;
    return { kind: 'badges', title: T.badgeWall, date: fmtDate(src.today), fname: 'badges-' + iso(src.today), graphs: { badges: { type: 'badges', list: list } },
      stats: [stat('earned', T.badges, earned + '/' + list.length), stat('best', T.bestStreak, (p.bestStreak || 0) + ' ' + T.wk), stat('sessions', T.sessions, String(p.completed || 0))] };
  }
  function buildBadge(src) {
    const b = src.badge; if (!b) return null;
    const p = src.progress || {};
    return { kind: 'badge', title: T.newBadge, date: fmtDate(src.today), fname: 'badge-' + b.id, graphs: { emblem: { type: 'emblem', label: badgeLabel(b), kind: b.kind, need: b.need } },
      stats: [stat('sessions', T.sessions, String(p.completed || 0)), stat('best', T.bestStreak, (p.bestStreak || 0) + ' ' + T.wk)] };
  }
  // Kartu atlet (Fase X): level, gelar, dan statistik yang dipilih klien di kartu atletnya (src.athlete dari App.html).
  function buildAtlet(src) {
    const a = src.athlete; if (!a || !a.level) return null;
    return { kind: 'atlet', title: 'Level ' + a.level + (a.gelar ? ' · ' + a.gelar : ''), date: fmtDate(src.today), fname: 'athlete-' + iso(src.today),
      graphs: { emblem: { type: 'emblem', label: a.gelar || ('Level ' + a.level), kind: 'sesi', need: 'L' + a.level } },
      stats: (a.stats || []).slice(0, 4).map((x, i) => stat('m:a' + i, x.l, x.v)) };
  }
  // Sebelum–sesudah (Fase X): angka saja, dari cerita perjalanan (src.journey: headline + Awal / Sekarang / Selisih).
  function buildPerjalanan(src) {
    const j = src.journey; if (!j || !j.tiles || !j.tiles.length) return null;
    return { kind: 'perjalanan', title: j.headline, date: j.eyebrow || fmtDate(src.today), fname: 'journey-' + iso(src.today),
      stats: j.tiles.slice(0, 3).map((t, i) => stat('m:j' + i, t.l, t.v)) };
  }
  function buildKonsistensi(src) {
    const p = src.progress || {}, sh = src.share || {}, a = sh.activity, mo = sh.month || {}, pm = sh.prevMonth || {};
    if (!a) return null;
    return { kind: 'konsistensi', title: T.consistency, date: fmtDate(src.today), fname: 'consistency-' + iso(src.today), vsKey: 'month',
      stats: [stat('streak', T.streak, (p.streak || 0) + ' ' + (p.streak === 1 ? T.week : T.weeks)), stat('best', T.bestStreak, (p.bestStreak || 0) + ' ' + T.wk),
        stat('month', T.thisMonth, (mo.sessions || 0) + (mo.target ? '/' + mo.target : ''), { cmp: { prev: cmpPrev(mo.sessions, pm.sessions), target: mo.target } }), stat('workouts', T.workouts, String(mo.workoutDays || 0), { cmp: { prev: cmpPrev(mo.workoutDays, pm.workoutDays) } })],
      graphs: { heat: { type: 'heat', mode: 'weeks', cells: a.days, today: src.today }, weekbars: { type: 'bars', vals: a.weeks.map(w => w.n), cap: T.sessionsPerWeek, ints: true } } };
  }
  function buildFoto(src, k) {
    if (src.admin) return null;
    const stats = k.body ? bodyStats(src, k, null) : [];
    return { kind: 'foto', title: T.progressPics, date: fmtDate(src.today), stats: stats, fname: 'progress-photo-' + iso(src.today), graphs: { photos: { type: 'photos' } } };
  }
  const BUILD = {
    latihan: (s, k, p) => buildLatihan(s, k, p, false), exercises: (s, k, p) => buildLatihan(s, k, p, true), record: buildRecord, progres: buildProgres,
    ukuran: buildUkuran, gizi: buildGizi, rekap: buildRekap, badges: buildBadges, badge: buildBadge, konsistensi: buildKonsistensi, foto: buildFoto, atlet: buildAtlet, perjalanan: buildPerjalanan
  };
  const KIND_NAME = { atlet: 'Atlet', perjalanan: 'Sebelum–sesudah', latihan: 'Latihan', exercises: 'Gerakan', record: 'Rekor', progres: 'Progres', ukuran: 'Ukuran tubuh', konsistensi: 'Konsistensi', badges: 'Koleksi badge', gizi: 'Gizi', rekap: 'Rekap bulan', foto: 'Foto progres', badge: 'Badge baru' };
  const KIND_ICON = { atlet: 'shield', perjalanan: 'arrow-right-left', latihan: 'dumbbell', exercises: 'list', record: 'trophy', progres: 'trending-up', ukuran: 'ruler', konsistensi: 'calendar-check', badges: 'award', gizi: 'apple', rekap: 'calendar', foto: 'image', badge: 'medal' };
  const GRAPH_NAME = { radar: 'Radar', bodymap: 'Peta otot', partbars: 'Bagian tubuh', list: 'Daftar', line: '1RM', lifts: 'Top 3 gerakan', badges: 'Badge', bodyline: 'Grafik tubuh', lines: 'Grafik per ukuran', pairs: 'Sebelum–sesudah', macro: 'Cincin makro', kcalbars: 'Kalori harian', weekbars: 'Batang mingguan', heat: 'Kalender', emblem: 'Lambang', photos: 'Foto', none: 'Tanpa grafik' };
  const STAT_NAME = { duration: 'Durasi', volume: 'Volume', sets: 'Set', reps: 'Rep', records: 'Rekor', exercises: 'Jumlah gerakan', workouts: 'Hari latihan', sessions: 'Sesi', streak: 'Streak', month: 'Bulan ini', badges: 'Badge', best: 'Terbaik', earned: 'Badge diraih', kcal: 'Kalori', protein: 'Protein', carbs: 'Karbo', fat: 'Lemak', avg: 'Rata-rata kalori', logged: 'Hari dicatat', ontarget: 'Sesuai target', meals: 'Makan dicatat', e1rm: 'Estimasi 1RM', vsprev: 'vs sebelumnya', impr: 'Peningkatan' };

  /** Kartu jadi: urutan & on/off angka, grafik terpilih, judul sendiri. */
  function makeCard(kind, src, per) {
    const k = kp(kind);
    const base = BUILD[kind] && BUILD[kind](src, k, per);
    if (!base) return null;
    let stats = base.stats.filter(s => !(k.hideKg && s.kg));
    const ids = stats.map(s => s.id);
    const order = k.order.filter(id => ids.indexOf(id) !== -1).concat(ids.filter(id => k.order.indexOf(id) === -1));
    const off = k.off.length || k.order.length ? k.off : (base.defOff || []);
    base.allStats = order.map(id => stats.find(s => s.id === id));
    base.stats = base.allStats.filter(s => off.indexOf(s.id) === -1);
    base.offIds = off;
    const gids = Object.keys(base.graphs || {});
    let gid = k.graph && (k.graph === 'none' || gids.indexOf(k.graph) !== -1) ? k.graph : (gids[0] || 'none');
    if (!k.graph && P.style === 'teks' && PRESETS[P.preset] && PRESETS[P.preset].graphNone && kind !== 'exercises' && kind !== 'foto' && kind !== 'badge') gid = 'none';
    base.gid = gid;
    base.g = gid === 'none' ? null : base.graphs[gid];
    base.gids = gids;
    if (k.title) base.title = k.title;
    return base;
  }

  // ── gambar: pembantu ─────────────────────────────────────────────────────────
  let logoImg = null;
  function logo() {
    if (logoImg) return Promise.resolve(logoImg);
    return new Promise(function (res) {
      const m = /url\(["']?(data:[^"')]+)["']?\)/.exec(getComputedStyle(document.documentElement).getPropertyValue('--logo-mask') || '');
      if (!m) return res(null);
      const im = new Image(); im.onload = function () { logoImg = im; res(im); }; im.onerror = function () { res(null); }; im.src = m[1];
    });
  }
  const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  // Fase T3: angka besar dan judul (bobot 800) memakai Anton, huruf display; teks kecil tetap Inter.
  const DISPLAY = 'Anton, Impact, "Arial Narrow Bold", "Helvetica Neue", sans-serif';
  function font(ctx, w, px) { ctx.font = w === 800 ? '400 ' + Math.round(px * 1.08) + 'px ' + DISPLAY : w + ' ' + Math.round(px) + 'px ' + FONT; }
  function Tx(ctx, s, x, y, px, w, a, al) { font(ctx, w, px); ctx.globalAlpha = a == null ? 1 : a; ctx.textAlign = al || 'left'; ctx.fillText(s, x, y); ctx.globalAlpha = 1; }
  // Label kecil: huruf kapital berjarak (gaya editorial).
  function caps(ctx, s, x, y, px, a, al, max) {
    const t = String(s).toUpperCase(), ls = 'letterSpacing' in ctx;
    if (ls) ctx.letterSpacing = Math.round(px * .14) + 'px';
    const p = fit(ctx, t, px, 600, max || 2000);
    Tx(ctx, t, x, y, p, 600, a, al);
    if (ls) ctx.letterSpacing = '0px';
  }
  function fit(ctx, s, px, w, max) { font(ctx, w, px); while (px > 20 && ctx.measureText(s).width > max) { px -= 2; font(ctx, w, px); } return px; }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); else ctx.rect(x, y, w, h); }
  function medal(ctx, cx, cy, r, a) {
    if (!(r > 0) || a === 0) return;
    ctx.save(); ctx.globalAlpha = a == null ? 1 : a; ctx.shadowColor = 'transparent';
    ctx.fillStyle = GOLD2; ctx.beginPath(); ctx.moveTo(cx - r * .7, cy + r * .5); ctx.lineTo(cx - r * 1.05, cy + r * 1.5); ctx.lineTo(cx - r * .35, cy + r * 1.15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + r * .7, cy + r * .5); ctx.lineTo(cx + r * 1.05, cy + r * 1.5); ctx.lineTo(cx + r * .35, cy + r * 1.15); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(cx - r * .25, cy - r * .3, r * .45, 0, 7); ctx.fill();
    ctx.restore();
  }
  function tinted(img, w, h, color) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const k = c.getContext('2d'); k.drawImage(img, 0, 0, c.width, c.height); k.globalCompositeOperation = 'source-in'; k.fillStyle = color; k.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function drawCover(ctx, im, x, y, w, h, focusY) {
    const s = Math.max(w / im.width, h / im.height), dw = im.width * s, dh = im.height * s;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) * (focusY == null ? .5 : focusY), dw, dh); ctx.restore();
  }
  // Samarkan wajah: bagian atas foto dibuat mozaik (bekerja di semua browser, juga Safari tanpa ctx.filter).
  function pixelate(ctx, x, y, w, h, block) {
    if (h <= 0 || w <= 0) return;
    const sw = Math.max(1, Math.round(w / block)), sh = Math.max(1, Math.round(h / block));
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const k = c.getContext('2d'); k.imageSmoothingEnabled = true;
    const sc = ctx.getTransform ? ctx.getTransform().a || 1 : 1;
    k.drawImage(ctx.canvas, x * sc, y * sc, w * sc, h * sc, 0, 0, sw, sh);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, sw, sh, x, y, w, h); ctx.restore();
  }
  const ease = t => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
  // Animasi: angka di teks naik dari 0 (k = 0..1).
  function animText(s, k) {
    if (k >= 1) return s;
    return String(s).replace(/\d[\d.,]*/g, function (m) {
      const sep = P.lang === 'id' ? { th: '.', dec: ',' } : { th: ',', dec: '.' };
      const raw = Number(m.split(sep.th).join('').replace(sep.dec, '.'));
      if (!isFinite(raw)) return m;
      const d = (m.split(sep.dec)[1] || '').length;
      return num(raw * k, d);
    });
  }

  // ── grafik ───────────────────────────────────────────────────────────────────
  function radar(ctx, b, vals, ink, k, s) {
    const lab = 34 * s;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.max(60, Math.min(b.w / 2 - lab * 4.6, b.h / 2 - lab * 1.6)), mx = Math.max.apply(null, vals) || 1;
    ctx.lineCap = 'round';
    for (let ring = 1; ring <= 3; ring++) {
      ctx.strokeStyle = ink; ctx.globalAlpha = .12; ctx.lineWidth = 2; ctx.beginPath();
      AXES.forEach(function (a, i) { const ang = (-90 + i * 60) * Math.PI / 180, r = R * ring / 3; i ? ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r) : ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r); });
      ctx.closePath(); ctx.stroke();
    }
    AXES.forEach(function (a, i) {
      const ang = (-90 + i * 60) * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.strokeStyle = ink; ctx.globalAlpha = .2; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + ca * R, cy + sa * R); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = ink; Tx(ctx, T.parts[a], cx + ca * (R + lab * .9), cy + sa * (R + lab * .9) + (sa > .3 ? lab : (sa < -.3 ? -lab * .2 : lab * .35)), lab, 600, vals[i] > 0 ? .85 : .45, ca > .3 ? 'left' : (ca < -.3 ? 'right' : 'center'));
    });
    ctx.beginPath();
    vals.forEach(function (v, i) { const ang = (-90 + i * 60) * Math.PI / 180, r = Math.max(R * .08, R * Math.sqrt(v / mx)) * k; const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.globalAlpha = .28; ctx.fillStyle = ink; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = ink; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  }
  let mmShapes = null;
  function mmPaths() {
    if (mmShapes) return mmShapes;
    const src = window.WL_MM;
    if (!src) return null;
    const attr = (s, n) => Number((new RegExp(n + '="([^"]+)"').exec(s) || [])[1] || 0);
    const conv = list => list.map(function (x) {
      const p = new Path2D(), a = x[2];
      if (x[1] === 'rect') { const X = attr(a, 'x'), Y = attr(a, 'y'), w = attr(a, 'width'), hh = attr(a, 'height'), r = attr(a, 'rx'); if (p.roundRect) p.roundRect(X, Y, w, hh, r); else p.rect(X, Y, w, hh); }
      else if (x[1] === 'circle') p.arc(attr(a, 'cx'), attr(a, 'cy'), attr(a, 'r'), 0, Math.PI * 2);
      else { const d = (/d="([^"]+)"/.exec(a) || [])[1]; if (d) p.addPath(new Path2D(d)); }
      return { part: x[0], p: p };
    });
    const head = new Path2D(); head.arc(20, 6.5, 4.6, 0, Math.PI * 2);
    mmShapes = { front: [{ part: '', p: head }].concat(conv(src.front)), back: [{ part: '', p: head }].concat(conv(src.back)) };
    return mmShapes;
  }
  // Fase U (T-1610): peta otot sendiri (figure.min.json) bila sudah ada di perangkat; nilai per kelompok (PART_GROUP).
  const FIG_PART = { pectorals: 'chest', lats: 'back', 'upper back': 'back', traps: 'back', spine: 'back', delts: 'shoulders', biceps: 'upper arms', triceps: 'upper arms',
    forearms: 'lower arms', abs: 'waist', quads: 'upper legs', hamstrings: 'upper legs', glutes: 'upper legs', adductors: 'upper legs', abductors: 'upper legs', calves: 'lower legs' };
  let figP2 = null;
  function figPaths(sex) {
    const f = window.figSync ? window.figSync() : null;
    if (!f || !f.views) return null;
    const v = f.views[sex] || f.views.m;
    if (figP2 && figP2.v === v) return figP2;
    const conv = function (side) {
      const vb = side.vb.split(' ').map(Number), mk = function (d) { return new Path2D(d); };
      return { vb: vb, outline: mk(side.outline), base: side.base.map(mk), parts: Object.keys(side.parts).map(function (t) { return { t: t, p: side.parts[t].map(mk) }; }) };
    };
    figP2 = { v: v, front: conv(v.front), back: conv(v.back) };
    return figP2;
  }
  function bodymapFig(ctx, b, parts, ink, k, s, fp) {
    const mx = Math.max.apply(null, AXES.map(a => Number(parts[a]) || 0)) || 1;
    const lab = 32 * s, availH = b.h - lab * 2.2, sc = Math.min(availH / 1448, (b.w * .92) / (724 * 2)), w = 724 * 2 * sc, x0 = b.x + (b.w - w) / 2, y0 = b.y + (b.h - 1448 * sc - lab * 1.6) / 2;
    [['front', 0], ['back', 724]].forEach(function (f) {
      const sd = fp[f[0]];
      ctx.save(); ctx.translate(x0 + f[1] * sc, y0); ctx.scale(sc * 1448 / sd.vb[3], sc * 1448 / sd.vb[3]); ctx.translate(-sd.vb[0], -sd.vb[1]);
      ctx.fillStyle = ink; ctx.globalAlpha = .07; ctx.fill(sd.outline);
      ctx.globalAlpha = .12; sd.base.forEach(function (p) { ctx.fill(p); });
      sd.parts.forEach(function (x) {
        const g = PART_GROUP[FIG_PART[x.t]], v = g ? (Number(parts[g]) || 0) / mx : 0;
        ctx.globalAlpha = v > 0 ? (.35 + .65 * v) * k + .14 * (1 - k) : .16;
        x.p.forEach(function (p) { ctx.fill(p); });
      });
      ctx.restore();
    });
    ctx.globalAlpha = 1; ctx.fillStyle = ink;
    const ty = y0 + 1448 * sc + lab * 1.4;
    Tx(ctx, P.lang === 'id' ? 'Depan' : 'Front', x0 + 362 * sc, ty, lab, 600, .6, 'center'); Tx(ctx, P.lang === 'id' ? 'Belakang' : 'Back', x0 + 1086 * sc, ty, lab, 600, .6, 'center');
  }
  function bodymap(ctx, b, parts, ink, k, s) {
    const fp = figPaths(window.shareFigSex || 'm');
    if (fp) { bodymapFig(ctx, b, parts, ink, k, s, fp); return; }
    const sh = mmPaths();
    const mx = Math.max.apply(null, AXES.map(a => Number(parts[a]) || 0)) || 1;
    if (!sh) { radar(ctx, b, AXES.map(a => Number(parts[a]) || 0), ink, k, s); return; }
    const lab = 32 * s, availH = b.h - lab * 2.2, sc = Math.min(availH / 80, (b.w * .92) / 84), w = 84 * sc, x0 = b.x + (b.w - w) / 2, y0 = b.y + (b.h - 80 * sc - lab * 1.6) / 2;
    [['front', 0], ['back', 44]].forEach(function (f) {
      ctx.save(); ctx.translate(x0 + f[1] * sc, y0); ctx.scale(sc, sc);
      sh[f[0]].forEach(function (x) {
        const g = PART_GROUP[x.part], v = g ? (Number(parts[g]) || 0) / mx : 0;
        ctx.fillStyle = ink; ctx.globalAlpha = v > 0 ? (.35 + .65 * v) * k + .14 * (1 - k) : .14; ctx.fill(x.p);
      });
      ctx.restore();
    });
    ctx.globalAlpha = 1; ctx.fillStyle = ink;
    const ty = y0 + 80 * sc + lab * 1.4;
    Tx(ctx, P.lang === 'id' ? 'Depan' : 'Front', x0 + 20 * sc, ty, lab, 600, .6, 'center'); Tx(ctx, P.lang === 'id' ? 'Belakang' : 'Back', x0 + 64 * sc, ty, lab, 600, .6, 'center');
  }
  function hbars(ctx, b, rows, ink, k, s) {
    if (!rows.length) return;
    const n = Math.min(rows.length, 6), rh = Math.min(110 * s, b.h / n), mx = rows[0][1] || 1, lab = 38 * s, tot = rows.reduce((a, r) => a + r[1], 0) || 1;
    let y = b.y + (b.h - rh * n) / 2;
    rows.slice(0, n).forEach(function (r) {
      ctx.fillStyle = ink;
      Tx(ctx, r[0], b.x, y + lab, lab, 600, .9); Tx(ctx, Math.round(r[1] / tot * 100) + '%', b.x + b.w, y + lab, lab, 700, .9, 'right');
      const by = y + lab + 16 * s, bh = Math.max(10, 18 * s);
      ctx.globalAlpha = .18; rrect(ctx, b.x, by, b.w, bh, bh / 2); ctx.fill(); ctx.globalAlpha = 1;
      rrect(ctx, b.x, by, Math.max(bh, b.w * r[1] / mx * k), bh, bh / 2); ctx.fill();
      y += rh;
    });
  }
  function bars(ctx, b, g, ink, k, s) {
    const vals = g.vals || [], n = vals.length || 1, gap = Math.max(6, Math.min(18, b.w / n * .2)), cap = g.cap ? 50 * s : 0;
    const bw = (b.w - gap * (n - 1)) / n, mx = Math.max.apply(null, vals.concat([g.target || 0])) || 1, base = b.y + b.h - cap;
    ctx.fillStyle = ink;
    vals.forEach(function (v, i) {
      const h = v > 0 ? Math.max(8, (base - b.y - 10) * v / mx * k) : 4, x = b.x + i * (bw + gap);
      ctx.globalAlpha = i === n - 1 ? 1 : .5; rrect(ctx, x, base - h, bw, h, Math.min(12, bw / 3)); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (g.target) { const ty = base - (base - b.y - 10) * g.target / mx; ctx.save(); ctx.setLineDash([14, 12]); ctx.strokeStyle = ink; ctx.globalAlpha = .6; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(b.x, ty); ctx.lineTo(b.x + b.w, ty); ctx.stroke(); ctx.restore(); }
    if (g.cap) Tx(ctx, g.cap, b.x + b.w / 2, b.y + b.h - 8, 34 * s, 500, .65, 'center');
  }
  function line(ctx, b, pts, ink, k, s, cap) {
    if (pts.length < 2) return;
    const capH = cap ? 50 * s : 0, bh = b.h - capH;
    const mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), rg = mx - mn || 1, pad = 24;
    const P2 = pts.map((v, i) => [b.x + pad + i * (b.w - 2 * pad) / (pts.length - 1), b.y + bh - pad - (v - mn) / rg * (bh - 2 * pad)]);
    ctx.save(); ctx.beginPath(); ctx.rect(b.x - 30, b.y - 30, (b.w + 60) * k, bh + 60); ctx.clip();
    ctx.beginPath(); P2.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.lineTo(P2[P2.length - 1][0], b.y + bh); ctx.lineTo(P2[0][0], b.y + bh); ctx.closePath();
    ctx.globalAlpha = .14; ctx.fillStyle = ink; ctx.fill(); ctx.globalAlpha = 1;
    ctx.beginPath(); P2.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.strokeStyle = ink; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
    if (k >= 1) { const l = P2[P2.length - 1]; ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(l[0], l[1], 16, 0, 7); ctx.fill(); }
    if (cap) Tx(ctx, cap, b.x + b.w / 2, b.y + b.h - 8, 34 * s, 500, .65, 'center');
  }
  // Beberapa garis kecil (top 3 gerakan, ukuran tubuh): satu baris per seri.
  function lines(ctx, b, g, ink, k, s) {
    const list = g.series.slice(0, 4), n = list.length || 1, rh = b.h / n, lab = 36 * s;
    list.forEach(function (sr, i) {
      const y = b.y + i * rh;
      ctx.fillStyle = ink;
      Tx(ctx, sr.n, b.x, y + lab, fit(ctx, sr.n, lab, 600, b.w * .6), 600, .9);
      const first = sr.pts[0], last = sr.pts[sr.pts.length - 1];
      const right = sr.last || (g.noVals ? sign(last - first) + kg(Math.abs(last - first)) : kg(last));
      Tx(ctx, right, b.x + b.w, y + lab, lab, 700, .9, 'right');
      line(ctx, { x: b.x, y: y + lab + 6, w: b.w, h: Math.max(40, rh - lab - 26 * s) }, sr.pts, ink, k, s * .7);
    });
  }
  function pairs(ctx, b, g, ink, k, s) {
    const rows = g.rows.slice(0, 6), n = rows.length || 1, rh = Math.min(150 * s, b.h / n), lab = 34 * s;
    let y = b.y + (b.h - rh * n) / 2;
    rows.forEach(function (r) {
      const mx = Math.max(r.a, r.b) || 1, bh = Math.max(10, 16 * s);
      ctx.fillStyle = ink;
      Tx(ctx, r.n, b.x, y + lab, lab, 600, .9);
      Tx(ctx, g.noVals ? sign(r.b - r.a) + kg(Math.abs(r.b - r.a)) + ' ' + r.unit : kg(r.a) + ' → ' + kg(r.b) + ' ' + r.unit, b.x + b.w, y + lab, lab, 700, .9, 'right');
      ctx.globalAlpha = .35; rrect(ctx, b.x, y + lab + 14 * s, b.w * r.a / mx, bh, bh / 2); ctx.fill();
      ctx.globalAlpha = 1; rrect(ctx, b.x, y + lab + 18 * s + bh, Math.max(bh, b.w * r.b / mx * k), bh, bh / 2); ctx.fill();
      y += rh;
    });
    ctx.globalAlpha = 1;
  }
  function macro(ctx, b, g, ink, k, s) {
    const D = Math.min(b.h, b.w * .46), cx = b.x + D / 2, cy = b.y + b.h / 2, r = D / 2 - 26, pct = g.target > 0 ? Math.min(1, g.kal / g.target) * k : 0;
    ctx.lineWidth = Math.max(20, D * .09); ctx.lineCap = 'round'; ctx.strokeStyle = ink; ctx.globalAlpha = .2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    if (pct > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = ink; Tx(ctx, num(g.kal * k), cx, cy + 10, fit(ctx, num(g.kal), 76 * s, 800, r * 1.5), 800, 1, 'center'); Tx(ctx, T.of + ' ' + num(g.target) + ' kcal', cx, cy + 58 * s, 30 * s, 500, .65, 'center');
    const x0 = b.x + D + 48, w = b.x + b.w - x0, lab = 34 * s, step = Math.min(120 * s, b.h / 3);
    let y = cy - step * 1.5 + lab;
    g.bars.forEach(function (row) {
      const p = row[2] > 0 ? Math.min(1, row[1] / row[2]) : 0;
      Tx(ctx, row[0], x0, y, lab, 600, .85); Tx(ctx, num(row[1]) + (row[2] ? ' / ' + num(row[2]) : '') + ' g', x0 + w, y, lab, 600, .85, 'right');
      const bh = Math.max(10, 16 * s);
      ctx.globalAlpha = .2; rrect(ctx, x0, y + 16, w, bh, bh / 2); ctx.fill(); ctx.globalAlpha = 1;
      if (row[2]) { rrect(ctx, x0, y + 16, Math.max(bh, w * p * k), bh, bh / 2); ctx.fill(); }
      y += step;
    });
  }
  function list(ctx, b, g, ink, k, s, center) {
    const n = g.rows.length + (g.more ? 1 : 0), rh = Math.min(76 * s, b.h / Math.max(1, n)), px0 = Math.min(42 * s, rh * .58);
    let y = b.y + (b.h - rh * n) / 2 + px0;
    g.rows.forEach(function (r, i) {
      ctx.globalAlpha = Math.min(1, Math.max(0, k * n - i));
      ctx.fillStyle = ink;
      if (center) { Tx(ctx, r.n + '  ' + r.v, b.x + b.w / 2, y, fit(ctx, r.n + '  ' + r.v, px0, 500, b.w), 500, .9 * ctx.globalAlpha, 'center'); if (r.pr) { font(ctx, 500, px0); medal(ctx, b.x + b.w / 2 + ctx.measureText(r.n + '  ' + r.v).width / 2 + 30, y - px0 * .35, px0 * .38); } }
      else {
        font(ctx, 500, px0 * .95); const vw = ctx.measureText(r.v).width + (r.pr ? px0 * 1.4 : 0);
        Tx(ctx, r.n, b.x, y, fit(ctx, r.n, px0, 600, b.w - vw - 30), 600, ctx.globalAlpha);
        Tx(ctx, r.v, b.x + b.w - (r.pr ? px0 * 1.4 : 0), y, px0 * .95, 500, .8 * ctx.globalAlpha, 'right');
        if (r.pr) medal(ctx, b.x + b.w - px0 * .5, y - px0 * .35, px0 * .38);
        ctx.globalAlpha = .15 * ctx.globalAlpha; ctx.fillRect(b.x, y + rh * .32, b.w, 2);
      }
      y += rh;
    });
    ctx.globalAlpha = 1;
    if (g.more) Tx(ctx, '+' + g.more + ' ' + T.more, center ? b.x + b.w / 2 : b.x, y, px0 * .85, 500, .6, center ? 'center' : 'left');
  }
  // Lambang badge: cakram angka (sesi), api (streak), buku (catat), piala (rekor).
  function glyph(ctx, kind, need, cx, cy, r, ink, on) {
    ctx.save();
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = Math.max(3, r * .1); ctx.globalAlpha = on ? 1 : .28;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); on ? ctx.fill() : ctx.stroke();
    const fg = on ? (ink === '#FFFFFF' ? '#0B0B0B' : '#FFFFFF') : ink;
    ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.globalAlpha = on ? 1 : .4;
    const q = r * .5;
    if (kind === 'sesi') { Tx(ctx, String(need), cx, cy + r * .2, fit(ctx, String(need), r * .78, 800, r * 1.5), 800, ctx.globalAlpha, 'center'); }
    else if (kind === 'streak') {
      ctx.beginPath(); ctx.moveTo(cx, cy - q * 1.3); ctx.bezierCurveTo(cx + q * 1.2, cy - q * .2, cx + q * .9, cy + q * 1.1, cx, cy + q * 1.1);
      ctx.bezierCurveTo(cx - q * .9, cy + q * 1.1, cx - q * 1.1, cy, cx - q * .4, cy - q * .5); ctx.quadraticCurveTo(cx - q * .3, cy, cx, cy - q * 1.3); ctx.fill();
    } else if (kind === 'catat') {
      rrect(ctx, cx - q * .8, cy - q, q * 1.6, q * 2, q * .2); ctx.fill();
      ctx.strokeStyle = on ? ink : fg; ctx.lineWidth = Math.max(2, r * .06); ctx.globalAlpha = on ? 1 : .4;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx - q * .45, cy - q * .45 + i * q * .45); ctx.lineTo(cx + q * .45, cy - q * .45 + i * q * .45); ctx.stroke(); }
    } else {
      ctx.beginPath(); ctx.moveTo(cx - q, cy - q); ctx.lineTo(cx + q, cy - q); ctx.lineTo(cx + q * .7, cy + q * .2); ctx.quadraticCurveTo(cx, cy + q * .7, cx - q * .7, cy + q * .2); ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - q * .14, cy + q * .4, q * .28, q * .5); ctx.fillRect(cx - q * .55, cy + q * .85, q * 1.1, q * .24);
      if (need > 1) Tx(ctx, String(need), cx, cy - q * .05, q * .8, 800, on ? 1 : .4, 'center');
    }
    ctx.restore();
  }
  function badges(ctx, b, g, ink, k, s) {
    const items = g.list || [], n = items.length || 1;
    let cols = Math.min(n, b.w > 800 ? 4 : 3), rows = Math.ceil(n / cols);
    const lab = 30 * s;
    let cw = b.w / cols, rh = b.h / rows, r = Math.min(cw * .32, (rh - lab * 1.9) / 2);
    if (r < 34 && cols < 6) { cols = Math.min(n, 6); rows = Math.ceil(n / cols); cw = b.w / cols; rh = b.h / rows; r = Math.min(cw * .32, (rh - lab * 1.9) / 2); }
    r = Math.max(18, r);
    items.forEach(function (it, i) {
      const c = i % cols, row = Math.floor(i / cols), cx = b.x + cw * (c + .5), cy = b.y + rh * row + (rh - (2 * r + lab * 1.6)) / 2 + r;
      const on = it.earned && (i + 1) / n <= k + .001;
      glyph(ctx, it.kind, it.need, cx, cy, r, ink, on);
      ctx.fillStyle = ink; const l = badgeLabel(it);
      Tx(ctx, l, cx, cy + r + lab * 1.25, fit(ctx, l, lab, 600, cw - 12), 600, it.earned ? .95 : .45, 'center');
    });
  }
  function emblem(ctx, b, g, ink, k, s) {
    const R = Math.min(b.w, b.h - 160 * s) * .36, cx = b.x + b.w / 2, cy = b.y + (b.h - 140 * s) / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(.6 + .4 * k, .6 + .4 * k); glyph(ctx, g.kind || 'sesi', g.need || '', 0, 0, R, ink, true); ctx.restore();
    ctx.fillStyle = ink; const px = fit(ctx, g.label, 72 * s, 800, b.w); Tx(ctx, g.label, cx, cy + R + 110 * s, px, 800, k, 'center');
  }
  function heat(ctx, b, g, ink, k, s) {
    const by = {}; (g.cells || []).forEach(c => { by[c.d] = c; });
    const val = c => (c ? (c.s && c.w ? 1 : (c.s ? .75 : .5)) : 0);
    const lab = 28 * s;
    if (g.mode === 'month') {
      const p = String(g.month).split('-').map(Number), days = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(), first = (new Date(Date.UTC(p[0], p[1] - 1, 1)).getUTCDay() + 6) % 7;
      const rows = Math.ceil((first + days) / 7), cs = Math.min(b.w / 7, (b.h - lab * 1.6) / rows), gap = cs * .14, x0 = b.x + (b.w - cs * 7) / 2;
      const dn = P.lang === 'id' ? ['S', 'S', 'R', 'K', 'J', 'S', 'M'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
      ctx.fillStyle = ink; dn.forEach((d, i) => Tx(ctx, d, x0 + cs * (i + .5), b.y + lab, lab, 600, .55, 'center'));
      const y0 = b.y + lab * 1.6;
      for (let d = 1; d <= days; d++) {
        const i = first + d - 1, x = x0 + (i % 7) * cs, y = y0 + Math.floor(i / 7) * cs, key = g.month + '-' + ('0' + d).slice(-2), v = val(by[key]);
        ctx.globalAlpha = v ? v * Math.min(1, k * days / d) : .12; rrect(ctx, x + gap / 2, y + gap / 2, cs - gap, cs - gap, cs * .2); ctx.fill();
        ctx.globalAlpha = v ? 1 : .5; ctx.fillStyle = v ? (ink === '#FFFFFF' ? '#0B0B0B' : '#FFFFFF') : ink;
        Tx(ctx, String(d), x + cs / 2, y + cs / 2 + cs * .12, cs * .3, 600, v ? .9 : .45, 'center'); ctx.fillStyle = ink;
      }
      ctx.globalAlpha = 1; return;
    }
    // 13 minggu × 7 hari, Senin di atas
    const end = iso(g.today) || iso(new Date().toISOString());
    const pe = end.split('-').map(Number), endD = new Date(Date.UTC(pe[0], pe[1] - 1, pe[2])), dow = (endD.getUTCDay() + 6) % 7;
    const weeksN = 13, cs = Math.min(b.w / weeksN, (b.h - lab * 1.8) / 7), gap = cs * .16, x0 = b.x + (b.w - cs * weeksN) / 2, y0 = b.y + (b.h - cs * 7 - lab * 1.8) / 2;
    const startD = new Date(endD.getTime() - (dow + 7 * (weeksN - 1)) * 86400000);
    ctx.fillStyle = ink;
    for (let wI = 0; wI < weeksN; wI++) {
      for (let d = 0; d < 7; d++) {
        const dt = new Date(startD.getTime() + (wI * 7 + d) * 86400000); if (dt > endD) continue;
        const key = dt.toISOString().slice(0, 10), v = val(by[key]);
        ctx.globalAlpha = v ? v * Math.min(1, k * weeksN / (wI + 1)) : .12; rrect(ctx, x0 + wI * cs + gap / 2, y0 + d * cs + gap / 2, cs - gap, cs - gap, cs * .2); ctx.fill();
        if (d === 0 && dt.getUTCDate() <= 7) { ctx.globalAlpha = 1; Tx(ctx, T.mon[dt.getUTCMonth()], x0 + wI * cs, y0 + cs * 7 + lab * 1.4, lab, 600, .6); }
      }
    }
    ctx.globalAlpha = 1;
  }
  function photos(ctx, b, ink, o, s) {
    const a = st.photoA, c = st.photoB, k = kp('foto');
    const half = (b.w - 20) / 2, lab = 34 * s;
    [[a, T.before, st.photoAInfo, b.x], [c, T.after, st.photoBInfo, b.x + half + 20]].forEach(function (x) {
      const im = x[0], px = x[3], ph = b.h - lab * 1.9;
      rrect(ctx, px, b.y, half, ph, 28); ctx.save(); ctx.clip();
      if (im) {
        drawCover(ctx, im, px, b.y, half, ph, k.blur === 'potong' ? .85 : .3);
        if (k.blur === 'blur') pixelate(ctx, px, b.y, half, ph * k.blurH / 100, 28);
      } else { ctx.globalAlpha = .15; ctx.fillStyle = ink; ctx.fillRect(px, b.y, half, ph); ctx.globalAlpha = 1; ctx.fillStyle = ink; Tx(ctx, T.pickPhoto, px + half / 2, b.y + ph / 2, 34 * s, 600, .6, 'center'); }
      ctx.restore();
      ctx.fillStyle = ink;
      Tx(ctx, x[1], px, b.y + ph + lab * 1.3, lab, 700, 1);
      if (x[2]) Tx(ctx, fmtShort(x[2]) + ' ' + iso(x[2]).slice(0, 4), px + half, b.y + ph + lab * 1.3, lab * .9, 500, .65, 'right');
    });
  }
  function graphic(ctx, b, g, ink, k, s, o, center) {
    if (!g || b.h < 40) return;
    ctx.save();
    if (g.type === 'radar') radar(ctx, b, g.vals, ink, k, s);
    else if (g.type === 'bodymap') bodymap(ctx, b, g.parts, ink, k, s);
    else if (g.type === 'hbars') hbars(ctx, b, g.rows, ink, k, s);
    else if (g.type === 'bars') bars(ctx, b, g, ink, k, s);
    else if (g.type === 'line') line(ctx, b, g.pts, ink, k, s, g.cap);
    else if (g.type === 'lines') lines(ctx, b, g, ink, k, s);
    else if (g.type === 'pairs') pairs(ctx, b, g, ink, k, s);
    else if (g.type === 'macro') macro(ctx, b, g, ink, k, s);
    else if (g.type === 'list') list(ctx, b, g, ink, k, s, center);
    else if (g.type === 'badges') badges(ctx, b, g, ink, k, s);
    else if (g.type === 'emblem') emblem(ctx, b, g, ink, k, s);
    else if (g.type === 'heat') heat(ctx, b, g, ink, k, s);
    else if (g.type === 'photos') photos(ctx, b, ink, o, s);
    ctx.restore();
  }
  // Grafik yang butuh ruang tinggi minimum (px pada skala 1).
  function graphMin(g) {
    if (!g) return 0;
    return { list: 110 * Math.min(8, g.rows ? g.rows.length + (g.more ? 1 : 0) : 4) * .6, badges: 360, photos: 520, emblem: 420, heat: 340, macro: 340, lines: 300, pairs: 300 }[g.type] || 320;
  }

  // ── QR (byte mode, koreksi M, versi 1–10). Dari algoritme Project Nayuki (MIT), diringkas. ─────────
  const QR = (function () {
    const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
    function rawMods(v) { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
    const dataCw = v => Math.floor(rawMods(v) / 8) - ECC[v] * BLK[v];
    function mul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
    function divisor(d) { const r = new Array(d).fill(0); r[d - 1] = 1; let root = 1; for (let i = 0; i < d; i++) { for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; }
    function remainder(data, dv) { const r = dv.map(() => 0); data.forEach(function (b) { const f = b ^ r.shift(); r.push(0); dv.forEach((c, i) => { r[i] ^= mul(c, f); }); }); return r; }
    function align(v, size) { if (v === 1) return []; const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p); return r; }
    const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x, y) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
      (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
    function make(text) {
      const bytes = Array.from(new TextEncoder().encode(String(text)));
      let v = 1; while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataCw(v) * 8) v++;
      if (v > 10) return null;
      const size = v * 4 + 17, cap = dataCw(v) * 8, bits = [];
      const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
      put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
      for (let p = 0xEC; bits.length < cap; p ^= 0xEC ^ 0x11) put(p, 8);
      const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
      const nb = BLK[v], el = ECC[v], raw = Math.floor(rawMods(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), dv = divisor(el), blocks = [];
      for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += d.length; const e = remainder(d, dv); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }
      const cw = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((bl, j) => { if (i !== shortLen - el || j >= nShort) cw.push(bl[i]); });
      const M = [], F = []; for (let y = 0; y < size; y++) { M.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
      const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
      for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
      [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy; if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d !== 2 && d !== 4); } });
      const ap = align(v, size), na = ap.length;
      for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
      const fmt = function (mask) {
        const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
        const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
        for (let i = 0; i <= 5; i++) set(8, i, g(i));
        set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
        set(8, size - 8, true);
      };
      fmt(0);
      if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); } }
      let i = 0;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
          const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
          if (!F[y][x] && i < cw.length * 8) { M[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
        }
      }
      // Pilih mask dengan penalti terkecil (aturan baris, blok 2×2 dan keseimbangan).
      let best = null, bestP = Infinity;
      for (let m = 0; m < 8; m++) {
        const G = M.map((row, y) => row.map((d, x) => (F[y][x] ? d : d !== (MASKS[m](x, y) === 0))));
        let pen = 0, dark = 0;
        for (let y = 0; y < size; y++) {
          let run = 1, runC = 1;
          for (let x = 0; x < size; x++) {
            if (G[y][x]) dark++;
            if (x > 0) { if (G[y][x] === G[y][x - 1]) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; } else run = 1; }
            if (x > 0) { if (G[x][y] === G[x - 1][y]) { runC++; if (runC === 5) pen += 3; else if (runC > 5) pen++; } else runC = 1; }
            if (x < size - 1 && y < size - 1 && G[y][x] === G[y][x + 1] && G[y][x] === G[y + 1][x] && G[y][x] === G[y + 1][x + 1]) pen += 3;
          }
        }
        pen += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
        if (pen < bestP) { bestP = pen; best = m; }
      }
      const out = M.map((row, y) => row.map((d, x) => (F[y][x] ? d : d !== (MASKS[best](x, y) === 0))));
      // format bits for the chosen mask
      const save = { M: M, F: F }; fmt(best);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (F[y][x]) out[y][x] = M[y][x];
      void save;
      return { size: size, mods: out, version: v, mask: best };
    }
    return { make: make };
  })();
  function drawQr(ctx, text, x, y, size, ink) {
    const q = QR.make(text); if (!q) return;
    const n = q.size + 2, cs = size / n, bg = ink === '#FFFFFF' ? '#0B0B0B' : '#FFFFFF';
    ctx.save(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = ink; rrect(ctx, x - cs, y - cs, size + 2 * cs, size + 2 * cs, cs * 2); ctx.fill();
    ctx.fillStyle = bg;
    for (let yy = 0; yy < q.size; yy++) for (let xx = 0; xx < q.size; xx++) if (q.mods[yy][xx]) ctx.fillRect(Math.floor(x + (xx + 1) * cs), Math.floor(y + (yy + 1) * cs), Math.ceil(cs), Math.ceil(cs));
    ctx.restore();
  }

  // ── tata letak: ukur dulu, lalu gambar ───────────────────────────────────────
  function opts() {
    const k = kp();
    const size = P.size, H = SIZES[size] || 1920;
    return { anim: P.anim === 'kinetic' ? 'kinetic' : 'minimal', dur: [6, 10, 15].indexOf(Number(P.dur)) !== -1 ? Number(P.dur) : 6, fx: P.fx === 'halus' ? 'halus' : 'polos',
      accent: st.src.accent || '', style: P.style === 'aksen' && !st.src.accent ? 'gelap' : P.style, size: size, H: H, ink: P.ink, align: P.align, pos: P.pos, s: P.scale === 'l' ? 1.18 : P.scale === 's' ? .86 : 1, corner: P.corner, frame: P.frame,
      foot: P.foot, name: String(P.name == null ? (st.src.first || '') : P.name).trim(), coach: (st.src.share && st.src.share.coach) || st.src.coach || '', cmp: PERIOD_KINDS[st.kind] || st.card.vsKey ? k.cmp : 'none', photo: st.photoBg, qrUrl: (st.src.share && st.src.share.qrUrl) || 'https://xnkbooking.my.id', avatars: st.avatars || {} };
  }
  function cmpText(stt, mode, vsKey) {
    const c = stt.cmp; if (!c || mode === 'none') return '';
    if (mode === 'prev' && c.prev) {
      const d = c.prev.cur - c.prev.prev;
      if (!c.prev.prev && !c.prev.cur) return '';
      const vs = T.vs[vsKey] || T.vsPrev;
      if (c.prev.pct && c.prev.prev > 0) return { up: d >= 0, t: Math.round(Math.abs(d) / c.prev.prev * 100) + '% ' + vs };
      return { up: d >= 0, t: (d >= 0 ? '+' : '−') + num(Math.abs(d)) + ' ' + vs };
    }
    if (mode === 'start' && c.start) return { t: c.start + ' ' + T.sinceStart };
    if (mode === 'target' && c.target) return { t: T.of + ' ' + num(c.target) + (/kcal/.test(stt.v) ? ' kcal' : / g/.test(stt.v) ? ' g' : '') };
    return '';
  }
  function measure(ctx, card, o) {
    const s = o.s, stack = o.style === 'teks', cmpOn = o.cmp && o.cmp !== 'none' && card.stats.some(x => cmpText(x, o.cmp, card.vsKey));
    const hd = (card.title ? 64 * s : 0) + (o.foot.date && card.date ? 50 * s : 0) + 28 * s;
    const cols = stack ? 1 : Math.min(3, Math.max(1, card.stats.length === 4 ? 2 : card.stats.length));
    const rows = Math.ceil(card.stats.length / cols);
    const cellH = stack ? (176 + (cmpOn ? 42 : 0)) * s : (124 + (cmpOn ? 40 : 0)) * s;
    const statsH = card.stats.length ? rows * cellH + 10 * s : 0;
    const footH = (o.foot.logo ? 54 : 0) * s + (o.name ? 50 * s : 0) + (o.foot.coach && o.coach ? 44 * s : 0) + 34 * s;
    const footBox = Math.max(footH, o.foot.qr ? 170 * s : 0);
    return { hd: hd, cols: cols, rows: rows, cellH: cellH, statsH: statsH, footH: footBox, cmpOn: cmpOn };
  }
  /** Kotak tiap blok di kanvas (untuk menggambar dan untuk tools/share-check.js). */
  function layout(card, o) {
    const cnv = document.createElement('canvas'), ctx = cnv.getContext('2d');
    const boxed = o.style === 'gelap' || o.style === 'terang' || o.style === 'aksen';
    const pad = 72, H = o.H, transparentStory = !boxed && o.size === 'story';
    const safeTop = transparentStory ? 170 : pad, safeBot = transparentStory ? 220 : pad;
    let s = o.s, m, gH, avail, total;
    for (let tries = 0; tries < 10; tries++) {
      m = measure(ctx, card, Object.assign({}, o, { s: s }));
      avail = H - safeTop - safeBot;
      const gMin = card.g ? graphMin(card.g) * s : 0;
      const gap = card.g ? 30 * s : 0;
      const fixed = m.hd + m.statsH + gap + 34 * s + m.footH;
      gH = card.g ? Math.max(gMin, Math.min(boxed ? Infinity : 820 * s, avail - fixed)) : 0;
      total = fixed + gH;
      if (total <= avail + .5 || s < .62) break;
      s *= .92;
    }
    if (total > avail && card.g) gH = Math.max(80, gH - (total - avail));
    total = m.hd + m.statsH + (card.g ? 30 * s : 0) + gH + 34 * s + m.footH;
    let y;
    if (boxed) y = pad + Math.max(0, (avail - total) / 2) * 0;
    else y = o.pos === 'atas' ? safeTop : o.pos === 'tengah' ? safeTop + (avail - total) / 2 : safeTop + avail - total;
    y = Math.max(safeTop, y);
    const x = pad, w = W - pad * 2;
    const R = {};
    R.head = { x: x, y: y, w: w, h: m.hd }; y += m.hd;
    R.stats = { x: x, y: y, w: w, h: m.statsH, cols: m.cols, cellH: m.cellH, cmpOn: m.cmpOn }; y += m.statsH;
    if (card.g) { y += 30 * s; R.graph = { x: x, y: y, w: w, h: gH }; y += gH; }
    y += 34 * s;
    if (boxed) y = Math.max(y, H - pad - m.footH);
    R.foot = { x: x, y: y, w: w, h: m.footH };
    R.s = s; R.H = H;
    return R;
  }
  function drawHead(ctx, card, R, o, ink, k) {
    const b = R.head, s = R.s, c = o.align === 'tengah', ax = c ? b.x + b.w / 2 : b.x, al = c ? 'center' : 'left';
    ctx.fillStyle = ink;
    let y = b.y;
    if (card.title) { const t = card.title.toUpperCase(), px = fit(ctx, t, 58 * s, 800, b.w); Tx(ctx, t, ax, y + 52 * s, px, 800, k, al); y += 64 * s; }
    if (o.foot.date && card.date) Tx(ctx, card.date, ax, y + 38 * s, 36 * s, 500, .72 * k, al);
  }
  function arrow(ctx, x, y, sz, up) {
    ctx.beginPath();
    if (up) { ctx.moveTo(x, y); ctx.lineTo(x + sz, y); ctx.lineTo(x + sz / 2, y - sz * .9); }
    else { ctx.moveTo(x, y - sz * .9); ctx.lineTo(x + sz, y - sz * .9); ctx.lineTo(x + sz / 2, y); }
    ctx.closePath(); ctx.fill();
  }
  function drawStats(ctx, card, R, o, ink, k) {
    const b = R.stats, s = R.s, stack = o.style === 'teks', c = o.align === 'tengah';
    card.stats.forEach(function (stt, i) {
      const col = i % b.cols, row = Math.floor(i / b.cols), cw = b.w / b.cols, x = b.x + col * cw, y = b.y + row * b.cellH;
      const ax = c ? x + cw / 2 : x, al = c ? 'center' : 'left';
      const kk = ease(k * card.stats.length - i * .6);
      const v = animText(stt.v, kk), vpx = fit(ctx, stt.v, (stack ? 100 : 62) * s, 800, cw - (stt.medal ? 70 * s : 16));
      ctx.fillStyle = ink;
      if (stack) { Tx(ctx, v, ax - (stt.medal && c ? 30 * s : 0), y + 96 * s, vpx, 800, Math.min(1, kk * 2), al); Tx(ctx, stt.l, ax, y + 148 * s, 40 * s, 500, .82 * Math.min(1, kk * 2), al); }
      else { caps(ctx, stt.l, ax, y + 36 * s, 26 * s, .7 * Math.min(1, kk * 2), al, cw - 16); Tx(ctx, v, ax, y + 104 * s, vpx, 800, Math.min(1, kk * 2), al); }
      if (stt.medal) { font(ctx, 800, vpx); const vw = ctx.measureText(stt.v).width; const mx = c ? ax + vw / 2 + 34 * s - (stack ? 30 * s : 0) : ax + vw + 34 * s; medal(ctx, mx, y + (stack ? 66 : 80) * s, (stack ? 26 : 22) * s, Math.min(1, kk * 2)); }
      if (b.cmpOn) {
        const t = cmpText(stt, o.cmp, card.vsKey);
        if (t) {
          const yy = y + (stack ? 194 : 144) * s, px = 28 * s;
          font(ctx, 600, px); const tw = ctx.measureText(t.t).width + (t.up != null ? px : 0);
          let xx = c ? ax - tw / 2 : ax;
          ctx.globalAlpha = .8 * Math.min(1, kk * 2);
          if (t.up != null) { arrow(ctx, xx, yy - 2, px * .72, t.up); xx += px; }
          Tx(ctx, t.t, xx, yy, fit(ctx, t.t, px, 600, cw - 20 - px), 600, .8 * Math.min(1, kk * 2));
        }
      }
    });
  }
  function drawAvatar(ctx, src, x, y, d) {
    if (!src || !src.complete || !src.naturalWidth) return 0;
    ctx.save(); ctx.shadowColor = 'transparent'; ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, 7); ctx.clip(); drawCover(ctx, src, x, y, d, d); ctx.restore();
    return d;
  }
  function drawFoot(ctx, card, R, o, ink, img, k) {
    const b = R.foot, s = R.s, c = o.align === 'tengah' && !o.foot.qr;
    ctx.globalAlpha = k; ctx.fillStyle = ink;
    const qr = o.foot.qr ? 150 * s : 0, w = b.w - (qr ? qr + 30 : 0);
    let y = b.y;
    if (o.foot.logo) {
      const lh = 54 * s; font(ctx, 900, 60 * s); const tw = ctx.measureText('XNK').width, lw = img ? Math.round(lh * img.width / img.height) : 0;
      const tot = lw + (lw ? 16 : 0) + tw, x0 = c ? b.x + (w - tot) / 2 : b.x;
      if (img) ctx.drawImage(tinted(img, lw, lh, ink), x0, y);
      Tx(ctx, 'XNK', x0 + lw + (lw ? 16 : 0), y + lh * .85, 60 * s, 900, k);
      y += lh + 12 * s;
    }
    const me = o.foot.me && st.avImg.me, cp = o.foot.coachPic && st.avImg.coach;
    if (o.name) {
      const d = 46 * s; let x0 = b.x;
      font(ctx, 600, 40 * s); const nw = ctx.measureText(o.name).width + (me && me.naturalWidth ? d + 14 : 0);
      if (c) x0 = b.x + (w - nw) / 2;
      if (me && me.naturalWidth) { drawAvatar(ctx, me, x0, y + 4 * s, d); x0 += d + 14; }
      Tx(ctx, o.name, x0, y + 40 * s, fit(ctx, o.name, 40 * s, 600, w), 600, .95 * k);
      y += 52 * s;
    }
    if (o.foot.coach && o.coach) {
      const t = T.coachedBy + ' ' + o.coach, d = 38 * s; let x0 = b.x;
      font(ctx, 500, 32 * s); const nw = ctx.measureText(t).width + (cp && cp.naturalWidth ? d + 12 : 0);
      if (c) x0 = b.x + (w - nw) / 2;
      if (cp && cp.naturalWidth) { drawAvatar(ctx, cp, x0, y + 4 * s, d); x0 += d + 12; }
      Tx(ctx, t, x0, y + 34 * s, 32 * s, 500, .7 * k);
    }
    if (qr) drawQr(ctx, o.qrUrl, b.x + b.w - qr, b.y + Math.max(0, (b.h - qr) / 2), qr, ink);
    ctx.globalAlpha = 1;
  }
  let fontsP = null;
  function loadFonts() {
    if (!fontsP) fontsP = Promise.all(['400 60px Anton', '900 60px Inter', '600 40px Inter', '500 40px Inter'].map(f => (document.fonts ? document.fonts.load(f) : Promise.resolve()).catch(() => null))).catch(() => null);
    return fontsP;
  }
  /** Gambar satu kartu. o.t = waktu animasi 0..1 (1 = gambar diam), o.scale = 1 atau 2 (HQ), o.video = latar penuh. */
  async function draw(card, o, canvas) {
    const sc = o.scale || 1, H = o.H;
    canvas = canvas || document.createElement('canvas');
    if (canvas.width !== W * sc || canvas.height !== H * sc) { canvas.width = W * sc; canvas.height = H * sc; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!o.noFonts) await loadFonts();
    const img = await logo();
    paint(ctx, card, o, img);
    return canvas;
  }
  const isBoxed = o => o.style === 'gelap' || o.style === 'terang' || o.style === 'aksen';
  const inkOf = o => (o.style === 'gelap' || o.style === 'aksen' ? '#FFFFFF' : o.style === 'terang' ? '#0B0B0B' : (o.ink === 'hitam' ? '#0B0B0B' : '#FFFFFF'));
  // Fase T3: efek (cahaya lembut, vinyet, kilau, butir film) hanya di kartu berlatar, mati bawaan (pemilik 2026-11-18: warna lama lebih bagus).
  const fxOn = o => o.fx !== 'polos' && (isBoxed(o) || o.style === 'foto' || o.video);
  let grainTile = null;
  /** Butir film: satu ubin 256 px dengan derau tetap (seed), dibuat sekali. */
  function grain() {
    if (grainTile) return grainTile;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'), d = x.createImageData(256, 256);
    let seed = 1337;
    for (let i = 0; i < d.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const v = 128 + ((seed / 2147483647) - .5) * 200; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    grainTile = c; return c;
  }
  function clipCard(ctx, o) { const rad = o.corner === 'bulat' && !o.video ? 72 : 0; rrect(ctx, 0, 0, W, o.H, rad); ctx.clip(); }
  function radial(ctx, x, y, r, stops, H) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(s => g.addColorStop(s[0], s[1])); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  /** Latar kartu (transparan, gelap/terang/aksen dengan cahaya lembut, foto). Mengembalikan warna tinta. */
  function paintBg(ctx, o) {
    const H = o.H, boxed = isBoxed(o), ink = inkOf(o), fx = fxOn(o);
    const rad = o.corner === 'bulat' ? 72 : 0;
    if (o.video && !boxed && o.style !== 'foto') { ctx.fillStyle = ink === '#FFFFFF' ? '#0B0B0B' : '#FFFFFF'; ctx.fillRect(0, 0, W, H); }
    if (boxed) {
      ctx.save(); clipCard(ctx, o);
      const light = o.style === 'terang';
      ctx.fillStyle = o.style === 'aksen' ? (o.accent || '#0B0B0B') : light ? '#FFFFFF' : '#0B0B0B'; ctx.fillRect(0, 0, W, H);
      if (fx && light) {
        const g = ctx.createLinearGradient(0, 0, W * .4, H);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(60,50,30,.07)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      } else if (fx) {
        const top = o.style === 'aksen' ? .16 : .10;
        radial(ctx, W * .12, H * .04, Math.max(W, H) * .85, [[0, 'rgba(255,255,255,' + top + ')'], [.45, 'rgba(255,255,255,' + top * .3 + ')'], [1, 'rgba(255,255,255,0)']], H);
        radial(ctx, W * .9, H, H * .6, [[0, 'rgba(255,255,255,.04)'], [1, 'rgba(255,255,255,0)']], H);
      }
      if (fx) {
        const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.hypot(W, H) * .62);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, light ? 'rgba(0,0,0,.08)' : o.style === 'aksen' ? 'rgba(0,0,0,.38)' : 'rgba(0,0,0,.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
      if (fx && !light && !o.video) {   // garis kilau tipis di tepi kartu
        ctx.save(); clipCard(ctx, o);
        const sh = ctx.createLinearGradient(0, 0, W, 0);
        sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.3, 'rgba(255,255,255,.35)'); sh.addColorStop(.7, 'rgba(255,255,255,.12)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = sh; ctx.lineWidth = 2; rrect(ctx, 1, 1, W - 2, H - 2, Math.max(0, rad - 1)); ctx.stroke(); ctx.restore();
      }
    }
    if (o.style === 'foto') {
      if (o.photo) {
        drawCover(ctx, o.photo, 0, 0, W, H);
        const kk = kp();
        if (kk.blur === 'blur') pixelate(ctx, 0, 0, W, H * kk.blurH / 100, 36);
        const g = ctx.createLinearGradient(0, 0, 0, H), c = ink === '#FFFFFF' ? '0,0,0' : '255,255,255';
        const a = o.pos === 'atas' ? [.65, .1, 0] : o.pos === 'bawah' ? [0, .15, .75] : [.2, .5, .2];
        g.addColorStop(0, 'rgba(' + c + ',' + a[0] + ')'); g.addColorStop(.5, 'rgba(' + c + ',' + a[1] + ')'); g.addColorStop(1, 'rgba(' + c + ',' + a[2] + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        if (fx) { const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .4, W / 2, H / 2, Math.hypot(W, H) * .6); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
      } else { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(0, 0, W, H); Tx(ctx, T.pickPhoto, W / 2, H / 2, 54, 600, .5, 'center'); }
      if (rad && !o.video) { ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = '#000'; rrect(ctx, 0, 0, W, H, rad); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
    }
    if (o.frame) { ctx.save(); ctx.strokeStyle = o.accent && o.style !== 'aksen' ? o.accent : ink; ctx.globalAlpha = .9; ctx.lineWidth = 6; rrect(ctx, 30, 30, W - 60, H - 60, Math.max(0, rad - 30)); ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = ink; ctx.textBaseline = 'alphabetic';
    return ink;
  }
  /** Teks putih di atas transparan: cahaya lembut agar terbaca di foto apa pun. */
  function textShadow(ctx, o, ink) {
    if (ink === '#FFFFFF' && !isBoxed(o) && o.style !== 'foto' && !o.video) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 2; }
  }
  /** Butir film di atas semuanya, hanya di dalam kartu; bergeser per bingkai video. */
  function paintGrain(ctx, o, frame) {
    if (!fxOn(o)) return;
    ctx.save(); ctx.shadowColor = 'transparent'; clipCard(ctx, o);
    ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = o.style === 'terang' ? .07 : .10;
    const t = grain(), ox = frame ? (frame * 97) % 256 : 0, oy = frame ? (frame * 61) % 256 : 0;
    ctx.translate(-ox, -oy); ctx.fillStyle = ctx.createPattern(t, 'repeat'); ctx.fillRect(0, 0, W + 256, o.H + 256);
    ctx.restore();
  }
  function paintContent(ctx, card, o, img, ink, k) {
    textShadow(ctx, o, ink);
    const R = layout(card, o);
    drawHead(ctx, card, R, o, ink, ease(k * 3));
    drawStats(ctx, card, R, o, ink, ease((k - .1) * 1.6));
    if (R.graph) graphic(ctx, R.graph, card.g, ink, ease((k - .3) * 1.6), R.s, o, o.align === 'tengah');
    drawFoot(ctx, card, R, o, ink, img, ease((k - .55) * 2.5));
    ctx.shadowColor = 'transparent';
    return R;
  }
  function paint(ctx, card, o, img) {
    const ink = paintBg(ctx, o);
    const R = paintContent(ctx, card, o, img, ink, o.t == null ? 1 : o.t);
    paintGrain(ctx, o, 0);
    return R;
  }

  // ── Fase T3: motion graphics. Minimal (tenang) dan Kinetic (judul dan angka raksasa). Bingkai terakhir = kartu diam.
  const E = {
    outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    outBack: t => { const c = 1.70158, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; },
    inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outQuint: t => 1 - Math.pow(1 - t, 5)
  };
  const clamp01 = v => Math.max(0, Math.min(1, v));
  /** Adegan kinetic dari isi kartu: 3 / 5 / 7 adegan untuk 6 / 10 / 15 detik. */
  function kineticScenes(card, dur) {
    const max = dur >= 15 ? 7 : dur >= 10 ? 5 : 3, out = [{ type: 'title' }];
    const rec = card.stats.find(x => x.medal && !/^0(\D|$)/.test(String(x.v)));
    card.stats.slice(0, 4).forEach(x => out.push({ type: 'stat', s: x }));
    if (card.g && card.g.type !== 'photos') out.push({ type: 'graph' });
    if (rec) out.push({ type: 'record', s: rec });
    const list = out.slice(0, max);
    if (rec && max >= 4 && !list.some(x => x.type === 'record')) list[list.length - 1] = { type: 'record', s: rec };
    if (list.length < 2) list.push({ type: 'title' });
    return list;
  }
  function sceneTitle(ctx, card, o, ink, p) {
    const H = o.H, t = String(card.title || '').toUpperCase(), inP = clamp01(p / .35), outP = clamp01((p - .85) / .15);
    const px = t ? fit(ctx, t, Math.min(H * .16, 260), 800, W * .86) : 120, sc = 1 + .35 * (1 - E.outExpo(inP));
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.fillStyle = ink;
    if (t) {
      for (let g = 3; g >= 1; g--) { const gs = sc + g * .06 * (1 - inP); ctx.save(); ctx.scale(gs, gs); Tx(ctx, t, 0, px * .35, px, 800, .12 * (1 - inP) * (1 - outP), 'center'); ctx.restore(); }
      ctx.save(); ctx.scale(sc * (1 + .12 * outP), sc * (1 + .12 * outP)); Tx(ctx, t, 0, px * .35, px, 800, 1 - outP, 'center'); ctx.restore();
    }
    if (card.date) caps(ctx, card.date, 0, px * .35 + 96, 40, .75 * clamp01((p - .25) / .25) * (1 - outP), 'center', W * .8);
    ctx.restore();
  }
  function sceneStat(ctx, sc, o, ink, p, idx) {
    const H = o.H, inP = clamp01(p / .28), outP = clamp01((p - .86) / .14);
    const v = String(sc.s.v), count = animText(v, E.outQuint(clamp01(p / .6)));
    const px = fit(ctx, v, Math.min(H * .2, 330), 800, W * .84);
    const zoomIn = idx % 2 === 1;   // berganti-ganti: dorong dari kanan, lalu zoom
    ctx.save();
    const zoom = zoomIn ? 1 + 1.2 * (1 - E.outExpo(inP)) : 1, dx = zoomIn ? 0 : W * (1 - E.outExpo(inP)), ex = 1 + .18 * E.inOutCubic(outP);
    ctx.translate(W / 2 + dx, H / 2); ctx.scale(zoom * ex, zoom * ex);
    const a = (zoomIn ? clamp01(inP * 2) : 1) * (1 - outP), wipe = E.outExpo(clamp01((p - .1) / .4));
    ctx.fillStyle = ink; ctx.globalAlpha = a;
    ctx.fillRect(-W * .3 * wipe, px * .28, W * .6 * wipe, Math.max(4, px * .03));   // garis penyapu di bawah angka
    Tx(ctx, count, 0, px * .12, px, 800, a, 'center');
    caps(ctx, sc.s.l, 0, px * .28 + 80, 44, a * .85, 'center', W * .8);
    if (sc.s.medal) medal(ctx, 0, -px * 1.05 - 60, 52 * E.outBack(clamp01((p - .2) / .3)), a);
    ctx.restore();
  }
  function sceneGraph(ctx, card, o, ink, p) {
    const H = o.H, outP = clamp01((p - .88) / .12), b = { x: 80, y: H * .22, w: W - 160, h: H * .56 };
    ctx.save(); ctx.globalAlpha = 1 - outP; ctx.translate(W / 2, H / 2); const z = 1 + .06 * (1 - E.outExpo(clamp01(p / .4))); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
    ctx.fillStyle = ink; ctx.strokeStyle = ink;
    graphic(ctx, b, card.g, ink, E.outQuint(clamp01((p - .05) / .7)), 1.15, o, true);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function sceneRecord(ctx, sc, o, ink, p) {
    const H = o.H, drop = E.outBack(clamp01(p / .35)), outP = clamp01((p - .86) / .14);
    const t = P.lang === 'id' ? 'REKOR BARU' : 'NEW RECORD', px = fit(ctx, t, 190, 800, W * .86), a = clamp01((p - .15) / .2) * (1 - outP);
    const gold = ink === '#FFFFFF' || o.style === 'aksen';   // emas terbaca di latar gelap; di latar terang judul memakai tinta + garis emas
    medal(ctx, W / 2, H * .36 * drop - H * .05 * (1 - drop), 110, 1 - outP);
    ctx.fillStyle = gold ? GOLD : ink; Tx(ctx, t, W / 2, H * .55, px, 800, a, 'center');
    if (!gold) { ctx.fillStyle = GOLD2; ctx.globalAlpha = a; ctx.fillRect(W * .2, H * .55 + 24, W * .6 * E.outExpo(clamp01((p - .2) / .3)), 10); ctx.globalAlpha = 1; }
    const v = String(sc.s.v);
    ctx.fillStyle = ink; Tx(ctx, v, W / 2, H * .55 + 140, fit(ctx, v, 96, 800, W * .8), 800, clamp01((p - .3) / .2) * (1 - outP), 'center');
    caps(ctx, sc.s.l, W / 2, H * .55 + 210, 36, .8 * clamp01((p - .35) / .2) * (1 - outP), 'center', W * .8);
  }
  /** Lama tiap bagian video kinetic (detik). */
  function kineticTimes(dur) { const assemble = Math.min(2, dur * .22), hold = Math.max(.9, dur * .1); return { assemble: assemble, scenes: Math.max(1, dur - assemble - hold) }; }
  /** Satu bingkai video pada detik t. o.anim = 'minimal' | 'kinetic', o.dur = detik. Pada t ≥ akhir animasi hasilnya sama dengan kartu diam. */
  function animFrame(ctx, card, o, img, t, frame) {
    const dur = o.dur || 6, H = o.H;
    ctx.clearRect(0, 0, W, H);
    const ink = paintBg(ctx, o);
    if (o.anim === 'kinetic') {
      const tm = kineticTimes(dur), scenes = kineticScenes(card, dur), per = tm.scenes / scenes.length;
      if (t < tm.scenes) {
        const i = Math.min(scenes.length - 1, Math.floor(t / per)), p = (t - i * per) / per, sc = scenes[i];
        if (sc.type === 'title') sceneTitle(ctx, card, o, ink, p);
        else if (sc.type === 'stat') sceneStat(ctx, sc, o, ink, p, i);
        else if (sc.type === 'graph') sceneGraph(ctx, card, o, ink, p);
        else sceneRecord(ctx, sc, o, ink, p);
        ctx.globalAlpha = 1; ctx.fillStyle = ink;
      } else {
        const p = clamp01((t - tm.scenes) / tm.assemble), z = 1 + .14 * (1 - E.outExpo(p));
        ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
        paintContent(ctx, card, o, img, ink, p >= 1 ? 1 : E.outQuint(p));
        ctx.restore();
      }
    } else {
      const reveal = Math.min(3.6, dur * .6), k = clamp01(t / reveal), zp = clamp01(t / (dur * .85));
      const z = 1 + .03 * (1 - E.inOutCubic(zp));
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
      paintContent(ctx, card, o, img, ink, k);
      ctx.restore();
    }
    paintGrain(ctx, o, t >= dur ? 0 : frame);
  }

  // ── lembar editor ────────────────────────────────────────────────────────────
  const st = { kind: '', src: null, opts: {}, card: null, kinds: [], per: {}, perLoading: '', blob: null, url: '', host: false, token: 0, pending: null, tray: [], tab: 'kartu',
    photoA: null, photoB: null, photoAInfo: '', photoBInfo: '', photoBg: null, avatars: null, avImg: {}, prevName: null, recording: false, full: false };
  const $ = id => document.getElementById(id);
  const isDesk = () => window.innerWidth >= 768;
  const chip = (grp, val, label, cur, extra) => '<button type="button" class="chip' + (String(cur) === String(val) ? ' active' : '') + '" role="radio" aria-checked="' + (String(cur) === String(val)) + '" onclick="window.shareSet(\'' + grp + '\',\'' + val + '\')"' + (extra || '') + '>' + label + '</button>';
  const toggle = (id, label, on, grp) => '<label class="row-between sh-toggle"><span>' + label + '</span><span class="toggle"><input type="checkbox"' + (on ? ' checked' : '') + ' onchange="window.shareSet(\'' + grp + '\',this.checked)" aria-label="' + esc(label) + '"><span></span></span></label>';
  const ic = n => (window.icon ? window.icon(n) : '');

  function ensureShell() {
    const sh = $('sheet-share');
    if (!sh || $('share-stage')) return;
    sh.classList.add('share-sheet');
    sh.innerHTML = '<div class="sh-top"><button type="button" class="icon-btn plain" onclick="window.closeModal()" aria-label="Tutup">' + ic('x') + '</button>' +
      '<h2 class="sh-title" id="share-title">Bagikan</h2><button type="button" class="btn btn-ghost btn-sm sh-reset" onclick="window.shareReset()">Reset</button></div>' +
      '<div class="sh-main"><div class="sh-stage" id="share-stage">' +
      '<button type="button" class="icon-btn plain sh-arrow prev" onclick="window.shareStep(-1)" aria-label="Kartu sebelumnya">' + ic('chevron-left') + '</button>' +
      '<div class="share-preview" id="share-box" role="button" tabindex="0" aria-label="Pratinjau kartu. Geser untuk ganti kartu, ketuk untuk layar penuh."><img id="share-img" alt="Pratinjau kartu bagikan" draggable="false"><canvas id="share-cnv" class="sh-cnv hide" aria-hidden="true"></canvas><div class="sh-busy hide" id="share-busy"></div></div>' +
      '<button type="button" class="icon-btn plain sh-arrow next" onclick="window.shareStep(1)" aria-label="Kartu berikutnya">' + ic('chevron-right') + '</button>' +
      '<div class="sh-dots" id="share-dots" aria-hidden="true"></div></div>' +
      '<div class="sh-side"><div class="sh-tools" id="share-tabs" role="tablist" aria-label="Alat kartu"></div><div class="sh-body" id="share-body"></div></div></div>' +
      '<div class="sh-foot" id="share-foot"></div>' +
      '<input type="file" id="share-file" accept="image/*" class="sr-only" onchange="window.shareFile(this)" aria-label="Pilih foto">';
    stageGestures($('share-box'));
  }
  function stageGestures(box) {
    let x0 = null, y0 = 0, moved = false;
    box.addEventListener('pointerdown', function (e) { x0 = e.clientX; y0 = e.clientY; moved = false; }, { passive: true });
    box.addEventListener('pointermove', function (e) { if (x0 !== null && Math.abs(e.clientX - x0) > 8) moved = true; }, { passive: true });
    box.addEventListener('pointerup', function (e) {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { window.shareStep(dx < 0 ? 1 : -1); return; }
      if (!moved) { if (st.playing) { stopPlay(); renderControls(); } else if (!isDesk() && st.tab) window.shareTab(''); else window.shareFull(); }
    });
    box.addEventListener('pointercancel', function () { x0 = null; });
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.shareFull(); } });
  }
  // Alat: di HP bilah ikon di bawah pratinjau (panel terbuka hanya saat diketuk), di desktop kolom kanan yang ramping.
  // Fase X: di HP hanya lima alat utama + "Lainnya"; desktop menampilkan semuanya.
  const TOOLS_MAIN = [['kartu', 'Kartu', 'layers'], ['gaya', 'Gaya', 'palette'], ['ukuran', 'Ukuran', 'ratio'], ['isi', 'Isi', 'list-checks'], ['privasi', 'Privasi', 'eye-off']];
  const TOOLS_MORE = [['template', 'Template', 'sparkles'], ['tata', 'Tata letak', 'layout-template'], ['teks', 'Teks', 'type'], ['ekspor', 'Ekspor', 'download']];
  const TOOLS = TOOLS_MAIN.concat(TOOLS_MORE);
  const row = (label, inner) => '<div class="sh-row"><span class="sh-lbl">' + label + '</span><div class="sh-chips" role="radiogroup" aria-label="' + esc(label) + '">' + inner + '</div></div>';
  function paneKartu() {
    const k = kp(), cur = st.kind;
    let h = '<div class="sh-kinds" role="radiogroup" aria-label="Jenis kartu">' + st.kinds.map(kd => '<button type="button" class="sh-kind' + (kd === cur ? ' active' : '') + '" role="radio" aria-checked="' + (kd === cur) + '" onclick="window.shareSet(\'kind\',\'' + kd + '\')">' + ic(KIND_ICON[kd]) + '<span>' + KIND_NAME[kd] + '</span></button>').join('') + '</div>';
    if (PERIOD_KINDS[cur] && st.src.loadPeriod) {
      const per = k.period;
      h += row('Periode', PERIODS.map(p => chip('period', p, { hari: cur === 'gizi' ? 'Hari ini' : (cur === 'ukuran' ? 'Semua' : 'Latihan ini'), minggu: 'Minggu', bulan: 'Bulan', '3bulan': '3 bulan' }[p], per)).join('') +
        '<label class="chip sh-date' + (/^tanggal:/.test(per) ? ' active' : '') + '">' + ic('calendar') + '<input type="date" aria-label="Pilih tanggal" max="' + esc(st.src.today) + '" value="' + esc(/^tanggal:/.test(per) ? per.slice(8) : '') + '" onchange="window.shareSet(\'period\', this.value ? \'tanggal:\' + this.value : \'hari\')"></label>');
    }
    const modes = cmpModes();
    if (modes.length) h += row('Banding', [['none', 'Tidak']].concat(modes).map(m => chip('cmp', m[0], m[1], k.cmp)).join(''));
    return h;
  }
  function cmpModes() {
    const c = st.card; if (!c) return [];
    const has = m => c.allStats.some(x => x.cmp && (m === 'prev' ? x.cmp.prev : x.cmp[m]));
    const out = [];
    if (has('prev')) out.push(['prev', c.vsKey === 'session' ? 'Sesi lalu' : c.vsKey === 'month' ? 'Bulan lalu' : 'Periode lalu']);
    if (has('start')) out.push(['start', 'Sejak awal']);
    if (has('target')) out.push(['target', 'Target']);
    return out;
  }
  function paneTemplate() {
    return row('Template', Object.keys(PRESETS).map(p => chip('preset', p, { minimal: 'Minimal', bold: 'Bold', strava: 'Strava', hevy: 'Hevy', polos: 'Polos' }[p], P.preset)).join('') + (P.preset === 'kustom' ? chip('preset', 'kustom', 'Kustom', 'kustom') : ''));
  }
  function paneGaya() {
    const boxed = P.style === 'gelap' || P.style === 'terang' || P.style === 'aksen';
    let h = row('Gaya', [['teks', 'Transparan'], ['grafik', 'Transp. + grafik'], ['gelap', 'Gelap'], ['terang', 'Terang']].concat(st.src.accent ? [['aksen', 'Warna aksen']] : [], [['foto', 'Foto']]).map(x => chip('style', x[0], x[1], P.style)).join(''));
    if (!boxed) h += row('Warna teks', chip('ink', 'putih', 'Putih', P.ink) + chip('ink', 'hitam', 'Hitam', P.ink));
    if (boxed || P.style === 'foto') h += row('Efek', chip('fx', 'polos', 'Polos', P.fx || 'polos') + chip('fx', 'halus', 'Grain + cahaya', P.fx || 'polos'));
    if (P.style === 'foto') h += row('Foto latar', '<button type="button" class="chip" onclick="window.sharePick(\'bg\')">' + ic('image') + (st.photoBg ? 'Ganti foto' : 'Pilih foto') + '</button>') + blurField();
    return h;
  }
  function paneUkuran() {
    return row('Ukuran', [['story', 'Story 9:16'], ['portrait', 'Portrait 4:5'], ['kotak', 'Kotak 1:1']].map(x => chip('size', x[0], x[1], P.size)).join(''));
  }
  function paneTata() {
    const boxed = P.style === 'gelap' || P.style === 'terang' || P.style === 'aksen';
    let h = row('Rata', chip('align', 'kiri', 'Kiri', P.align) + chip('align', 'tengah', 'Tengah', P.align));
    if (!boxed) h += row('Posisi', chip('pos', 'atas', 'Atas', P.pos) + chip('pos', 'tengah', 'Tengah', P.pos) + chip('pos', 'bawah', 'Bawah', P.pos));
    h += row('Teks', chip('scale', 's', 'Kecil', P.scale) + chip('scale', 'm', 'Sedang', P.scale) + chip('scale', 'l', 'Besar', P.scale));
    h += row('Sudut', chip('corner', 'bulat', 'Bulat', P.corner) + chip('corner', 'kotak', 'Kotak', P.corner) + chip('frame', !P.frame, 'Bingkai', 'false', P.frame ? ' aria-pressed="true"' : '').replace('class="chip"', 'class="chip' + (P.frame ? ' active' : '') + '"'));
    return h;
  }
  function paneEkspor() {
    const n = st.tray.length;
    let h = row('Format', fmtSeg());
    if (P.fmt === 'video') {
      h += row('Animasi', chip('anim', 'minimal', 'Minimal', P.anim || 'minimal') + chip('anim', 'kinetic', 'Kinetic', P.anim || 'minimal'));
      h += row('Durasi', [6, 10, 15].map(d => chip('dur', d, d + ' dtk', String(P.dur || 6))).join(''));
      h += '<button type="button" class="chip sh-play" id="share-play" aria-pressed="' + !!st.playing + '" onclick="window.sharePlay()">' + ic(st.playing ? 'square' : 'play') + (st.playing ? 'Berhenti' : 'Putar pratinjau') + '</button>';
    }
    return h + '<p class="sh-note">' + (P.fmt === 'video' ? (P.anim === 'kinetic' ? 'Kinetic: judul dan angka besar masuk satu per satu, lalu kartu lengkap.' : 'Minimal: angka naik, grafik tergambar, lalu kartu diam.') + ' ' + (P.dur || 6) + ' detik tanpa suara; latar transparan jadi gelap.' : P.fmt === 'hq' ? 'Gambar 2160 px untuk hasil paling tajam.' : 'Gambar PNG 1080 px.') + ' Set: ' + n + '/5 kartu.</p>';
  }
  function blurField() {
    const k = kp();
    return row('Wajah', chip('blur', 'none', 'Tidak', k.blur) + chip('blur', 'blur', 'Mozaik', k.blur) + chip('blur', 'potong', 'Potong atas', k.blur)) +
      (k.blur === 'blur' ? '<div class="sh-row"><label class="sh-lbl" for="share-blurh">Mozaik ' + k.blurH + '%</label><input type="range" id="share-blurh" min="10" max="50" step="2" value="' + k.blurH + '" oninput="window.shareSet(\'blurH\', this.value)"></div>' : '');
  }
  function paneIsi() {
    const c = st.card, k = kp(), kind = st.kind;
    let h = '';
    if (kind === 'foto') {
      const list = (st.src.photos || []);
      const pick = (slot, cur) => '<div class="sh-photo-pick"><span class="label">' + (slot === 'a' ? 'Sebelum' : 'Sesudah') + '</span><div class="chips sh-chips">' +
        list.slice(0, 24).map(p => '<button type="button" class="chip' + (cur === p.id ? ' active' : '') + '" onclick="window.sharePhoto(\'' + slot + '\',\'' + esc(p.id) + '\')">' + esc(fmtShort(p.tanggal)) + ' · ' + esc(p.sisi) + '</button>').join('') +
        '<button type="button" class="chip" onclick="window.sharePick(\'' + slot + '\')">' + ic('smartphone') + 'Dari HP</button></div></div>';
      h += '<div class="field sh-field">' + (list.length ? '' : '<p class="li-sub">Belum ada foto progres. Pilih dari HP.</p>') + pick('a', st.photoAId) + pick('b', st.photoBId) + '</div>';
    }
    if (c && c.allStats.length) {
      h += '<div class="sh-stats" role="list" aria-label="Angka di kartu">' + c.allStats.map(function (s, i) {
        const on = c.offIds.indexOf(s.id) === -1, nm = s.id.indexOf('m:') === 0 ? s.l : (STAT_NAME[s.id] || s.l);
        return '<div class="sh-stat" role="listitem"><label class="sh-stat-on"><span class="toggle"><input type="checkbox"' + (on ? ' checked' : '') + ' onchange="window.shareStat(\'' + esc(s.id) + '\', this.checked)" aria-label="Tampilkan ' + esc(nm) + '"><span></span></span><span class="sh-stat-n">' + esc(nm) + '</span><span class="sh-stat-v num">' + esc(s.v) + '</span></label>' +
          '<button type="button" class="icon-btn plain" ' + (i === 0 ? 'disabled ' : '') + 'onclick="window.shareMove(\'' + esc(s.id) + '\',-1)" aria-label="Naikkan ' + esc(nm) + '">' + ic('chevron-up') + '</button>' +
          '<button type="button" class="icon-btn plain" ' + (i === c.allStats.length - 1 ? 'disabled ' : '') + 'onclick="window.shareMove(\'' + esc(s.id) + '\',1)" aria-label="Turunkan ' + esc(nm) + '">' + ic('chevron-down') + '</button></div>';
      }).join('') + '</div>';
    }
    if (c && c.gids.length && kind !== 'foto') h += row('Grafik', c.gids.concat(kind === 'badge' ? [] : ['none']).map(g => chip('graph', g, GRAPH_NAME[g] || g, c.gid)).join(''));
    if ((kind === 'progres' || kind === 'foto') && k.body || kind === 'ukuran') {
      const avail = measuresWithData(st.src);
      const sel = k.measures.length ? k.measures : (kind === 'ukuran' ? avail.slice(0, 4) : ['berat', 'pinggang']);
      h += '<div class="sh-row"><span class="sh-lbl">Ukuran</span><div class="sh-chips">' + avail.map(m => '<button type="button" class="chip' + (sel.indexOf(m) !== -1 ? ' active' : '') + '" role="checkbox" aria-checked="' + (sel.indexOf(m) !== -1) + '" onclick="window.shareMeasure(\'' + m + '\')">' + esc(L.id.m[m]) + '</button>').join('') + (avail.length ? '' : '<p class="li-sub">Belum ada ukuran tubuh.</p>') + '</div></div>';
    }
    h += '<div class="sh-row"><label class="sh-lbl" for="share-ttl">Judul</label><input class="input sh-input" id="share-ttl" maxlength="40" value="' + esc(k.title) + '" placeholder="' + esc(c ? (BUILD[kind](st.src, Object.assign({}, k, { title: '' }), st.per[periodKey()] || null) || {}).title || '' : '') + '" oninput="window.shareText(\'title\', this.value)" autocomplete="off"></div>';
    return h;
  }
  // Privasi: semua yang menyangkut tubuh, beban, dan wajah di satu tempat.
  function panePrivasi() {
    const k = kp(), kind = st.kind;
    let h = '', any = false;
    if (['latihan', 'exercises', 'record', 'rekap'].indexOf(kind) !== -1) { h += '<div class="sh-toggles">' + toggle('hideKg', 'Sembunyikan beban (kg)', k.hideKg, 'hideKg') + '</div>'; any = true; }
    if (kind === 'progres' || kind === 'foto') { h += '<div class="sh-toggles">' + toggle('body', 'Tampilkan data tubuh', k.body, 'body') + '</div>'; any = true; }
    if ((kind === 'progres' || kind === 'foto') && k.body || kind === 'ukuran') { h += row('Angka tubuh', chip('bodyVal', 'false', 'Perubahan', String(!!k.bodyVal)) + chip('bodyVal', 'true', 'Nilai', String(!!k.bodyVal))); any = true; }
    if (kind === 'foto' || P.style === 'foto') { h += blurField(); any = true; }
    if (kind === 'atlet' || kind === 'perjalanan') { h += '<p class="sh-note">Angka di kartu ini berasal dari ' + (kind === 'atlet' ? 'statistik pilihan di kartu atlet' : 'cerita perjalanan (termasuk berat)') + '. Matikan angka yang tidak ingin dibagikan di Isi.</p>'; any = true; }
    return h + (any ? '' : '<p class="sh-note">Kartu ini tidak memuat data tubuh, beban, atau foto.</p>') + '<p class="sh-note">Kartu dibuat di HP ini dan tidak diunggah ke mana pun.</p>';
  }
  function paneLainnya() {
    return '<div class="sh-more" role="list">' + TOOLS_MORE.map(t => '<button type="button" class="sh-tool" data-tool="' + t[0] + '" onclick="window.shareTab(\'' + t[0] + '\')">' + ic(t[2]) + '<span>' + t[1] + '</span></button>').join('') + '</div>';
  }
  function paneTeks() {
    const f = P.foot;
    let h = '<div class="sh-row"><label class="sh-lbl" for="share-name">Nama</label><input class="input sh-input" id="share-name" maxlength="30" value="' + esc(P.name == null ? (st.src.first || '') : P.name) + '" placeholder="@kamu" oninput="window.shareText(\'name\', this.value)" autocomplete="off"></div>';
    h += '<div class="sh-toggles">' + toggle('date', 'Tanggal', f.date, 'f:date') + toggle('logo', 'Logo XNK', f.logo, 'f:logo') + (st.src.admin ? '' : toggle('me', 'Foto profil', f.me, 'f:me')) +
      toggle('coach', '"Coached by"', f.coach, 'f:coach') + (f.coach ? toggle('coachPic', 'Foto coach', f.coachPic, 'f:coachPic') : '') + toggle('qr', 'Kode QR booking', f.qr, 'f:qr') + '</div>';
    h += row('Bahasa', chip('lang', 'en', 'English', P.lang) + chip('lang', 'id', 'Indonesia', P.lang));
    if (st.src.admin) h += '<p class="sh-note">Minta izin klien sebelum memposting kartu ini.</p>';
    return h;
  }
  const PANES = { kartu: paneKartu, template: paneTemplate, gaya: paneGaya, ukuran: paneUkuran, tata: paneTata, isi: paneIsi, privasi: panePrivasi, lainnya: paneLainnya, teks: paneTeks, ekspor: paneEkspor };
  function renderControls() {
    const tabs = $('share-tabs'), body = $('share-body'), sh = $('sheet-share');
    if (isDesk() && !st.tab) st.tab = 'kartu';
    const moreOn = st.tab === 'lainnya' || TOOLS_MORE.some(t => t[0] === st.tab);
    const list = isDesk() ? TOOLS : TOOLS_MAIN.concat([['lainnya', 'Lainnya', 'more-horizontal']]);
    tabs.innerHTML = list.map(t => { const on = st.tab === t[0] || (t[0] === 'lainnya' && moreOn); return '<button type="button" role="tab" class="sh-tool' + (on ? ' active' : '') + '" data-tool="' + t[0] + '" aria-selected="' + on + '" onclick="window.shareTab(\'' + t[0] + '\')">' + ic(t[2]) + '<span>' + t[1] + '</span></button>'; }).join('');
    const scroll = body.scrollTop;
    body.innerHTML = st.tab ? '<section class="sh-pane on" data-pane="' + st.tab + '">' + PANES[st.tab]() + '</section>' : '';
    body.scrollTop = scroll;
    if (sh) sh.classList.toggle('tool-open', !!st.tab);
    renderFoot(); renderDots();
    requestAnimationFrame(fitBox);
    $('share-title').textContent = 'Kartu ' + (KIND_NAME[st.kind] || '').toLowerCase();
    if (window.scheduleIconUpdate) window.scheduleIconUpdate();
  }
  function renderDots() {
    const el = $('share-dots'); if (!el) return;
    el.innerHTML = st.kinds.map(k => '<i class="' + (k === st.kind ? 'on' : '') + '"></i>').join('');
  }
  function canVideo() { return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream; }
  function fmtSeg(cls) {
    return '<div class="seg sh-seg' + (cls ? ' ' + cls : '') + '" role="radiogroup" aria-label="Format">' + [['png', 'Gambar'], ['hq', 'HQ'], ['video', 'Video']].filter(x => x[0] !== 'video' || canVideo()).map(x => '<button type="button" role="radio" class="' + (P.fmt === x[0] ? 'active' : '') + '" aria-checked="' + (P.fmt === x[0]) + '" onclick="window.shareSet(\'fmt\',\'' + x[0] + '\')">' + x[1] + '</button>').join('') + '</div>';
  }
  function renderFoot() {
    const n = st.tray.length, addOff = n >= 5 || P.fmt === 'video';
    let h = '';
    if (n) h += '<div class="sh-tray" aria-label="Kartu dalam set">' + st.tray.map((t, i) => '<span class="sh-thumb"><img src="' + t.url + '" alt="' + esc(KIND_NAME[t.kind]) + '"><button type="button" class="icon-btn plain" onclick="window.shareTrayDel(' + i + ')" aria-label="Hapus dari set">' + ic('x') + '</button></span>').join('') + '<button type="button" class="btn btn-ghost btn-sm" onclick="window.shareTrayClear()">Kosongkan</button></div>';
    h += '<div class="sh-btns">' + (st.opts.summary ? '<button type="button" class="btn btn-ghost" id="share-summary" onclick="window.shareSummary()">Ringkasan</button>' : '') +
      '<button type="button" class="btn btn-outline sh-add" onclick="window.shareTrayAdd()" aria-label="Tambah ke set"' + (addOff ? ' disabled' : '') + '>' + ic('plus') + 'Set' + (n ? ' ' + n : '') + '</button>' +
      '<button type="button" class="btn btn-outline sh-ic" onclick="window.shareSave()" aria-label="Simpan">' + ic('download') + '<span>Simpan</span></button>' +
      (P.fmt === 'video' || n ? '' : '<button type="button" class="btn btn-outline sh-ic only-desktop" onclick="window.shareCopy()" aria-label="Salin">' + ic('copy') + '<span>Salin</span></button>') +
      '<button type="button" class="btn btn-primary" id="share-go" onclick="window.shareGo()">' + ic('share-2') + (n ? 'Bagikan (' + n + ')' : 'Bagikan') + (P.fmt !== 'png' ? ' · ' + (P.fmt === 'hq' ? 'HQ' : 'Video') : '') + '</button></div>';
    $('share-foot').innerHTML = h;
    if (window.scheduleIconUpdate) window.scheduleIconUpdate();
    requestAnimationFrame(fitBox);
  }
  function periodKey() { const k = kp(); return PERIOD_KINDS[st.kind] && k.period !== 'hari' ? k.period : ''; }
  function rebuild() {
    T = L[P.lang] || L.en;
    const pk = periodKey(), per = pk ? st.per[pk] : null;
    st.card = makeCard(st.kind, st.src, per && !per.error ? per : null) || (pk ? makeCard(st.kind, st.src, null) : null) || st.card;
  }
  function loadPeriod() {
    const pk = periodKey();
    if (!pk || st.per[pk] || !st.src.loadPeriod) return;
    st.perLoading = pk; busy(true);
    st.src.loadPeriod(pk).then(function (d) { st.per[pk] = d || { error: 'kosong' }; }).catch(function (e) { st.per[pk] = null; window.showToast((e && e.message) || 'Gagal memuat periode.'); kp().period = 'hari'; })
      .then(function () { st.perLoading = ''; busy(false); rebuild(); renderControls(); refresh(); });
  }
  function busy(on) { const b = $('share-busy'); if (b) b.classList.toggle('hide', !on); }
  function needAvatars() {
    if (st.avatars || !st.src.loadPeriod || !((P.foot.me && !st.src.admin) || (P.foot.coach && P.foot.coachPic))) return;
    st.avatars = {};
    st.src.loadPeriod('hari', { avatars: true }).then(function (d) {
      st.avatars = (d && d.avatars) || {};
      ['me', 'coach'].forEach(function (k) { if (st.avatars[k]) { const im = new Image(); im.onload = refresh; im.src = st.avatars[k]; st.avImg[k] = im; } });
    }).catch(function () {});
  }
  let timer = 0;
  function refresh() {
    if (st.playing) stopPlay();
    clearTimeout(timer);
    clearTimeout(st.blobT); st.blobOk = false;
    timer = setTimeout(async function () {
      if (!st.card) return;
      const my = ++st.token;
      const o = opts();
      const box = $('share-box');
      st.ratio = o.H / 1080; fitBox();
      // Pratinjau cepat: digambar langsung di kanvas seukuran kotak pratinjau (bukan PNG 1080 px tiap perubahan).
      const cv = $('share-cnv');
      if (cv && box && box.clientWidth) {
        const sc = Math.max(.2, Math.min(1, box.clientWidth * Math.min(2, window.devicePixelRatio || 1) / W));
        await draw(st.card, Object.assign({}, o, { scale: sc }), cv);
        if (my !== st.token) return;
        cv.classList.remove('hide');
        const im = $('share-img'); if (im) im.style.visibility = 'hidden';   // gambar lama tidak tembus di kartu transparan
      }
      // PNG penuh untuk dibagikan dibuat di belakang setelah perubahan berhenti sebentar.
      st.blobT = setTimeout(function () { makeBlob(my); }, cv ? 400 : 0);
      if (box) {
        box.classList.toggle('ink-dark', !(o.style === 'gelap' || o.style === 'terang' || o.style === 'aksen' || o.style === 'foto') && o.ink === 'hitam');
        box.classList.toggle('solid', o.style === 'gelap' || o.style === 'terang' || o.style === 'aksen' || o.style === 'foto');
      }
    }, 50);
  }
  /** PNG penuh 1080 px untuk Bagikan / Simpan / Salin. Kembali: blob (atau null bila sudah tidak berlaku). */
  async function makeBlob(my) {
    if (!st.card) return null;
    if (my == null) my = st.token;
    const cnv = await draw(st.card, opts());
    const blob = await new Promise(r => cnv.toBlob(r, 'image/png'));
    if (my !== st.token || !blob) return null;
    st.blob = blob; st.blobOk = true; if (st.url) URL.revokeObjectURL(st.url); st.url = URL.createObjectURL(blob);
    const im = $('share-img'); if (im) im.src = st.url;
    return blob;
  }
  async function ensureBlob() { if (st.blobOk && st.blob) return st.blob; clearTimeout(st.blobT); return (await makeBlob()) || st.blob; }
  // Pratinjau sebesar mungkin di ruang yang ada, rasio tepat (story, portrait, kotak).
  function fitBox() {
    const stage = $('share-stage'), box = $('share-box'); if (!stage || !box || !stage.clientHeight) return;
    const cs = getComputedStyle(stage), padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const dots = $('share-dots'), dh = dots && dots.offsetParent ? dots.offsetHeight + 6 : 0;
    const maxW = stage.clientWidth - padX, maxH = stage.clientHeight - padY - dh, r = st.ratio || 1920 / 1080;
    let h = Math.max(120, maxH), w = h / r;
    if (w > maxW) { w = maxW; h = w * r; }
    box.style.width = Math.floor(w) + 'px'; box.style.height = Math.floor(h) + 'px';
  }
  let fitRaf = 0;
  window.addEventListener('resize', function () { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitBox); });
  function availableKinds(src) {
    return KINDS.filter(function (kd) {
      if (kd === 'badge' && !src.badge) return false;
      if (kd === 'foto') return !src.admin && !!src.progress;
      try { return !!(BUILD[kd] && BUILD[kd](src, kp(kd), null)); } catch (e) { return false; }
    });
  }
  function markCustom() { if (P.preset !== 'kustom') P.preset = 'kustom'; }

  window.shareEnabled = function () { return window.shareOn !== false; };
  // Sinkron (T-3004): latihan disimpan / diubah / dihapus → angka periode lama dibuang dan kartu yang terbuka digambar ulang dari
  // data terbaru (4 set diubah jadi 2 = kartu menampilkan 2). who = memberId (panel) atau '' (klien sendiri).
  window.shareDataChanged = function (who) {
    const sh = $('sheet-share');
    if (!st.src || !sh || sh.classList.contains('hide') || String(st.src.who || '') !== String(who || '')) return;
    if (st.src.reload) { const n = st.src.reload(); ['workout', 'share', 'progress', 'nutrition'].forEach(function (k) { st.src[k] = n[k]; }); }
    st.per = {}; st.blob = null;
    rebuild(); renderControls(); refresh(); loadPeriod();
  };
  window.shareOpen = function (kind, src, o) {
    src = src || {}; o = o || {};
    P = loadPrefs(); T = L[P.lang] || L.en;
    if (src.cardStyle && !hasPrefs()) {   // Fase X: belum pernah mengatur editor → ikut gaya kartu atlet
      if (src.cardStyle === 'aksen' && src.accent) P.style = 'aksen';
      else if (src.cardStyle === 'garis') { P.style = 'gelap'; P.frame = true; }
      else P.style = 'gelap';
    }
    ensureShell();
    st.src = src; st.opts = o; st.per = {}; st.photoBg = null; st.blob = null; st.avatars = null; st.avImg = {}; st.full = false;
    st.prevName = P.name; if (src.admin) P.name = '';
    st.kinds = availableKinds(src);
    if (st.kinds.indexOf(kind) === -1) {
      if (!st.kinds.length) { window.showToast('Belum ada data untuk dibagikan.'); return; }
      if (o.strict) { window.showToast('Belum ada data untuk dibagikan.'); return; }
      kind = st.kinds[0];
    }
    st.kind = kind; st.tab = isDesk() ? 'kartu' : '';
    rebuild();
    if (!st.card) { window.showToast('Belum ada data untuk dibagikan.'); return; }
    if (kind === 'foto') initPhotos();
    const sh = $('sheet-share'); if (sh) sh.classList.remove('full');
    renderControls(); window.openSheet('sheet-share'); refresh(); loadPeriod(); needAvatars();
  };
  window.shareStep = function (d) {
    if (!st.kinds.length) return;
    const i = st.kinds.indexOf(st.kind), n = st.kinds.length;
    window.shareSet('kind', st.kinds[(i + d + n) % n]);
  };
  window.shareTab = function (t) { st.tab = st.tab === t && !isDesk() ? '' : t; renderControls(); };
  window.shareSet = function (k, v) {
    const kk = kp();
    if (k === 'kind') { st.kind = v; if (v === 'foto') initPhotos(); }
    else if (k === 'preset') { if (PRESETS[v]) { Object.assign(P, { style: PRESETS[v].style, align: PRESETS[v].align, scale: PRESETS[v].scale, corner: PRESETS[v].corner, frame: PRESETS[v].frame }); P.preset = v; Object.keys(P.k).forEach(x => { P.k[x].graph = ''; }); } }
    else if (k === 'period') kk.period = v;
    else if (k === 'cmp') kk.cmp = v;
    else if (k === 'graph') kk.graph = v;
    else if (k === 'body') kk.body = !!v;
    else if (k === 'bodyVal') kk.bodyVal = v === true || v === 'true';
    else if (k === 'hideKg') kk.hideKg = !!v;
    else if (k === 'blur') kk.blur = v;
    else if (k === 'blurH') { kk.blurH = Number(v) || 24; const l = document.querySelector('label[for="share-blurh"]'); if (l) l.textContent = 'Tinggi mozaik ' + kk.blurH + '%'; savePrefs(); refresh(); return; }
    else if (k.indexOf('f:') === 0) P.foot[k.slice(2)] = !!v;
    else if (k === 'frame') { P.frame = v === true || v === 'true'; markCustom(); }
    else if (k === 'fmt') P.fmt = v;
    else { P[k] = v; if (['style', 'align', 'scale', 'corner', 'size', 'ink', 'pos'].indexOf(k) !== -1 && k !== 'size' && k !== 'ink' && k !== 'pos') markCustom(); }
    if (k === 'style' && v === 'foto' && !st.photoBg) { savePrefs(); rebuild(); renderControls(); refresh(); window.sharePick('bg'); return; }
    savePrefs(); rebuild(); renderControls(); refresh();
    if (k === 'period' || k === 'kind') loadPeriod();
    if (k.indexOf('f:') === 0) needAvatars();
  };
  window.shareStat = function (id, on) {
    const k = kp(), c = st.card;
    if (!k.off.length && !k.order.length && c.offIds) k.off = c.offIds.slice();
    k.off = k.off.filter(x => x !== id); if (!on) k.off.push(id);
    if (!k.order.length) k.order = c.allStats.map(s => s.id);
    savePrefs(); rebuild(); refresh();
  };
  window.shareMove = function (id, d) {
    const k = kp(), c = st.card;
    if (!k.off.length && !k.order.length && c.offIds) k.off = c.offIds.slice();
    const order = c.allStats.map(s => s.id), i = order.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= order.length) return;
    order.splice(i, 1); order.splice(j, 0, id); k.order = order;
    savePrefs(); rebuild(); renderControls(); refresh();
  };
  window.shareMeasure = function (m) {
    const k = kp(), avail = measuresWithData(st.src);
    let sel = k.measures.length ? k.measures.slice() : (st.kind === 'ukuran' ? avail.slice(0, 4) : ['berat', 'pinggang']);
    sel = sel.indexOf(m) !== -1 ? sel.filter(x => x !== m) : sel.concat([m]);
    if (!sel.length) return;
    k.measures = MEASURES.filter(x => sel.indexOf(x) !== -1);
    k.order = k.order.filter(id => id.indexOf('m:') !== 0 || sel.indexOf(id.slice(2)) !== -1);
    savePrefs(); rebuild(); renderControls(); refresh();
  };
  window.shareText = function (k, v) {
    if (k === 'name') P.name = v; else kp().title = String(v).slice(0, 40);
    savePrefs(); rebuild(); refresh();
  };
  window.shareReset = function () {
    const name = P.name;
    P = JSON.parse(JSON.stringify(DEF)); P.name = name;
    st.tray.forEach(t => URL.revokeObjectURL(t.url)); st.tray = [];
    savePrefs(); rebuild(); renderControls(); refresh();
    window.showToast('Kembali ke bawaan.');
  };
  window.shareFull = function () { const sh = $('sheet-share'); if (sh) { st.full = !st.full; sh.classList.toggle('full', st.full); requestAnimationFrame(fitBox); } };
  window.shareSummary = function () { const f = st.opts.summary; if (f) f(); };
  // Foto: latar (bg) atau sebelum/sesudah (a/b) dari HP; foto progres dari server lewat src.photoLoader.
  let pickSlot = 'bg';
  window.sharePick = function (slot) { pickSlot = slot || 'bg'; const f = $('share-file'); if (f) { f.value = ''; f.click(); } };
  window.shareFile = function (inp) {
    const f = inp.files && inp.files[0]; if (!f) return;
    const u = URL.createObjectURL(f), im = new Image();
    im.onload = function () {
      if (pickSlot === 'bg') st.photoBg = im;
      else if (pickSlot === 'a') { st.photoA = im; st.photoAId = ''; st.photoAInfo = ''; }
      else { st.photoB = im; st.photoBId = ''; st.photoBInfo = ''; }
      URL.revokeObjectURL(u); renderControls(); refresh();
    };
    im.onerror = function () { URL.revokeObjectURL(u); window.showToast('Foto tidak bisa dibaca.'); };
    im.src = u;
  };
  function loadPhoto(slot, id) {
    const p = (st.src.photos || []).find(x => x.id === id); if (!p || !st.src.photoLoader) return Promise.resolve();
    busy(true);
    return st.src.photoLoader(id).then(function (url) {
      return new Promise(function (res) {
        const im = new Image(); im.onload = function () {
          if (slot === 'a') { st.photoA = im; st.photoAId = id; st.photoAInfo = p.tanggal; } else { st.photoB = im; st.photoBId = id; st.photoBInfo = p.tanggal; }
          res();
        }; im.onerror = res; im.src = url;
      });
    }).catch(function () { window.showToast('Foto tidak bisa dimuat.'); }).then(function () { busy(false); });
  }
  window.sharePhoto = function (slot, id) { loadPhoto(slot, id).then(function () { renderControls(); refresh(); }); };
  function initPhotos() {
    if (st.photoA || st.photoB) return;
    const list = (st.src.photos || []).slice().sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));
    if (list.length < 1) return;
    const front = list.filter(p => p.sisi === 'depan'), use = front.length >= 2 ? front : list;
    Promise.all([loadPhoto('a', use[0].id), use.length > 1 ? loadPhoto('b', use[use.length - 1].id) : null]).then(function () { renderControls(); refresh(); });
  }

  // ── simpan / bagikan / set / video ───────────────────────────────────────────
  function fname(ext) { return 'xnk-' + (st.card.fname || 'share') + '.' + (ext || 'png'); }
  async function renderOut() {
    const o = opts();
    if (P.fmt === 'hq') { o.scale = 2; const c = await draw(st.card, o); const b = await new Promise(r => c.toBlob(r, 'image/png')); return { blob: b, name: fname('png') }; }
    if (P.fmt === 'video') return recordVideo();
    return { blob: await ensureBlob(), name: fname('png') };
  }
  function videoType() {
    const c = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (let i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c[i])) return c[i];
    return '';
  }
  /** Video tanpa suara (6 / 10 / 15 detik, animasi Minimal atau Kinetic); bingkai terakhir = kartu diam. */
  async function recordVideo(durMs) {
    if (st.recording) return null;
    st.recording = true; busy(true);
    const go = $('share-go'); if (go) go.disabled = true;
    try {
      const o = opts(); o.video = true; o.noFonts = true;
      const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = o.H;
      await draw(st.card, Object.assign({}, o, { t: 0, noFonts: false }), cnv);
      const img = await logo(), ctx = cnv.getContext('2d');
      const type = videoType(), stream = cnv.captureStream(30), rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6000000 } : undefined), chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise(r => { rec.onstop = r; });
      const total = durMs || o.dur * 1000, vo = Object.assign({}, o, { dur: total / 1000 }), t0 = performance.now();
      rec.start(250);
      let n = 0;
      await new Promise(function (res) {
        (function frame() {
          const el = performance.now() - t0;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          animFrame(ctx, st.card, vo, img, Math.min(el, total) / 1000, n++);
          const bar = $('share-busy'); if (bar) bar.style.setProperty('--p', Math.min(100, Math.round(el / total * 100)) + '%');
          if (el < total) requestAnimationFrame(frame); else res();
        })();
      });
      rec.stop(); await done;
      stream.getTracks().forEach(t => t.stop());
      const mt = (type || 'video/webm').split(';')[0];
      return { blob: new Blob(chunks, { type: mt }), name: fname(mt === 'video/mp4' ? 'mp4' : 'webm') };
    } catch (e) { window.showToast('Video tidak bisa dibuat di perangkat ini. Pakai Gambar.'); return null; }
    finally { st.recording = false; busy(false); const g = $('share-go'); if (g) g.disabled = false; const bar = $('share-busy'); if (bar) bar.style.removeProperty('--p'); }
  }
  // Pratinjau animasi di kotak pratinjau (setengah resolusi, sekali putar; ketuk pratinjau untuk berhenti).
  function stopPlay() {
    st.playing = false; cancelAnimationFrame(st.playRaf);
    const c = $('share-anim'); if (c) c.remove();
  }
  window.sharePlay = async function () {
    if (st.playing) { stopPlay(); renderControls(); return; }
    const box = $('share-box'); if (!box || !st.card) return;
    const o = opts(); o.video = true;
    await loadFonts(); const img = await logo();
    const c = document.createElement('canvas'), sc = .5; c.id = 'share-anim'; c.className = 'sh-anim'; c.width = W * sc; c.height = o.H * sc;
    c.setAttribute('aria-hidden', 'true');
    box.appendChild(c);
    const ctx = c.getContext('2d'), t0 = performance.now(), total = o.dur;
    st.playing = true; renderControls();
    let n = 0;
    (function tick() {
      if (!st.playing) return;
      const t = (performance.now() - t0) / 1000;
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      animFrame(ctx, st.card, o, img, Math.min(t, total), n++);
      if (t < total + .8) st.playRaf = requestAnimationFrame(tick); else { stopPlay(); renderControls(); }
    })();
  };
  function download(blob, name) {
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }
  window.shareSave = async function () {
    if (st.tray.length) { st.tray.forEach(t => download(t.blob, t.name)); window.showToast(st.tray.length + ' gambar disimpan.'); return; }
    const out = await renderOut(); if (!out || !out.blob) return;
    download(out.blob, out.name);
    window.showToast(/video/.test(out.blob.type) ? 'Video disimpan.' : 'Gambar disimpan. Di iPhone: tekan lama gambar → Simpan ke Foto.');
  };
  window.shareGo = async function () {
    // Gambar biasa: blob sudah siap sebelum tombol ditekan (aktivasi pengguna tetap utuh untuk navigator.share).
    let files;
    if (st.tray.length) files = st.tray.map(t => ({ blob: t.blob, name: t.name }));
    else if (P.fmt === 'png') { const b = await ensureBlob(); if (!b) return; files = [{ blob: b, name: fname('png') }]; }
    else { const out = await renderOut(); if (!out || !out.blob) return; files = [out]; }
    sendFiles(files, null);
  };
  /** Bagikan berkas lewat halaman pembungkus (bila ada) atau navigator.share; fallback = simpan bila pembungkus gagal. */
  function sendFiles(files, fallback) {
    st.fallback = fallback || null;
    if (st.host) {
      st.pending = setTimeout(function () { st.pending = null; shareInFrame(files); }, 1500);
      try { window.top.postMessage(files.length === 1 ? { xnk: 'share', blob: files[0].blob, name: files[0].name } : { xnk: 'share', files: files }, '*'); return; } catch (e) { clearTimeout(st.pending); }
    }
    shareInFrame(files);
  }
  function shareInFrame(files) {
    const fl = files.map(f => new File([f.blob], f.name, { type: f.blob.type }));
    if (navigator.canShare && navigator.canShare({ files: fl })) navigator.share({ files: fl }).catch(function () {});
    else files.forEach(f => download(f.blob, f.name));
  }
  window.shareCopy = async function () { copyBlob(await ensureBlob()); };
  function copyBlob(blob) {
    if (!blob) return;
    if (st.host) { try { window.top.postMessage({ xnk: 'copy', blob: blob }, '*'); return; } catch (e) {} }
    try { navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () { window.showToast('Disalin. Tempel di Story Instagram.'); }, function () { window.showToast('Salin tidak didukung. Pakai Simpan.'); }); } catch (e) { window.showToast('Salin tidak didukung. Pakai Simpan.'); }
  }
  window.shareTrayAdd = async function () {
    if (st.tray.length >= 5) return;
    const out = await renderOut(); if (!out || !out.blob) return;
    st.tray.push({ blob: out.blob, name: out.name.replace(/\.png$/, '-' + (st.tray.length + 1) + '.png'), url: URL.createObjectURL(out.blob), kind: st.kind });
    renderFoot(); window.showToast('Ditambahkan ke set (' + st.tray.length + '/5). Geser untuk kartu lain.');
  };
  window.shareTrayDel = function (i) { const t = st.tray.splice(i, 1)[0]; if (t) URL.revokeObjectURL(t.url); renderFoot(); };
  window.shareTrayClear = function () { st.tray.forEach(t => URL.revokeObjectURL(t.url)); st.tray = []; renderFoot(); };
  window.addEventListener('message', function (e) {
    if (window.top === window || e.source !== window.top) return;
    const d = e.data; if (!d || typeof d !== 'object') return;
    if (d.xnk === 'host') st.host = d.share === true;
    else if (d.xnk === 'share-done') { clearTimeout(st.pending); st.pending = null; const f = st.fallback; st.fallback = null; if (!d.ok) { if (f) f(); else window.shareSave(); } }
    else if (d.xnk === 'copy-done') window.showToast(d.ok ? 'Disalin. Tempel di Story Instagram.' : 'Salin tidak didukung. Pakai Simpan.');
  });
  document.addEventListener('keydown', function (e) {
    const sh = $('sheet-share');
    if (!sh || sh.classList.contains('hide') || !isDesk()) return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) return;
    if (e.key === 'ArrowLeft') window.shareStep(-1); else if (e.key === 'ArrowRight') window.shareStep(1);
  });

  // ── galeri "Kartu saya": gambar kecil semua kartu yang tersedia ──────────────
  window.shareGallery = function (el, src, onPick) {
    if (!el) return;
    P = P || loadPrefs(); T = L[P.lang] || L.en;
    const saved = st.src; st.src = src;
    const kinds = availableKinds(src).filter(k => k !== 'foto');
    st.src = saved;
    el.innerHTML = kinds.length ? kinds.map(k => '<button type="button" class="sh-gal-item" data-kind="' + k + '" onclick="window.shareGalleryPick(\'' + k + '\')"><span class="sh-gal-img skel"><img alt=""></span><span class="sh-gal-name">' + ic(KIND_ICON[k]) + KIND_NAME[k] + '</span></button>').join('') +
      (src.admin ? '' : '<button type="button" class="sh-gal-item" onclick="window.shareGalleryPick(\'foto\')"><span class="sh-gal-img sh-gal-ph">' + ic('image') + '</span><span class="sh-gal-name">' + ic('image') + 'Foto progres</span></button>')
      : '<p class="li-sub">Belum ada data untuk dibagikan. Catat latihan atau ukuran dulu.</p>';
    window.shareGalleryPick = function (k) { if (onPick) onPick(k); };
    if (window.scheduleIconUpdate) window.scheduleIconUpdate();
    const items = Array.from(el.querySelectorAll('.sh-gal-item[data-kind]'));
    const drawOne = async function (btn) {
      const k = btn.getAttribute('data-kind'), prev = { src: st.src, kind: st.kind, card: st.card };
      st.src = src; st.kind = k;
      try {
        const card = makeCard(k, src, null); if (!card) return;
        st.card = card;
        const o = opts(); o.scale = .25; o.style = o.style === 'foto' ? 'gelap' : o.style;
        if (o.style === 'teks' || o.style === 'grafik') o.style = 'gelap';
        const c = await draw(card, o);
        const im = btn.querySelector('img'); im.src = c.toDataURL('image/png'); btn.querySelector('.sh-gal-img').classList.remove('skel');
      } catch (e) {} finally { st.src = prev.src; st.kind = prev.kind; st.card = prev.card; }
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); drawOne(en.target); } }); }, { rootMargin: '200px' });
      items.forEach(b => io.observe(b));
    } else items.forEach(drawOne);
  };

  // ── ajakan bagikan setelah momen (toast kecil, maks 1× per hari) ─────────────
  window.shareNudge = function (kind, msg, src, extra) {
    if (window.shareOn === false || !src) return false;
    let pf = {}; try { pf = JSON.parse(localStorage.getItem('xnk_wl_prefs') || '{}') || {}; } catch (e) {}
    if (pf.shareNudge === false) return false;
    const today = iso(src.today);
    try { if (localStorage.getItem(NUDGE_KEY) === today) return false; localStorage.setItem(NUDGE_KEY, today); } catch (e) { return false; }
    const el = $('share-nudge'), txt = $('share-nudge-msg');
    if (!el || !txt) return false;
    txt.textContent = msg;
    el.classList.remove('hide');
    requestAnimationFrame(function () { el.classList.add('show'); });
    window._shareNudgeGo = function () { el.classList.remove('show'); setTimeout(() => el.classList.add('hide'), 300); window.shareOpen(kind, src, extra || {}); };
    clearTimeout(window._shareNudgeT);
    window._shareNudgeT = setTimeout(function () { el.classList.remove('show'); setTimeout(() => el.classList.add('hide'), 300); }, 7000);
    return true;
  };
  window.shareNudgeClose = function () { const el = $('share-nudge'); if (el) { el.classList.remove('show'); setTimeout(() => el.classList.add('hide'), 300); } };

  // Fase AG: alat gambar untuk poster coach (parts/app/27-poster.part). Hanya dibaca; kartu bagikan tidak berubah.
  window.shareKit = {
    W: W, font: font, Tx: Tx, caps: caps, fit: fit, rrect: rrect, drawCover: drawCover, drawQr: drawQr, drawAvatar: drawAvatar, tinted: tinted,
    loadFonts: loadFonts, logo: logo, qr: function (t) { return QR.make(t); }, download: download, sendFiles: sendFiles, copy: copyBlob,
    // Tanda kecil di pojok poster: kosong di xnk.my.id; Library menggantinya dengan teks tanda (build-lib TEXT_SWAPS).
    mark: function () { return ''; }
  };

  // Untuk tools/share-check.js: gambar kartu tanpa lembar, ambil kotak tata letak dan QR.
  window.shareDraw = function (card, o) { return draw(card, o); };
  window.shareCheck = {
    card: function () { return st.card; },
    layout: function () { return layout(st.card, opts()); },
    opts: function () { return opts(); },
    qr: function (t) { return QR.make(t); },
    render: async function (fmt) { const f = P.fmt; P.fmt = fmt; try { return await renderOut(); } finally { P.fmt = f; } },
    video: function (ms) { return recordVideo(ms); },
    /** Bingkai animasi pada detik ts (PNG data URL bila keep); endIsStill: bingkai di t = dur sama piksel demi piksel dengan kartu diam. */
    anim: async function (anim, dur, ts, keep) {
      const o = opts(); o.video = true; o.anim = anim; o.dur = dur;
      await loadFonts(); const img = await logo();
      const c = document.createElement('canvas'); c.width = W; c.height = o.H; const ctx = c.getContext('2d');
      const frames = []; let last = null;
      ts.forEach(function (t, i) {
        ctx.setTransform(1, 0, 0, 1, 0, 0); animFrame(ctx, st.card, o, img, t, Math.round(t * 30));
        if (keep) frames.push(c.toDataURL('image/png'));
        if (i === ts.length - 1) last = ctx.getImageData(0, 0, W, o.H).data;
      });
      const s2 = document.createElement('canvas'); s2.width = W; s2.height = o.H; const x2 = s2.getContext('2d'); paint(x2, st.card, o, img);
      const still = x2.getImageData(0, 0, W, o.H).data;
      let diff = 0; for (let i = 0; i < still.length; i++) if (still[i] !== last[i]) diff++;
      return { endIsStill: diff === 0, diff: diff, frames: frames, scenes: anim === 'kinetic' ? kineticScenes(st.card, dur).map(x => x.type) : [] };
    },
    kinds: function () { return st.kinds.slice(); },
    setPhotos: function (a, b) { st.photoA = a; st.photoB = b; st.photoAInfo = '2026-08-01'; st.photoBInfo = '2026-10-28'; refresh(); }
  };
})();

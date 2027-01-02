// T-3503 (Fase AN): lama sesi dan jeda per coach. Coach yang tidak mengatur apa-apa (60 menit, tanpa jeda) tetap
// memakai mesin jam bulat _freeHours_ di Kode.gs tanpa perubahan (tests/slots-golden.test.js). Coach lain memakai grid di
// sini: mulai dari awal tiap rentang kerja, setiap lama + jeda, selama sesi masih selesai di dalam rentang itu.
// Rancangan: docs/coachfix/T-3503-session-length-server.md.

const SESI_DURASI = [30, 45, 60, 75, 90, 120];   // menit; kosong = 60
const SESI_JEDA = [0, 5, 10, 15, 30];            // menit; kosong = 0

/** Murni: isi sel Durasi Sesi / Jeda → {dur, gap}; kosong atau tak dikenal = bawaan 60 / 0. */
function _sesiCell_(dur, gap) {
  const d = Number(dur), g = Number(gap);
  return { dur: dur !== '' && SESI_DURASI.indexOf(d) !== -1 ? d : 60, gap: gap !== '' && SESI_JEDA.indexOf(g) !== -1 ? g : 0 };
}

/** Murni: periksa isian panel {dur, gap} (kosong = bawaan). */
function _sesiValidate_(o) {
  const blank = function(v) { return v === '' || v === null || v === undefined; };
  const dur = blank(o.dur) ? 60 : Number(o.dur), gap = blank(o.gap) ? 0 : Number(o.gap);
  if (SESI_DURASI.indexOf(dur) === -1) throw new Error('Lama sesi harus ' + SESI_DURASI.join(', ') + ' menit.');
  if (SESI_JEDA.indexOf(gap) === -1) throw new Error('Jeda antar sesi harus ' + SESI_JEDA.join(', ') + ' menit.');
  return { dur: dur, gap: gap };
}

function _isStep_(c) { return !!c && ((c.dur || 60) !== 60 || (c.gap || 0) !== 0); }

/** Coach untuk mesin slot: hanya id, ditambah dur & gap bila bukan bawaan. */
function _slotCoach_(c) {
  return _isStep_(c) ? { id: c.id, dur: c.dur || 60, gap: c.gap || 0 } : { id: c.id };
}

/** Coach yang menentukan jam mulai: coach yang dipilih, atau semua (tanpa pilihan). null = semuanya jam bulat. */
function _stepCoaches_(coaches, only) {
  const list = only ? coaches.filter(function(c) { return c.id === only; }) : coaches;
  return list.some(_isStep_) ? list : null;
}
function _stepCoachesFor_(coachId) { return _stepCoaches_(_activeCoaches_().map(_slotCoach_), String(coachId || '')); }

/** Murni: menit mulai (dari 00.00) untuk rentang jam [[8,11],[16,18]]. 45/0 → 08.00, 08.45, 09.30, 10.15, 16.00, 16.45. */
function _slotStarts_(ranges, dur, gap) {
  const out = [];
  (ranges || []).forEach(function(r) {
    for (let m = r[0] * 60; m + dur <= r[1] * 60; m += dur + gap) if (out.indexOf(m) === -1) out.push(m);
  });
  return out.sort(function(a, b) { return a - b; });
}

/** Murni: rentang kerja coach di hari dow, dipotong jam operasional dan istirahat studio. Tanpa jam kerja sendiri = jam studio. */
function _coachRanges_(coachId, rules, studio, dow) {
  const open = _studioRanges_(studio);
  const mine = (rules || []).filter(function(r) { return r.coachId === coachId; });
  if (!mine.length) return open;
  const out = [];
  mine.filter(function(r) { return r.hari === COACH_DAY_NAMES[dow]; }).forEach(function(r) {
    open.forEach(function(s) {
      const a = Math.max(r.startHour, s[0]), b = Math.min(r.endHour, s[1]);
      if (a < b) out.push([a, b]);
    });
  });
  return out;
}

function _minText_(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
/** 'HH:mm' sebuah slot: t bila ada, kalau tidak jam bulatnya. */
function _slotTime_(x) { return x.t || ('0' + x.hour).slice(-2) + ':00'; }
/** Tambahan kunci cache jam kosong: lama + jeda tiap coach, dan 5 menitan (jam mulai selalu kelipatan 5). Kosong untuk coach per jam. */
function _slotsKeyExtra_(list, now) {
  if (!list) return '';
  return ':' + list.map(function(c) { return (c.dur || 60) + '-' + (c.gap || 0); }).join(',') + ':' + Math.floor(now.getTime() / 300000) % 12;
}
/** 'HH:mm' saat t (ms) di zona coach. */
function _tzTime_(t) { return new Date(t + _tzOffMs_(t)).toISOString().slice(11, 16); }
/** Tanggal ISO → hari (0 = Minggu). */
function _isoDow_(date) { return new Date(date + 'T00:00:00Z').getUTCDay(); }

/** Murni: booking dengan waktu sungguhan (s, e) dan waktu ala jam bulat (bs, be) untuk coach yang tetap per jam. */
function _stepBooks_(bookings, a, b) {
  const out = [];
  (bookings || []).forEach(function(bk) {
    const s = new Date(bk.start).getTime();
    if (isNaN(s)) return;
    const e = Math.max(new Date(bk.end || bk.start).getTime() || 0, s + 60000), bs = _hourFloor_(s);
    if (bs < b && e > a) out.push({ s: s, e: e, bs: bs, be: Math.max(bs + (e - s), e), coachId: bk.coachId, classKey: bk.classKey });
  });
  return out;
}

/**
 * Murni: keadaan coach c untuk rentang waktu [a, b) di tanggal date. o = masukan _freeSlots_, books = _stepBooks_.
 * off = di luar jam kerja / cuti; busy = coach ini punya sesi yang menyentuh rentang itu (jeda di kedua sisi);
 * left = kursi tersisa sesudah booking tanpa coach dibagi ke semua coach yang masih kosong. noGap = jeda tidak dihitung.
 */
function _spanSeat_(o, coaches, known, books, c, a, b, noGap) {
  const step = _isStep_(c), gap = noGap ? 0 : (c.gap || 0) * 60000, free = !(o.rules || []).length && !(o.timeOff || []).length;
  const works = function(x) {
    if (!x.id || free) return true;
    // Jam sibuk Google: coach dengan lama sesi sendiri memakai menit tepat, coach per jam jam bulat yang tersentuh.
    const own = _isStep_(x);
    if (own && _kalHit_(o.timeOff, x.id, a, b)) return false;
    const off = own ? (o.timeOff || []).filter(function(q) { return !q.b; }) : o.timeOff;
    for (let t = _hourFloor_(a); t < b; t += 3600000) {
      const date = _tzDay_(t);
      if (!_coachAvailableAt_(x.id, o.rules, off, date, parseInt(_tzTime_(t), 10), _isoDow_(date))) return false;
    }
    return true;
  };
  const hits = function(bk, x) {
    if (!_isStep_(x)) return bk.bs < b && bk.be > a;   // coach per jam: aturan pembulatan yang sama seperti _freeHours_
    const g = noGap ? 0 : (x.gap || 0) * 60000;
    return bk.s < b + g && bk.e + g > a;
  };
  const busy = function(x) { return !!x.id && books.some(function(bk) { return bk.coachId === x.id && hits(bk, x); }); };
  const seen = {};
  let shared = 0;
  books.forEach(function(bk) {
    if (bk.coachId && known[bk.coachId]) return;
    if (!(step ? bk.s < b + gap && bk.e + gap > a : bk.bs < b && bk.be > a)) return;
    if (bk.classKey) { if (seen[bk.classKey]) return; seen[bk.classKey] = true; }
    shared++;
  });
  const seats = coaches.filter(function(x) { return works(x) && !busy(x); }).length;
  return { off: !works(c), busy: busy(c), left: seats - shared };
}

/**
 * Murni: sama dengan _freeHours_, tetapi per jam mulai. Tiap slot juga membawa t ('08:45') dan dur (menit); hour = jam
 * tempat sesi itu mulai, dan harinya membawa step: true (pembaca per jam tahu harus memakai t). Tanpa onlyCoach: semua
 * jam mulai dari semua coach, terurut; free = jumlah coach yang bisa mulai saat itu, dur = yang paling pendek di antaranya.
 */
function _freeSteps_(o) {
  const coaches = o.coaches, list = _stepCoaches_(coaches, o.onlyCoach), known = {};
  coaches.forEach(function(c) { if (c.id) known[c.id] = true; });
  const now = o.now.getTime(), rangeA = _tzAt_(o.from, '00:00:00');
  const all = _stepBooks_(o.bookings, rangeA - 3600000, rangeA + o.days * 86400000 + 7200000);   // + jeda dan pergantian jam musim panas
  const out = [];
  for (let i = 0; i < o.days; i++) {
    const date = _addDaysIso_(o.from, i), dow = _isoDow_(date), dayA = _tzAt_(date, '00:00:00');
    const books = all.filter(function(bk) { return bk.bs < dayA + 90000000 + 3600000 && bk.be > dayA - 3600000; });
    const by = {};
    list.forEach(function(c) {
      _slotStarts_(_coachRanges_(c.id, o.rules, o.businessHours[dow], dow), c.dur || 60, c.gap || 0)
        .forEach(function(m) { (by[m] = by[m] || []).push(c); });
    });
    const hours = Object.keys(by).map(Number).sort(function(x, y) { return x - y; }).map(function(m) {
      const t = _minText_(m), a = _tzAt_(date, t + ':00'), past = a <= now;
      const shortest = function(cs) { return Math.min.apply(null, cs.map(function(c) { return c.dur || 60; })); };
      let free = 0, off = false, dur = shortest(by[m]);
      if (!past) {
        const seats = by[m].map(function(c) { return Object.assign({ c: c }, _spanSeat_(o, coaches, known, books, c, a, a + (c.dur || 60) * 60000)); });
        const open = seats.filter(function(x) { return !x.off && !x.busy && x.left > 0; });
        free = Math.min(open.length, Math.max.apply(null, [0].concat(open.map(function(x) { return x.left; }))));
        if (open.length) dur = shortest(open.map(function(x) { return x.c; }));
        off = seats.every(function(x) { return x.off; });
      }
      const slot = { hour: Math.floor(m / 60), free: free, off: off, past: past };
      if (off) slot.leave = true;   // jam mulai selalu di dalam jam kerja, jadi "off" di sini selalu cuti
      slot.t = t; slot.dur = dur;
      return slot;
    });
    out.push({ date: date, dow: dow, closed: hours.length === 0, hours: hours, step: true });
  }
  return out;
}

/**
 * Rentang booking klien: {start, end, step}. Coach per jam: _snapSlot_ seperti dulu. Coach dengan grid: jam mulai
 * dipakai apa adanya (menit), lama sesi SELALU dari server. Jam di luar grid tidak digeser
 * diam-diam (salinan app lama mengirim jam bulat): _slotProblem_ menjawab bentrok dengan jam pengganti.
 */
function _bookSpan_(start, end, coachId) {
  const list = _stepCoachesFor_(coachId);
  const s = new Date(start).getTime();
  if (!list || isNaN(s)) return Object.assign({ step: false }, _snapSlot_(start, end));
  const a = Math.floor(s / 60000) * 60000, date = _tzDay_(a), t = _tzTime_(a), dow = _isoDow_(date);
  const rules = _coachRules_(), studio = _businessHours_()[dow];
  const fit = list.filter(function(c) {
    return _slotStarts_(_coachRanges_(c.id, rules, studio, dow), c.dur || 60, c.gap || 0).some(function(m) { return _minText_(m) === t; });
  });
  const dur = Math.min.apply(null, (fit.length ? fit : list).map(function(c) { return c.dur || 60; }));
  return { start: new Date(a).toISOString(), end: new Date(a + dur * 60000).toISOString(), step: true };
}

/**
 * Pasangan _slotProblem_ untuk coach dengan grid. x = { list, coaches, bh, rules, off, bookings, coachId, grid }.
 * grid = jam harus tepat di grid (booking klien). Tanpa grid (peringatan panel, ikut kelas yang sudah ada): cukup
 * rentangnya sendiri yang diperiksa. Jeda hanya dihitung untuk booking klien; pemilik tidak diperingatkan soal jeda.
 */
function _stepProblem_(s, e, x) {
  const NA = { code: 'unavailable', message: 'Jam ini tidak tersedia.' }, TAKEN = { code: 'taken', message: 'Jam ini sudah dibooking. Pilih jam lain.' };
  const a = s.getTime(), b = e.getTime();
  for (let t = _hourFloor_(a); t < b; t += 3600000) {
    const w = _wibParts_(new Date(t));
    if (!_studioOpenAt_(x.bh[w.day], w.hour)) return { code: 'closed', message: 'Jam ini di luar jam operasional.' };
  }
  const o = { businessHours: x.bh, coaches: x.coaches, onlyCoach: x.coachId, rules: x.rules, timeOff: x.off, bookings: x.bookings, from: _tzDay_(a), days: 1, now: new Date(0) };
  if (x.grid) {
    const t = _tzTime_(a), hit = _freeSteps_(o)[0].hours.find(function(h) { return h.t === t; });
    if (!hit || hit.off) return NA;
    return hit.free > 0 ? null : TAKEN;
  }
  const known = {}, books = _stepBooks_(x.bookings, a - 3600000, b + 3600000);
  x.coaches.forEach(function(c) { if (c.id) known[c.id] = true; });
  const seats = x.list.map(function(c) {
    return _spanSeat_(o, x.coaches, known, books, c, a, b, true);
  });
  if (seats.every(function(q) { return q.off; })) return NA;
  return seats.some(function(q) { return !q.off && !q.busy && q.left > 0; }) ? null : TAKEN;
}

/** Sesi mendatang coach ini yang tidak pas dengan grid baru (jam mulai atau lamanya). Sesi tidak pernah dipindah. */
function _offGridCount_(coachId, sesi, rules, all) {
  const bh = _businessHours_(), now = Date.now(), solo = _activeCoaches_().length < 2;
  return (all || _getSchedulesAll_()).filter(function(x) {
    const st = String(x.status || '').toLowerCase(), s = new Date(x.start).getTime(), e = new Date(x.end || x.start).getTime();
    if (st === 'available' || st === 'cancelled' || st === 'completed' || isNaN(s) || s <= now) return false;
    if (x.coachId ? String(x.coachId) !== coachId : !solo) return false;
    const dow = _isoDow_(_tzDay_(s)), t = _tzTime_(s);
    return e - s !== sesi.dur * 60000 || !_slotStarts_(_coachRanges_(coachId, rules, bh[dow], dow), sesi.dur, sesi.gap).some(function(m) { return _minText_(m) === t; });
  }).length;
}

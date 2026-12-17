// Phase V (T-3111): the Google services that pt-scheduler/src/*.gs uses, backed by data loaded from Postgres.
// Synchronous on purpose: the server code calls SpreadsheetApp / PropertiesService / CacheService synchronously,
// so a request works on an in-memory snapshot (loaded before, saved after by engine.js). Runs unchanged in Node
// (tests) and in the Supabase Edge Function (Deno), so it uses no Node or Deno APIs: only Intl, TextEncoder,
// crypto.getRandomValues / randomUUID, btoa / atob.
// The sheet model has the same surface as pt-scheduler/tests/harness.js (tests/adapters.test.js compares them).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_GOOGLE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ── Cells ↔ JSON (Postgres jsonb). Dates keep their type: {"$d": iso}. ─────────────────────────────────
  function encodeCell(v) {
    if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') return { $d: isNaN(v.getTime()) ? null : v.toISOString() };
    if (v === undefined || v === null) return '';
    if (typeof v === 'number' && !isFinite(v)) return String(v);
    return v;
  }
  // D: the Date constructor to build with (tests pass the vm context's, so `instanceof Date` in the server code holds).
  function decodeCell(v, D) {
    if (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, '$d')) { const C = D || Date; return v.$d === null ? new C(NaN) : new C(v.$d); }
    return v;
  }
  const EXT_PREFIX = '_xnk_ext:';
  const encodeRow = row => (row || []).map(encodeCell);
  const decodeRow = (row, D) => (row || []).map(v => decodeCell(v, D));
  // Like a sheet grid: every row as wide as the widest one (Postgres stores rows without trailing empty cells).
  function padRows(rows) {
    const w = rows.reduce((m, r) => Math.max(m, (r || []).length), 0);
    rows.forEach(r => { while (r.length < w) r.push(''); });
    return rows;
  }
  const rowKey = row => JSON.stringify(encodeRow(trimRow(row)));
  const isDate = v => v instanceof Date || Object.prototype.toString.call(v) === '[object Date]';
  function trimRow(row) {   // trailing empty cells do not change what the sheet shows
    let n = (row || []).length;
    while (n > 0 && (row[n - 1] === '' || row[n - 1] === null || row[n - 1] === undefined)) n--;
    return (row || []).slice(0, n);
  }

  // FNV-1a (32 bit) over UTF-16 units: cheap content tag for cache values (not a security hash).
  function fnv(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }

  // ── Bytes, SHA-256, HMAC, base64 (sync, like Utilities) ─────────────────────────────────────────────────
  const enc = new TextEncoder(), dec = new TextDecoder();
  function bytes(data) {
    if (Array.isArray(data)) return Uint8Array.from(data, b => (b < 0 ? b + 256 : b));
    if (data instanceof Uint8Array) return data;
    return enc.encode(data == null ? '' : String(data));
  }
  const signed = u8 => Array.from(u8, b => (b > 127 ? b - 256 : b));
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(msg) {
    const l = msg.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n), dv = new DataView(m.buffer);
    m.set(msg); m[l] = 0x80; dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Array(64), r = (x, c) => (x >>> c) | (x << (32 - c));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [H[0] + a, H[1] + b, H[2] + c, H[3] + d, H[4] + e, H[5] + f, H[6] + g, H[7] + h].map(x => x | 0);
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    H.forEach((x, i) => ov.setUint32(i * 4, x >>> 0));
    return out;
  }
  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const ip = k.map(x => x ^ 0x36), op = k.map(x => x ^ 0x5c);
    const inner = new Uint8Array(64 + msg.length); inner.set(ip); inner.set(msg, 64);
    const outer = new Uint8Array(96); outer.set(op); outer.set(sha256(inner), 64);
    return sha256(outer);
  }
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  const unb64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));

  function makeBlob(data, contentType, name) {
    const buf = data === undefined ? new Uint8Array(0) : bytes(data);
    return {
      getBytes: () => signed(buf), getDataAsString: () => dec.decode(buf),
      getContentType: () => contentType || null, getName: () => name || null,
      setName(x) { name = x; return this; },
    };
  }
  function formatDate(date, tz, fmt) {
    let zone; try { new Intl.DateTimeFormat('en', { timeZone: tz }); zone = tz; } catch (e) { zone = undefined; }
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(new Date(date)).forEach(x => { p[x.type] = x.value; });
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const map = { yyyy: p.year, MMM: months[parseInt(p.month, 10) - 1], MM: p.month, dd: p.day, d: String(parseInt(p.day, 10)), HH: p.hour, H: String(parseInt(p.hour, 10)), mm: p.minute, ss: p.second,
      u: String({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday]) };
    return fmt.replace(/yyyy|MMM|MM|dd|HH|mm|ss|H|d|u/g, t => map[t]);
  }

  // ── Local time = Asia/Jakarta, whatever the machine's zone ──────────────────────────────────────────────
  // Apps Script runs in the script's zone, and the server code uses local-time Date methods (getHours,
  // new Date(y, m, d) …) as Jakarta time. Supabase runs in UTC, so the engine hands the code this Date instead.
  // Jakarta has been a fixed UTC+07:00 with no daylight saving since 1964, so a fixed offset is exact for every
  // date the app handles. Base: the Date to extend (tests pass their vm context's, so instanceof keeps working).
  // Phase AM (Wave 4b): a coach may pick another zone (Script Property COACH_TZ, IANA name). A zone with daylight
  // saving has no fixed offset, so offAt(utcMs) asks Intl for the offset at that instant (cached per hour).
  // Asia/Jakarta and a plain number keep the old fixed-offset path, byte for byte.
  function zoneOffsetFn(zone) {
    let fmt;
    try { fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch (e) { return null; }
    const memo = new Map();
    return function offAt(ms) {
      const k = Math.floor(ms / 3600000);
      if (memo.has(k)) return memo.get(k);
      const p = {};
      fmt.formatToParts(new Date(k * 3600000)).forEach(x => { p[x.type] = x.value; });
      const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
      const v = asUtc - k * 3600000;
      if (memo.size > 5000) memo.clear();
      memo.set(k, v);
      return v;
    };
  }
  function makeLocalDate(Base, offsetMin) {
    if (typeof offsetMin === 'string') {
      if (offsetMin === 'Asia/Jakarta') offsetMin = 420;
      else {
        const f = zoneOffsetFn(offsetMin);
        if (!f) offsetMin = 420;
        else return makeZoneDate(Base, f, offsetMin);
      }
    }
    const off = (offsetMin == null ? 420 : offsetMin) * 60000;
    const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;   // ES: date-time without a zone = local time
    const parse = str => {
      const t = Base.parse(str);
      if (isNaN(t)) return t;
      if (ISO_LOCAL.test(str)) return t - Base.prototype.getTimezoneOffset.call(new Base(t)) * 60000 - off;
      if (!/\d{4}-\d{2}-\d{2}$/.test(str) && !/(Z|GMT|UTC|[+-]\d{2}:?\d{2})/i.test(str)) return t - Base.prototype.getTimezoneOffset.call(new Base(t)) * 60000 - off;
      return t;
    };
    class LocalDate extends Base {
      constructor(...a) {
        if (a.length === 0) super();
        else if (a.length === 1) super(typeof a[0] === 'string' ? parse(a[0]) : (a[0] instanceof Base || Object.prototype.toString.call(a[0]) === '[object Date]' ? a[0].getTime() : a[0]));
        else super(Base.UTC(a[0], a[1], a[2] === undefined ? 1 : a[2], a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0) - off);
      }
      static parse(str) { return parse(String(str)); }
      _s() { return new Base(this.getTime() + off); }
      getFullYear() { return this._s().getUTCFullYear(); }
      getMonth() { return this._s().getUTCMonth(); }
      getDate() { return this._s().getUTCDate(); }
      getDay() { return this._s().getUTCDay(); }
      getHours() { return this._s().getUTCHours(); }
      getMinutes() { return this._s().getUTCMinutes(); }
      getSeconds() { return this._s().getUTCSeconds(); }
      getMilliseconds() { return this._s().getUTCMilliseconds(); }
      getYear() { return this.getFullYear() - 1900; }
      getTimezoneOffset() { return -off / 60000; }
      _set(fn, args) { const d = this._s(); Base.prototype[fn].apply(d, args); return this.setTime(d.getTime() - off); }
      setFullYear(...a) { return this._set('setUTCFullYear', a); }
      setMonth(...a) { return this._set('setUTCMonth', a); }
      setDate(...a) { return this._set('setUTCDate', a); }
      setHours(...a) { return this._set('setUTCHours', a); }
      setMinutes(...a) { return this._set('setUTCMinutes', a); }
      setSeconds(...a) { return this._set('setUTCSeconds', a); }
      setMilliseconds(...a) { return this._set('setUTCMilliseconds', a); }
      toLocaleString(l, o) { return Base.prototype.toLocaleString.call(this, l, Object.assign({ timeZone: 'Asia/Jakarta' }, o)); }
      toLocaleDateString(l, o) { return Base.prototype.toLocaleDateString.call(this, l, Object.assign({ timeZone: 'Asia/Jakarta' }, o)); }
      toLocaleTimeString(l, o) { return Base.prototype.toLocaleTimeString.call(this, l, Object.assign({ timeZone: 'Asia/Jakarta' }, o)); }
      toDateString() { return isNaN(this.getTime()) ? 'Invalid Date' : this._s().toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+).*$/, '$1 $3 $2 $4'); }
      toTimeString() {
        if (isNaN(this.getTime())) return 'Invalid Date';
        const p = n => String(n).padStart(2, '0'), d = this._s(), h = -this.getTimezoneOffset();
        return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' GMT' + (h >= 0 ? '+' : '-') + p(Math.floor(Math.abs(h) / 60)) + p(Math.abs(h) % 60) + ' (Western Indonesia Time)';
      }
      toString() { return isNaN(this.getTime()) ? 'Invalid Date' : this.toDateString() + ' ' + this.toTimeString(); }
    }
    return LocalDate;
  }

  // Same surface as makeLocalDate's class, but the offset depends on the instant (daylight saving).
  function makeZoneDate(Base, offAt, zone) {
    const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
    // wall clock (as UTC ms) → instant, like a JS Date: in an overlap the earlier instant, in a gap the hour moves forward
    const fromLocal = wall => {
      const o1 = offAt(wall - 43200000), o2 = offAt(wall + 43200000);
      if (o1 === o2) return wall - o1;
      const a = wall - o1, b = wall - o2;
      if (offAt(a) === o1) return a;
      if (offAt(b) === o2) return b;
      return a;
    };
    const parse = str => {
      const t = Base.parse(str);
      if (isNaN(t)) return t;
      const machine = Base.prototype.getTimezoneOffset.call(new Base(t)) * 60000;
      if (ISO_LOCAL.test(str)) return fromLocal(t - machine);
      if (!/\d{4}-\d{2}-\d{2}$/.test(str) && !/(Z|GMT|UTC|[+-]\d{2}:?\d{2})/i.test(str)) return fromLocal(t - machine);
      return t;
    };
    class ZoneDate extends Base {
      constructor(...a) {
        if (a.length === 0) super();
        else if (a.length === 1) super(typeof a[0] === 'string' ? parse(a[0]) : (a[0] instanceof Base || Object.prototype.toString.call(a[0]) === '[object Date]' ? a[0].getTime() : a[0]));
        else super(fromLocal(Base.UTC(a[0], a[1], a[2] === undefined ? 1 : a[2], a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0)));
      }
      static parse(str) { return parse(String(str)); }
      _s() { const t = this.getTime(); return new Base(t + offAt(t)); }
      getFullYear() { return this._s().getUTCFullYear(); }
      getMonth() { return this._s().getUTCMonth(); }
      getDate() { return this._s().getUTCDate(); }
      getDay() { return this._s().getUTCDay(); }
      getHours() { return this._s().getUTCHours(); }
      getMinutes() { return this._s().getUTCMinutes(); }
      getSeconds() { return this._s().getUTCSeconds(); }
      getMilliseconds() { return this._s().getUTCMilliseconds(); }
      getYear() { return this.getFullYear() - 1900; }
      getTimezoneOffset() { return -offAt(this.getTime()) / 60000; }
      _set(fn, args) { const d = this._s(); Base.prototype[fn].apply(d, args); return this.setTime(fromLocal(d.getTime())); }
      setFullYear(...a) { return this._set('setUTCFullYear', a); }
      setMonth(...a) { return this._set('setUTCMonth', a); }
      setDate(...a) { return this._set('setUTCDate', a); }
      setHours(...a) { return this._set('setUTCHours', a); }
      setMinutes(...a) { return this._set('setUTCMinutes', a); }
      setSeconds(...a) { return this._set('setUTCSeconds', a); }
      setMilliseconds(...a) { return this._set('setUTCMilliseconds', a); }
      toLocaleString(l, o) { return Base.prototype.toLocaleString.call(this, l, Object.assign({ timeZone: zone }, o)); }
      toLocaleDateString(l, o) { return Base.prototype.toLocaleDateString.call(this, l, Object.assign({ timeZone: zone }, o)); }
      toLocaleTimeString(l, o) { return Base.prototype.toLocaleTimeString.call(this, l, Object.assign({ timeZone: zone }, o)); }
      toDateString() { return isNaN(this.getTime()) ? 'Invalid Date' : this._s().toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+).*$/, '$1 $3 $2 $4'); }
      toTimeString() {
        if (isNaN(this.getTime())) return 'Invalid Date';
        const p = n => String(n).padStart(2, '0'), d = this._s(), h = -this.getTimezoneOffset();
        return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' GMT' + (h >= 0 ? '+' : '-') + p(Math.floor(Math.abs(h) / 60)) + p(Math.abs(h) % 60) + ' (' + zone + ')';
      }
      toString() { return isNaN(this.getTime()) ? 'Invalid Date' : this.toDateString() + ' ' + this.toTimeString(); }
    }
    return ZoneDate;
  }

  // ── Spreadsheet model (copy-on-write over the loaded rows) ──────────────────────────────────────────────
  function colToIndex(letters) { let n = 0; for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }

  class Range {
    constructor(sheet, row, col, numRows, numCols) { Object.assign(this, { sheet, row, col, numRows, numCols }); }
    getValues() {
      const rows = this.sheet._rows(), out = [];
      for (let r = 0; r < this.numRows; r++) {
        const src = rows[this.row - 1 + r] || [], line = [];
        for (let c = 0; c < this.numCols; c++) {
          const v = src[this.col - 1 + c];
          line.push(v === undefined || v === null ? '' : (isDate(v) ? new (this.sheet.D || v.constructor)(v.getTime()) : v));   // a copy (in the code's Date), like Sheets
        }
        out.push(line);
      }
      return out;
    }
    getValue() { return this.getValues()[0][0]; }
    getDisplayValues() {
      const tz = this.sheet.tz;
      return this.getValues().map(line => line.map(v => {
        if (isDate(v)) return formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss');
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        return String(v);
      }));
    }
    setValues(values) { values.forEach((line, r) => line.forEach((v, c) => this.sheet._set(this.row + r, this.col + c, v))); return this; }
    setValue(v) { for (let r = 0; r < this.numRows; r++) for (let c = 0; c < this.numCols; c++) this.sheet._set(this.row + r, this.col + c, v); return this; }
    clearContent() { return this.setValue(''); }
    // Formatting, validation and notes are not stored in the new engine (the Sheet backup keeps showing data only).
    setNumberFormat() { return this; }
    setFontWeight() { return this; }
    setBackground() { return this; }
    getRow() { return this.row; }
    getColumn() { return this.col; }
    getNumRows() { return this.numRows; }
    getNumColumns() { return this.numCols; }
    getA1Notation() { return this.sheet._a1(this.row, this.col) + ':' + this.sheet._a1(this.row + this.numRows - 1, this.col + this.numCols - 1); }
    _grid(empty) { return Array.from({ length: this.numRows }, () => Array.from({ length: this.numCols }, () => empty)); }
    getDataValidations() { return this._grid(null); }
    getNotes() { return this._grid(''); }
    getBackgrounds() { return this._grid('#ffffff'); }
    setDataValidation() { return this; }
    setNote() { return this; }
    clearDataValidations() { return this; }
    clearNote() { return this; }
    clearFormat() { return this; }
  }

  class Sheet {
    // base: rows as loaded (shared with the engine's memory, never mutated); own: private copy after the first write.
    constructor(name, base, tz, isNew) { this.name = name; this.base = base || []; this.own = null; this.tz = tz; this.isNew = !!isNew; this.frozenRows = 0; }
    _rows() { return this.own || this.base; }
    _mut() { if (!this.own) this.own = this.base.map(r => (r || []).slice()); return this.own; }
    get rows() { return this._mut(); }   // harness compatibility (tests read env.sheet(x).rows)
    getName() { return this.name; }
    getLastRow() {
      const rows = this._rows();
      for (let i = rows.length - 1; i >= 0; i--) if ((rows[i] || []).some(v => v !== '' && v !== null && v !== undefined)) return i + 1;
      return 0;
    }
    getLastColumn() { return this._rows().reduce((m, r) => Math.max(m, (r || []).length), 0); }
    _set(row, col, v) {
      const rows = this._mut();
      while (rows.length < row) rows.push([]);
      const line = rows[row - 1] || (rows[row - 1] = []);
      while (line.length < col) line.push('');
      line[col - 1] = v === undefined ? '' : v;
    }
    getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    getRange(a, b, c, d) {
      if (typeof a === 'string') {
        const m = a.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/i);
        if (!m) throw new Error('Unsupported A1 notation: ' + a);
        const c1 = colToIndex(m[1]), r1 = m[2] ? parseInt(m[2], 10) : 1, c2 = m[3] ? colToIndex(m[3]) : c1;
        const r2 = m[4] ? parseInt(m[4], 10) : (m[2] ? r1 : Math.max(1, this.getLastRow()));
        return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
      }
      return new Range(this, a, b, c || 1, d || 1);
    }
    appendRow(values) { const rows = this._mut(); rows.splice(this.getLastRow(), 0, values.slice()); return this; }
    deleteRow(row) { this._mut().splice(row - 1, 1); }
    insertColumnAfter(col) { this._mut().forEach(r => { while (r.length < col) r.push(''); r.splice(col, 0, ''); }); }
    insertColumnBefore(col) { this._mut().forEach(r => { while (r.length < col) r.push(''); r.splice(col - 1, 0, ''); }); }
    insertRowBefore(row) { this._mut().splice(row - 1, 0, []); }
    setFrozenRows(n) { this.frozenRows = n; }
    // No fixed grid in Postgres: the grid is always the data plus Google's defaults.
    getMaxRows() { return Math.max(1000, this._rows().length); }
    getMaxColumns() { return Math.max(26, this.getLastColumn()); }
    getFrozenRows() { return this.frozenRows; }
    getFrozenColumns() { return 0; }
    isSheetHidden() { return false; }
    getConditionalFormatRules() { return []; }
    setConditionalFormatRules() {}
    _a1(r, c) { let s = ''; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s + r; }
    insertColumnsAfter() {}   // rows grow as wide as what is written; there is no fixed grid to widen
    insertRowsAfter(after, n) { const rows = this._mut(); if (after < rows.length) rows.splice(after, 0, ...Array.from({ length: n }, () => [])); }
    deleteRows(start, n) { this._mut().splice(start - 1, n); }
    deleteColumns(start, n) { this._mut().forEach(r => r.splice(start - 1, n)); }
  }

  class Spreadsheet {
    constructor(id, sheets) { this.id = id; this.sheets = sheets; }
    getId() { return this.id; }
    getName() { return this.id; }
    getSheetByName(name) { return this.sheets.find(s => s.name === name) || null; }
    getSheets() { return this.sheets.slice(); }
    insertSheet(name) { const s = new Sheet(name, [], this.tz, true); s.own = []; s.tz = this.tz; s.D = this.D; this.sheets.push(s); return s; }
  }

  /**
   * One request's Google services over a snapshot.
   * snap = { tenant, tz, sheets: {name: rows}, props: {k: v}, cache: {k: {value, expires}}, now?: () => ms,
   *          execUrl, effectiveUser, fetch?: (url, opts) => {code, text}, mail?: (msg) => void, log?: (s) => void }
   * Returns { services, diff() } where diff() lists what changed (sheets per row, props, cache).
   */
  function makeServices(snap) {
    const tz = snap.tz || 'Asia/Jakarta';
    const clock = snap.now || (() => Date.now());
    // T-3133: a sheet named EXT_PREFIX + <spreadsheet id> is the first sheet of another spreadsheet the code opens with
    // openById (today only the owner's old Google Form answers, EVAL_SHEET_ID). Read only; never listed in getSheets().
    const names = Object.keys(snap.sheets || {});
    const sheets = names.filter(n => n.indexOf(EXT_PREFIX) !== 0).map(n => new Sheet(n, snap.sheets[n], tz, false));
    if (snap.Date) sheets.forEach(sh => { sh.D = snap.Date; });
    const ss = new Spreadsheet(snap.tenant || 'TENANT', sheets); ss.tz = tz; ss.D = snap.Date;
    const ext = {};
    names.filter(n => n.indexOf(EXT_PREFIX) === 0).forEach(n => {
      const id = n.slice(EXT_PREFIX.length), sh = new Sheet('Form Responses 1', snap.sheets[n], tz, false);
      sh.D = snap.Date; ext[id] = new Spreadsheet(id, [sh]); ext[id].tz = tz; ext[id].D = snap.Date;
    });
    const props = Object.assign({}, snap.props || {});
    const cache = Object.assign({}, snap.cache || {});
    const propsSet = {}, propsDel = {}, cacheSet = {}, cacheDel = {};
    // Triggers keep their schedule (T-3121): { h: handler, every?: minutes, at?: WIB hour, day?: 'MONDAY' … }.
    // Older saves hold only the handler name. cron.js decides when each one is due.
    const trigObj = spec => { const t = typeof spec === 'string' ? { h: spec } : Object.assign({}, spec); return { spec: t, getHandlerFunction: () => t.h, getUniqueId: () => t.h + '@' + (t.at == null ? '' : t.at) + (t.day || '') + (t.every || '') }; };
    const triggers = (snap.triggers || []).map(trigObj);
    let triggersChanged = false;
    const logs = [];
    const mails = [];

    const scriptProps = {
      getProperty: k => (Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null),
      setProperty(k, v) { props[k] = String(v); propsSet[k] = props[k]; delete propsDel[k]; return this; },
      deleteProperty(k) { delete props[k]; propsDel[k] = true; delete propsSet[k]; return this; },
      getProperties: () => Object.assign({}, props),
      setProperties(map) { Object.keys(map).forEach(k => this.setProperty(k, map[k])); return this; },
    };
    const scriptCache = {
      get(k) {
        const e = cache[k];
        if (!e) return null;
        if (e.expires <= clock()) { delete cache[k]; return null; }
        return e.value;
      },
      put(k, v, ttl) {
        const secs = Math.min(21600, Math.max(1, ttl || 600));
        cache[k] = { value: String(v), expires: clock() + secs * 1000 };
        cacheSet[k] = cache[k]; delete cacheDel[k];
      },
      getAll(keys) { const out = {}; keys.forEach(k => { const v = this.get(k); if (v != null) out[k] = v; }); return out; },
      putAll(map, ttl) { Object.keys(map).forEach(k => this.put(k, map[k], ttl)); },
      remove(k) { delete cache[k]; cacheDel[k] = true; delete cacheSet[k]; },
      removeAll(keys) { keys.forEach(k => this.remove(k)); },
    };
    const rnd = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 3 | 8)).toString(16); }));
    const unsupported = what => () => { throw new Error(what + ' belum tersedia di mesin baru.'); };

    // ── DriveApp over Supabase Storage (T-3120) ──────────────────────────────────────────────────────────────
    // The server code is synchronous and Storage is not, so: new files are kept in memory and saved by the engine
    // before the rows (diff().files.put); trash and sharing are saved after. getFileById gives a handle at once
    // (setTrashed needs no bytes); only reading the bytes needs the file: when it is not loaded yet, the id goes
    // into diff().need, every later fetch/mail is refused, and the engine loads the file and runs the request again.
    // snap.files: { id: {bytes, type, name, public} | null (null = not found) }. Folders are only names.
    const files = snap.files || {};
    const filePut = {}, fileTrash = {}, fileShare = {}, need = {};
    const newId = () => 'sb-' + rnd();
    const publicBase = snap.filesPublicBase || '';
    const notFound = id => new Error('Berkas tidak ditemukan: ' + id);
    function fileHandle(id) {
      const rec = () => {
        if (filePut[id]) return filePut[id];
        if (!Object.prototype.hasOwnProperty.call(files, id)) { need[id] = true; throw new Error('Berkas sedang dimuat: ' + id); }
        if (!files[id] || fileTrash[id]) throw notFound(id);
        return files[id];
      };
      return {
        getId: () => id,
        getName: () => rec().name || id,
        getMimeType: () => rec().type || 'application/octet-stream',
        getSize: () => rec().bytes.length,
        getBlob: () => { const r = rec(); return makeBlob(r.bytes, r.type, r.name); },
        getThumbnail: () => { throw new Error('Thumbnail belum tersedia di mesin baru.'); },
        setTrashed(on) { if (on) { fileTrash[id] = true; delete fileShare[id]; if (filePut[id]) delete filePut[id]; } return this; },
        setSharing(access) {
          if (access !== 'ANYONE_WITH_LINK') return this;
          if (filePut[id]) filePut[id].public = true; else fileShare[id] = true;
          return this;
        },
        isPublic_: () => !!(filePut[id] ? filePut[id].public : fileShare[id] || (files[id] && files[id].public)),
        // Not in Apps Script: the code asks for it only through _publicFileUrl_ (Kode.gs), so production is unchanged.
        getPublicUrl() { return publicBase && this.isPublic_() ? publicBase + id : ''; },
        setDescription() { return this; },
      };
    }
    function folderHandle(name) {
      return {
        getId: () => 'sbf-' + name, getName: () => name,
        createFile(blob) {
          const id = newId();
          filePut[id] = { id, bytes: bytes(blob.getBytes()), type: blob.getContentType() || 'application/octet-stream', name: blob.getName() || id, public: false };
          return fileHandle(id);
        },
        setTrashed() { return this; },
        setSharing() { return this; },
      };
    }
    const drive = {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' }, Permission: { VIEW: 'VIEW' },
      createFolder: name => folderHandle(String(name)),
      getFolderById: id => { if (/^sbf-/.test(String(id))) return folderHandle(String(id).slice(4)); throw new Error('Folder tidak ditemukan: ' + id); },
      getFileById: id => fileHandle(String(id)),
      searchFiles: () => ({ hasNext: () => false, next: () => { throw new Error('Tidak ada berkas.'); } }),
      // Not in Apps Script (see getPublicUrl): the start of every public file URL, for checking a photo URL.
      getPublicBase: () => publicBase,
    };
    const needing = () => Object.keys(need).length > 0;

    const services = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: id => { if (id === ss.id) return ss; if (ext[id]) return ext[id]; throw new Error('openById(' + id + ') belum tersedia di mesin baru.'); }, flush: () => {} },
      PropertiesService: { getScriptProperties: () => scriptProps },
      CacheService: { getScriptCache: () => scriptCache },
      // One request runs at a time per coach for writes (engine.js holds a Postgres advisory lock), so the lock is a no-op.
      LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {}, hasLock: () => true }) },
      Utilities: {
        DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
        getUuid: rnd, formatDate, sleep: () => {}, newBlob: makeBlob,
        base64Decode: s => signed(unb64(s)),
        base64Encode: d => b64(bytes(d)),
        base64EncodeWebSafe: d => b64(bytes(d)).replace(/\+/g, '-').replace(/\//g, '_'),
        base64DecodeWebSafe: s => signed(unb64(String(s).replace(/-/g, '+').replace(/_/g, '/'))),
        computeDigest: (alg, v) => { if (alg !== 'sha256') throw new Error('Digest ' + alg + ' belum tersedia.'); return signed(sha256(bytes(v))); },
        computeHmacSha256Signature: (v, key) => signed(hmac(bytes(key), bytes(v))),
      },
      Session: {
        getActiveUser: () => ({ getEmail: () => '' }),
        getEffectiveUser: () => ({ getEmail: () => snap.effectiveUser || '' }),
        getScriptTimeZone: () => tz,
      },
      // Email (T-3123): kept in diff().mail and sent by the engine after the rows are saved (a failed save sends
      // nothing). The daily quota is the coach's cap minus what was sent today (engine.js); the code's own
      // _mailSend_ / Kuota.gs checks and counts it exactly as on Apps Script.
      MailApp: {
        sendEmail: (a, b, c, d) => {
          if (needing()) throw new Error('Berkas sedang dimuat.');
          const msg = typeof a === 'object' && a ? a : Object.assign({ to: a, subject: b, body: c }, d || {});
          if (!msg.to || !msg.subject) throw new Error('Email tanpa penerima atau judul.');
          mails.push({ to: String(msg.to), subject: String(msg.subject), html: msg.htmlBody == null ? '' : String(msg.htmlBody),
            text: msg.body == null ? '' : String(msg.body), name: msg.name ? String(msg.name) : '', replyTo: msg.replyTo ? String(msg.replyTo) : '' });
          if (snap.mail) snap.mail(msg);
        },
        getRemainingDailyQuota: () => Math.max(0, (snap.mailQuota == null ? 100 : snap.mailQuota) - mails.length),
      },
      UrlFetchApp: {
        fetch: (url, opts) => {
          if (needing()) throw new Error('Berkas sedang dimuat.');
          if (!snap.fetch) throw new Error('UrlFetchApp belum tersedia di mesin baru.');
          const r = snap.fetch(url, opts || {});
          return { getResponseCode: () => r.code, getContentText: () => r.text };
        },
      },
      DriveApp: drive,
      ScriptApp: {
        WeekDay: { MONDAY: 'MONDAY' },
        getService: () => ({ getUrl: () => snap.execUrl || '' }),
        getProjectTriggers: () => triggers.slice(),
        newTrigger: handler => {
          const spec = { h: String(handler) };
          const b = { timeBased: () => b, inTimezone: () => b,
            everyMinutes: n => { spec.every = Number(n); return b; }, everyHours: n => { spec.every = 60 * Number(n); return b; },
            everyDays: n => { spec.every = 1440 * Number(n); return b; }, everyWeeks: n => { spec.every = 10080 * Number(n); return b; },
            atHour: hr => { spec.at = Number(hr); return b; }, nearMinute: () => b, onWeekDay: d => { spec.day = String(d); return b; },
            create: () => { const t = trigObj(spec); triggers.push(t); triggersChanged = true; return t; } };
          return b;
        },
        deleteTrigger: t => { const i = triggers.indexOf(t); if (i >= 0) { triggers.splice(i, 1); triggersChanged = true; } },
      },
      HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' }, createTemplateFromFile: unsupported('HtmlService'), createHtmlOutputFromFile: unsupported('HtmlService') },
      ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: text => ({ content: text, setMimeType() { return this; } }) },
      Logger: { log: (...a) => { const s = a.join(' '); logs.push(s); if (snap.log) snap.log(s); } },
    };

    function diff() {
      const out = { sheets: {}, props: { set: propsSet, del: Object.keys(propsDel) }, cache: { set: cacheSet, del: Object.keys(cacheDel) }, triggers: null, logs };
      ss.sheets.forEach(s => {
        if (!s.own) return;
        const before = s.base, after = s.own, rows = {};
        const n = Math.max(before.length, after.length);
        let changed = s.isNew;
        for (let i = 0; i < after.length; i++) {
          if (i >= before.length || rowKey(before[i]) !== rowKey(after[i])) { rows[i + 1] = encodeRow(trimRow(after[i])); changed = true; }
        }
        if (after.length < before.length) changed = true;
        if (changed || n !== after.length) out.sheets[s.name] = { rows, length: after.length, isNew: s.isNew };
      });
      if (triggersChanged) out.triggers = triggers.map(t => t.spec);
      out.files = { put: Object.keys(filePut).map(id => filePut[id]), trash: Object.keys(fileTrash).filter(id => !filePut[id]), share: Object.keys(fileShare).filter(id => !fileTrash[id]) };
      out.need = Object.keys(need);
      out.mail = mails.slice();
      out.dirty = Object.keys(out.sheets).length > 0 || Object.keys(propsSet).length > 0 || out.props.del.length > 0 || !!out.triggers;
      return out;
    }
    return { services, diff, ss };
  }

  return { EXT_PREFIX, makeServices, makeLocalDate, zoneOffsetFn, encodeCell, decodeCell, encodeRow, decodeRow, padRows, trimRow, fnv, sha256, hmac, Sheet, Range, Spreadsheet };
});

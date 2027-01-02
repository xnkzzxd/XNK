// Demo runtime (browser). build-demo.js inlines this file into demo/*.html with the
// real server code (src/*.gs) in place of __GS__. One page, two views: /demo/ is the
// coach panel, /demo/?klien the client portal (the pill at the top switches).
// The Google services are faked in memory (a browser port of tests/harness.js) and
// the app's server calls (rpc → XNK_TRANSPORT) reach the server functions directly, so
// the demo needs no Google account and never touches the real data. Everything resets on reload.
(function () {
  'use strict';

  // The demo shares its origin (xnk.my.id) with the real app. Its device state (tokens, cached
  // client data, unsent workout queue …) therefore lives in memory only: the real localStorage is
  // never read, written or wiped, and the demo never sees a real session. Only the theme choice
  // (xnk_theme) is shared. If the browser won't let us replace localStorage, the demo does not start.
  (function isolateStorage() {
    var mem = Object.create(null), real = null;
    try { real = window.localStorage; } catch (e) {}
    var shared = function (k) { return k === 'xnk_theme'; };
    var api = {
      getItem: function (k) { k = String(k); if (shared(k)) { try { return real.getItem(k); } catch (e) { return null; } } return k in mem ? mem[k] : null; },
      setItem: function (k, v) { k = String(k); if (shared(k)) { try { real.setItem(k, String(v)); } catch (e) {} return; } mem[k] = String(v); },
      removeItem: function (k) { k = String(k); if (shared(k)) { try { real.removeItem(k); } catch (e) {} return; } delete mem[k]; },
      clear: function () { mem = Object.create(null); },
      key: function (i) { var ks = Object.keys(mem); return i < ks.length ? ks[i] : null; },
    };
    var store = new Proxy(api, {
      get: function (t, p) {
        if (p === 'length') return Object.keys(mem).length;
        if (typeof p === 'symbol') return undefined;
        if (Object.prototype.hasOwnProperty.call(api, p)) return api[p];
        return p in mem ? mem[p] : undefined;
      },
      set: function (t, p, v) { api.setItem(p, v); return true; },
      deleteProperty: function (t, p) { api.removeItem(p); return true; },
      has: function (t, p) { return p in mem || Object.prototype.hasOwnProperty.call(api, p); },
      ownKeys: function () { return Object.keys(mem); },
      getOwnPropertyDescriptor: function (t, p) { return p in mem ? { value: mem[p], enumerable: true, configurable: true, writable: true } : undefined; },
    });
    try {
      Object.defineProperty(window, 'localStorage', { value: store, configurable: true });
      if (window.localStorage !== store) throw new Error('not replaced');
    } catch (e) {
      document.write('<p style="font:16px sans-serif;padding:24px">Demo tidak bisa dibuka di browser ini tanpa mengganggu data aplikasi yang asli. Buka di Chrome atau Safari biasa.</p>');
      throw new Error('demo: localStorage could not be isolated');
    }
  })();
  var MODE = /[?&](klien|view=public)\b/.test(location.search) ? 'public' : 'admin';
  var DEMO_PIN = '123456';
  var DEMO_KEY = 'd'.repeat(32);    // link key of the demo client (Sari)

  // ── Bytes, SHA-256, HMAC (sync, like Utilities) ───────────────────────────
  var enc = new TextEncoder(), dec = new TextDecoder();
  function bytes(data) {
    if (Array.isArray(data)) return Uint8Array.from(data, function (b) { return b < 0 ? b + 256 : b; });
    if (data instanceof Uint8Array) return data;
    return enc.encode(data == null ? '' : String(data));
  }
  function signed(u8) { return Array.from(u8, function (b) { return b > 127 ? b - 256 : b; }); }
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(msg) {
    var l = msg.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n), dv = new DataView(m.buffer);
    m.set(msg); m[l] = 0x80; dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Array(64);
    var r = function (x, c) { return (x >>> c) | (x << (32 - c)); };
    for (var o = 0; o < n; o += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [H[0] + a, H[1] + b, H[2] + c, H[3] + d, H[4] + e, H[5] + f, H[6] + g, H[7] + h].map(function (x) { return x | 0; });
    }
    var out = new Uint8Array(32), ov = new DataView(out.buffer);
    H.forEach(function (x, i) { ov.setUint32(i * 4, x >>> 0); });
    return out;
  }
  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    var k = new Uint8Array(64); k.set(key);
    var ip = k.map(function (x) { return x ^ 0x36; }), op = k.map(function (x) { return x ^ 0x5c; });
    var inner = new Uint8Array(64 + msg.length); inner.set(ip); inner.set(msg, 64);
    var outer = new Uint8Array(96); outer.set(op); outer.set(sha256(inner), 64);
    return sha256(outer);
  }
  function b64(u8) { var s = ''; u8.forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(String(s)), function (c) { return c.charCodeAt(0); }); }

  // ── Spreadsheet (same model as tests/harness.js) ──────────────────────────
  function colToIndex(letters) { var n = 0; for (var ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
  function Range(sheet, row, col, numRows, numCols) { this.sheet = sheet; this.row = row; this.col = col; this.numRows = numRows; this.numCols = numCols; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var r = 0; r < this.numRows; r++) {
      var src = this.sheet.rows[this.row - 1 + r] || [], line = [];
      for (var c = 0; c < this.numCols; c++) { var v = src[this.col - 1 + c]; line.push(v === undefined || v === null ? '' : v); }
      out.push(line);
    }
    return out;
  };
  Range.prototype.getValue = function () { return this.getValues()[0][0]; };
  Range.prototype.getDisplayValues = function () {   // T-3187 (Unduh data saya): teks tampilan seperti Sheets
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return this.getValues().map(function (line) { return line.map(function (v) {
      if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()) + ' ' + pad(v.getHours()) + ':' + pad(v.getMinutes()) + ':' + pad(v.getSeconds());
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
      return String(v);
    }); });
  };
  Range.prototype.setValues = function (values) { var t = this; values.forEach(function (line, r) { line.forEach(function (v, c) { t.sheet._set(t.row + r, t.col + c, v); }); }); return this; };
  Range.prototype.setValue = function (v) { for (var r = 0; r < this.numRows; r++) for (var c = 0; c < this.numCols; c++) this.sheet._set(this.row + r, this.col + c, v); return this; };
  Range.prototype.clearContent = function () { return this.setValue(''); };
  Range.prototype.setNumberFormat = Range.prototype.setFontWeight = Range.prototype.setBackground = function () { return this; };

  function Sheet(name, rows) { this.name = name; this.rows = (rows || []).map(function (r) { return r.slice(); }); }
  Sheet.prototype = {
    getName: function () { return this.name; },
    getLastRow: function () {
      for (var i = this.rows.length - 1; i >= 0; i--) if ((this.rows[i] || []).some(function (v) { return v !== '' && v !== null && v !== undefined; })) return i + 1;
      return 0;
    },
    getLastColumn: function () { return this.rows.reduce(function (m, r) { return Math.max(m, (r || []).length); }, 0); },
    _set: function (row, col, v) { while (this.rows.length < row) this.rows.push([]); var line = this.rows[row - 1]; while (line.length < col) line.push(''); line[col - 1] = v; },
    getDataRange: function () { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); },
    getRange: function (a, b, c, d) {
      if (typeof a === 'string') {
        var m = a.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/i);
        var c1 = colToIndex(m[1]), r1 = m[2] ? parseInt(m[2], 10) : 1, c2 = m[3] ? colToIndex(m[3]) : c1;
        var r2 = m[4] ? parseInt(m[4], 10) : (m[2] ? r1 : Math.max(1, this.getLastRow()));
        return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
      }
      return new Range(this, a, b, c || 1, d || 1);
    },
    appendRow: function (values) { this.rows.splice(this.getLastRow(), 0, values.slice()); return this; },
    deleteRow: function (row) { this.rows.splice(row - 1, 1); },
    insertColumnAfter: function (col) { this.rows.forEach(function (r) { while (r.length < col) r.push(''); r.splice(col, 0, ''); }); },
    insertColumnBefore: function (col) { this.rows.forEach(function (r) { while (r.length < col) r.push(''); r.splice(col - 1, 0, ''); }); },
    insertRowBefore: function (row) { this.rows.splice(row - 1, 0, []); },
    setFrozenRows: function () {},
    // Grid: rows/columns that exist on screen (Sheets keeps empty ones too); only _ensureRoomRows_ needs it here.
    getMaxRows: function () { return Math.max(this.maxRows || 1000, this.rows.length); },
    getMaxColumns: function () { return Math.max(26, this.getLastColumn()); },
    insertRowsAfter: function (after, n) { this.maxRows = this.getMaxRows() + n; }
  };
  function Spreadsheet(id) { this.id = id; this.sheets = []; }
  Spreadsheet.prototype = {
    getId: function () { return this.id; },
    getSheetByName: function (n) { return this.sheets.find(function (s) { return s.name === n; }) || null; },
    getSheets: function () { return this.sheets.slice(); },
    insertSheet: function (n) { var s = new Sheet(n); this.sheets.push(s); return s; },
    seed: function (n, rows) { this.sheets = this.sheets.filter(function (s) { return s.name !== n; }); var s = new Sheet(n, rows); this.sheets.push(s); return s; }
  };

  // ── Other services ────────────────────────────────────────────────────────
  function makeBlob(data, contentType, name) {
    var buf = data === undefined ? new Uint8Array(0) : bytes(data);
    return {
      getBytes: function () { return signed(buf); }, getDataAsString: function () { return dec.decode(buf); },
      getContentType: function () { return contentType || null; }, getName: function () { return name || null; },
      setName: function (x) { name = x; return this; }
    };
  }
  function formatDate(date, tz, fmt) {
    var p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(new Date(date)).forEach(function (x) { p[x.type] = x.value; });
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var map = { yyyy: p.year, MMM: months[parseInt(p.month, 10) - 1], MM: p.month, dd: p.day, d: String(parseInt(p.day, 10)), HH: p.hour, H: String(parseInt(p.hour, 10)), mm: p.minute, ss: p.second,
      u: String({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday]) };
    return fmt.replace(/yyyy|MMM|MM|dd|HH|mm|ss|H|d|u/g, function (t) { return map[t]; });
  }

  var ss = new Spreadsheet('DEMO'), evalSs = new Spreadsheet('EVAL'), props = {}, cache = {}, files = [], triggers = [];
  var folder = function (id, name) {
    return {
      getId: function () { return id; }, getName: function () { return name; }, setTrashed: function () { return this; },
      createFile: function (blob) {
        var fid = 'FILE_' + (files.length + 1);
        var f = { getId: function () { return fid; }, getUrl: function () { return 'https://drive.google.com/file/d/' + fid + '/view'; },
          setSharing: function () { return this; }, setTrashed: function () { return this; }, getBlob: function () { return blob; } };
        files.push(f); return f;
      }
    };
  };
  var services = {
    SpreadsheetApp: { getActiveSpreadsheet: function () { return ss; }, openById: function () { return evalSs; }, flush: function () {} },
    PropertiesService: { getScriptProperties: function () { return {
      getProperty: function (k) { return Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null; },
      setProperty: function (k, v) { props[k] = String(v); return this; },
      deleteProperty: function (k) { delete props[k]; return this; },
      getProperties: function () { return Object.assign({}, props); }
    }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { var e = cache[k]; if (!e) return null; if (e.expires <= Date.now()) { delete cache[k]; return null; } return e.value; },
      put: function (k, v, ttl) { cache[k] = { value: String(v), expires: Date.now() + (ttl || 600) * 1000 }; },
      getAll: function (keys) { var o = {}, t = this; keys.forEach(function (k) { var v = t.get(k); if (v != null) o[k] = v; }); return o; },
      putAll: function (m, ttl) { var t = this; Object.keys(m).forEach(function (k) { t.put(k, m[k], ttl); }); },
      remove: function (k) { delete cache[k]; }
    }; } },
    LockService: { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      getUuid: function () { return crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); },
      formatDate: formatDate, sleep: function () {}, newBlob: makeBlob,
      base64Decode: function (s) { return signed(unb64(s)); },
      base64Encode: function (d) { return b64(bytes(d)); },
      base64EncodeWebSafe: function (d) { return b64(bytes(d)).replace(/\+/g, '-').replace(/\//g, '_'); },
      base64DecodeWebSafe: function (s) { return signed(unb64(String(s).replace(/-/g, '+').replace(/_/g, '/'))); },
      computeDigest: function (alg, v) { return signed(sha256(bytes(v))); },
      computeHmacSha256Signature: function (v, key) { return signed(hmac(bytes(key), bytes(v))); }
    },
    Session: {
      getActiveUser: function () { return { getEmail: function () { return ''; } }; },
      getEffectiveUser: function () { return { getEmail: function () { return 'demo@xnk.my.id'; } }; },
      getScriptTimeZone: function () { return props.COACH_TZ || 'Asia/Jakarta'; }   // Fase AM: ?ny (pakai HP di zona yang sama)
    },
    // Nothing leaves the browser: no mail, Telegram or WhatsApp in the demo.
    MailApp: { sendEmail: function () {}, getRemainingDailyQuota: function () { return 100; } },
    UrlFetchApp: { fetch: function () { return { getResponseCode: function () { return 200; }, getContentText: function () { return '{}'; } }; } },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      createFolder: function (n) { return folder('FOLDER_' + n, n); }, getFolderById: function (id) { return folder(id, id); },
      getFileById: function (id) { return files.find(function (f) { return f.getId() === id; }); },
      searchFiles: function () { return { hasNext: function () { return false; } }; }
    },
    ScriptApp: {
      WeekDay: { MONDAY: 'MONDAY' }, getService: function () { return { getUrl: function () { return location.href.split('?')[0]; } }; },
      getProjectTriggers: function () { return triggers.slice(); },
      newTrigger: function (handler) {
        var b = { timeBased: function () { return b; }, everyDays: function () { return b; }, atHour: function () { return b; }, onWeekDay: function () { return b; },
          everyHours: function () { return b; }, inTimezone: function () { return b; },
          create: function () { var t = { getHandlerFunction: function () { return handler; } }; triggers.push(t); return t; } };
        return b;
      },
      deleteTrigger: function (t) { triggers = triggers.filter(function (x) { return x !== t; }); }
    },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' } },
    ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: function (t) { return { setMimeType: function () { return this; }, content: t }; } },
    Logger: { log: function () {} },
    XnkLayer: /[?&]xnk\b/.test(location.search) ? xnkLayer() : undefined   // T-3554: ?xnk = isi dari Content Manager
  };
  function xnkLayer() {
    var ago = function (h) { return new Date(Date.now() - h * 3600000).toISOString(); };
    var tip = function (id, h, o) { return Object.assign({ id: id, tipe: 'tips', untuk: 'semua', judul: '', isi: '', url: '', kategori: '', sumber: '', sampai: '', dibuat: ago(h) }, o); };
    return { v: 1, data: {
      tips: [
        tip('demo1', 2, { judul: 'Protein cukup, otot lebih mudah terbentuk', isi: 'Usahakan sekitar 1,6 g protein per kg berat badan sehari. Bagi ke 3 sampai 4 kali makan.', kategori: 'Gizi', sumber: 'Morton dkk., British Journal of Sports Medicine, 2018 (meta-analisis)' }),
        tip('demo2', 5, { tipe: 'pengumuman', untuk: 'coach', judul: 'Poster jam kosong bisa per bulan', isi: 'Buka Coach, Profil, lalu Poster. Pilih hari, minggu, atau bulan.', kategori: 'Aplikasi' }),
        tip('demo3', 26, { tipe: 'video', untuk: 'klien', judul: 'Cara catat latihan sendiri', url: 'https://xnkcoach.id/', kategori: 'Aplikasi' })
      ],
      ex: { '0025': { n: 'Barbell Bench Press', c: ['Lie on the bench with your eyes under the bar.', 'Lower the bar to your mid chest.', 'Press back up until your arms are straight.'] }, '0251': { h: 1 } },
      tpl: [{ id: 't-demo', title: 'XNK Strong Start 2-Day', level: 'pemula-banget', goal: 'otot', d: [['Day A', [['ex:0025', 3], ['SQ', 3]]], ['Day B', [['ex:0025', 2], ['SQ', 3]]]] }],
      tplOff: ['fb2-starter']
    } };
  }

  // The server code runs in this function's scope; `server(name)` looks a function up by name.
  var server = new Function(Object.keys(services).join(','), '/*__GS__*/\nreturn function (n) { try { return eval(n); } catch (e) { return undefined; } };')
    .apply(null, Object.keys(services).map(function (k) { return services[k]; }));
  // Wave 3: ?bayarhq = fake answer of XNK HQ (discount, code HEMAT50, banner, invite link) for the pay sheet.
  var fakePay = null;
  function fakeHq(args) {
    var req = args[1] || {}, tiers = { starter: 99000, pro30: 249000, pro: 399000, studio: 799000 }, q = {}, code = String(req.code || '').toUpperCase();
    var off = code === 'HEMAT50' ? 0.5 : 1;
    Object.keys(tiers).forEach(function (t) {
      q[t] = {}; ['bulanan', 'tahunan'].forEach(function (c) {
        var n = tiers[t] * (c === 'tahunan' ? 10 : 1), p = Math.round(n * 0.8 * off / 1000) * 1000;
        q[t][c] = { normal: n, price: p, months: 0, code: code === 'HEMAT50' ? 'HEMAT50' : '' };
      });
    });
    var out = { on: true, banner: { id: 1, text: 'Diskon 20% untuk coach sampai akhir bulan.' }, 
      invite: { link: 'https://xnkcoach.id/daftar?ajak=demo', invited: 3, paid: 1, free: 1, reward: /[?&]ajakpro\b/.test(location.search) ? 'pro' : 'bill' } };
    // T-4207: ?bayarqr = the QR with the amount (a made-up QRIS that no app can pay); "paid" after 12 seconds.
    if (req.pay) fakePay = { at: Date.now(), o: { id: 'demo', status: 'open', tier: req.pay.tier, cycle: req.pay.cycle, name: { starter: 'Starter', pro30: 'Pro 30', pro: 'Pro Unlimited', studio: 'Studio' }[req.pay.tier], code: req.pay.code || '',
      amount: (q[req.pay.tier][req.pay.cycle] || { price: 1990000 }).price - 37, until: Date.now() + 864e5, merchant: 'CONTOH DEMO', qr: 'CONTOH QRIS DEMO, TIDAK BISA DIBAYAR. '.repeat(5) } };
    if (req.payId && fakePay && Date.now() - fakePay.at > 12000) { fakePay.o.status = 'paid'; fakePay.o.due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); }
    if (req.pay || req.payId) return { on: true, order: fakePay && fakePay.o };
    if (req.quotes) {
      out.auto = /[?&]bayarqr\b/.test(location.search);
      out.quotes = q; out.discount = { kind: 'pct', value: 20 };
      if (code) out.code = code === 'HEMAT50' ? { ok: true, code: code, kind: 'pct', value: 50, months: 0 } : { ok: false, msg: 'Kode tidak ditemukan.' };
    }
    return out;
  }
  var BAYARHQ = /[?&]bayar(hq|qr)\b/.test(location.search);
  // Fase AY: ?gkal = Google Calendar yang sudah tersambung, ?gkalbaru = belum (jawaban mesin palsu; tidak ada yang dikirim).
  var GKAL = (location.search.match(/[?&](gkal|gkalbaru)\b/) || [])[1], gkalNow = new Date().toISOString();
  var gkalSt = GKAL === 'gkal' ? { ready: true, linked: true, lost: false, out: true, busy: true, canOut: true, canBusy: true, outAt: gkalNow, busyAt: gkalNow } : { ready: true, linked: false };
  function fakeGkal(name, out) {
    if (name === 'startCalendarSync') throw new Error('Di demo, Google Calendar tidak disambungkan.');
    if (name === 'setCalendarSync') { gkalSt.out = out.out; gkalSt.busy = out.busy; }
    if (name === 'stopCalendarSync') gkalSt = { ready: true, linked: false, wiped: true };
    return JSON.parse(JSON.stringify(gkalSt));
  }
  function call(name) {
    if (BAYARHQ && name === 'getHqInfo') return fakeHq([].slice.call(arguments, 1));
    var fn = server(name);
    if (typeof fn !== 'function') throw new Error('No server function ' + name);
    var args = JSON.parse(JSON.stringify([].slice.call(arguments, 1)));
    // Fase AE: the same coach gate as doPost (a coach token works only for COACH_FNS, own IDs only).
    var gate = server('_coachGate_'), reset = server('_coachScopeReset_');
    try {
      if (typeof gate === 'function') gate(name, args);
      var out = fn.apply(null, args);
      if (GKAL && /CalendarSync$/.test(name)) return fakeGkal(name, out);
      return out === undefined ? undefined : JSON.parse(JSON.stringify(out));
    } finally { if (typeof reset === 'function') reset(); }
  }

  // ── Demo data ─────────────────────────────────────────────────────────────
  var DAY = 86400000;
  var wibDay = function (d) { return new Date(Date.now() + d * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); };
  var at = function (d, h) { return new Date(wibDay(d) + 'T' + String(h).padStart(2, '0') + ':00:00+07:00').toISOString(); };
  var dmy = function (d) { var p = wibDay(d).split('-'); return +p[2] + '/' + +p[1] + '/' + p[0]; };   // D/M/YYYY like the sheet

  props.ADMIN_PIN = DEMO_PIN;
  // Fase AH: kunci fitur klien menyala di demo (hanya properti palsu di peramban; bawaan kode di src tetap mati).
  // Bawaan: Sari terbuka (portal tetap lengkap), Dewi tanpa Makan, Raka paket habis. ?kunci = Sari tanpa Makan dan Latihan;
  // ?habis = paket Sari sudah habis; ?semua = tanpa kunci sama sekali (demo lama).
  var SEMUA = /[?&]semua\b/.test(location.search), HABIS = !SEMUA && /[?&]habis\b/.test(location.search);
  var KUNCI = !SEMUA, KUNCI_SARI = (HABIS && !/[?&]kabar\b/.test(location.search)) || /[?&]kunci\b/.test(location.search);
  if (KUNCI) props.CLIENT_LOCK_ENABLED = 'true';
  // T-3187: ?datareq = Hapus akun / perbaikan data menyala, dengan dua permintaan menunggu (Dewi minta perbaikan, Raka minta hapus).
  var DATAREQ = /[?&]datareq\b/.test(location.search);
  if (DATAREQ) props.DATA_REQUESTS_ENABLED = 'true';
  // Fase AS: ?kabar = pesan untuk klien menyala; Sari sudah menjawab "Saya datang" dan Dewi belum (sesi hari ini).
  var KABAR = /[?&]kabar\b/.test(location.search);
  if (KABAR) { props.KABAR_KLIEN = 'true'; props.PUSH_VAPID_PUBLIC = 'B' + 'A'.repeat(86); props.PUSH_RELAY_SECRET = 'd'.repeat(40); }
  // T-3507: ?istirahat = jam studio dengan istirahat 12–14 (Senin–Jumat) dan Minggu tutup.
  if (/[?&]istirahat\b/.test(location.search)) {
    var kerja = [6, 21, [[12, 14]]];
    props.BUSINESS_HOURS_JSON = JSON.stringify({ 0: [0, 0], 1: kerja, 2: kerja, 3: kerja, 4: kerja, 5: kerja, 6: [6, 21] });
  }
  if (GKAL) props.GCAL_ENABLED = 'true';   // Fase AY
  // ?ganti = tiga coach aktif, Bima minta ganti coach (Dashboard); ?gantitunggu = Sari juga sudah meminta (GantiCoach.gs).
  var GANTI = /[?&]ganti(tunggu)?\b/.test(location.search);
  // T-3181: ?mulai = akun coach yang baru daftar (tanpa klien dan paket) dengan panduan langkah pertama.
  var MULAI = /[?&]mulai\b/.test(location.search);
  if (MULAI) { props.COACH_TOUR = 'baru'; props.PUBLIC_URL = 'https://xnkcoach.id/coach-demo/'; }
  // T-3176: ?bayar = coach hub dalam masa coba Pro dengan info rekening (Pengaturan → Akun → Bayar / naik paket);
  // ?bayartunggu = bukti sudah terkirim dan menunggu konfirmasi.
  if (/[?&]bayar(tunggu|hq)?\b/.test(location.search)) {
    props.HUB_SECRET = 'd'.repeat(40);
    props.XNK_PLAN = JSON.stringify({ tier: 'pro', trialUntil: wibDay(9), after: 'free', upgradeWa: '6281200000000',
      pay: { bank: 'BRI', account: '123 456 7890', holder: 'XNK Coach', usd: { swift: 'BRINIDJA' } } });   // Zan 25 Des: BRI + SWIFT
  }
  // Pengingat bayar paket: ?tempo = Pro jatuh tempo 3 hari lagi; ?telat = lewat jatuh tempo (tenggang); ?cobaselesai =
  // masa coba selesai besok; ?turun = langganan lewat, sekarang Free; ?bacasaja = mode baca saja (tombol Bayar di pita);
  // ?custom = paket custom jatuh tempo 3 hari lagi (perpanjang paket sendiri di lembar Bayar).
  var PB = (location.search.match(/[?&](tempo|telat|cobaselesai|turun|bacasaja|custom)\b/) || [])[1];
  if (PB) {
    var pbPay = { bank: 'BCA', account: '123 456 7890', holder: 'XNK Coach' };
    props.HUB_SECRET = 'd'.repeat(40);
    props.XNK_PLAN = JSON.stringify(PB === 'cobaselesai' ? { tier: 'pro', trialUntil: wibDay(1), after: 'free', upgradeWa: '6281200000000', pay: pbPay }
      : PB === 'turun' ? { tier: 'free', upgradeWa: '6281200000000', pay: pbPay, ended: { kind: 'bill', at: wibDay(-9) } }
      : PB === 'custom' ? { tier: 'studio', features: ['finance', 'financeBasic', 'classes'], limits: { clients: 50, coaches: 3 }, custom: { name: 'Paket Gym Andi' }, upgradeWa: '6281200000000', pay: pbPay, bill: { cycle: 'bulanan', due: wibDay(3), price: 500000 } }
      : { tier: 'pro', upgradeWa: '6281200000000', pay: pbPay, bill: { cycle: 'bulanan', due: wibDay(PB === 'tempo' ? 3 : PB === 'telat' ? -2 : 20), price: 399000 } });
    if (PB === 'bacasaja') { props.XNK_READONLY = 'true'; props.XNK_READONLY_NOTE = 'Langganan lewat jatuh tempo.'; }
  }
  // T-3180: ?pilih = masa coba selesai kemarin, coach memilih 3 klien; ?ditahan = sudah dipilih, sisanya ditahan.
  var PILIH = (location.search.match(/[?&](pilih|ditahan)\b/) || [])[1];
  if (PILIH) {
    props.HUB_SECRET = 'd'.repeat(40);
    props.XNK_PLAN = JSON.stringify({ tier: 'pro', trialUntil: wibDay(-1), after: 'free', upgradeWa: '6281200000000', pay: { bank: 'BCA', account: '123 456 7890', holder: 'XNK Coach' } });
  }
  if (/[?&]bayartunggu\b/.test(location.search)) {
    props.PLAN_PAY_REQ = JSON.stringify({ id: 'ppdemo', at: new Date(Date.now() - 3600e3).toISOString(), tier: 'pro30', cycle: 'bulanan', amount: 249000, status: 'menunggu' });
  }
  var clients = [
    // id, name, phone, goal, package, total, used, key, joined (days ago)
    ['PT-1', 'Sari Wulandari', '6281200000001', 'Turun berat badan', 'P2', 12, 7, DEMO_KEY, 70],
    ['PT-2', 'Bima Pratama', '6281200000002', 'Tambah massa otot', 'P2', 12, 10, 'e'.repeat(32), 95],
    ['PT-3', 'Dewi Lestari', '6281200000003', 'Kebugaran umum', 'P1', 8, 3, 'f'.repeat(32), 30],
    ['PT-4', 'Raka Aditya', '6281200000004', 'Kekuatan', 'P1', 8, 8, '1'.repeat(32), 120],
    ['PT-5', 'Nadia Putri', '6281200000005', 'Postur & core', 'P3', 4, 1, '2'.repeat(32), 10],
    ['PT-6', 'Fajar Nugroho', '6281200000006', 'Turun berat badan', 'P2', 12, 4, '3'.repeat(32), 40]
  ];
  if (HABIS) clients[0][6] = 12;
  if (/[?&]keuangan\b/.test(location.search)) clients[4][6] = 3;   // Keuangan Gelombang 5: Nadia sisa 1 sesi (uang perpanjangan)
  var lockCell = { 'PT-1': KUNCI_SARI ? 'k1,makan,latihan' : 'k1', 'PT-3': 'k1,makan', 'PT-4': 'k1' };
  var pkgName = { P1: 'Regular 8', P2: 'Intensif 12', P3: 'Coba 4' };
  // Form ulasan lama (_readEvaluasiRows_ membaca lembar pertama): spreadsheet sendiri, bukan MemberData.
  evalSs.seed('Form', [['Timestamp', 'Email', 'Nama Lengkap', 'Jumlah Sesi', 'Motivasi', 'Keselamatan', 'Kepuasan', 'Komunikasi', 'Profesionalisme'],
    [at(-40, 12), '', 'Sari Wulandari', 8, 5, 5, 5, 5, 5], [at(-25, 12), '', 'Bima Pratama', 12, 5, 5, 4, 5, 5], [at(-12, 12), '', 'Nadia Putri', 4, 4, 5, 5, 5, 5]]);
  ss.seed('MemberData', [['ID', 'Nama', 'No WA', 'Tujuan (Goal)', 'Tanggal Gabung', 'Foto URL', 'Paket ID Aktif', 'Nama Paket Aktif', 'Total Sesi', 'Sesi Terpakai', 'Coach ID', 'Nama Coach', 'Tanggal Update Terakhir', 'Kunci Link']]
    .concat(clients.map(function (c) { return [c[0], c[1], c[2], c[3], dmy(-c[8]), '', c[4], pkgName[c[4]], c[5], c[6], 'C-1', 'Coach Demo', dmy(-1), c[7]]; })));
  if (KUNCI) {   // kolom 49 "Fitur Terkunci" (klien lama = sel kosong)
    var mdv = ss.getSheetByName('MemberData').getDataRange().getValues();
    mdv.forEach(function (r, i) { while (r.length < 48) r.push(''); r[48] = i === 0 ? 'Fitur Terkunci' : (lockCell[r[0]] || ''); });
    ss.seed('MemberData', mdv);
  }
  // Fase AM: ?usd = harga contoh dalam sen dolar (1.200.000 → 12000 sen = $120).
  var USDF = /[?&]usd\b/.test(location.search) ? 0.01 : 1;
  ss.seed('PriceList', [
    ['ID', 'Nama Paket', 'Kategori', 'Harga', 'Jumlah Sesi', 'Durasi', 'Deskripsi', 'Benefit', 'Status Aktif'].concat(KUNCI ? ['Urutan', 'Tipe', 'Kapasitas', 'Jadwal Kelas', 'Kelas Privat', 'Fitur Terkunci'] : []),
    ['P1', 'Regular 8', 'regular', 1200000 * USDF, 8, '1 Bulan', '8 sesi privat dalam sebulan.', 'Program latihan,Cek progres', true].concat(KUNCI ? [1, '', '', '', '', 'makan'] : []),
    ['P2', 'Intensif 12', 'premium', 1650000 * USDF, 12, '1 Bulan', '12 sesi privat + panduan gizi.', 'Program latihan,Panduan gizi,Cek progres', true].concat(KUNCI ? [1, '', '', '', '', ''] : []),
    ['P3', 'Coba 4', 'regular', 650000 * USDF, 4, '2 Minggu', 'Paket coba untuk pemula.', 'Program latihan', true].concat(KUNCI ? [2, '', '', '', '', 'makan,latihan,progres'] : [])
  ]);
  ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'],
    ['C-1', 'Coach Demo', '6281200009999', 'Strength & fat loss', '', 'Coach contoh untuk demo XNK.', '5 Tahun']]
    .concat(GANTI ? [['C-2', 'Dewi Lestari', '6281200008888', 'Yoga & mobility', '', 'Coach contoh kedua.', '4 Tahun'], ['C-3', 'Arif Nugroho', '6281200007777', 'Bodybuilding', '', 'Coach contoh ketiga.', '7 Tahun']] : []));
  if (GANTI) ss.seed('CoachRequests', [['ID', 'Member ID', 'Coach Lama', 'Coach Baru', 'Alasan', 'Status', 'Dibuat Pada', 'Diputuskan Pada'],
    ['GCR-1', 'PT-2', 'C-1', 'C-2', 'Ingin fokus ke mobilitas dulu.', 'minta', new Date(Date.now() - 3 * 3600000).toISOString(), '']]
    .concat(/[?&]gantitunggu\b/.test(location.search) ? [['GCR-2', 'PT-1', 'C-1', 'C-3', '', 'minta', new Date(Date.now() - 3600000).toISOString(), '']] : []));
  var sched = [['ID', 'Member ID', 'Nama Member', 'No WA', 'Waktu Mulai', 'Waktu Selesai', 'Catatan', 'Status', 'Coach ID', 'Nama Coach', 'Completed At', 'Recurring Group ID']];
  var n = 0;
  var addS = function (c, d, h, status, note) {
    var s = at(d, h);
    sched.push(['SCH-' + (++n), c[0], c[1], c[2], s, new Date(Date.parse(s) + 3600000).toISOString(), note || '', status, 'C-1', 'Coach Demo', status === 'completed' ? new Date(Date.parse(s) + 3600000).toISOString() : '', '']);
    return 'SCH-' + n;
  };
  var past = {};
  clients.forEach(function (c, i) {
    past[c[0]] = [];
    for (var k = c[6]; k >= 1; k--) past[c[0]].push(addS(c, -k * 3 - (i % 2), 7 + (i % 4) * 3, 'completed'));
  });
  addS(clients[1], 0, 7, 'completed', 'Upper body');
  if (!HABIS) addS(clients[0], 0, 17, 'read', 'Lower body + cardio');
  addS(clients[2], 0, 19, 'unread');
  if (!HABIS) addS(clients[0], 2, 17, 'read');
  addS(clients[1], 1, 7, 'read');
  addS(clients[5], 1, 18, 'unread');
  addS(clients[4], 3, 9, 'read');
  if (!HABIS) addS(clients[0], 5, 17, 'read');
  if (KABAR) sched.forEach(function (r, i) {   // kolom N "Hadir"
    while (r.length < 14) r.push('');
    r[13] = i === 0 ? 'Hadir' : r[7] !== 'completed' && r[4].slice(0, 13) === at(0, r[1] === 'PT-1' ? 17 : 19).slice(0, 13) ? (r[1] === 'PT-1' ? 'ya|' : 'tanya|') + Date.parse(r[4]) : '';
  });
  ss.seed('Schedules', sched);
  if (DATAREQ) ss.seed('DataRequests', [['ID', 'Member ID', 'Jenis', 'Status', 'Isi', 'Diminta Pada', 'Batas', 'Diputuskan Pada', 'Oleh', 'Ringkasan', 'Pengingat', 'File IDs'],
    ['DRQ-1', 'PT-3', 'perbaiki', 'minta', 'Tanggal lahir tertulis 1990, seharusnya 1992. Tinggi badan 158 cm, bukan 168.', new Date(Date.now() - 20 * 3600000).toISOString(), new Date(Date.now() + 52 * 3600000).toISOString(), '', 'klien', '', '', ''],
    ['DRQ-2', 'PT-4', 'hapus', 'minta', '', new Date(Date.now() - 9 * DAY).toISOString(), new Date(Date.now() + 21 * DAY).toISOString(), '', 'klien', '', 'h7', '']]);
  ss.seed('Members', [['Transaksi ID', 'Member ID', 'Tanggal', 'Jenis Transaksi', 'Paket ID', 'Nama Paket', 'Jumlah Sesi', 'Coach ID', 'Nama Coach', 'Catatan', 'Harga']]
    .concat(clients.map(function (c, i) { return ['T' + (i + 1), c[0], dmy(-Math.min(c[8], 25 - i * 3)), i % 2 ? 'Perpanjang' : 'Baru', c[4], pkgName[c[4]], c[5], 'C-1', 'Coach Demo', '', { P1: 1200000, P2: 1650000, P3: 650000 }[c[4]] * USDF]; })));

  var token = call('adminLogin', DEMO_PIN).token;
  var seed = function (name) {   // a failing seed step only loses that bit of sample data
    try { return call.apply(null, arguments); } catch (e) { console.warn('[demo seed]', name, e.message); }
  };
  seed('saveContent', token, { tipe: 'pengumuman', judul: 'Selamat datang di demo XNK', isi: 'Semua data di sini contoh dan kembali seperti awal saat halaman dimuat ulang.', sematkan: true });
  seed('saveContent', token, { tipe: 'tips', judul: 'Minum cukup air', isi: 'Targetkan 2–3 liter air sehari, lebih banyak di hari latihan.', kategori: 'Nutrisi' });
  seed('saveContent', token, { tipe: 'tips', judul: 'Tidur 7–8 jam', isi: 'Otot pulih saat tidur. Jaga jam tidur tetap sama tiap hari.', kategori: 'Pemulihan' });
  var program = '# Hari A — Lower\nSquat | 4x8 | turun pelan\nRomanian deadlift | 3x10\nLunges | 3x12\nPlank | 3x45 detik\n\n# Hari B — Upper\nBench press | 4x8\nLat pulldown | 3x10\nShoulder press | 3x10\nSeated row | 3x12';
  clients.slice(0, 3).forEach(function (c) { seed('saveMemberProgram', token, c[0], program); });
  // Measurements, workouts and session notes for the first clients, spread over the last weeks.
  clients.slice(0, 4).forEach(function (c, i) {
    var w0 = [78, 70, 62, 82][i];
    for (var k = 8; k >= 0; k--) seed('saveMemberMeasurement', token, c[0], { tanggal: wibDay(-k * 7), berat: Math.round((w0 - (8 - k) * (i === 1 ? -0.3 : 0.45)) * 10) / 10, pinggang: Math.round(90 - i * 4 - (8 - k) * 0.6),
      perut: Math.round(94 - i * 4 - (8 - k) * 0.7), pinggul: Math.round(102 - i * 3 - (8 - k) * 0.4), dada: Math.round(94 - i * 2 - (8 - k) * 0.2),
      lenganKanan: 29 + i + (8 - k) * 0.25, lenganKiri: 28.5 + i + (8 - k) * 0.25, pahaKanan: 57 + i - (8 - k) * 0.25, pahaKiri: 56.5 + i - (8 - k) * 0.2 });
    for (k = 9; k >= 1; k--) {
      var lower = k % 2;
      var base = (i === 1 ? 60 : 35) + (9 - k) * 2.5;
      var entries = lower
        ? [{ gerakan: 'Squat', bodyPart: 'upper legs', sets: [{ berat: base, rep: 8 }, { berat: base, rep: 8 }, { berat: base + 2.5, rep: 6 }] },
          { gerakan: 'Romanian deadlift', bodyPart: 'upper legs', sets: [{ berat: base - 5, rep: 10 }, { berat: base - 5, rep: 10 }] }]
        : [{ gerakan: 'Bench press', bodyPart: 'chest', sets: [{ berat: base - 10, rep: 8 }, { berat: base - 10, rep: 8 }, { berat: base - 7.5, rep: 6 }] },
          { gerakan: 'Lat pulldown', bodyPart: 'back', sets: [{ berat: base - 5, rep: 10 }, { berat: base - 5, rep: 10 }] }];
      seed('saveWorkoutLog', token, c[0], wibDay(-k * 3), '', entries, { mulai: at(-k * 3, 17), selesai: at(-k * 3, 18), rasa: 4 });
    }
    var last = past[c[0]][past[c[0]].length - 1];
    if (last) seed('saveSessionNote', token, last, { dilatih: 'Squat & deadlift, teknik makin rapi', fokus: 'Naikkan beban squat 2,5 kg', rpe: 8, pribadi: 'Lutut kanan sedikit masuk, ingatkan.' });
  });
  // Fase AM: ?usd = akun coach memakai dolar AS (harga contoh dibagi 100 di atas).
  if (/[?&]usd\b/.test(location.search)) props.COACH_CURRENCY = 'USD';
  if (/[?&]ny\b/.test(location.search)) props.COACH_TZ = 'America/New_York';
  if (/[?&]gb\b/.test(location.search)) { props.COACH_COUNTRY = 'GB'; props.COACH_COUNTRY_SET = 'manual'; }   // Fase AM 4d: akun Inggris (+44)
  // Keuangan Gelombang 1: ?keuangan = Keuangan menyala dengan tagihan terbuka (telat, DP, jatuh tempo), pembayaran dan
  // pengeluaran 6 bulan, info bayar terisi; ?keuangandasar = sama, paket coach Free (Keuangan dasar saja).
  if (/[?&]keuangan(dasar)?\b/.test(location.search)) {
    if (/[?&]keuangandasar\b/.test(location.search)) { props.HUB_SECRET = 'd'.repeat(40); props.XNK_PLAN = JSON.stringify({ tier: 'free', upgradeWa: '6281200000000' }); }
    seed('updateAppSettings', token, { finance: { enabled: true, payBank: 'BCA', payNumber: '1234567890', payName: 'Coach Demo', target: 15000000 * USDF } });
    var now = new Date().toISOString();
    var bill = function (id, c, pkg, price, day, due) {
      seed('_finAppend_', 'Tagihan', { 'ID Tagihan': id, 'Transaksi ID': 'TX-' + id, 'Member ID': c[0], 'Nama Klien': c[1], 'Paket ID': pkg, 'Nama Paket': pkgName[pkg], 'Coach ID': 'C-1',
        Tanggal: wibDay(day), Total: price * USDF, Diskon: 0, Status: 'Belum bayar', Catatan: '', 'Dibuat Pada': now, 'Diubah Pada': now, 'Jatuh Tempo': wibDay(due) });
    };
    var pay = function (id, billId, c, day, amount, method, cat) {
      seed('_finAppend_', 'Pembayaran', { 'ID Bayar': id, 'ID Tagihan': billId || '', 'Member ID': c ? c[0] : '', Tanggal: wibDay(day), Jumlah: amount * USDF, Metode: method, Kategori: cat || 'Paket', Catatan: '', 'Dibuat Pada': now, 'Diubah Pada': now, 'Coach ID': 'C-1' });
    };
    var spend = function (id, day, cat, amount) {
      seed('_finAppend_', 'Pengeluaran', { 'ID Keluar': id, Tanggal: wibDay(day), Kategori: cat, Jumlah: amount * USDF, Metode: 'Transfer bank', Catatan: '', 'Coach ID': 'C-1', 'Dibuat Pada': now, 'Diubah Pada': now });
    };
    bill('TG-D1', clients[2], 'P1', 1200000, -9, -6);    // Dewi: telat 6 hari
    bill('TG-D2', clients[1], 'P2', 1650000, -5, -2);    // Bima: DP, telat 2 hari
    pay('BY-D2', 'TG-D2', clients[1], -5, 800000, 'Transfer bank');
    bill('TG-D3', clients[4], 'P3', 650000, -1, 2);      // Nadia: jatuh tempo 2 hari lagi
    bill('TG-D4', clients[5], 'P2', 1650000, 0, 3);      // Fajar: baru
    var amounts = [3200000, 4100000, 3650000, 4800000, 5300000];
    for (var mo = 1; mo <= 5; mo++) {
      pay('BY-M' + mo, '', null, -mo * 30, amounts[mo - 1], 'Transfer bank', 'Lainnya');
      spend('KL-M' + mo, -mo * 30 + 2, 'Sewa tempat', 1500000);
      spend('KL-A' + mo, -mo * 30 + 5, 'Iklan', 200000 + mo * 50000);
    }
    // Gelombang 5: tagihan paket lunas 11 bulan ke belakang (tren laba 12 bulan, klien teratas, paket terlaris); Dewi sering telat.
    var price = { P1: 1200000, P2: 1650000, P3: 650000 };
    for (var mb = 1; mb <= 11; mb++) {
      var cb = clients[[1, 0, 2, 5, 1, 3, 2, 0, 1, 5, 2][mb - 1]], late = cb[0] === 'PT-3' ? 9 : 0;
      bill('TG-H' + mb, cb, cb[4], price[cb[4]], -mb * 30 - 2, -mb * 30 + 1);
      pay('BY-H' + mb, 'TG-H' + mb, cb, -mb * 30 + late, price[cb[4]], 'Transfer bank');
      if (mb > 5) { pay('BY-M' + mb, '', null, -mb * 30 + 3, 2600000 + (mb % 3) * 400000, 'Transfer bank', 'Lainnya'); spend('KL-M' + mb, -mb * 30 + 2, 'Sewa tempat', 1500000); spend('KL-A' + mb, -mb * 30 + 5, 'Iklan', 150000 + mb * 20000); }
    }
    spend('KL-1', -3, 'Sewa tempat', 1500000);
    spend('KL-2', -1, 'Iklan', 350000);
    // Gelombang 2: satu tagihan manual (sesi satuan) dan dua pengeluaran rutin.
    seed('saveManualBill', token, { memberId: clients[3][0], title: 'Sesi satuan', amount: 150000, date: wibDay(-1), due: wibDay(2) });
    if (!/[?&]keuangandasar\b/.test(location.search)) {
      seed('saveRecurringExpense', token, { amount: 450000 * USDF, category: 'Lainnya', method: 'Transfer bank', day: 1, note: 'Internet' });
      seed('saveRecurringExpense', token, { amount: 1500000 * USDF, category: 'Sewa tempat', method: 'Transfer bank', day: 28, note: 'Sewa studio' });
    }
    // Gelombang 3: QRIS contoh, tagihan terbuka untuk Sari (portal: tombol Bayar), Bima sudah mengirim bukti (panel: Perlu dicek).
    var demoImg = function (kind) {
      try {
        var c = document.createElement('canvas'), g = c.getContext('2d');
        if (kind === 'qr') {
          c.width = c.height = 290; g.fillStyle = '#fff'; g.fillRect(0, 0, 290, 290); g.fillStyle = '#111';
          var r = 7; for (var y = 0; y < 37; y++) for (var x = 0; x < 37; x++) { r = (r * 1103515245 + 12345) & 0x7fffffff; if ((r >> 8) & 1) g.fillRect(10 + x * 7.3, 10 + y * 7.3, 7.3, 7.3); }
          [[10, 10], [207, 10], [10, 207]].forEach(function (p) { g.fillStyle = '#111'; g.fillRect(p[0], p[1], 73, 73); g.fillStyle = '#fff'; g.fillRect(p[0] + 10, p[1] + 10, 53, 53); g.fillStyle = '#111'; g.fillRect(p[0] + 20, p[1] + 20, 33, 33); });
        } else {
          c.width = 360; c.height = 520; g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 360, 520); g.fillStyle = '#fff'; g.fillRect(20, 20, 320, 480);
          g.fillStyle = '#1a7f37'; g.beginPath(); g.arc(180, 90, 30, 0, 7); g.fill(); g.fillStyle = '#111'; g.textAlign = 'center';
          g.font = 'bold 20px sans-serif'; g.fillText('Transfer Berhasil', 180, 160); g.font = 'bold 30px sans-serif'; g.fillText('Rp 850.000', 180, 210);
          g.font = '15px sans-serif'; g.fillStyle = '#555';
          ['Ke  BCA 1234567890', 'a.n. Coach Demo', 'Dari  Bima Pratama', 'Berita  Paket 12 sesi'].forEach(function (t, i) { g.fillText(t, 180, 270 + i * 34); });
        }
        return c.toDataURL(kind === 'qr' ? 'image/png' : 'image/jpeg', 0.85).split(',')[1];
      } catch (e) { return 'AAAA'; }
    };
    seed('uploadPayQris', token, demoImg('qr'), 'image/png');
    bill('TG-S0', clients[0], 'P1', 1200000, -40, -37);  // Gelombang 4: paket Sari sebelumnya, lunas (portal: kuitansi)
    pay('BY-S0', 'TG-S0', clients[0], -38, 1200000, 'Transfer bank');
    bill('TG-S1', clients[0], 'P2', 1650000, -2, 1);     // Sari: jatuh tempo besok
    seed('submitMyPayProof', call('memberLoginByKey', clients[1][7]).token, 'TG-D2', 850000 * USDF, demoImg('bukti'), 'image/jpeg');
    seed('runFinNumberJob_');   // Gelombang 4: nomor invoice untuk tagihan contoh (urut tanggal)
    seed('_bustFin_');
    localStorage.setItem('xnk_fin_on', '1');
  }
  var sari = call('memberLoginByKey', DEMO_KEY).token;
  seed('saveMyNutritionProfile', sari, { tinggi: '162', jk: 'P', goal: 'turun', pantangan: [], anggaran: 'standar', birthDate: '1995-05-12' });
  seed('logMyFood', sari, { waktu: 'sarapan', custom: { nama: 'Oatmeal pisang', kal: 320 }, jumlah: 1 });
  seed('logMyFood', sari, { waktu: 'siang', custom: { nama: 'Nasi + ayam bakar + sayur', kal: 560 }, jumlah: 1 });
  // Fase U: Sari sudah isi form kesehatan + profil latihan; karena ada program coach, portal menawarkan program otomatis.
  seed('submitMyHealthForm', sari, { q: ['tidak', 'tidak', 'tidak', 'tidak', 'tidak', 'tidak', 'tidak'], injuries: '', medication: '', other: '', consent: 'ya' });
  seed('saveMyProgramProfile', sari, { level: 'pemula-banget', tujuan: 'fatloss', hari: 3, durasi: 45, fokus: ['glutes'] });
  if (MULAI) {
    ['MemberData', 'Schedules', 'PriceList', 'Members', 'MembersLog', 'Tasks', 'WorkoutLog', 'WorkoutSessions', 'SessionRatings', 'RenewalRequests', 'Notifikasi'].forEach(function (n) {
      var t = ss.getSheetByName(n); if (t && t.getLastRow() > 1) ss.seed(n, t.getDataRange().getValues().slice(0, 1));
    });
    ['_bustSlots_', '_bustShared_'].forEach(function (f) { seed(f); });
  }
  // Fase AT: ?dietisien = fitur dietisien menyala (pemilik; Sari menunggu di portal), ?dietisienlogin = panel dibuka sebagai dietisien.
  var GIZI = (location.search.match(/[?&](dietisien|dietisienlogin)\b/) || [])[1];
  if (GIZI) {
    props.DIETISIEN_ENABLED = 'true';
    var gz = seed('saveDietitian', token, { name: 'Rani Kusuma', title: 'S.Gz, RD', phone: '6281200006666' });
    if (gz) {
      // Gelombang 6: dua dietisien, paket gizi di daftar harga, Sari memegang paket gizi di samping paket latihan.
      seed('saveDietitian', token, { id: gz.id, name: 'Rani Kusuma', title: 'S.Gz, RD', phone: '6281200006666', bio: 'Diabetes, kolesterol, dan turun berat badan.' });
      var gz2 = seed('saveDietitian', token, { name: 'Bagas Wirawan', title: 'S.Gz', phone: '6281200005555', bio: 'Gizi olahraga dan naik massa otot.' });
      var pz = seed('savePackage', token, { namaPaket: 'Meal Plan + Konsultasi', kategori: 'premium', harga: 1500000, jumlahSesi: 4, durasi: '1 Bulan', deskripsi: 'Rencana makan sendiri, dibahas lewat video call.', benefit: ['Rencana makan 7 hari', 'Cek rutin', 'Chat dietisien'], jenis: 'gizi', bagian: 900000, aktif: true });
      seed('savePackage', token, { namaPaket: 'Meal Plan', kategori: 'premium', harga: 400000, jumlahSesi: '', durasi: '1 Bulan', deskripsi: 'Rencana makan yang ditulis dietisien.', benefit: ['Rencana makan 7 hari', 'Daftar belanja'], jenis: 'gizi', bagian: 250000, aktif: true });
      seed('savePackage', token, { namaPaket: 'PT 12 Sesi + Gizi', kategori: 'premium', harga: 2600000, jumlahSesi: 12, durasi: '1 Bulan', deskripsi: 'Latihan dan rencana makan dalam satu paket.', benefit: ['12 sesi dengan coach', 'Rencana makan 7 hari', '2 konsultasi'], jenis: 'keduanya', konsultasi: 2, bagian: 600000, aktif: true });
      if (props.FIN_ENABLED !== 'true') seed('updateAppSettings', token, { finance: { enabled: true, payBank: 'BCA', payNumber: '1234567890', payName: 'Coach Demo' } });
      var pzId = pz && (pz.id || pz.package && pz.package.id);
      if (pzId) ['PT-1', 'PT-2'].forEach(function (id) { seed('addGiziPackage', token, id, { packageId: pzId, dietitianId: gz.id }); });
      // Bagian dietisien: lima bulan sudah dibayar, dua klien lunas dan belum dibayar, satu tagihan belum lunas, satu bagian belum diisi.
      var pzSheet = ss.getSheetByName('PaketGizi'), fnow = new Date().toISOString();
      [[-150, 2, 900000, 1], [-122, 1, 900000, 1], [-118, 4, 250000, 1], [-92, 2, 900000, 1], [-61, 3, 600000, 1], [-58, 1, 900000, 1], [-33, 4, 900000, 1], [-9, 2, 600000, 0], [-4, 3, 900000, 0], [-2, 5, 0, 0]].forEach(function (b, i) {
        var c = clients[b[1]], tx = 'TX-GZ' + i, nm = b[2] === 250000 ? 'Meal Plan' : b[2] === 600000 ? 'PT 12 Sesi + Gizi' : 'Meal Plan + Konsultasi', hg = b[2] === 250000 ? 400000 : b[2] === 600000 ? 2600000 : 1500000, dy = wibDay(b[0]);
        seed('_finAppend_', 'Tagihan', { 'ID Tagihan': 'TG-GZ' + i, 'Transaksi ID': tx, 'Member ID': c[0], 'Nama Klien': c[1], 'Paket ID': pzId, 'Nama Paket': nm, 'Coach ID': '', Tanggal: dy, Total: hg, Diskon: 0, Status: 'Lunas', Catatan: '', 'Dibuat Pada': fnow, 'Diubah Pada': fnow, 'Jatuh Tempo': dy });
        seed('_finAppend_', 'Pembayaran', { 'ID Bayar': 'BY-GZ' + i, 'ID Tagihan': 'TG-GZ' + i, 'Member ID': c[0], Tanggal: dy, Jumlah: hg, Metode: 'Transfer bank', Kategori: 'Paket', Catatan: '', 'Dibuat Pada': fnow, 'Diubah Pada': fnow, 'Coach ID': '' });
        if (b[3]) seed('_finAppend_', 'Pengeluaran', { 'ID Keluar': 'KL-GZ' + i, Tanggal: wibDay(b[0] + 3), Kategori: 'Dietisien', Jumlah: b[2], Metode: 'Transfer bank', Catatan: 'Bagian Rani Kusuma', 'Coach ID': '', 'Dibuat Pada': fnow, 'Diubah Pada': fnow });
        pzSheet.appendRow(['GZ-DEMO' + i, c[0], pzId, nm, i === 8 ? gz2.id : gz.id, dy, wibDay(b[0] + 30), 4, 4, 'lama', tx, fnow, '', b[2], b[3] ? 'KL-GZ' + i : '']);
      });
      seed('setCoachPin', token, gz.id, '654321');
      ['PT-1', 'PT-2', 'PT-3'].forEach(function (id) { seed('setMemberDietitian', token, id, gz.id); });
      seed('saveNutAssessment', token, 'PT-2', { consent: 'lisan', done: true, note: 'Suka makan malam lewat jam 9. Mulai dari mengganti minuman manis.', data: { lahir: '1991-04-12', jk: 'L', kerja: 'Karyawan kantor', aktivitas: 'Antar anak sekolah jalan kaki, bersepeda hari Minggu',
        tinggi: 172, berat: 72.4, pinggang: 86, lengan: 31, lemak: 24.5, otot: 34.2, air: 53, ptm: ['hipertensi', 'kolesterol'], obat: 'Amlodipin 5 mg', alergi: ['seafood'], hindari: 'Jeroan, makanan pedas',
        labTgl: '2026-01-15', sistolik: 138, diastolik: 88, gdp: 98, kolTotal: 224, ldl: 148, hdl: 41, tg: 176, jamMakan: '08.00, 13.00, 21.00', camilan: 'Gorengan sore, 3–4x seminggu', minumAir: '5 gelas', minumManis: 'Kopi susu 2x sehari',
        tidur: '00.00–06.00', rPagi: 'Nasi uduk 1 porsi, telur balado', rSiang: 'Nasi padang ayam pop, es teh manis', rSelSore: 'Bakwan 2, kopi susu', rMalam: 'Mi goreng, telur ceplok' },
        ffq: { nasi: '5', umbi: '1', ikan: '1', ayam: '4', daging: '2', telur: '4', tempe: '3', sayur: '2', buah: '1', susu: '2', goreng: '3', cepat: '2', olahan: '2', manis: '5', kue: '2' } });
      // Rencana gizi Bima: target sendiri, sasaran, diagnosis dan temuan (gelombang 2).
      seed('saveClientNutrition', token, 'PT-2', { goal: 'turun', jk: 'L', tinggi: '172' });
      seed('saveNutPlan', token, 'PT-2', 'hitung', { sadar: true, cfg: { rumus: 'mifflin', akt: { lv: 1 }, arah: { m: 'persen', v: -10 }, p: { m: 'gkg', v: 1.6 } } });
      seed('saveNutPlan', token, 'PT-2', 'sasaran', { berat: 68, pinggang: 81, lemak: 20, tgl: call('_addDaysIso_', call('_todayWib_'), 90) });
      seed('saveNutPlan', token, 'PT-2', 'temuan', ['Minuman manis lebih dari sekali sehari', 'Sayur dan buah belum setiap hari', 'Makan malam sering setelah jam 9', 'Ada riwayat hipertensi dan kolesterol tinggi']);
      seed('saveNutPlan', token, 'PT-2', 'diagnosis', { m: 'gula-lebih', sebab: ['sering minum manis'], tanda: ['Minuman manis lebih dari sekali sehari', 'Trigliserida 176'], teks: 'Asupan gula berlebih berkaitan dengan sering minum manis, ditandai dengan minuman manis lebih dari sekali sehari dan trigliserida 176.', awam: '' });
      seed('saveNutPlan', token, 'PT-2', 'diagnosis', { m: 'berat-lebih', sebab: ['porsi makan besar', 'makan larut malam'], tanda: ['IMT 24,5', 'Pinggang 86 cm'], teks: 'Berat badan lebih berkaitan dengan porsi makan besar dan makan larut malam, ditandai dengan IMT 24,5 dan pinggang 86 cm.', awam: '' });
      // Rencana makan (gelombang 3): draf aplikasi yang diubah dietisien, dikirim ke klien, dan satu template.
      // Gelombang 4: bahan dan resep sendiri, tukaran klien.
      var gt = call('adminLogin', '654321').token;
      seed('saveNutFood', gt, '', { n: 'Roti gandum Sari Rasa', g: 'Karbohidrat', takaran: '2 lembar', gram: '60', kal: '150', p: '6', k: '27', l: '2', s: '4', na: '210', gt: '3', a: [], t: [] });
      var resep = seed('saveNutFood', gt, '', { n: 'Tumis buncis tempe', g: 'Sayuran', porsi: 2, t: [], bahan: [['DR013', 200], ['CP077', 100], ['KR012', 10]] });
      ['PT-2', 'PT-1'].forEach(function (id) {
        var w = [{ k: 'w1', n: 'Makan pagi', j: '07:00', kal: 440 }, { k: 'w2', n: 'Camilan pagi', j: '10:00', kal: 180 }, { k: 'w3', n: 'Makan siang', j: '12:30', kal: 630 }, { k: 'w4', n: 'Camilan sore', j: '16:00', kal: 180 }, { k: 'w5', n: 'Makan malam', j: '18:30', kal: 500 }];
        var kal = Number(((call('getClientNutrition', token, id) || {}).target || {}).kal) || 1930; w.forEach(function (x) { x.kal = Math.round(x.kal * kal / 19300) * 10; });
        var r = seed('previewNutMenu', token, id, { waktu: w, n: 7, acak: 1 }); if (!r || !r.hari) return;
        r.hari.forEach(function (d, i) { var o = d.w1 && r.hari.filter(function (x) { return x.w1 && x.w1.it[0][0] !== d.w1.it[0][0]; }); o = o && (o[i % 2] || o[0]); if (o) d.w1.alt = [o.w1.it]; if (d.w3 && resep) d.w3.it.push([resep.id, 100]); if (d.w5) d.w5.cat = 'Usahakan selesai makan sebelum jam 7 malam.'; });
        var plan = { waktu: w, hari: JSON.parse(JSON.stringify(r.hari)), cat: 'Minum air 8 gelas sehari. Kopi boleh, tanpa gula.' };
        seed('saveNutPlan', token, id, 'menu-kirim', { isi: plan, sadar: true });
        if (id === 'PT-2') seed('saveNutMenuTemplate', token, '', '7 hari, 5x makan', plan);
      });
      [[sari, 'PT-1'], [call('memberLoginByKey', 'e'.repeat(32)).token, 'PT-2']].forEach(function (c, ci) {
        ['w3', 'w5'].forEach(function (k, ki) { var l = seed('getMyPlanSwaps', c[0], k, 0); if (l && l.length) seed('swapMyPlanFood', c[0], k, { i: 0, id: l[ki % l.length].id }); });
        var t = (((call('getClientBundle', token, c[1]) || {}).rencana || {}).menu || {}).tukar || [];
        if (t[0]) seed('replyNutSwap', token, c[1], t[0].id, ci ? { ok: true } : { pesan: 'Boleh. Lain kali coba ikan bakar, proteinnya lebih tinggi.' });
      });
      // Gelombang 5: sasaran, tujuan harian, cek rutin. Sari belum mengisi cek hari ini; Bima sudah dan menunggu jawaban.
      var kini = call('_todayWib_'), lalu = function (n) { return call('_addDaysIso_', kini, -n); };
      seed('saveNutPlan', token, 'PT-1', 'sasaran', { berat: 71, pinggang: 80, tgl: lalu(-70) });
      [['PT-1', [{ j: 'air', v: 8 }, { j: 'sayur', v: 3 }, { teks: 'Makan malam sebelum jam 7' }]], ['PT-2', [{ j: 'air', v: 8 }, { j: 'jalan', v: 30 }, { j: 'manis', v: 0 }]]].forEach(function (c, ci) {
        var g = (((seed('saveNutPlan', token, c[0], 'tujuan', c[1]) || {}).rencana || {}).pantau || {}).tujuan || [];
        seed('saveNutPlan', token, c[0], 'cek', { tiap: 2, mulai: kini });
        // Riwayat contoh ditulis langsung ke sheet: tujuan dimulai dua minggu lalu, centang seminggu, satu cek lama.
        var rg = ss.getSheetByName('RencanaGizi'), v = rg.getDataRange().getValues();
        v.forEach(function (r, i) { r.forEach(function (x, j) { if (i && String(r[1]) === c[0] && typeof x === 'string' && (x.indexOf('"mulai":"' + kini) !== -1 && x.indexOf('"tiap"') === -1 || x.indexOf('"id":"T') !== -1)) rg.getRange(i + 1, j + 1).setValue(x.split(kini).join(lalu(14))); }); });
        var tok = ci ? call('memberLoginByKey', 'e'.repeat(32)).token : sari;
        g.forEach(function (x, gi) { [6, 5, 4, 3, 2, 1].concat(ci ? [0] : []).forEach(function (n) { if ((n * 3 + gi * 2 + ci) % 4) seed('tickMyNutGoal', tok, x.id, lalu(n), true); }); });
        if (g[0] && !ci) seed('tickMyNutGoal', tok, g[0].id, kini, true);
        if (ci) seed('saveMemberMeasurement', token, c[0], { tanggal: lalu(14), berat: 73.4, pinggang: 87 });
        call('_ptgAppend_', c[0], ci ? { berat: 73.4, pinggang: 87, patuh: 3, kendala: ['ngemil'], catatan: '' } : { berat: 75.3, pinggang: 86, patuh: 3, kendala: ['luar'], catatan: '' }, [], '', 'klien');
        var cs = ss.getSheetByName('CekGizi'), n = cs.getLastRow();
        cs.getRange(n, 3).setNumberFormat('@').setValue(lalu(14));
        cs.getRange(n, 11, 1, 4).setNumberFormat('@').setValues([['pesan', ci ? 'Bagus. Ganti camilan sore dengan buah, ya.' : 'Turun pelan itu baik. Tambah sayur saat makan siang, ya.', 'pemilik', new Date().toISOString()]]);
        if (ci) seed('submitMyNutCheckin', tok, { berat: 71.6, pinggang: 85, patuh: 4, kendala: ['luar', 'sibuk'], catatan: 'Minggu lalu dinas tiga hari, makan malam di luar terus.' });
      });
      // Gelombang 6: jam kerja dan konsultasi (selesai, hari ini, akan datang).
      seed('saveDietitianHours', token, gz.id, { jam: { 1: [['09:00', '12:00'], ['16:00', '20:00']], 2: [['09:00', '12:00'], ['16:00', '20:00']], 3: [['13:00', '18:00']], 4: [['09:00', '12:00'], ['16:00', '20:00']], 5: [['09:00', '12:00']], 6: [['09:00', '13:00']] },
        libur: [], dur: 45, jeda: 15, cara: 'keduanya', link: 'https://meet.google.com/abc-defg-hij', tempat: 'Studio XNK, Yogyakarta' });
      [['PT-1', -7, '10:00', 'online', 1], ['PT-2', -2, '17:00', 'online', 1], ['PT-3', 0, '08:30', 'tatap'], ['PT-2', 0, '19:30', 'online'], ['PT-1', 1, '17:00', 'online'], ['PT-3', 2, '10:00', 'tatap'], ['PT-2', 5, '09:00', 'online']].forEach(function (x) {
        // Hari ini dan yang sudah lewat ditulis langsung ke sheet (lewat fungsi biasa ditolak: jamnya sudah lewat).
        var a = call('_tzAt_', call('_addDaysIso_', kini, x[1]), x[2]), pk = ((call('_pkzAll_') || {})[x[0]] || [])[0], iso = new Date().toISOString();
        server('_appendRow_')(server('getOrCreateSheet_')('KonsulGizi', ['ID', 'Member ID', 'Dietisien ID', 'Mulai', 'Selesai', 'Cara', 'Status', 'Paket Gizi ID', 'Dibuat Oleh', 'Dibuat Pada', 'Diubah Pada']), ['KG-' + x[0] + x[1], x[0], gz.id, new Date(a).toISOString(), new Date(a + 2700000).toISOString(), x[3], x[4] ? 'selesai' : 'booking', pk ? pk.id : '', 'klien', iso, '']);
        if (x[4] && pk) call('_kgUse_', pk.id, 1);
      });
      if (MODE === 'public') { seed('shareNutSlides', token, 'PT-1', 'rencana', true); seed('requestNutAssessment', token, 'PT-1', { ffq: true }); }
      seed('requestNutAssessment', token, 'PT-3', { ffq: false });
      if (GIZI === 'dietisienlogin') {   // Dashboard dietisien: klien di tiap tahap dan catatan makan seminggu
        ['PT-4', 'PT-5', 'PT-6'].forEach(function (id) { seed('setMemberDietitian', token, id, gz.id); });
        seed('requestNutAssessment', token, 'PT-5', { ffq: false });
        seed('submitMyNutAssessment', call('memberLoginByKey', '2'.repeat(32)).token, { consent: 'ya', data: { lahir: '1996-08-20', jk: 'P', tinggi: 161, berat: 57.5, pinggang: 74, kerja: 'Desainer', aktivitas: 'Jalan sore 20 menit', ptm: ['tidak'], alergi: ['tidak'] } });
        seed('saveNutAssessment', token, 'PT-6', { consent: 'lisan', done: true, data: { lahir: '1988-02-03', jk: 'L', tinggi: 174, berat: 88, pinggang: 98 } });
        seed('saveClientNutrition', token, 'PT-6', { goal: 'turun', jk: 'L', tinggi: '174' });
        var pl = ((call('getClientBundle', token, 'PT-2') || {}).rencana || {}).menu;
        if (pl && pl.kirim) { var mn = JSON.parse(JSON.stringify(pl.draf || (call('getNutMenuTemplates', token)[0] || {}).isi || null)); if (mn) { mn.cat = 'Minum air 8 gelas sehari.'; seed('saveNutPlan', token, 'PT-2', 'menu', mn); } }
        [['PT-1', [1390, 1510, 1280, 1440, null, 1620]], ['PT-2', [1980, 2140, null, 1890, 2050, 1760, 1210]], ['PT-6', [null, null, 2300, 2110, 1950, null, 640]]].forEach(function (c) {
          c[1].forEach(function (k, i) { if (k) seed('logClientFood', token, c[0], { waktu: 'siang', custom: { nama: 'Catatan sehari', kal: k }, jumlah: 1, tanggal: call('_addDaysIso_', call('_todayWib_'), i - 6) }); });
        });
        [6, 5, 4, 3].forEach(function (n) { seed('saveFoodFeedback', token, 'PT-1', call('_addDaysIso_', call('_todayWib_'), -n), { tanda: 'pas', catatan: '' }); });
        token = call('adminLogin', '654321').token;
      }
    }
  }
  // Fase AU: ?awal = angka timbangan (dua alat) dan laporan awal yang sudah dibagikan ke Sari.
  if (/[?&]awal\b/.test(location.search)) {
    var hari = function (n) { return call('_addDaysIso_', call('_todayWib_'), -n); };
    seed('saveClientNutrition', token, 'PT-1', { goal: 'turun', jk: 'P', tinggi: '160', lahir: '1996-05-20' });
    [[70, 'inbody', 33.4, 22.1, 48.2, 9], [42, 'inbody', 32.1, 22.3, 49, 8], [14, 'inbody', 30.8, 22.6, 49.9, 8], [3, 'tanita', 29.5, 23.4, 51, 6]].forEach(function (x) {
      seed('saveMemberMeasurement', token, 'PT-1', { tanggal: hari(x[0]), komposisi: { alat: x[1], lemak: String(x[2]), otot: String(x[3]), air: String(x[4]), visceral: String(x[5]) } });
    });
    seed('saveMemberBaseline', token, 'PT-1', { pesan: 'Selamat datang, Kak Sari. Kita mulai pelan-pelan dan naik sedikit demi sedikit, ya.', siap: true });
  }
  if (PILIH === 'ditahan') seed('savePlanPick', token, ['PT-2', 'PT-3', 'PT-5']);   // Sari dan Fajar ditahan

  // ── server calls for the app: rpc() (Scripts.html) uses this instead of google.script.run ──
  // ?view / ?k come from the address like on the static pages, so the app reads URLSearchParams.
  if (MODE === 'public') {
    var qs = new URLSearchParams(location.search);
    if (!qs.get('view') || !qs.get('k')) {
      qs.set('view', 'public'); if (!qs.get('k')) qs.set('k', DEMO_KEY);
      history.replaceState(null, '', location.pathname + '?' + qs.toString() + location.hash);
    }
  }
  window.XNK_TRANSPORT = function (fn, args) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {   // async like the real thing
        var res;
        try { res = call.apply(null, [fn].concat(args || [])); } catch (e) { reject(e); return; }
        resolve(res === undefined ? null : res);
      }, 60);
    });
  };

  // Fresh device state each load (localStorage is the in-memory copy above), then sign in.
  // Fase AM (W7): ?lb = satuan lb dan in di perangkat demo.
  if (/[?&]lb\b/.test(location.search)) { localStorage.setItem('xnk_uw', 'lb'); localStorage.setItem('xnk_ul', 'in'); }
  if (MODE === 'admin') localStorage.setItem('xnk_admin_token', token);
  if (!/[?&]baru\b/.test(location.search)) localStorage.setItem('xnk_baru', '99999999');   // T-3506: ?baru = lembar "Yang baru"

  // Pill at the top: which view this is, and a switch to the other (a reload, so data starts fresh).
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.createElement('div');
    var tab = function (label, href, on) {
      return '<a href="' + href + '" style="color:#fff;text-decoration:none;padding:6px 10px;border-radius:999px;' + (on ? 'background:rgba(0,0,0,.35)' : 'opacity:.8') + '">' + label + '</a>';
    };
    b.innerHTML = '<span style="padding:0 6px 0 8px">DEMO</span>' + tab('Coach', './', MODE === 'admin') + tab('Klien', './?klien', MODE === 'public');
    b.title = MODE === 'admin' ? 'PIN demo ' + DEMO_PIN + ' · data contoh, kembali seperti awal saat dimuat ulang' : 'Klien contoh Sari (WA 081200000001) · data contoh';
    b.setAttribute('style', 'position:fixed;top:calc(var(--sa-t,0px) + 6px);left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:2px;' +
      'background:#e11d48;color:#fff;font:600 12px/1 system-ui,sans-serif;padding:3px;white-space:nowrap;border-radius:999px;letter-spacing:.03em;box-shadow:0 2px 8px rgba(0,0,0,.25)');
    document.body.appendChild(b);
  });
})();

// Loads the Apps Script server files (src/*.gs) into a Node `vm` context with
// in-memory stand-ins for the Google services they use, so server logic can be
// tested without a Google account. Only the behaviour the code relies on is
// modelled; anything else throws so gaps show up loudly.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', 'src');
const EXEC_URL = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
// Phase V (T-3113): XNK_ENGINE=1 runs every test on the new engine's sheet model (apps-script/platform), with a
// database round trip after each server call. Default (unset) = this file's own model, unchanged.
const ENGINE = process.env.XNK_ENGINE === '1' ? require('../../platform/tests/engine-harness.js') : null;

// ── Spreadsheet ─────────────────────────────────────────────────────────────

function colToIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

class Range {
  // Test instrumentation: how many times sheet data was read (each getValues = one read).
  static resetReads() { Range.reads = { total: 0, bySheet: {} }; }
  constructor(sheet, row, col, numRows, numCols) {
    Object.assign(this, { sheet, row, col, numRows, numCols });
  }
  getValues() {
    Range.reads.total++;
    Range.reads.bySheet[this.sheet.name] = (Range.reads.bySheet[this.sheet.name] || 0) + 1;
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const src = this.sheet.rows[this.row - 1 + r] || [];
      const line = [];
      for (let c = 0; c < this.numCols; c++) {
        const v = src[this.col - 1 + c];
        line.push(v === undefined || v === null ? '' : v);
      }
      out.push(line);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  // Like Sheets: every cell as the text shown on screen (no Date objects).
  getDisplayValues() {
    const pad = n => String(n).padStart(2, '0');
    return this.getValues().map(line => line.map(v => {
      if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()) + ' ' + pad(v.getHours()) + ':' + pad(v.getMinutes()) + ':' + pad(v.getSeconds());
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
      return String(v);
    }));
  }
  setValues(values) {
    values.forEach((line, r) => line.forEach((v, c) => this.sheet._set(this.row + r, this.col + c, v)));
    return this;
  }
  setValue(v) {
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) this.sheet._set(this.row + r, this.col + c, v);
    }
    return this;
  }
  clearContent() { return this.setValue(''); }
  // Formatting has no effect on stored values here.
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
  setBackground(c) { return this._mark('bg', c && c !== '#ffffff' ? c : null); }
  // Grid extras (Rapikan sheet): per-cell validations, notes and backgrounds live in sheet maps keyed "row,col".
  getRow() { return this.row; }
  getColumn() { return this.col; }
  getNumRows() { return this.numRows; }
  getNumColumns() { return this.numCols; }
  getA1Notation() { return this.sheet._a1(this.row, this.col) + ':' + this.sheet._a1(this.row + this.numRows - 1, this.col + this.numCols - 1); }
  _grid(kind, empty) {
    const m = this.sheet.marks[kind], out = [];
    for (let r = 0; r < this.numRows; r++) {
      const line = [];
      for (let c = 0; c < this.numCols; c++) { const v = m[(this.row + r) + ',' + (this.col + c)]; line.push(v == null ? empty : v); }
      out.push(line);
    }
    return out;
  }
  _mark(kind, v) {
    for (let r = 0; r < this.numRows; r++) for (let c = 0; c < this.numCols; c++) {
      const k = (this.row + r) + ',' + (this.col + c);
      if (v == null) delete this.sheet.marks[kind][k]; else this.sheet.marks[kind][k] = v;
    }
    return this;
  }
  getDataValidations() { return this._grid('dv', null); }
  getNotes() { return this._grid('note', ''); }
  getBackgrounds() { return this._grid('bg', '#ffffff'); }
  setDataValidation(v) { return this._mark('dv', v); }
  setNote(v) { return this._mark('note', v || null); }
  clearDataValidations() { return this._mark('dv', null); }
  clearNote() { return this._mark('note', null); }
  clearFormat() { return this._mark('bg', null); }
}

Range.resetReads();
if (ENGINE) ENGINE.setReadHook(name => { Range.reads.total++; Range.reads.bySheet[name] = (Range.reads.bySheet[name] || 0) + 1; });

class Sheet {
  constructor(name, rows) {
    this.name = name;
    this.rows = (rows || []).map(r => r.slice());
    this.marks = { dv: {}, note: {}, bg: {} };
    this.cfRules = [];
  }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.rows.length - 1; i >= 0; i--) {
      if ((this.rows[i] || []).some(v => v !== '' && v !== null && v !== undefined)) return i + 1;
    }
    return 0;
  }
  getLastColumn() {
    return this.rows.reduce((m, r) => Math.max(m, (r || []).length), 0);
  }
  _set(row, col, v) {
    while (this.rows.length < row) this.rows.push([]);
    const line = this.rows[row - 1];
    while (line.length < col) line.push('');
    line[col - 1] = v;
  }
  getDataRange() {
    return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const m = a.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/i);
      if (!m) throw new Error('Unsupported A1 notation in test harness: ' + a);
      const c1 = colToIndex(m[1]);
      const r1 = m[2] ? parseInt(m[2], 10) : 1;
      const c2 = m[3] ? colToIndex(m[3]) : c1;
      const r2 = m[4] ? parseInt(m[4], 10) : (m[2] ? r1 : Math.max(1, this.getLastRow()));
      return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    }
    if (this.strictGrid && (a + (c || 1) - 1 > this.getMaxRows() || b + (d || 1) - 1 > this.getMaxColumns())) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    return new Range(this, a, b, c || 1, d || 1);
  }
  appendRow(values) {
    this.rows.splice(this.getLastRow(), 0, values.slice());
    return this;
  }
  deleteRow(row) { this.rows.splice(row - 1, 1); }
  insertColumnAfter(col) { this.rows.forEach(r => { while (r.length < col) r.push(''); r.splice(col, 0, ''); }); }
  insertColumnBefore(col) { this.rows.forEach(r => { while (r.length < col) r.push(''); r.splice(col - 1, 0, ''); }); }
  insertRowBefore(row) { this.rows.splice(row - 1, 0, []); }
  setFrozenRows(n) { this.frozenRows = n; }
  // Grid (rows/columns that exist even when empty). Defaults like a new Google sheet: 1000 × 26, growing with data.
  getMaxRows() { return Math.max(this.maxRows == null ? 1000 : this.maxRows, this.rows.length); }
  getMaxColumns() { return Math.max(this.maxCols == null ? 26 : this.maxCols, this.getLastColumn()); }
  getFrozenRows() { return this.frozenRows || 0; }
  getFrozenColumns() { return this.frozenCols || 0; }
  isSheetHidden() { return !!this.hidden; }
  getConditionalFormatRules() { return this.cfRules.slice(); }
  setConditionalFormatRules(rules) { this.cfRules = rules.slice(); this.cfWrites = (this.cfWrites || 0) + 1; }
  _a1(r, c) { let s = ''; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s + r; }
  _shift(fn) {
    for (const kind of Object.keys(this.marks)) {
      const next = {};
      for (const k of Object.keys(this.marks[kind])) { const [r, c] = k.split(',').map(Number); const to = fn(r, c); if (to) next[to[0] + ',' + to[1]] = this.marks[kind][k]; }
      this.marks[kind] = next;
    }
  }
  insertColumnsAfter(after, n) { this.maxCols = this.getMaxColumns() + n; }
  insertRowsAfter(after, n) {
    const max = this.getMaxRows();
    if (after < this.rows.length) this.rows.splice(after, 0, ...Array.from({ length: n }, () => []));
    this.maxRows = max + n;
  }
  // Like Sheets: deleting rows/columns removes whatever is in them, data included (tests check nothing is lost).
  deleteRows(start, n) {
    const max = this.getMaxRows();
    if (start < 1 || start + n - 1 > max) throw new Error('deleteRows out of range');
    this.rows.splice(start - 1, n);
    this.maxRows = max - n;
    this._shift((r, c) => (r < start ? [r, c] : r >= start + n ? [r - n, c] : null));
  }
  deleteColumns(start, n) {
    const max = this.getMaxColumns();
    if (start < 1 || start + n - 1 > max) throw new Error('deleteColumns out of range');
    this.rows.forEach(r => r.splice(start - 1, n));
    this.maxCols = max - n;
    this._shift((r, c) => (c < start ? [r, c] : c >= start + n ? [r, c - n] : null));
  }
}

class Spreadsheet {
  constructor(id) {
    this.id = id;
    this.sheets = [];
  }
  getId() { return this.id; }
  getName() { return this.id; }
  getSheetByName(name) { return this.sheets.find(s => s.name === name) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(name) {
    const s = new Sheet(name);
    this.sheets.push(s);
    return s;
  }
  // Test helper: create/replace a sheet with the given rows (row 1 = header).
  seed(name, rows) {
    this.sheets = this.sheets.filter(s => s.name !== name);
    const s = new Sheet(name, rows);
    this.sheets.push(s);
    return s;
  }
}

// ── Other services ──────────────────────────────────────────────────────────

const toSigned = buf => Array.from(buf, b => (b > 127 ? b - 256 : b));
const toBuffer = data =>
  Array.isArray(data) ? Buffer.from(data.map(b => (b < 0 ? b + 256 : b))) : Buffer.from(String(data), 'utf8');

function makeBlob(data, contentType, name) {
  let buf = data === undefined ? Buffer.alloc(0) : toBuffer(data);
  return {
    getBytes: () => toSigned(buf),
    getDataAsString: () => buf.toString('utf8'),
    getContentType: () => contentType || null,
    getName: () => name || null,
    setName(n) { name = n; return this; },
  };
}

function formatDate(date, tz, fmt) {
  const d = new Date(date);
  let zone;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); zone = tz; } catch (e) { zone = undefined; }
  const parts = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', weekday: 'short',
  }).formatToParts(d).forEach(p => { parts[p.type] = p.value; });
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const isoDay = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[parts.weekday];
  const map = {
    yyyy: parts.year, MMM: months[parseInt(parts.month, 10) - 1], MM: parts.month, dd: parts.day,
    d: String(parseInt(parts.day, 10)), HH: parts.hour, H: String(parseInt(parts.hour, 10)), mm: parts.minute, ss: parts.second, u: String(isoDay),
  };
  return fmt.replace(/yyyy|MMM|MM|dd|HH|mm|ss|H|d|u/g, t => map[t]);
}

function createEnv(opts = {}) {
  const env = {
    reads: () => JSON.parse(JSON.stringify(Range.reads)),
    resetReads: () => Range.resetReads(),
    ss: ENGINE ? new ENGINE.Spreadsheet('ACTIVE') : new Spreadsheet('ACTIVE'),
    external: {},          // spreadsheets opened by id
    props: {},             // Script Properties
    cache: {},             // key -> { value, expires }
    mails: [],
    fetches: [],
    triggers: [],
    logs: [],
    files: [],
    folders: [],           // named Drive folders { id, name, parent, trashed } (T-3134)
    copies: [],            // spreadsheet copies { id, name, parent, created, trashed, from } (T-3134)
    copyError: null,       // set to make makeCopy throw
    driveFiles: [],        // searchable Drive files: { name, owner, content, trashed }
    driveError: null,      // set to make DriveApp.searchFiles throw
    activeUserEmail: opts.activeUserEmail || '',       // anonymous web app visitor
    effectiveUserEmail: opts.effectiveUserEmail || 'owner@example.com',
    now: null,             // override Date.now() for cache expiry tests
    flushes: [],           // one entry per SpreadsheetApp.flush(): the 'openslots:ver' value at that moment
  };
  const clock = () => (env.now === null ? Date.now() : env.now);

  const folder = (id, name) => ({
    getId: () => id,
    getName: () => name,
    createFile(blob) {
      const fileId = 'FILE_' + (env.files.length + 1);
      const file = {
        blob, sharing: null, trashed: false,
        getId: () => fileId,
        getUrl: () => 'https://drive.google.com/file/d/' + fileId + '/view',
        getName: () => (blob && blob.getName && blob.getName()) || fileId,
        getSharingAccess() { return this.sharing ? this.sharing[0] : 'PRIVATE'; },
        isTrashed() { return this.trashed; },
        setSharing(access, perm) { this.sharing = [access, perm]; return this; },
        setTrashed(t) { this.trashed = t; return this; },
        getBlob: () => blob,
      };
      env.files.push(file);
      return file;
    },
    setTrashed() { return this; },
  });

  // Named folders and spreadsheet copies (T-3134 nightly backup): env.folders / env.copies.
  const driveIter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const driveFolder = f => ({
    getId: () => f.id, getName: () => f.name, isTrashed: () => !!f.trashed,
    setTrashed(t) { f.trashed = t; return this; },
    getFoldersByName: name => driveIter(env.folders.filter(x => x.name === name && x.parent === f.id).map(driveFolder)),
    createFolder: name => driveNewFolder(name, f.id),
    getFiles: () => driveIter(env.copies.filter(c => c.parent === f.id).map(driveCopy)),
  });
  const driveNewFolder = (name, parent) => {
    const f = { id: 'DIR_' + (env.folders.length + 1), name, parent: parent || '', trashed: false };
    env.folders.push(f);
    return driveFolder(f);
  };
  const driveCopy = c => ({
    getId: () => c.id, getName: () => c.name, isTrashed: () => !!c.trashed, getDateCreated: () => new Date(c.created),
    getMimeType: () => 'application/vnd.google-apps.spreadsheet',
    setTrashed(t) { c.trashed = t; return this; },
  });
  const driveCopyable = id => (id !== env.ss.getId() ? undefined : {
    getId: () => id,
    makeCopy(name, dir) {
      if (env.copyError) throw new Error(env.copyError);
      const c = { id: 'COPY_' + (env.copies.length + 1), name, parent: dir.getId(), created: clock() + env.copies.length, trashed: false, from: id };
      env.copies.push(c);
      return driveCopy(c);
    },
  });

  const triggerBuilder = handler => {
    const b = {
      timeBased: () => b, everyDays: () => b, atHour: () => b, onWeekDay: () => b, everyHours: () => b, everyMinutes: () => b, inTimezone: () => b,
      create: () => { const t = { getHandlerFunction: () => handler }; env.triggers.push(t); return t; },
    };
    return b;
  };

  const htmlOutput = content => {
    const out = {
      content,
      getContent: () => content,
      setTitle: () => out,
      setFaviconUrl: url => { out.faviconUrl = url; return out; },
      addMetaTag: () => out,
      setXFrameOptionsMode: () => out,
    };
    return out;
  };

  const context = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => env.ss,
      openById: id => {
        if (!env.external[id]) { env.external[id] = ENGINE ? new ENGINE.Spreadsheet(id) : new Spreadsheet(id); env.external[id].D = env.ss.D; }
        return env.external[id];
      },
      // Records the slot-cache version seen at each flush, so tests can check "flush, then bump".
      flush: () => { env.flushes.push(env.cache['openslots:ver'] ? env.cache['openslots:ver'].value : null); },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (Object.prototype.hasOwnProperty.call(env.props, k) ? env.props[k] : null),
        setProperty(k, v) { env.props[k] = String(v); return this; },
        deleteProperty(k) { delete env.props[k]; return this; },
        getProperties: () => Object.assign({}, env.props),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => {
          const e = env.cache[k];
          if (!e) return null;
          if (e.expires <= clock()) { delete env.cache[k]; return null; }
          return e.value;
        },
        put: (k, v, ttl) => { env.cache[k] = { value: String(v), expires: clock() + (ttl || 600) * 1000 }; },
        getAll(keys) {
          const out = {};
          keys.forEach(k => { const v = this.get(k); if (v != null) out[k] = v; });
          return out;
        },
        putAll(map, ttl) { Object.keys(map).forEach(k => this.put(k, map[k], ttl)); },
        remove: k => { delete env.cache[k]; },
      }),
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      formatDate,
      sleep: () => {},
      newBlob: makeBlob,
      base64Decode: s => toSigned(Buffer.from(String(s), 'base64')),
      base64Encode: d => toBuffer(d).toString('base64'),
      base64EncodeWebSafe: d => toBuffer(d).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: s => toSigned(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      computeDigest: (alg, value) => toSigned(crypto.createHash(alg).update(toBuffer(value)).digest()),
      computeHmacSha256Signature: (value, key) =>
        toSigned(crypto.createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest()),
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => env.activeUserEmail }),
      getEffectiveUser: () => ({ getEmail: () => env.effectiveUserEmail }),
      getScriptTimeZone: () => 'Asia/Jakarta',
    },
    MailApp: {
      sendEmail: msg => { if (env.mailError) throw new Error(env.mailError); env.mails.push(msg); },
      getRemainingDailyQuota: () => (env.mailQuota == null ? 100 : env.mailQuota),
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        env.fetches.push({ url, options });
        const code = env.fetchCode == null ? 200 : env.fetchCode;   // set env.fetchCode to make every fetch answer that status
        return { getResponseCode: () => code, getContentText: () => '{}' };
      },
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
      Permission: { VIEW: 'VIEW' },
      createFolder: name => (name === 'XNK Backup' ? driveNewFolder(name, '') : folder('FOLDER_' + name, name)),
      getFolderById: id => { const f = env.folders.find(x => x.id === id); return f ? driveFolder(f) : folder(id, id); },
      getFileById: id => env.files.find(f => f.getId() === id) || driveCopyable(id),
      getFoldersByName: name => driveIter(env.folders.filter(f => f.name === name && !f.parent).map(driveFolder)),
      // Supports the one query shape the app uses: title = "…" and trashed = false
      searchFiles: query => {
        if (env.driveError) throw new Error(env.driveError);
        const m = /^title = "([^"]+)" and trashed = false$/.exec(query);
        if (!m) throw new Error('Unsupported Drive query: ' + query);
        const found = env.driveFiles.filter(f => f.name === m[1] && !f.trashed).map(f => ({
          getOwner: () => (f.owner ? { getEmail: () => f.owner } : null),
          getBlob: () => ({ getDataAsString: () => f.content }),
          setTrashed(t) { f.trashed = t; return this; },
        }));
        let i = 0;
        return { hasNext: () => i < found.length, next: () => found[i++] };
      },
    },
    ScriptApp: {
      WeekDay: { MONDAY: 'MONDAY' },
      getService: () => ({ getUrl: () => EXEC_URL }),
      getProjectTriggers: () => env.triggers.slice(),
      newTrigger: handler => triggerBuilder(handler),
      deleteTrigger: t => { env.triggers = env.triggers.filter(x => x !== t); },
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: name => {
        const file = path.join(SRC, name.endsWith('.html') ? name : name + '.html');
        const text = fs.readFileSync(file, 'utf8'); // throws like Apps Script when missing
        return { evaluate: () => htmlOutput(text), name };
      },
      createHtmlOutputFromFile: name => {
        const file = path.join(SRC, name.endsWith('.html') ? name : name + '.html');
        return htmlOutput(fs.readFileSync(file, 'utf8'));
      },
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: text => ({ content: text, mime: null, setMimeType(m) { this.mime = m; return this; } }),
    },
    Logger: { log: (...a) => env.logs.push(a.join(' ')) },
  };

  vm.createContext(context);
  if (ENGINE) ENGINE.attach(env, context);
  const gsFiles = fs.readdirSync(SRC).filter(f => f.endsWith('.gs')).sort();
  for (const f of gsFiles) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), context, { filename: f });
  }

  env.context = context;
  // Call a server function the way google.script.run would. Arguments and
  // results are JSON-cloned, since google.script.run only passes plain data.
  // Like call() but hands the arguments over untouched (Dates, functions): for server-internal handlers, not google.script.run entry points.
  const trip = () => { if (ENGINE) ENGINE.roundTrip(env); };
  env.callRaw = (name, ...args) => {
    const fn = context[name];
    if (typeof fn !== 'function') throw new Error('No such server function: ' + name);
    try { return fn(...args); } finally { trip(); }
  };
  env.call = (name, ...args) => {
    const fn = context[name];
    if (typeof fn !== 'function') throw new Error('No server function ' + name);
    let out;
    try { out = fn(...JSON.parse(JSON.stringify(args))); } finally { trip(); }
    // google.script.run also serialises return values.
    return out === undefined ? undefined : JSON.parse(JSON.stringify(out));
  };
  env.sheet = name => env.ss.getSheetByName(name);
  env.EXEC_URL = EXEC_URL;
  return env;
}

module.exports = { createEnv, Spreadsheet, Sheet, EXEC_URL };

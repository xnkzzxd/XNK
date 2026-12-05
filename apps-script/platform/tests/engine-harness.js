'use strict';
// Phase V (T-3113): run the whole pt-scheduler test suite on the new engine's sheet model.
// pt-scheduler/tests/harness.js uses these classes instead of its own when XNK_ENGINE=1, and calls roundTrip(env)
// after every server call: every sheet is encoded exactly as pg-store.js writes it to Postgres (jsonb, dates as
// {"$d": iso}, trailing empty cells dropped) and decoded back, as if each call were a separate request.
//   XNK_ENGINE=1 node --test apps-script/pt-scheduler/tests/*.test.js
const G = require('../adapters/google.js');

const TZ = 'Asia/Jakarta';
let onRead = null;
const getValues = G.Range.prototype.getValues;
G.Range.prototype.getValues = function () { if (onRead) onRead(this.sheet.name); return getValues.call(this); };

class Sheet extends G.Sheet {
  constructor(name, rows) {
    super(name, (rows || []).map(r => r.slice()), TZ, false);
    this.own = this.base; this.base = [];   // test seed = data already "saved" after the first round trip
    this.marks = { dv: {}, note: {}, bg: {} };   // formatting is not stored by the new engine (tests that read it are listed in tests/engine-suite.test.js)
    this.cfRules = [];
  }
  set rows(v) { this.own = v; }
  get rows() { return this._mut(); }
}
class Spreadsheet extends G.Spreadsheet {
  constructor(id) { super(id, []); this.tz = TZ; }
  insertSheet(name) { const s = new Sheet(name); s.D = this.D; this.sheets.push(s); return s; }
  seed(name, rows) { this.sheets = this.sheets.filter(s => s.name !== name); const s = new Sheet(name, rows); s.D = this.D; this.sheets.push(s); return s; }
}

// In place, so a test that holds a row array across calls keeps a live row (as it would with Sheets' values).
function roundTrip(env) {
  const D = env.ss.D || Date;
  const all = [env.ss].concat(Object.values(env.external || {}));
  all.forEach(ss => ss.sheets.forEach(s => {
    s.D = D;
    const rows = s.own || s.base;
    rows.forEach((r, i) => {
      if (!r) { rows[i] = []; return; }
      const back = G.decodeRow(JSON.parse(JSON.stringify(G.encodeRow(G.trimRow(r)))), D);
      r.length = 0; back.forEach(v => r.push(v));
    });
    G.padRows(rows);
  }));
}

// The engine gives the server code a Date whose local time is Jakarta (google.js makeLocalDate); do the same in
// the test context, built on the context's own Date so `instanceof Date` keeps working.
function attach(env, context) {
  const D = G.makeLocalDate(require('vm').runInContext('Date', context));
  Object.defineProperty(context, 'Date', { value: D, writable: true, configurable: true, enumerable: false });   // not listed with the server functions
  env.ss.D = D;
  env.ss.sheets.forEach(s => { s.D = D; });
}

module.exports = { attach, Sheet, Spreadsheet, Range: G.Range, roundTrip, setReadHook: f => { onRead = f; } };

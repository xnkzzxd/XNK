'use strict';
// Phase AM wave 3 (docs/world/README.md, "Server text"): English for the text the server sends to the screen.
//
// The server keeps answering in Indonesian (one engine for every coach, data and keys stay the same). The English build
// carries a small table, srv-en.<hash>.js, and the page turns server text into English at the last moment: when it is
// escaped for HTML (escapeHtml / h(), which every dynamic string passes through) and in toasts. Values in memory are never
// changed, so code that compares or sends them back keeps working.
//
// The table comes from the server source: string literals (exact matches) and joined strings ('Sisa ' + n + ' sesi'),
// which become templates with {} for each value ("Sisa {} sesi" → "{} sessions left"). The English side may reorder the
// values with {1}, {2} … The catalog is i18n/server-en.json (Indonesian → English, "" = not translated yet, never shown).
//
//   segments()          → { exact: Map, tpl: Map } candidates from src/*.gs (for tools/i18n-extract.js)
//   table(catalog)      → { exact: {id: en}, tpl: [[prefix, source regex, en]] } for the page
//   runtime(table)      → the srv-en.js text
const fs = require('fs');
const path = require('path');
const acorn = require('./vendor/acorn/acorn.js');
const I18N = require('./i18n.js');

const SRC = path.join(__dirname, '..', 'src');
// Files whose text never reaches the screen (data, door list, owner-only logs) or has its own English set (W13).
const SKIP_FILE = /^(Api|Idem|TeksEn|PesanEn|Kuota|Rapikan|Unduh|HubStatus|Update No WA|ReminderTeks.*|NutrisiDunia|.*Data)\.gs$/;
// Calls whose string arguments are keys, sheet names, logs or owner-only Telegram, not screen text.
const CODE_CALLS = new Set(['getOrCreateSheet_', 'getSheetByName', 'insertSheet', 'getRange', 'getProperty', 'setProperty',
  'deleteProperty', '_numProp_', 'log', 'warn', 'info', 'error', 'kirimNotifTelegram_', 'kirimTelegramTombol_', '_colIdx_',
  'indexOf', 'includes', 'startsWith', 'endsWith', 'split', 'join', 'replace', 'match', 'test', 'RegExp', 'get', 'put',
  'remove', 'formatDate', 'parse', 'stringify', 'fetch', '_hdr_', '_col_', 'map']);

function codeCtx(node, parent, key, inPush) {
  if (!parent) return false;
  if (parent.type === 'Property' && key === 'key') return true;
  if (parent.type === 'MemberExpression' && key === 'property') return true;
  if (parent.type === 'BinaryExpression' && /^(===|!==|==|!=|in)$/.test(parent.operator)) return true;
  if (parent.type === 'SwitchCase' && key === 'test') return true;
  if (!inPush && (parent.type === 'CallExpression' || parent.type === 'NewExpression') && key === 'arguments') {
    const c = parent.callee;
    const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && !c.computed ? c.property.name : '');
    if (CODE_CALLS.has(name)) return true;
  }
  // Header rows: arrays of three or more plain strings.
  if (parent.type === 'ArrayExpression' && parent.elements.length >= 3 && parent.elements.every(e => e && e.type === 'Literal' && typeof e.value === 'string')) return true;
  return false;
}

/** Text a person reads: words with a space or a capital, not keys like 'makan-pagi'. */
function readable(s) {
  const t = s.trim();
  if (!I18N.isText(t) && !/^\d+[ ×x]+[a-z]{3,}/.test(t)) return false;   // "10 sesi", "4 minggu" are labels too
  if (!/ /.test(t) && !/[A-Z]/.test(t)) return false;
  if (/^[A-Z][a-z]+(?:[A-Z][a-z]*)+$/.test(t) || /^[A-Z_]+$/.test(t)) return false;   // sheet names (MemberData), constants
  if (/^[A-Z][a-z]+(?: [A-Z][a-zA-Z]*)+$/.test(t) && !/[.!?]$/.test(t)) return /^(?:[A-Z][a-z]+ ?){1,3}$/.test(t) && false;   // "Grup Ulang ID": sheet headers
  return true;
}

function segments(opts) {
  const onlyPush = !!(opts && opts.push);   // only text inside {title, body} objects (push notifications)
  const exact = new Map(), tpl = new Map();
  let inP = 0;
  const add = (m, k) => { if (!onlyPush || inP) m.set(k, (m.get(k) || 0) + 1); };
  for (const f of fs.readdirSync(SRC).filter(f => f.endsWith('.gs') && !SKIP_FILE.test(f)).sort()) {
    const ast = acorn.parse(fs.readFileSync(path.join(SRC, f), 'utf8'), { ecmaVersion: 'latest' });
    (function walk(n, p, k) {
      if (!n || typeof n.type !== 'string') return;
      if (codeCtx(n, p, k, onlyPush)) return;
      if (n.type === 'ObjectExpression' && onlyPush) {
        const key = x => x.key && (x.key.name || x.key.value);
        const ks = n.properties.map(key);
        if (ks.includes('title') && ks.includes('body')) {
          n.properties.forEach(x => { const push = key(x) === 'title' || key(x) === 'body'; if (push) inP++; walk(x.value, x, 'value'); if (push) inP--; });
          return;
        }
      }
      if (n.type === 'BinaryExpression' && n.operator === '+') {
        const parts = [];
        (function fl(x) { if (x.type === 'BinaryExpression' && x.operator === '+') { fl(x.left); fl(x.right); } else parts.push(x); })(n);
        const lit = x => x.type === 'Literal' && typeof x.value === 'string';
        if (parts.some(x => lit(x) && I18N.isText(x.value.trim()) && /[a-z]{2,}/i.test(x.value))) {
          const t = parts.map(x => lit(x) ? x.value.replace(/\{\}/g, '') : '{}').join('').replace(/(\{\})+/g, '{}');
          if (!/[<>]/.test(t) && /[A-Za-z]{3,}/.test(t.replace(/\{\}/g, '')) && t.trim() !== '{}') add(tpl, t);
          parts.forEach(x => { if (!lit(x)) walk(x, n, 'part'); });
          return;
        }
      }
      if (n.type === 'TemplateLiteral' && n.expressions.length) {
        const t = n.quasis.map(q => q.value.cooked).join('{}');
        if (!/[<>]/.test(t) && readable(t.replace(/\{\}/g, 'x'))) add(tpl, t);
      }
      if (n.type === 'Literal' && typeof n.value === 'string' && !/[<>]/.test(n.value) && readable(n.value)) add(exact, n.value.trim());
      for (const kk of Object.keys(n)) {
        if (kk === 'type' || kk === 'start' || kk === 'end') continue;
        const v = n[kk];
        if (Array.isArray(v)) v.forEach(c => c && typeof c.type === 'string' && walk(c, n, kk));
        else if (v && typeof v.type === 'string') walk(v, n, kk);
      }
    })(ast, null, null);
  }
  return { exact, tpl };
}

const reEsc = s => s.replace(/[.*+?^$()|[\]\\\/]/g, '\\$&');

/** Catalog keys with {} are templates; the rest are exact. */
function table(catalog) {
  const exact = {}, tpl = [];
  for (const [id, en] of Object.entries(catalog)) {
    if (!en) continue;
    if (!id.includes('{}')) { exact[id] = en; continue; }
    const bits = id.split('{}');
    tpl.push([bits[0], '^' + bits.map(reEsc).join('([\\s\\S]+?)') + '$', en]);
  }
  // Longer fixed text first, so "Sisa {} dari {} sesi" wins over "Sisa {}".
  tpl.sort((a, b) => b[1].length - a[1].length);
  return { exact, tpl };
}

function runtime(t) {
  return '/* Phase AM: English for server text (tools/i18n-server.js); generated, do not edit. */\n' +
    '(function(){var E=' + JSON.stringify(t.exact).replace(/</g, '\\u003c') + ',T=' + JSON.stringify(t.tpl).replace(/</g, '\\u003c') + ';\n' +
    'for(var i=0;i<T.length;i++)T[i][1]=new RegExp(T[i][1]);\n' +
    'function one(c,d){if(Object.prototype.hasOwnProperty.call(E,c))return E[c];' +
    'for(var i=0;i<T.length;i++){var t=T[i];if(c.lastIndexOf(t[0],0)!==0)continue;var r=t[1].exec(c);if(!r)continue;' +
    'var n=0,v=r.slice(1).map(function(x){return d<2?tr(x,d+1):x;});' +
    'return t[2].replace(/\\{(\\d*)\\}/g,function(_,k){return v[k?k-1:n++]||"";}).replace(/(^|[^\\d.,])1 (day|week|session|month|workout|set|rep|meal|record|minute|hour|client|badge)s\\b/g,"$11 $2");}return null;}\n' +
    // Sentences the server joined with a space ("A. B.") are translated one by one.
    'function tr(s,d){if(typeof s!=="string"||s.length<2||s.length>2000)return s;d=d||0;' +
    'var m=/^(\\s*)([\\s\\S]*?)(\\s*)$/.exec(s),c=m[2],r=one(c,d);if(r!=null)return m[1]+r+m[3];' +
    'var p=c.replace(/([.!?])\\s+(?=[A-Z\\u00C0-\\u024F"(])/g,"$1\\u0001").split("\\u0001");if(p.length<2)return s;var ch=0;' +
    'p=p.map(function(x){var y=one(x,d);if(y!=null){ch=1;return y;}return x;});return ch?m[1]+p.join(" ")+m[3]:s;}\n' +
    'window.XNK_TR=function(s){return tr(s,0);};})();\n';
}

/** src/TeksEnData.gs: the table for push in English (src/TeksEn.gs). Server text + push-only entries (i18n/push-en.json win). */
function gsData(serverCat, pushCat) {
  // Server lines: short labels (titles like "Sesi besok") and the push templates; never "XNK" (the Library shows the coach's brand).
  const seg = segments({ push: true }), keep = {};
  for (const [id, en] of Object.entries(serverCat)) {
    if (!en || /XNK/.test(id + en)) continue;
    if (seg.exact.has(id) || seg.tpl.has(id) || (!id.includes('{}') && id.length <= 40)) keep[id] = en;
  }
  const t = table(Object.assign(keep, pushCat));
  return '// Dibuat oleh tools/i18n-extract.js dari i18n/server-en.json + i18n/push-en.json. Jangan disunting manual.\n' +
    'var TEKS_EN_ = ' + JSON.stringify(t.exact, null, 0) + ';\n' +
    'var TEKS_EN_TPL_ = ' + JSON.stringify(t.tpl, null, 0) + ';\n';
}

module.exports = { segments, table, runtime, readable, gsData };

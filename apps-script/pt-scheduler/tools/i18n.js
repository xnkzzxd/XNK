'use strict';
// Phase AM (docs/world/README.md, T-3401): English build from the Indonesian one.
//
// The app writes its text inline in Indonesian. Instead of rewriting thousands of strings into t('key') calls, the
// English build is made from the built files: every visible text segment whose exact Indonesian value is in the
// catalog (i18n/en.json, Indonesian → English) is replaced. Nothing else changes, and the Indonesian files are never
// written, so Indonesian coaches and clients see exactly today's app.
//
// What counts as a visible text segment:
//   - JavaScript: string and template literal pieces, split at HTML tags; text between tags and the values of
//     placeholder / title / aria-label / alt attributes inside them. Strings in comparisons (===, !==, ==, !=, case),
//     property keys, import-like calls (getElementById, querySelector, adminCall …) and regex are never touched.
//   - HTML pages: text nodes outside <script>/<style>, the same four attributes, and inline <script> blocks as above.
// A segment is the text with its surrounding white space removed; the white space is kept as it is.
//
//   extract(files)            → Map(segment → count) of candidate segments (for tools/i18n-extract.js)
//   translate(files, catalog) → { files, used:Set, hashMap } with JS/HTML translated and hashed file names renamed
//
// Node built-ins plus the vendored acorn parser (tools/vendor/acorn, MIT).
const crypto = require('crypto');
const acorn = require('./vendor/acorn/acorn.js');

const ATTRS = /(\s(?:placeholder|title|aria-label|alt|data-tip)=)(["'])((?:(?!\2).)*)\2/g;
const TAGLIKE = /<\/?[a-zA-Z!][^<>]*>/g;
// Calls whose string arguments are code, not text.
const CODE_CALLS = new Set(['getElementById', 'querySelector', 'querySelectorAll', 'closest', 'matches', 'getAttribute',
  'setAttribute', 'removeAttribute', 'hasAttribute', 'addEventListener', 'removeEventListener', 'add', 'remove', 'toggle',
  'contains', 'createElement', 'adminCall', 'memberCall', 'publicCall', 'rpc', 'rawCall', 'adminCreate', 'memberCreate',
  '_lsGet', '_lsSet', 'getItem', 'setItem', 'removeItem', 'icon', 'postMessage', 'dispatchEvent', 'CustomEvent', 'Event',
  'require', 'importScripts', 'getPropertyValue', 'setProperty', 'insertAdjacentHTML', 'split', 'join', 'replace',
  'replaceAll', 'indexOf', 'includes', 'startsWith', 'endsWith', 'match', 'test', 'RegExp', 'fetch', 'open',
  'toLocaleDateString', 'toLocaleTimeString', 'toLocaleString', 'Intl', 'NumberFormat', 'DateTimeFormat', 'paintIcons']);

const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);

/** Is this trimmed piece of text something a person reads? */
function isText(core) {
  if (core) core = core.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, ' ');
  if (!core || !/[A-Za-zÀ-ÿ]{2,}/.test(core)) return false;
  if (/^[a-z0-9_\-.#:\[\]=>~+*() ,'"]*$/.test(core) && !/[a-z]{2,} [a-z]{2,}/.test(core) && !/^\d+ [a-z]{3,}$/.test(core)) return false;   // ids, classes, selectors, keys
  if (/[{}]|;(?! [a-z])|=>|\bfunction\b|\$\{|^\.(?!\s+[A-Z][a-z])|^#[\w-]+$|^https?:|^\/|^data:|var\(--|\bpx\b|^[\w-]+:\s*[^ ]+;?$/.test(core)) return false;
  if (/^[A-Z_0-9]+$/.test(core)) return false;   // CONSTANT_NAMES
  if (/^[a-z_$][\w$]*[A-Z][\w$]*$/.test(core)) return false;   // camelCase names (function names, keys)
  if (/\bwindow\.|\bon[a-z]+=|=["']|\(['"]|['"]\)|^["']|\bthis\.|\bevent\b/.test(core)) return false;   // attribute / code fragments
  if (/^[\w-]+\.(js|css|json|png|jpg|svg|html|mp4|webp)$/i.test(core)) return false;
  return true;
}

/** Splits text that may hold HTML into [{text, tr:boolean}] pieces; only tr pieces are translatable text. */
function pieces(s) {
  const out = [];
  let i = 0;
  // A string that starts inside a tag ("… aria-label="X"><span>") or ends inside one ("<label for="po-").
  const firstGt = s.indexOf('>'), firstLt = s.indexOf('<');
  if (firstGt >= 0 && (firstLt < 0 || firstGt < firstLt) && /^[^<>]*\s[\w-]+=|^\s*["'\/]|^[^<>]*"/.test(s.slice(0, firstGt + 1))) {
    const head = s.slice(0, firstGt + 1);
    // "' sudah lewat">": the end of an attribute value that started in the previous piece of a concatenation.
    const vt = /^([^"'<>=]*[A-Za-z][^"'<>=]*)(["'][\s\S]*)$/.exec(head);
    if (vt && isText(vt[1].trim()) && !/^[\w-]+$/.test(vt[1].trim())) { out.push({ text: vt[1], tr: true }); out.push({ text: vt[2], tag: true }); }
    else out.push({ text: head, tag: true });
    i = firstGt + 1;
  }
  const rest = s.slice(i);
  let last = 0, m;
  TAGLIKE.lastIndex = 0;
  while ((m = TAGLIKE.exec(rest))) {
    if (m.index > last) out.push({ text: rest.slice(last, m.index), tr: true });
    out.push({ text: m[0], tag: true });
    last = m.index + m[0].length;
  }
  let tail = rest.slice(last);
  if (!out.length && i === 0) {
    // No tag at all, but the piece may hold the start of an attribute value: '\')" aria-label="Booking jam '.
    const av = /^([\s\S]*\s(?:placeholder|title|aria-label|alt|data-tip)=["'])([^"'<>]*)$/.exec(tail);
    if (av && av[2].trim()) return [{ text: av[1], tag: true }, { text: av[2], tr: true }];
  }
  const open = tail.lastIndexOf('<');
  if (open >= 0 && /^<\/?[a-zA-Z]/.test(tail.slice(open)) && tail.indexOf('>', open) < 0) {
    if (open > 0) out.push({ text: tail.slice(0, open), tr: true });
    // '<b aria-label="Booking jam ': the start of an attribute value that goes on in the next piece.
    const av = /^([\s\S]*\s(?:placeholder|title|aria-label|alt|data-tip)=["'])([^"'<>]*)$/.exec(tail.slice(open));
    if (av && av[2].trim()) { out.push({ text: av[1], tag: true }); out.push({ text: av[2], tr: true }); }
    else out.push({ text: tail.slice(open), tag: true });
  } else if (tail) out.push({ text: tail, tr: true });
  return out;
}

/** Calls fn(core) for each translatable segment of s and returns s with fn's non-null answers put in. */
function mapSegments(s, fn) {
  return pieces(s).map(p => {
    if (p.tag) return p.text.replace(ATTRS, (all, pre, q, val) => {
      const r = segment(val, fn);
      return r === val ? all : pre + q + r.replace(new RegExp(q, 'g'), q === '"' ? '&quot;' : '&#39;') + q;
    });
    return segment(p.text, fn);
  }).join('');
}

function segment(text, fn) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const core = m[2];
  if (!isText(core) && !(fn.words && fn.words[core])) return text;   // fn.words: see jsTranslate
  const r = fn(core);
  return r == null ? text : m[1] + r + m[3];
}

// ── JavaScript ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Literal nodes of a JS source that may hold visible text, with their parents checked. */
function jsLiterals(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
  const found = [];
  (function walk(node, parent, key) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Literal' && typeof node.value === 'string') {
      if (!codeContext(node, parent, key)) found.push({ node, kind: 'str', concat: !!(parent && parent.type === 'BinaryExpression' && parent.operator === '+') });
    } else if (node.type === 'TemplateLiteral') {
      if (!(parent && parent.type === 'TaggedTemplateExpression') && !codeContext(node, parent, key)) {
        for (const q of node.quasis) found.push({ node: q, kind: 'tpl', concat: node.quasis.length > 1 });
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(c => c && typeof c.type === 'string' && walk(c, node, k));
      else if (v && typeof v.type === 'string') walk(v, node, k);
    }
  })(ast, null, null);
  return found;
}

function codeContext(node, parent, key) {
  if (!parent) return false;
  if (parent.type === 'Property' && key === 'key') return true;
  if (parent.type === 'MemberExpression' && key === 'property') return true;
  if (parent.type === 'BinaryExpression' && /^(===|!==|==|!=|in|instanceof)$/.test(parent.operator)) return true;
  if (parent.type === 'SwitchCase' && key === 'test') return true;
  if (parent.type === 'ImportExpression' || parent.type === 'ImportDeclaration') return true;
  if ((parent.type === 'CallExpression' || parent.type === 'NewExpression') && key === 'arguments') {
    const c = parent.callee;
    const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && !c.computed ? c.property.name : '');
    if (CODE_CALLS.has(name)) return true;
  }
  return false;
}

function jsExtract(src, add) {
  for (const { node } of jsLiterals(src)) {
    const v = node.type === 'TemplateElement' ? node.value.cooked : node.value;
    if (typeof v === 'string') mapSegments(v, core => { add(core); return null; });
  }
}

function encodeStr(v, quote) {
  return quote + v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029').replace(new RegExp(quote, 'g'), '\\' + quote) + quote;
}
const encodeTpl = v => v.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

function jsTranslate(src, look0) {
  const edits = [];
  // Words (lowercase pieces such as ' jam ') only inside concatenations / templates with values: elsewhere the same
  // word is often a key ('jam' is also a settings section id).
  const plain = Object.assign(core => look0(core), { words: null });
  for (const { node, kind, concat } of jsLiterals(src)) {
    const look = concat ? look0 : plain;
    if (kind === 'str') {
      const v2 = mapSegments(node.value, look);
      if (v2 !== node.value) edits.push([node.start, node.end, encodeStr(v2, src[node.start] === '"' ? '"' : "'")]);
    } else {
      const v = node.value.cooked;
      if (typeof v !== 'string') continue;
      const v2 = mapSegments(v, look);
      if (v2 !== v) edits.push([node.start, node.end, encodeTpl(v2)]);
    }
  }
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [a, b, t] of edits) out = out.slice(0, a) + t + out.slice(b);
  return out;
}

// ── HTML ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Walks an HTML page: text and tags outside <script>/<style>, and inline script bodies. */
function htmlMap(html, onText, onScript) {
  let out = '', i = 0;
  const re = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>|<!--[\s\S]*?-->/gi;
  let m;
  while ((m = re.exec(html))) {
    out += mapSegments(html.slice(i, m.index), onText);
    if (m[1] && m[1].toLowerCase() === 'script' && !/\ssrc=/.test(m[2]) && !/type=["'](?!text\/javascript)/.test(m[2])) {
      out += '<script' + m[2] + '>' + onScript(m[3]) + '</script>';
    } else out += m[0];
    i = m.index + m[0].length;
  }
  return out + mapSegments(html.slice(i), onText);
}

// ── Files ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const isJs = n => /\.js$/.test(n) && !/(^|\/)(config|sw-app)\.js$/.test(n);
const isHtml = n => /\.html$/.test(n);

// W18: dates and numbers follow the phone in the English build: the 'id-ID' locale argument becomes undefined.
const locale = src => src.replace(/(toLocale(?:Date|Time)?String\(|Intl\.(?:NumberFormat|DateTimeFormat)\()'id-ID'/g, '$1undefined');

function extract(files) {
  const seen = new Map();
  const add = core => seen.set(core, (seen.get(core) || 0) + 1);
  for (const [n, t] of Object.entries(files)) {
    if (isJs(n)) jsExtract(t, add);
    else if (isHtml(n)) htmlMap(t, core => { add(core); return null; }, s => { jsExtract(s, add); return s; });
  }
  return seen;
}

/**
 * catalog: { segment: english } (empty English = not translated yet). keep: Set of segments never replaced.
 * words: { word: english } for short pieces the text test skips (lowercase single words such as ' jam ' in
 * composed strings); only words listed here are touched, so keep the list to words that are never data.
 * Returns translated files; hashed names (`base.<10 hex>.js`) of changed files get a new hash and every reference in
 * the other files is renamed.
 */
function translate(files, catalog, keep, words) {
  const used = new Set();
  words = words || {};
  const look = core => {
    if (keep && keep.has(core)) return null;
    const en = isText(core) ? catalog[core] : words[core];
    if (typeof en !== 'string' || !en) return null;
    used.add(core);
    return en;
  };
  look.words = words;
  const out = {};
  const rename = {};
  for (const [n, t] of Object.entries(files)) {
    let t2 = t;
    if (isJs(n)) t2 = locale(jsTranslate(t, look));
    else if (isHtml(n)) t2 = htmlMap(t, look, s => locale(jsTranslate(s, look)));
    const hm = /^(.+)\.([0-9a-f]{10})\.(js|css)$/.exec(n);
    if (hm && t2 !== t) rename[n] = `${hm[1]}.${hash(t2)}.${hm[3]}`;
    out[n] = t2;
  }
  const res = {};
  for (const [n, t] of Object.entries(out)) {
    let t2 = t;
    if (!/\.(png|jpg|webp)$/.test(n)) for (const [a, b] of Object.entries(rename)) t2 = t2.split(a).join(b);
    res[rename[n] || n] = t2;
  }
  return { files: res, used, rename };
}

module.exports = { extract, translate, pieces, mapSegments, isText, jsTranslate, htmlMap };

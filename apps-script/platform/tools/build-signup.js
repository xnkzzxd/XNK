'use strict';
// T-3173: the sign-up pages of xnkcoach.id, built into dist/xnkcoach by pt-scheduler/tools/build-xnkcoach.js:
//   /daftar/   five-step coach sign-up (site/daftar.html) calling the engine's _signup route
//   /syarat/   Syarat Layanan        ┐ drafts for the owner (D73); __VERSI__ is the version line on both
//   /privasi/  Kebijakan Privasi     ┘
//   /_taken.json  addresses already used on the hub (hub.json slugs, aliases, storage prefixes), read by the engine so a
//                 new coach can never take a hub coach's address before that coach moves.
// The Turnstile site key is public (repo variable TURNSTILE_SITEKEY); without it Cloudflare's test key is used, which
// passes only against the test secret, so production (real secret in Vault) refuses it.
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', 'site');
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';
const TEST_SITEKEY = '1x00000000000000000000AA';   // Cloudflare's "always passes" test key (visible widget)
const VERSI = '12 Desember 2026 (draf untuk disetujui pemilik)';
const SITEKEY_RE = /^[0-9a-zA-Z_-]{10,64}$/;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fill(html, map) {
  for (const [k, v] of Object.entries(map)) {
    if (!html.includes(k)) continue;
    html = html.split(k).join(v);
  }
  const left = html.match(/__[A-Z_]+__/);
  if (left) throw new Error('build-signup: ' + left[0] + ' tidak terisi.');
  return html;
}

/** { files: { path: text } } for the sign-up pages. opts: engine, sitekey, contact (https / wa.me link), hub (hub.json). */
function signupFiles(opts) {
  const o = opts || {};
  const engine = String(o.engine || ENGINE).replace(/\/?$/, '/');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/xnk-engine\/$/.test(engine)) throw new Error('build-signup: alamat engine tidak valid: ' + engine);
  const sitekey = String(o.sitekey || TEST_SITEKEY);
  if (!SITEKEY_RE.test(sitekey)) throw new Error('build-signup: TURNSTILE_SITEKEY tidak valid.');
  const contact = String(o.contact || '');
  const kontak = /^https:\/\/[^\s"<>]+$/.test(contact)
    ? `<a href="${esc(contact)}" rel="noopener">hubungi XNK Coach</a>`
    : '<a href="/#tanya">halaman tanya jawab XNK Coach</a>';
  const read = n => fs.readFileSync(path.join(SITE, n), 'utf8');
  const map = {
    __BASE_CSS__: read('base.css').trim(),
    __DOC_CSS__: read('doc.css').trim(),
    __ENGINE__: engine + '_signup',
    __SITEKEY__: sitekey,
    __KONTAK__: kontak,
    __VERSI__: esc(VERSI),
  };
  const files = {
    'daftar/index.html': fill(read('daftar.html'), map),
    'syarat/index.html': fill(read('syarat.html'), map),
    'privasi/index.html': fill(read('privasi.html'), map),
  };
  // Taken addresses from the hub (lowercase, sorted, unique). The engine adds its own tables and the reserved words.
  const taken = new Set();
  for (const c of ((o.hub && o.hub.coaches) || [])) {
    for (const s of [c.slug, c.storageSlug].concat(c.aliases || [])) if (s) taken.add(String(s).toLowerCase());
  }
  files['_taken.json'] = JSON.stringify({ slugs: [...taken].sort() }) + '\n';
  return { files };
}

// Phase AM Wave 6 (T-3406): the English Terms, Privacy Policy (GDPR) and Data Processing Agreement, written in English
// (not translated from the Indonesian pages). opts.support = the support email (Zan 24 Dec: Zan's own; it comes from the
// build, repo variable XNK_SUPPORT_EMAIL, never from code), else the hub contact link.
const VERSI_EN = '24 December 2026 (draft for the owner to approve)';
function legalEnFiles(opts) {
  const o = opts || {};
  const mail = String(o.support || '').trim();
  const contact = String(o.contact || '');
  const support = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(mail)
    ? `<a href="mailto:${esc(mail)}">${esc(mail)}</a>`
    : /^https:\/\/[^\s"<>]+$/.test(contact) ? `<a href="${esc(contact)}" rel="noopener">contact XNK Coach</a>` : '<a href="/en/#faq">XNK Coach</a>';
  const read = n => fs.readFileSync(path.join(SITE, n), 'utf8');
  const map = { __BASE_CSS__: read('base.css').trim(), __DOC_CSS__: read('doc.css').trim(), __SUPPORT__: support, __VERSI__: esc(VERSI_EN) };
  return {
    'en/terms/index.html': fill(read('en-terms.html'), map),
    'en/privacy/index.html': fill(read('en-privacy.html'), map),
    'en/dpa/index.html': fill(read('en-dpa.html'), map),
  };
}

module.exports = { signupFiles, legalEnFiles, ENGINE, TEST_SITEKEY, VERSI, VERSI_EN };

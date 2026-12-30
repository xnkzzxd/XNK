// ── T-3700 (Zan 2026-12-25): masuk ke panel dengan passkey ──────────────────────────────────────────────────────
// Sidik jari / wajah / kunci layar perangkat, di samping PIN (PIN tetap cadangan). Hanya panel coach, bukan portal klien.
// Hanya kunci publik yang disimpan (Script Property PASSKEY_<sidik id>, satu per passkey); kunci rahasia tidak pernah
// meninggalkan perangkat. Tiap passkey milik satu login (pemilik atau satu coach) dan terikat versi PIN-nya: PIN diganti =
// semua passkey login itu hilang (Zan: HP hilang cukup ganti PIN).
// Tanda tangan diperiksa mesin Supabase (XnkVerify, platform/adapters/passkey.js); di Apps Script XnkVerify tidak ada,
// jadi fitur ini mati di sana. Mati bawaan: Script Property PASSKEY_ENABLED = 'true' menyalakannya per akun.
const PASSKEY_PREFIX = 'PASSKEY_';
const PASSKEY_MAX = 10;                 // per login
const PASSKEY_CHALLENGE_MS = 5 * 60000;
const PASSKEY_HOSTS = ['coach.xnkcoach.id'];   // alamat bersama semua coach; domain sendiri dari PANEL_URL / SITE_URL
// Asal yang ditulis Android untuk WebView aplikasi kita: SHA-256 kunci rilis (platform/app/android.json), base64url.
const PASSKEY_ANDROID = 'android:apk-key-hash:4qt-bshyvtvxyive2Q3iLJRtFKMwtKkw2_W4zkxB2Jw';

function _passkeyOn_() {
  return typeof XnkVerify === 'function' && PropertiesService.getScriptProperties().getProperty('PASSKEY_ENABLED') === 'true';
}
/** Alamat panel yang boleh memakai passkey (= RP ID). */
function _passkeyHosts_() {
  const p = PropertiesService.getScriptProperties(), out = PASSKEY_HOSTS.slice();
  ['PANEL_URL', 'SITE_URL'].forEach(function(k) {
    const m = /^https:\/\/([a-z0-9.-]+)(?:\/|$)/i.exec(String(p.getProperty(k) || '').trim());
    const host = m ? m[1].toLowerCase() : '';
    if (host && host !== 'app.xnkcoach.id' && out.indexOf(host) === -1) out.push(host);   // app.* = portal klien
  });
  return out;
}

// ── Murni: base64url, CBOR, authenticatorData ──
function _pkB64Bytes_(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', out = [];
  const t = String(s == null ? '' : s).replace(/=+$/, '');
  let buf = 0, bits = 0;
  for (let i = 0; i < t.length; i++) {
    const v = abc.indexOf(t.charAt(i));
    if (v < 0) throw _passkeyError_();
    buf = ((buf << 6) | v) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}
function _pkBytesB64_(b) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out += abc.charAt(n >> 18) + abc.charAt((n >> 12) & 63) + (i + 1 < b.length ? abc.charAt((n >> 6) & 63) : '') + (i + 2 < b.length ? abc.charAt(n & 63) : '');
  }
  return out;
}
function _pkText_(b) {
  return decodeURIComponent(b.map(function(x) { return '%' + ('0' + x.toString(16)).slice(-2); }).join(''));
}
/** Satu nilai CBOR mulai di `at` → {v, at}. Hanya bentuk yang dipakai WebAuthn (panjang pasti). */
function _pkCbor_(b, at, depth) {
  if ((depth || 0) > 6 || at >= b.length) throw _passkeyError_();
  const major = b[at] >> 5, info = b[at] & 31;
  let n = info, i = at + 1;
  if (info >= 24) {
    const size = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : 0;
    if (!size || i + size > b.length) throw _passkeyError_();
    n = 0;
    for (let k = 0; k < size; k++) n = n * 256 + b[i++];
  }
  if (major === 0) return { v: n, at: i };
  if (major === 1) return { v: -1 - n, at: i };
  if (major === 2 || major === 3) {
    if (i + n > b.length) throw _passkeyError_();
    const part = b.slice(i, i + n);
    return { v: major === 2 ? part : _pkText_(part), at: i + n };
  }
  if (major === 4 || major === 5) {
    if (n > 64) throw _passkeyError_();
    const out = major === 4 ? [] : {};
    for (let k = 0; k < n; k++) {
      const a = _pkCbor_(b, i, (depth || 0) + 1);
      i = a.at;
      if (major === 4) { out.push(a.v); continue; }
      const c = _pkCbor_(b, i, (depth || 0) + 1);
      out['k' + String(a.v)] = c.v; i = c.at;   // awalan k: kunci seperti "__proto__" tidak berarti apa-apa
    }
    return { v: out, at: i };
  }
  if (major === 7 && info >= 20 && info <= 22) return { v: info === 21 ? true : info === 20 ? false : null, at: i };
  throw _passkeyError_();
}
/** authenticatorData → {rp (hex), up, uv, count, id, key}. id dan key hanya saat mendaftar. */
function _pkAuthData_(b, wantKey) {
  if (b.length < 37) throw _passkeyError_();
  const out = {
    rp: b.slice(0, 32).map(function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''),
    up: !!(b[32] & 1), uv: !!(b[32] & 4), count: ((b[33] * 256 + b[34]) * 256 + b[35]) * 256 + b[36]
  };
  if (!wantKey) return out;
  if (!(b[32] & 64) || b.length < 55) throw _passkeyError_();
  const len = b[53] * 256 + b[54];
  if (!len || len > 1023 || b.length < 55 + len) throw _passkeyError_();
  out.id = _pkBytesB64_(b.slice(55, 55 + len));
  out.key = _pkJwk_(_pkCbor_(b, 55 + len, 0).v);
  return out;
}
/** Kunci publik COSE → JWK. Hanya ES256 (HP, Mac) dan RS256 (Windows Hello lama). */
function _pkJwk_(c) {
  if (c && c.k1 === 2 && c.k3 === -7 && c['k-1'] === 1 && Array.isArray(c['k-2']) && c['k-2'].length === 32 && Array.isArray(c['k-3']) && c['k-3'].length === 32) {
    return { kty: 'EC', crv: 'P-256', x: _pkBytesB64_(c['k-2']), y: _pkBytesB64_(c['k-3']) };
  }
  if (c && c.k1 === 3 && c.k3 === -257 && Array.isArray(c['k-1']) && c['k-1'].length >= 256 && c['k-1'].length <= 512 && Array.isArray(c['k-2']) && c['k-2'].length <= 4) {
    return { kty: 'RSA', n: _pkBytesB64_(c['k-1']), e: _pkBytesB64_(c['k-2']) };
  }
  throw _passkeyError_();
}
function _passkeyError_() { return new Error('Passkey tidak dikenali. Masuk dengan PIN.'); }

// ── Tantangan: ditandatangani server, tanpa simpanan (halaman login terbuka untuk siapa saja) ──
function _passkeyChallenge_(purpose) {
  const body = (Date.now() + PASSKEY_CHALLENGE_MS).toString(36) + '.' + Utilities.getUuid().replace(/-/g, '');
  return body + '.' + _sign_('passkey|' + purpose + '|' + body);
}
/** Potongan acak tantangan itu bila sah dan belum lewat 5 menit, kalau tidak ''. */
function _passkeyChallengeOk_(purpose, challenge) {
  const p = String(challenge || '').split('.');
  if (p.length !== 3 || !_safeEqual_(_sign_('passkey|' + purpose + '|' + p[0] + '.' + p[1]), p[2])) return '';
  return parseInt(p[0], 36) > Date.now() ? p[1] : '';
}
/** Periksa clientDataJSON; mengembalikan potongan acak tantangan. */
function _passkeyClient_(clientB64, type, purpose) {
  let c = null;
  try { c = JSON.parse(_pkText_(_pkB64Bytes_(clientB64))); } catch (e) { throw _passkeyError_(); }
  if (!c || c.type !== type || c.crossOrigin === true) throw _passkeyError_();
  const origin = String(c.origin || '');
  if (origin !== PASSKEY_ANDROID && !_passkeyHosts_().some(function(x) { return origin === 'https://' + x; })) throw _passkeyError_();
  let ch = '';
  try { ch = _pkText_(_pkB64Bytes_(c.challenge)); } catch (e) { throw _passkeyError_(); }
  const nonce = _passkeyChallengeOk_(purpose, ch);
  if (!nonce) throw new Error('Waktu habis. Coba lagi.');
  return { nonce: nonce, origin: origin };
}
/** Passkey dibuat untuk alamat kita, dan perangkat memeriksa orangnya (sidik jari, wajah, atau kunci layar). */
function _passkeyDevice_(auth, origin) {
  const host = _passkeyHosts_().filter(function(x) { return _safeEqual_(_sha256Hex_(x), auth.rp); })[0];
  if (!host || (origin !== PASSKEY_ANDROID && origin !== 'https://' + host) || !auth.up || !auth.uv) throw _passkeyError_();
  return host;
}

// ── Simpanan ──
function _passkeyKey_(id) { return PASSKEY_PREFIX + _sha256Hex_('passkey-id:' + id).slice(0, 24); }
/** Versi PIN login itu sekarang ('' = pemilik), atau null bila login itu sudah tidak ada. */
function _passkeyPinVersion_(coachId) { return coachId ? _coachPinVersion_(coachId) : _adminPinVersion_(); }
/** Passkey yang masih berlaku; coachId undefined = semua login. */
function _passkeysOf_(coachId) {
  const all = PropertiesService.getScriptProperties().getProperties(), ver = {};
  return Object.keys(all).filter(function(k) { return /^PASSKEY_[0-9a-f]{24}$/.test(k); }).map(function(k) {
    try { return JSON.parse(all[k]); } catch (e) { return null; }
  }).filter(function(p) {
    if (!p || (coachId !== undefined && p.c !== coachId)) return false;
    if (!(p.c in ver)) ver[p.c] = _passkeyPinVersion_(p.c);
    return !!ver[p.c] && p.v === ver[p.c];
  });
}
/** PIN login itu diganti atau dihapus: passkey-nya dibuang (juga supaya PIN lama yang dipakai lagi tidak menghidupkannya). */
function _passkeysDrop_(coachId) {
  const props = PropertiesService.getScriptProperties(), all = props.getProperties();
  Object.keys(all).forEach(function(k) {
    if (!/^PASSKEY_[0-9a-f]{24}$/.test(k)) return;
    let p = null;
    try { p = JSON.parse(all[k]); } catch (e) {}
    if (!p || p.c === coachId) props.deleteProperty(k);
  });
}
function _passkeyView_(p) { return { id: _passkeyKey_(p.id).slice(PASSKEY_PREFIX.length), name: p.n, host: p.h, at: p.at, last: p.last || 0 }; }

/** Untuk getAdminBootstrap: null = mati; n = jumlah passkey login ini. */
function _passkeyInfo_() {
  return _passkeyOn_() && !_scopeGizi_() ? { hosts: _passkeyHosts_(), n: _passkeysOf_(_scopeCoach_()).length } : null;
}

// ── Fungsi yang dipanggil browser ──
/** Halaman login: tampilkan tombol passkey? Publik; tanpa daftar passkey, hanya ada / tidak. */
function getPasskeyLogin() {
  if (!_passkeyOn_() || !_passkeysOf_().length) return { on: false };
  return { on: true, hosts: _passkeyHosts_(), challenge: _passkeyChallenge_('login') };
}

/** Masuk dengan passkey: jawaban yang sama dengan adminLogin. */
function passkeyLogin(res) {
  if (!_passkeyOn_()) throw _passkeyError_();
  const r = res && typeof res === 'object' ? res : {}, id = String(r.id || '');
  const client = _passkeyClient_(r.client, 'webauthn.get', 'login');
  const auth = _pkAuthData_(_pkB64Bytes_(r.auth), false);
  const host = _passkeyDevice_(auth, client.origin);
  const key = _passkeysOf_().filter(function(p) { return p.id === id && p.h === host; })[0];
  const coach = key && key.c ? _coachById_(key.c) : null;
  if (!key || (key.c && (!coach || !coach.aktif))) throw _passkeyError_();
  if (!XnkVerify({ key: key.k, sig: String(r.sig || ''), auth: String(r.auth), client: String(r.client) })) throw _passkeyError_();
  if (key.sc && auth.count && auth.count <= key.sc) throw _passkeyError_();   // hitungan mundur = passkey disalin
  const cache = CacheService.getScriptCache(), used = 'pk:' + client.nonce;
  if (cache.get(used)) throw new Error('Waktu habis. Coba lagi.');
  cache.put(used, '1', Math.ceil(PASSKEY_CHALLENGE_MS / 1000) + 60);
  key.sc = auth.count; key.last = Date.now();
  PropertiesService.getScriptProperties().setProperty(_passkeyKey_(key.id), JSON.stringify(key));
  const body = { r: 'admin', v: key.v, exp: Date.now() + _numProp_('ADMIN_SESSION_DAYS', ADMIN_SESSION_DAYS) * 86400000 };
  if (!coach) return { token: _issueToken_(body) };
  return { token: _issueToken_(Object.assign({ c: String(coach.id) }, body)), me: { role: 'coach', coachId: String(coach.id), name: coach.name } };
}

/** Passkey login ini + bahan untuk menambah yang baru. */
function getPasskeys(token) {
  requireAdmin_(token);
  if (!_passkeyOn_()) return { on: false, list: [] };
  const cid = _scopeCoach_(), mine = _passkeysOf_(cid), coach = cid ? _coachById_(cid) : null;
  return {
    on: true, hosts: _passkeyHosts_(), list: mine.map(_passkeyView_).sort(function(a, b) { return b.at - a.at; }),
    max: PASSKEY_MAX, challenge: _passkeyChallenge_('add|' + cid + '|' + _passkeyPinVersion_(cid)),
    have: mine.map(function(p) { return p.id; }),
    user: { id: _sign_('passkey-user|' + cid).slice(0, 32), name: coach ? coach.name : 'Pemilik' }
  };
}

/** Simpan passkey yang baru dibuat perangkat ini. */
function addPasskey(token, res) {
  requireAdmin_(token);
  if (!_passkeyOn_()) throw new Error('Passkey belum aktif di akun ini.');
  const cid = _scopeCoach_(), ver = _passkeyPinVersion_(cid), r = res && typeof res === 'object' ? res : {};
  const client = _passkeyClient_(r.client, 'webauthn.create', 'add|' + cid + '|' + ver);
  const att = _pkCbor_(_pkB64Bytes_(r.att), 0, 0).v;
  if (!att || !Array.isArray(att.kauthData)) throw _passkeyError_();
  const auth = _pkAuthData_(att.kauthData, true), host = _passkeyDevice_(auth, client.origin);
  return _locked_(function() {
    const mine = _passkeysOf_(cid), props = PropertiesService.getScriptProperties(), k = _passkeyKey_(auth.id);
    if (props.getProperty(k) && !mine.some(function(p) { return p.id === auth.id; })) throw _passkeyError_();
    if (mine.length >= PASSKEY_MAX && !mine.some(function(p) { return p.id === auth.id; })) throw new Error('Sudah ada ' + PASSKEY_MAX + ' passkey. Hapus satu dulu.');
    const rec = { id: auth.id, k: auth.key, c: cid, v: ver, h: host, n: String(r.name || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Perangkat', at: Date.now(), sc: auth.count };
    props.setProperty(k, JSON.stringify(rec));
    return { status: 'success', list: _passkeysOf_(cid).map(_passkeyView_).sort(function(a, b) { return b.at - a.at; }) };
  });
}

/** Hapus satu passkey milik login ini. */
function removePasskey(token, id) {
  requireAdmin_(token);
  const cid = _scopeCoach_();
  return _locked_(function() {
    const hit = _passkeysOf_(cid).filter(function(p) { return _passkeyView_(p).id === String(id); })[0];
    if (hit) PropertiesService.getScriptProperties().deleteProperty(_passkeyKey_(hit.id));
    return { status: 'success', list: _passkeysOf_(cid).map(_passkeyView_).sort(function(a, b) { return b.at - a.at; }) };
  });
}

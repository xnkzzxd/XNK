'use strict';
// Membangun situs hub xnk.web.id: satu situs, banyak coach.
//   node apps-script/xnk-library/tools/build-hub.js <outDir> --config hub.json
// hub.json: { "contactUrl": "https://wa.me/…" (opsional), "instagramUrl": "https://instagram.com/…" (opsional, T-2265), "coaches": [ { "slug": "claudia", "brand": "Claudia Fit", "exec": "https://script.google.com/macros/s/…/exec" } ] }
// Hasil:
//   /index.html, /404.html, /img/    landing XNK (hub-site/; gambar dari tools/hub-shots.js; harga dari tools/hub-harga.js)
//   /robots.txt, /sitemap.xml        T-2265: halaman depan + halaman info coach aktif untuk mesin pencari
//   /<slug>/                         panel coach (PIN)
//   /<slug>/klien/                   portal klien
//   /<alias>/, /<alias>/klien/, /<alias>/info/   T-2243: slug lama coach yang ganti nama → halaman pengalih ke slug baru
//   coach dengan "inactive": true (T-2252, coach keluar): /<slug>/, /<slug>/klien/, /<slug>/info/ = halaman kecil
//   "Situs coach ini tidak aktif lagi" (CSP ketat, noindex, tanpa aplikasi) + worker pembersih di alamat worker lama
//   coach dengan "moved": {app, exec} (Fase V T-3140, sudah pindah ke app.xnkcoach.id): /<slug>/ dan /<slug>/klien/ =
//   halaman pengalih yang membawa login dan simpanan yang belum terkirim (hanya milik coach ini), worker pembersih di
//   alamat worker lama; /<slug>/info/ tetap, datanya dari mesin baru
// Setiap coach memakai halaman yang sama dengan xnk.my.id (build-tenant.js → build-static.js produksi), memanggil
// /exec miliknya sendiri. Karena semua coach satu domain, setiap halaman diberi awalan penyimpanan per slug
// (hub-site/storage-prefix.js, inline) dan service worker diberi awalan cache yang tidak bisa saling menghapus.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tenant = require('./build-tenant');
const harga = require('./hub-harga');

const HERE = path.join(__dirname, '..');
const SITE = path.join(HERE, 'hub-site');

// Kata yang dipakai sistem atau mudah menipu; dan nama berkas di akar situs.
const RESERVED = ['_hub', '_lib', '_app', 'adminxnk', 'konten', 'admin', 'api', 'app', 'klien', 'demo', 'l', 'login', 'daftar', 'masuk', 'assets', 'static', 'www', 'xnk', 'hub',
  'index', '404', 'cname', 'img', 'fonts', 'coach', 'coaches', 'support', 'help', 'bantuan', 'legacy', 'next', 'personal-trainer', 'cari', 'kota', 'kalender', 'aplikasi', 'fitur', 'features', 'tentang', 'artikel'];
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
// T-2243: nama secret clasp coach (CLASP_<SLUG>); disimpan di hub.json saat slug diganti supaya secret lama tetap dipakai.
const SECRET_RE = /^CLASP_[A-Z0-9_]{3,40}$/;
const HUB_ORIGIN = 'https://xnk.web.id';
// T-2242: warna aksen coach = tujuh pilihan portal Fase X (pt-scheduler/parts/theme/05-portal-x.part; 'hitam' = tanpa).
// Nilai disalin dari sana (dicek tests/hub.test.js): [terang --accent, --on-accent, gelap --accent, --on-accent, --accent-on-ink].
const ACCENTS = {
  biru: ['#1d4ed8', '#ffffff', '#60a5fa', '#0b0b0b', '#60a5fa'],
  hijau: ['#15803d', '#ffffff', '#4ade80', '#0b0b0b', '#4ade80'],
  toska: ['#0f766e', '#ffffff', '#2dd4bf', '#0b0b0b', '#2dd4bf'],
  ungu: ['#6d28d9', '#ffffff', '#a78bfa', '#0b0b0b', '#a78bfa'],
  pink: ['#be185d', '#ffffff', '#f472b6', '#0b0b0b', '#f472b6'],
  oranye: ['#c2410c', '#ffffff', '#fb923c', '#0b0b0b', '#fb923c'],
};
const ACCENT_NAMES = ['hitam'].concat(Object.keys(ACCENTS));
const LOGO_MAX = 200 * 1024;
const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Pesan galat (Indonesia) untuk satu slug, atau '' bila boleh dipakai. */
function slugError(slug) {
  const s = String(slug == null ? '' : slug);
  if (!SLUG_RE.test(s) || /--/.test(s)) return `Slug "${s}" tidak valid: huruf kecil, angka dan tanda hubung, 3 sampai 30 karakter, tanpa spasi, tidak diawali atau diakhiri tanda hubung.`;
  if (RESERVED.includes(s)) return `Slug "${s}" dipakai sistem; pilih nama lain.`;
  return '';
}

/** Jenis gambar dari isi berkas (bukan dari nama): 'png' | 'jpeg' | 'webp' | ''. */
function imageKind(b) {
  if (b.length >= 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return '';
}

/** Lebar × tinggi dari kepala berkas (untuk "sizes" di manifest); null bila tidak terbaca. */
function imageSize(b, kind) {
  try {
    if (kind === 'png') return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (kind === 'webp') {
      const f = b.toString('latin1', 12, 16);
      if (f === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      if (f === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
      if (f === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    }
    if (kind === 'jpeg') {
      for (let i = 2; i + 9 < b.length;) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch (e) {}
  return null;
}

// T-2258: tempat latihan coach (publik): satu nama tempat + kota, tampil di halaman depan hub dan halaman info.
const PLACE_MAX = { name: 60, city: 40 };
/**
 * Rapikan { name, city } (spasi dirapatkan). Kembalikan { place } (null = tanpa tempat) atau { error } (pesan Indonesia).
 * Sama dengan cleanPlace_ di xnk-pusat/src/Pusat.gs (dicek tests).
 */
function cleanPlace(p) {
  if (p == null || p === '') return { place: null };
  if (typeof p !== 'object' || Array.isArray(p)) return { error: 'place harus berisi { "name": nama tempat, "city": kota }.' };
  const t = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const name = t(p.name), city = t(p.city);
  if (!name && !city) return { place: null };
  for (const [k, v, label] of [['name', name, 'Nama tempat'], ['city', city, 'Kota']]) {
    if (/[\u0000-\u001f\u007f<>]/.test(v)) return { error: `${label} tidak boleh berisi tanda < > atau karakter kontrol.` };
    if (v.length > PLACE_MAX[k]) return { error: `${label} paling panjang ${PLACE_MAX[k]} karakter.` };
  }
  if (!name || !city) return { error: "Isi nama tempat dan kota (mis. Gold's Gym Kemang, Jakarta Selatan)." };
  return { place: { name, city } };
}

/** T-2242: periksa logo coach (berkas di repo hub). Kembalikan { ext, type, body, size, sig }. */
function readLogo(rel, baseDir, slug) {
  const where = `hub.json, "${slug}": logo "${rel}"`;
  if (!/^[A-Za-z0-9._\/-]{1,120}$/.test(rel) || /\\/.test(rel) || rel.startsWith('/') || rel.split('/').some(x => x === '..' || x === '.' || x === ''))
    throw new Error(`${where} tidak valid: tulis jalur berkas di repo hub, mis. logo/${slug}.png (huruf, angka, titik, tanda hubung, garis miring; tanpa "..").`);
  const ext = (rel.match(/\.([a-z]+)$/i) || ['', ''])[1].toLowerCase();
  if (ext === 'svg') throw new Error(`${where}: SVG tidak boleh dipakai (bisa berisi skrip). Pakai PNG, JPEG atau WebP.`);
  if (!LOGO_TYPES[ext]) throw new Error(`${where}: jenis berkas harus .png, .jpg, .jpeg atau .webp.`);
  const file = path.join(baseDir, rel);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`${where} tidak ditemukan di repo hub. Unggah dulu berkasnya (Add file → Upload files), lalu jalankan lagi.`);
  const body = fs.readFileSync(file);
  if (body.length > LOGO_MAX) throw new Error(`${where} terlalu besar (${Math.ceil(body.length / 1024)} KB); maksimal 200 KB. Perkecil gambarnya dulu.`);
  const kind = imageKind(body);
  if (/^\s*</.test(body.toString('latin1', 0, 64))) throw new Error(`${where} berisi teks/SVG, bukan gambar. Pakai PNG, JPEG atau WebP.`);
  if (!kind) throw new Error(`${where} bukan gambar PNG, JPEG atau WebP yang utuh.`);
  if (LOGO_TYPES[ext] !== LOGO_TYPES[kind === 'jpeg' ? 'jpg' : kind]) throw new Error(`${where}: isi berkas ${kind.toUpperCase()}, tetapi namanya .${ext}. Samakan nama dengan jenisnya.`);
  return { ext: kind === 'jpeg' ? 'jpg' : kind, type: LOGO_TYPES[ext], body, size: imageSize(body, kind), sig: crypto.createHash('sha256').update(body).digest('hex').slice(0, 10) };
}

/**
 * Periksa hub.json; lempar galat Indonesia pertama yang ditemukan.
 * opts.baseDir = folder repo hub (tempat hub.json), untuk berkas logo; bawaan = folder kerja.
 */
function readHub(cfg, opts) {
  const baseDir = (opts && opts.baseDir) || process.cwd();
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.coaches)) throw new Error('hub.json: "coaches" harus berupa daftar.');
  const contact = String(cfg.contactUrl || '').trim();
  if (contact && !/^https:\/\/[^\s'"<>\\]+$/.test(contact)) throw new Error('hub.json: "contactUrl" harus link https:// tanpa spasi.');
  // T-2234: link /exec XNK HQ untuk xnk.web.id/adminxnk (bukan rahasia; login tetap PIN pemilik).
  const pusat = String(cfg.pusatUrl || '').trim();
  // T-3177: XNK HQ di Apps Script (/exec) atau di mesin Supabase (…supabase.co/functions/v1/xnk-engine/hq).
  if (pusat && !PUSAT_URL_RE.test(pusat)) throw new Error('hub.json: "pusatUrl" harus link /exec Apps Script XNK HQ atau mesin Supabase …/xnk-engine/hq.');
  // T-2240: kunci publik VAPID seluruh hub (satu origin = satu pasang kunci); kunci privat hanya di secret repo hub.
  const vapid = String(cfg.vapidPublic == null ? '' : cfg.vapidPublic).trim();
  if (vapid && !VAPID_RE.test(vapid)) throw new Error('hub.json: "vapidPublic" harus kunci publik VAPID (base64url, 87 karakter, diawali B). Jalankan workflow Push XNK aksi "kunci".');
  const instagram = String(cfg.instagramUrl == null ? '' : cfg.instagramUrl).trim();
  if (instagram && !IG_RE.test(instagram)) throw new Error('hub.json: "instagramUrl" harus link profil https://instagram.com/<nama> (huruf, angka, titik, garis bawah).');
  const seen = new Set();
  const coaches = cfg.coaches.map((c, i) => {
    const slug = String(c && c.slug || '').trim();
    const err = slugError(slug);
    if (err) throw new Error(`hub.json, coach ke-${i + 1}: ${err}`);
    if (seen.has(slug)) throw new Error(`hub.json: slug "${slug}" dipakai dua kali.`);
    seen.add(slug);
    let conf;
    // Coach dengan situs sendiri (url) boleh memakai /exec aplikasi xnk.my.id; hanya halaman info yang memanggilnya.
    if (c.url) {
      const ex = String(c.exec || '').trim(), br = String(c.brand || '').trim();
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(ex)) throw new Error(`hub.json, "${slug}": exec harus link /exec Apps Script.`);
      if (!br || br.length > 60) throw new Error(`hub.json, "${slug}": nama usaha wajib (maks. 60 huruf).`);
      conf = { exec: ex, brand: br };
    } else try { conf = tenant.readConfig({ exec: c.exec, brand: c.brand }); } catch (e) { throw new Error(`hub.json, "${slug}": ${e.message.replace(/^config\.json: /, '')}`); }
    // T-2230: ID proyek Apps Script dan deployment coach (bukan rahasia) untuk workflow "Coach XNK" (coach-ops.js).
    const out = { slug, brand: conf.brand, exec: conf.exec };
    for (const k of ['scriptId', 'deploymentId']) {
      if (c[k] == null || c[k] === '') continue;
      if (!/^[A-Za-z0-9_-]{20,120}$/.test(String(c[k]))) throw new Error(`hub.json, "${slug}": ${k} tidak valid.`);
      out[k] = String(c[k]);
    }
    if (out.deploymentId && !conf.exec.includes('/s/' + out.deploymentId + '/exec')) throw new Error(`hub.json, "${slug}": deploymentId tidak cocok dengan link /exec.`);
    // T-2242: warna aksen dan logo (keduanya boleh kosong).
    const accent = String(c.accent == null ? '' : c.accent).trim().toLowerCase();
    if (accent && !ACCENT_NAMES.includes(accent)) throw new Error(`hub.json, "${slug}": warna "${accent}" tidak dikenal; pilih ${ACCENT_NAMES.slice(0, -1).join(', ')}, atau ${ACCENT_NAMES[ACCENT_NAMES.length - 1]}.`);
    // Fase AF: logo, warna dan tanpa "Didukung XNK" hanya dengan Setup Custom lunas (customBrand: true, ditulis XNK HQ).
    // false = keduanya diabaikan; tidak ada = coach lama (tetap seperti sekarang, belum diatur HQ).
    if (c.customBrand != null && typeof c.customBrand !== 'boolean') throw new Error(`hub.json, "${slug}": customBrand harus true atau false.`);
    const brandOk = c.customBrand !== false;
    if (c.customBrand === true) out.customBrand = true;
    if (brandOk && accent && accent !== 'hitam') out.accent = accent;
    const logo = String(c.logo == null ? '' : c.logo).trim();
    if (brandOk && logo) { out.logo = logo; out.logoFile = readLogo(logo, baseDir, slug); }
    const pl = cleanPlace(c.place);
    if (pl.error) throw new Error(`hub.json, "${slug}": ${pl.error}`);
    if (pl.place) out.place = pl.place;
    // T-2243: slug lama (alamat yang masih dialihkan), awalan penyimpanan (tetap saat slug diganti) dan secret clasp.
    if (c.aliases != null && !Array.isArray(c.aliases)) throw new Error(`hub.json, "${slug}": aliases harus berupa daftar slug lama.`);
    const aliases = (c.aliases || []).map(a => String(a == null ? '' : a).trim());
    for (const a of aliases) {
      const e = slugError(a);
      if (e) throw new Error(`hub.json, "${slug}": alamat lama ${e.charAt(0).toLowerCase() + e.slice(1)}`);
      if (a === slug) throw new Error(`hub.json, "${slug}": alamat lama tidak boleh sama dengan slug-nya sendiri.`);
    }
    if (aliases.length) out.aliases = aliases;
    const store = c.storageSlug == null || c.storageSlug === '' ? slug : String(c.storageSlug).trim();
    if (!SLUG_RE.test(store) || /--/.test(store)) throw new Error(`hub.json, "${slug}": storageSlug "${store}" tidak valid.`);
    out.storageSlug = store;
    if (c.secret != null && c.secret !== '') {
      if (!SECRET_RE.test(String(c.secret))) throw new Error(`hub.json, "${slug}": secret harus nama secret repo hub berbentuk CLASP_NAMA (huruf besar, angka, garis bawah).`);
      out.secret = String(c.secret);
    }
    // T-2252: coach keluar = situs tidak aktif (halaman pemberitahuan saja, tanpa aplikasi). Hanya true/false.
    if (c.inactive != null && c.inactive !== true && c.inactive !== false) throw new Error(`hub.json, "${slug}": inactive harus true atau false.`);
    if (c.inactive === true) out.inactive = true;
    // Fase V (T-3140): coach yang sudah pindah ke mesin baru. app = alamat panelnya (portal = app + 'klien/'),
    // exec = mesin Supabase coach itu (halaman info membaca data dari sana).
    if (c.moved != null) {
      const m = c.moved || {};
      const app = String(m.app || '').trim(), ex = String(m.exec || '').trim();
      if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/([a-z0-9-]+\/)?$/.test(app)) throw new Error(`hub.json, "${slug}": moved.app harus alamat panel baru, mis. https://app.xnkcoach.id/${slug}/ atau domain coach sendiri https://<domain>/.`);
      if (!MOVED_EXEC_RE.test(ex)) throw new Error(`hub.json, "${slug}": moved.exec harus alamat mesin baru https://<ref>.supabase.co/functions/v1/xnk-engine/<coach>.`);
      out.moved = { app, exec: ex };
    }
    // Coach dengan situs sendiri (mis. pemilik: book.xnkbooking.my.id): hanya halaman info + pengalih di hub, tanpa aplikasi.
    if (c.url != null && c.url !== '') {
      const u = String(c.url).trim();
      if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s'"<>\\]*)?$/i.test(u)) throw new Error(`hub.json, "${slug}": url harus link https:// situs coach.`);
      out.url = u;
      // klienUrl = /<slug>/klien/, panelUrl = /<slug>/, infoUrl = /<slug>/info/ (alih langsung; tanpa = halaman info hub).
      for (const k of ['klienUrl', 'panelUrl', 'infoUrl']) {
        if (c[k] == null || c[k] === '') continue;
        const v = String(c[k]).trim();
        if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s'"<>\\]*)?$/i.test(v)) throw new Error(`hub.json, "${slug}": ${k} harus link https://.`);
        out[k] = v;
      }
    }
    return out;
  });
  // Satu nama di alamat hanya untuk satu tujuan: slug dan alamat lama semua coach tidak boleh bertabrakan.
  const owner = {};
  for (const c of coaches) {
    for (const n of [c.slug].concat(c.aliases || [])) {
      if (owner[n] != null) throw new Error(`hub.json: "${n}" dipakai dua kali (${owner[n] === c.slug ? 'coach "' + c.slug + '"' : 'coach "' + owner[n] + '" dan "' + c.slug + '"'}); slug dan alamat lama harus unik.`);
      owner[n] = c.slug;
    }
  }
  // Awalan penyimpanan dua coach tidak boleh sama: login dan salinan offline mereka akan bercampur.
  const stores = {};
  for (const c of coaches) {
    if (stores[c.storageSlug]) throw new Error(`hub.json: storageSlug "${c.storageSlug}" dipakai "${stores[c.storageSlug]}" dan "${c.slug}"; login klien kedua coach akan bercampur.`);
    stores[c.storageSlug] = c.slug;
  }
  const execs = coaches.map(c => c.exec);
  const dup = execs.find((e, i) => execs.indexOf(e) !== i);
  if (dup) throw new Error('hub.json: dua coach memakai link /exec yang sama; setiap coach harus punya spreadsheet sendiri.');
  if (pusat && execs.includes(pusat)) throw new Error('hub.json: "pusatUrl" tidak boleh sama dengan /exec coach.');
  // 2026-12-16 (HQ wave 4): the owner's dashboard moved to xnkcoach.id; with "adminUrl" the old /adminxnk/ only forwards there.
  const admin = String(cfg.adminUrl || '').trim();
  if (admin && !/^https:\/\/([a-z0-9-]+\.)*xnkcoach\.id\/adminxnk\/$/.test(admin)) throw new Error('hub.json: "adminUrl" harus https://xnkcoach.id/adminxnk/ (atau subdomain xnkcoach.id).');
  return { contact, coaches, pusat, vapid, instagram, admin };
}

const VAPID_RE = /^B[A-Za-z0-9_-]{86}$/;
/** New address of a moved coach's page (sub '' = panel, 'klien/' = portal); hub-verify.js checks against the same rule.
 * Owner 2026-12-16: panels on app.xnkcoach.id moved to coach.xnkcoach.id; the portal stays on app.xnkcoach.id. */
const movedTo = (c, sub) => sub ? c.moved.app + sub : c.moved.app.replace(/^https:\/\/app\.xnkcoach\.id\//, 'https://coach.xnkcoach.id/');
const MOVED_EXEC_RE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/xnk-engine\/[a-z0-9-]{2,40}$/;

/**
 * Fase V (T-3140): berkas coach yang sudah pindah. /<slug>/ dan /<slug>/klien/ = halaman pengalih (build-redirect.js,
 * CSP ketat bersidik, noindex): login, antrean simpan, draf latihan dan antrean makan coach ini (awalan penyimpanan
 * <storageSlug>:) dibawa di #handoff ke alamat baru; worker lama di cakupan /<slug>/ dan cache xnk-page-<storageSlug>~
 * saja yang dilepas, coach lain tidak tersentuh. Alamat worker lama = worker pembersih (hub-site/inactive-sw.js).
 * /<slug>/info/ tetap (data dari mesin baru, tombol daftar ke portal baru).
 */
function movedFiles(c) {
  const R = require(path.join(HERE, '..', 'pt-scheduler', 'tools', 'build-redirect.js'));
  const out = {};
  const tpl = fs.readFileSync(path.join(SITE, 'inactive-sw.js'), 'utf8');
  for (const [sub, kind] of [['', 'panel'], ['klien/', 'klien']]) {
    const to = movedTo(c, sub);
    const page = R.redirectPage({ to, prefix: c.storageSlug + ':', scope: '/' + c.slug + '/', caches: 'xnk-page-' + c.storageSlug + '~', brand: c.brand })
      .replace('<head>', '<head>\n');
    out[`${c.slug}/${sub}index.html`] = cspStatic(page);
    const sw = tpl.replace('var PREFIX = __PREFIX__;', 'var PREFIX = ' + JSON.stringify('xnk-page-' + c.storageSlug + '~' + kind + '~') + ';');
    if (/__[A-Z]+__/.test(sw)) throw new Error('build-hub: penanda tersisa di inactive-sw.js');
    out[`${c.slug}/${sub}sw-app.js`] = sw;
  }
  out[c.slug + '/info/index.html'] = infoPage(c);
  if (c.logoFile) out[`${c.slug}/logo.${c.logoFile.ext}`] = c.logoFile.body;
  else out[c.slug + '/icon.svg'] = tenant.iconSvg(c.brand);
  return out;
}
// T-2265: profil Instagram pemilik (opsional) di halaman depan; form daftar hanya bila contactUrl = wa.me/<nomor>.
const IG_RE = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/;
const WA_RE = /^https:\/\/wa\.me\/\d{8,15}$/;

/**
 * T-2252: berkas coach yang tidak aktif lagi (coach keluar). /<slug>/, /<slug>/klien/ dan /<slug>/info/ = halaman kecil
 * "Situs coach ini tidak aktif lagi" (CSP ketat bersidik, noindex, tanpa aplikasi dan tanpa /exec coach), dengan tombol
 * kontak pengelola (contactUrl) dan halaman depan. Skrip inline satu-satunya melepas service worker lama di cakupan coach
 * ini. /<slug>/sw-app.js dan /<slug>/klien/sw-app.js = worker pembersih (hub-site/inactive-sw.js): HP yang masih punya
 * worker aplikasi lama menggantinya, cache halaman coach dihapus, worker dilepas, jendela dimuat ulang.
 */
function inactiveFiles(c, contact) {
  const out = {};
  const tpl = fs.readFileSync(path.join(SITE, 'inactive-sw.js'), 'utf8');
  const btn = contact ? `<a class="btn" href="${esc(contact)}" rel="noopener">Hubungi pengelola XNK</a>` : '';
  // Lepas worker lama di cakupan /<slug>/ dan hapus cache halaman coach ini (awalan xnk-page-<storageSlug>~; "~" tidak ada
  // di slug, jadi cache coach lain yang namanya berawalan sama tidak ikut).
  const unreg = `try{navigator.serviceWorker&&navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){if(r.scope.indexOf(location.origin+${JSON.stringify('/' + c.slug + '/')})===0)r.unregister();});});}catch(e){}` +
    `try{window.caches&&caches.keys().then(function(ks){ks.forEach(function(k){if(k.indexOf(${JSON.stringify('xnk-page-' + c.storageSlug + '~')})===0)caches.delete(k);});});}catch(e){}`;
  const page = ['<!doctype html>', '<html lang="id">', '<head>',
    '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">', '<meta name="robots" content="noindex">',
    `<title>${esc(c.brand)} · tidak aktif</title>`, '<link rel="icon" href="/img/logo-64.png">',
    '<style>:root{--bg:#fafaf9;--fg:#0b0b0b;--mut:#5f5f5b;--ink:#0b0b0b;--on-ink:#fff;--line:#e6e6e3}@media (prefers-color-scheme:dark){:root{--bg:#0b0b0b;--fg:#f5f5f3;--mut:#a3a39e;--ink:#f5f5f3;--on-ink:#0b0b0b;--line:#2a2a28}}' +
    'body{margin:0;background:var(--bg);color:var(--fg);font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{max-width:30rem;margin:0 auto;padding:4rem 1rem calc(2rem + env(safe-area-inset-bottom))}' +
    'h1{font-size:1.6rem;line-height:1.25;margin:0 0 .75rem}p{color:var(--mut);margin:0 0 1.25rem}.who{color:var(--fg);font-weight:600;margin-bottom:.4rem;overflow-wrap:anywhere}' +
    '.acts{display:flex;flex-wrap:wrap;gap:.6rem}.btn{display:inline-flex;align-items:center;min-height:2.9rem;padding:.6rem 1.1rem;border-radius:.8rem;background:var(--ink);color:var(--on-ink);font-weight:600;text-decoration:none}' +
    '.btn.ghost{background:transparent;color:var(--fg);border:1px solid var(--line)}</style>',
    `<script>${unreg}</script>`,
    '</head>', '<body>', '<main>',
    `<p class="who">${esc(c.brand)} · xnk.web.id/${esc(c.slug)}</p>`,
    '<h1>Situs coach ini tidak aktif lagi</h1>',
    '<p>Coach ini sudah tidak memakai XNK, jadi aplikasi booking, latihan dan progres di alamat ini tidak bisa dibuka lagi. Untuk pertanyaan tentang sesi atau data Anda, hubungi coach Anda langsung atau pengelola XNK.</p>',
    `<div class="acts">${btn}<a class="btn${btn ? ' ghost' : ''}" href="/?hub">Ke halaman depan XNK</a></div>`,
    '</main>', '</body>', '</html>', ''].join('\n');
  const html = cspStatic(page);
  for (const sub of ['', 'klien/', 'info/']) out[`${c.slug}/${sub}index.html`] = html;
  for (const [sub, kind] of [['', 'panel'], ['klien/', 'klien']]) {
    if (tpl.split('var PREFIX = __PREFIX__;').length !== 2) throw new Error('build-hub: baris "var PREFIX = __PREFIX__;" harus ada tepat sekali di inactive-sw.js');
    const sw = tpl.replace('var PREFIX = __PREFIX__;', 'var PREFIX = ' + JSON.stringify('xnk-page-' + c.storageSlug + '~' + kind + '~') + ';');
    if (/__[A-Z]+__/.test(sw)) throw new Error('build-hub: penanda tersisa di inactive-sw.js');
    out[`${c.slug}/${sub}sw-app.js`] = sw;
  }
  return out;
}

/**
 * T-2243: berkas untuk alamat lama coach yang ganti slug. Untuk setiap alias: halaman pengalih (CSP ketat, noindex,
 * location.replace dengan ?query dan #hash, cadangan <meta refresh>) di /<alias>/, /<alias>/klien/ dan /<alias>/info/,
 * worker pengganti (hub-site/alias-sw.js) di alamat worker lama, dan lib-latest.json (SITE_URL lama tetap terbaca).
 */
function aliasFiles(c, latestJson) {
  const out = {};
  const tpl = fs.readFileSync(path.join(SITE, 'alias-sw.js'), 'utf8');
  const icon = c.logoFile ? `/${c.slug}/logo.${c.logoFile.ext}` : '/img/icon-192.png';
  for (const a of c.aliases || []) {
    for (const sub of ['', 'klien/', 'info/']) {
      const to = `/${c.slug}/${sub}`;
      out[`${a}/${sub}index.html`] = cspStatic(['<!doctype html>', '<html lang="id">', '<head>',
        '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="robots" content="noindex">',
        `<meta http-equiv="refresh" content="1; url=${esc(to)}">`, `<link rel="canonical" href="${esc(HUB_ORIGIN + to)}">`, `<title>${esc(c.brand)}</title>`,
        `<script>location.replace(${JSON.stringify(to)} + location.search + location.hash);</script>`,
        '<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:48px 16px;text-align:center;color:#0b0b0b;background:#fafaf9}a{color:inherit}@media (prefers-color-scheme:dark){body{color:#f5f5f4;background:#0b0b0b}}</style>',
        '</head>', '<body>', `<p>Alamat ini sudah pindah ke <a href="${esc(to)}">xnk.web.id${esc(to)}</a>.</p>`, '</body>', '</html>', ''].join('\n'));
      if (sub === 'info/') continue;
      const sw = tpl.split('__TO__').join(JSON.stringify(to)).split('__ICON__').join(JSON.stringify(icon));
      if (/__[A-Z]+__/.test(sw.replace(/\/\*[\s\S]*?\*\//, ''))) throw new Error('build-hub: penanda tersisa di alias-sw.js');
      out[`${a}/${sub}sw-app.js`] = sw;
    }
    if (latestJson) out[`${a}/lib-latest.json`] = latestJson;
  }
  return out;
}

/**
 * T-2240: Web Push di halaman coach (kode versi mana pun). Push.gs mengirim url '/', yang di hub berarti halaman depan
 * xnk.web.id: worker lama diarahkan ke cakupannya sendiri (/<slug>/ atau /<slug>/klien/), dan ikon notifikasi memakai
 * logo coach (PNG/JPEG/WebP) atau ikon hub, karena /icon-192.png tidak ada di xnk.web.id. Penanda yang tidak ada dilewati.
 */
function pushPage(files, dir, c) {
  const f = dir + 'sw-app.js';
  if (typeof files[f] !== 'string') return;
  const icon = c.logoFile ? `/${c.slug}/logo.${c.logoFile.ext}` : '/img/icon-192.png';
  files[f] = files[f]
    .replace("icon: '/icon-192.png', badge: '/icon-192.png'", `icon: ${JSON.stringify(icon)}, badge: '/img/icon-192.png'`)
    // Fase AL (docs/notif): worker baru menaruh ikon dan badge di dua variabel; badge putih polos ada di /img/.
    .replace("var NOTIF_ICON = '/icon-192.png', NOTIF_BADGE = '/badge-96.png';", `var NOTIF_ICON = ${JSON.stringify(icon)}, NOTIF_BADGE = '/img/badge-96.png';`)
    .replace("var u = new URL((e.notification.data && e.notification.data.url) || '/', SCOPE);",
      "var raw = (e.notification.data && e.notification.data.url) || '/'; var u = new URL(raw === '/' ? SCOPE : raw, SCOPE);")
    .replace("if (list[i].url.indexOf(SCOPE) === 0 && 'focus' in list[i]) return list[i].focus();",
      "if (list[i].url.indexOf(SCOPE) === 0 && list[i].url.indexOf(SCOPE + 'klien/') !== 0 && 'focus' in list[i]) return list[i].focus();");
}

// T-2222: pustaka gerakan, makanan dan peta otot disajikan dari hub sendiri (/_lib/), bukan dari xnk.my.id, supaya
// situs coach tetap jalan bila xnk.my.id mati atau berubah. Diambil dari checkout XNK yang menjalankan build ini.
const REPO = path.join(HERE, '..', '..');
const LIB_DIRS = ['exercises', 'foods', 'figure'];
const LIB_FROM = /https:\/\/xnk\.my\.id\/(exercises|foods|figure)\//g;
const LIB_MARK = 'lib1';   // ikut sidik service worker: berkas yang ditulis ulang dimuat ulang di HP

/** Tulis ulang alamat pustaka xnk.my.id → /_lib/ di halaman satu coach. */
function localLibs(files, prefix) {
  for (const n of Object.keys(files)) {
    if (!n.startsWith(prefix) || !/\.(html|js|json)$/.test(n) || typeof files[n] !== 'string') continue;
    // Service worker membandingkan alamat lengkap (origin + path) dengan daftar LIBS-nya: tetap alamat penuh.
    if (/(^|\/)sw-app\.js$/.test(n)) files[n] = files[n].replace(/'https:\/\/xnk\.my\.id\/(exercises|foods|figure)\//g, "self.location.origin + '/_lib/$1/");
    files[n] = files[n].replace(LIB_FROM, '/_lib/$1/');
  }
}

/** Berkas pustaka untuk /_lib/ (json + kredit/lisensi). */
function libFiles() {
  const out = {};
  for (const d of LIB_DIRS) {
    const dir = path.join(REPO, d);
    if (!fs.existsSync(dir)) throw new Error('build-hub: folder pustaka ' + d + '/ tidak ada di checkout XNK.');
    for (const f of fs.readdirSync(dir)) if (/\.(json|md|txt)$/.test(f)) out['_lib/' + d + '/' + f] = fs.readFileSync(path.join(dir, f));
  }
  // Fase AI Rilis 2a: video + poster gerakan milik kita (exercises/media/<kunci>.mp4|jpg); aplikasi menghitung alamatnya dari
  // alamat pustaka, jadi di hub otomatis /_lib/exercises/media/.
  const media = path.join(REPO, 'exercises', 'media');
  if (fs.existsSync(media)) for (const f of fs.readdirSync(media)) if (/^[A-Za-z0-9]+\.(mp4|jpg)$/.test(f)) out['_lib/exercises/media/' + f] = fs.readFileSync(path.join(media, f));
  return out;
}

// T-2223: Content-Security-Policy. Semua coach berbagi satu domain, jadi skrip asing di satu halaman bisa membaca
// login coach lain. Halaman aplikasi memakai ratusan onclick="…" yang dibuat di JavaScript, jadi 'unsafe-inline'
// tetap perlu di sana; yang dikunci: dari mana skrip dimuat, ke mana data boleh dikirim (connect/img/form) dan
// tanpa <object>/<base>. Halaman depan dan 404 tidak memakai onclick: skripnya dikunci dengan sidik sha256.
const CSP_APP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://raw.githubusercontent.com https://drive.google.com https://*.googleusercontent.com",
  "media-src 'self' data: blob: https://raw.githubusercontent.com",
  "connect-src 'self' data: blob: https://script.google.com https://script.googleusercontent.com https://raw.githubusercontent.com",
  "worker-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const PUSAT_URL_RE = /^(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec|https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/xnk-engine\/hq)$/;
/** Host connect untuk /adminxnk: Apps Script (POST → 302 → googleusercontent) atau asal mesin Supabase (T-3177). */
function pusatConnect(url) {
  const m = String(url || '').match(/^https:\/\/[a-z0-9]{20}\.supabase\.co(?=\/)/);
  return m ? m[0] : 'https://script.google.com https://script.googleusercontent.com';
}
function cspMeta(policy) { return `<meta http-equiv="Content-Security-Policy" content="${policy}">`; }

/**
 * CSP ketat untuk halaman statis hub: hanya skrip inline yang sidiknya cocok.
 * extra: string = host connect tambahan (adminxnk → Apps Script), atau { connect, img } (halaman info coach).
 */
function cspStatic(html, extra) {
  const ex = typeof extra === 'string' ? { connect: extra } : (extra || {});
  const extraConnect = ex.connect;
  const hashes = [];
  html.replace(/<script>([\s\S]*?)<\/script>/g, (m, body) => { hashes.push(`'sha256-${crypto.createHash('sha256').update(body).digest('base64')}'`); return m; });
  if (/<script\s+[^>]*src=/i.test(html.replace(/<script\s+src="\/sw\.js"/g, ''))) throw new Error('build-hub: halaman hub memuat skrip luar; perbarui CSP di build-hub.js.');
  if (/\son[a-z]+="/i.test(html)) throw new Error('build-hub: halaman hub memakai onclick="…"; CSP ketatnya menolak itu.');
  const policy = ["default-src 'self'", `script-src 'self' ${hashes.join(' ')}`.trim(), "style-src 'self' 'unsafe-inline'", `img-src 'self' data:${ex.img ? ' ' + ex.img : ''}`,
    `connect-src 'self'${extraConnect ? ' ' + extraConnect : ''}`, "manifest-src 'self'", "worker-src 'self'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'"].join('; ');
  if (!/<head>\n/.test(html)) throw new Error('build-hub: <head> tidak ditemukan di halaman hub.');
  return html.replace('<head>\n', '<head>\n' + cspMeta(policy) + '\n');
}

/** Sisipkan penyimpanan per slug di awal <head> dan kunci service worker supaya hash dan awalan cache unik. */
function isolate(files, dir, slug, kind, extraSig) {
  const shim = fs.readFileSync(path.join(SITE, 'storage-prefix.js'), 'utf8').split('__SLUG__').join(slug);
  if (shim.includes('__SLUG__')) throw new Error('build-hub: __SLUG__ tersisa');
  const idx = dir + 'index.html';
  if (!/<head>\n/.test(files[idx])) throw new Error('build-hub: <head> tidak ditemukan di ' + idx);
  files[idx] = files[idx].replace('<head>\n', '<head>\n' + cspMeta(CSP_APP) + '\n<script>' + shim.replace(/\/\*[\s\S]*?\*\//, '').trim() + '</script>\n');
  const swf = dir + 'sw-app.js';
  let sw = files[swf];
  if (typeof sw !== 'string') throw new Error('build-hub: sw-app.js tidak ada di ' + dir);
  // Awalan cache bawaan diturunkan dari folder ("xnk-page-claudia-") dan bisa menjadi awalan cache coach lain
  // ("xnk-page-claudia-2-…"): worker yang aktif menghapus semua cache berawalan itu. "~" tidak boleh ada di slug.
  let n = 0;
  sw = sw.replace(/^var PREFIX = .*$/m, () => { n++; return `var PREFIX = ${JSON.stringify('xnk-page-' + slug + '~' + kind + '~')};`; });
  if (n !== 1) throw new Error('build-hub: baris PREFIX di sw-app.js tidak ditemukan; sesuaikan build-hub.js dengan tools/sw-app.template.js.');
  n = 0;
  sw = sw.replace(/^var HASH = "([0-9a-f]+)";$/m, (m, h) => { n++; return `var HASH = "${sha(h + shim + LIB_MARK + (extraSig || ''))}";`; });
  if (n !== 1) throw new Error('build-hub: baris HASH di sw-app.js tidak ditemukan.');
  files[swf] = sw;
}

/** CSS aksen untuk halaman hub (terang, gelap sistem, gelap pilihan), sama dengan Theme.html. */
function accentCss() {
  return Object.entries(ACCENTS).map(([k, v]) =>
    `html[data-accent="${k}"] { --accent: ${v[0]}; --on-accent: ${v[1]}; --accent-on-ink: ${v[4]}; }\n` +
    `  @media (prefers-color-scheme: dark) { html:not([data-theme="light"])[data-accent="${k}"] { --accent: ${v[2]}; --on-accent: ${v[3]}; } }\n` +
    `  html[data-theme="dark"][data-accent="${k}"] { --accent: ${v[2]}; --on-accent: ${v[3]}; }`).join('\n  ');
}

/** Sidik warna + logo: ikut HASH service worker, supaya HP memuat ulang halaman bila tampilannya berubah. */
function brandSig(c) { return (c.accent || '') + '|' + (c.logoFile ? c.logoFile.sig : '') + (c.customBrand ? '|own' : ''); }

function manifestFor(c, start, kind) {
  const icons = c.logoFile
    ? [{ src: `/${c.slug}/logo.${c.logoFile.ext}`, type: c.logoFile.type, sizes: c.logoFile.size ? c.logoFile.size.join('x') : 'any', purpose: 'any' }]
    : [{ src: `/${c.slug}/icon.svg`, type: 'image/svg+xml', sizes: 'any', purpose: 'any' }];
  return JSON.stringify({ name: c.brand + (kind === 'panel' ? ' · Coach' : ''), short_name: c.brand.slice(0, 12), start_url: start, scope: start, display: 'standalone',
    background_color: '#fafaf9', theme_color: c.accent ? ACCENTS[c.accent][0] : '#0b0b0b', icons }, null, 1) + '\n';
}

/**
 * T-2242: warna aksen dan logo coach di halaman panel/portal yang sudah dibangun (versi kode mana pun). Penanda yang
 * tidak ada di halaman lama dilewati diam-diam: halaman tetap jalan, hanya tanpa tambahan itu.
 */
function brandPage(files, dir, c, kind) {
  const idx = dir + 'index.html';
  let html = files[idx];
  if (c.accent) html = html.replace(/<html lang="id">/, `<html lang="id" data-accent="${c.accent}" data-brand-accent="${c.accent}">`);
  // Fase AF: Setup Custom = tanpa tanda "Didukung XNK" (layar masuk dan pojok kartu bagikan membaca data-own-brand).
  if (c.customBrand) html = html.replace(/<html lang="id"/, '<html lang="id" data-own-brand').replace('</head>', '<style>.xnk-by{display:none!important}</style>\n</head>');
  const icon = c.logoFile ? `/${c.slug}/logo.${c.logoFile.ext}` : `/${c.slug}/icon.svg`;
  const head = [`<link rel="manifest" href="/${c.slug}/${dir.endsWith('klien/') ? 'klien/' : ''}manifest.webmanifest">`];
  if (c.logoFile) {
    html = html.replace(/<link rel="icon" href="(\.\.\/)?icon\.svg" type="image\/svg\+xml">/, `<link rel="icon" href="${icon}" type="${c.logoFile.type}">`);
    head.push(`<link rel="apple-touch-icon" href="${icon}">`);
    // Logo menggantikan tanda XNK (.logo-mark: layar masuk, sidebar, bar atas, layar pembuka, gambar layar masuk klien).
    head.push(`<style>.logo-mark{background:url("${icon}") center/cover no-repeat!important;-webkit-mask:none!important;mask:none!important;border-radius:22%}` +
      `.auth-logo:has(.logo-mark),.avatar:has(>.logo-mark){background:transparent!important;box-shadow:none!important}` +
      `.auth-logo>.logo-mark,.avatar>.logo-mark{width:100%!important;height:100%!important;border-radius:inherit}</style>`);
  }
  if (/<\/head>/.test(html)) html = html.replace('</head>', () => head.join('\n') + '\n</head>');
  files[idx] = html;
  files[dir + 'manifest.webmanifest'] = manifestFor(c, dir.endsWith('klien/') ? `/${c.slug}/klien/` : `/${c.slug}/`, kind);
  // Logo ikut salinan offline service worker (baris ASSETS ada sejak Fase AAA; tidak ketemu = dilewati).
  if (c.logoFile && typeof files[dir + 'sw-app.js'] === 'string') {
    files[dir + 'sw-app.js'] = files[dir + 'sw-app.js'].replace(/^var ASSETS = \[(.*)\];/m, (m, inner) => `var ASSETS = [${inner}${inner.trim() ? ', ' : ''}${JSON.stringify(icon)}];`);
  }
}

/**
 * T-2241/T-2259: halaman publik /<slug>/info/ (profil, tempat, paket, jam kosong, daftar), CSP ketat.
 * Wave 8 (xnkcoach.id): o = { origin, klien } puts the same page at <origin>/<slug>/ with the coach's portal link;
 * without o the hub page is unchanged byte for byte.
 */
let infoFns;
/** Fungsi penggambar murni di hub-site/info.html (blok STATIS), dipakai juga saat build: satu sumber, dua pemakai. */
function infoStatic() {
  if (!infoFns) {
    const m = /\/\*STATIS\*\/([\s\S]*?)\/\*\/STATIS\*\//.exec(fs.readFileSync(path.join(SITE, 'info.html'), 'utf8'));
    if (!m) throw new Error('build-hub: blok STATIS tidak ada di hub-site/info.html');
    infoFns = new Function(m[1].replace(/^[^\n]*\n/, '') + '\nreturn { esc, okPhoto, num1, coachesHtml, packageGroups, priceFact, packagesHtml };')();
  }
  return infoFns;
}

/**
 * SEO/GEO 2027-01-01: isi halaman coach ikut di HTML (bio, rating, paket, harga), karena mesin jawaban AI tidak menjalankan
 * JavaScript. d = { coaches, prices } dari platform/tools/coach-data.js; skrip halaman tetap menggantinya dengan data terbaru.
 * Nomor WhatsApp coach sengaja tidak ditulis di HTML.
 */
function infoFill(t, d, klien) {
  const F = infoStatic(), cs = Array.isArray(d.coaches) ? d.coaches : [], first = cs[0];
  const put = (a, b) => { if (!t.includes(a)) throw new Error('build-hub: ' + a.slice(0, 60) + ' tidak ada di hub-site/info.html'); t = t.replace(a, () => b); };
  const box = (id, html) => { const re = new RegExp('(<div[^>]* id="' + id + '"|<div id="' + id + '")>[\\s\\S]*?(?=\\n    </section>)'); if (!re.test(t)) throw new Error('build-hub: #' + id + ' tidak ada di hub-site/info.html'); t = t.replace(re, (m, a) => a + ' data-statis="1">' + html + '</div>'); };
  const facts = [];
  if (first) {
    box('coaches', F.coachesHtml(cs));
    if (first.headline) put('<p class="lead" id="lead">Lihat paket, harga, dan jam kosong, lalu daftar online.</p>', '<p class="lead" id="lead">' + F.esc(first.headline) + '</p>');
    if (cs.length === 1 && first.rating && first.rating.avg != null) facts.push(['rt', '\u2605 ' + F.num1(first.rating.avg), first.rating.count + ' ulasan']);
    if (first.experience) facts.push(['exp', first.experience, 'pengalaman']);
    if (cs.length === 1 && F.okPhoto(first.photo)) put('<div class="hero-ph" id="hero-ph" hidden></div>', `<div class="hero-ph" id="hero-ph"><img src="${F.esc(first.photo)}" alt="${F.esc(first.name || '')}" referrerpolicy="no-referrer"></div>`);
  }
  const groups = F.packageGroups(d.prices), pf = F.priceFact(groups);
  if (groups.length) box('packages', F.packagesHtml(groups, klien));
  if (pf) facts.push(['per'].concat(pf));
  if (facts.length) put('<ul class="facts" id="facts" aria-label="Ringkasan" hidden></ul>', '<ul class="facts" id="facts" aria-label="Ringkasan">' + facts.map(f => `<li data-k="${f[0]}"><b>${F.esc(f[1])}</b><span>${F.esc(f[2])}</span></li>`).join('') + '</ul>');
  return t;
}

function infoPage(c, o) {
  let t = fs.readFileSync(path.join(SITE, 'info.html'), 'utf8');
  const O = (o && o.origin) || HUB_ORIGIN;
  const url = o ? `${O}/${c.slug}/` : `${HUB_ORIGIN}/${c.slug}/info/`;
  const pl = c.place || null;
  const desc = pl ? `${c.brand}, personal trainer di ${pl.city}${pl.name ? ` (${pl.name})` : ''}. Latihan privat, program dan gizi pribadi. Lihat paket, harga, dan jam kosong, lalu daftar online.`
    : `${c.brand}: personal trainer. Lihat paket, harga, dan jam kosong, lalu daftar online.`;
  // xnkcoach.id: harga mulai ikut di deskripsi (hasil pencarian dan kartu bagikan), dari data yang sama dengan halamannya.
  const from = o && o.data ? infoStatic().priceFact(infoStatic().packageGroups(o.data.prices)) : null;
  const descFull = from ? desc.replace(' Lihat paket,', ` ${from[1] === 'mulai per sesi' ? 'Mulai ' + from[0] + ' per sesi' : 'Paket mulai ' + from[0]}. Lihat paket,`) : desc;
  const ptTitle = pl ? `${c.brand} · Personal Trainer ${pl.city}` : `${c.brand} · Personal trainer`;
  // T-2258: tempat latihan dari hub.json langsung di HTML (tampil sebelum data coach dimuat). Tanpa tempat = bagian
  // tersembunyi yang diisi skrip dari kolom Lokasi profil coach, bila ada.
  const maps = pl ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(plText(pl, ', ')) : '#';
  const where = `<p class="where" id="where"${pl ? '' : ' hidden'}><svg class="i" aria-hidden="true"><use href="#i-pin"/></svg><span>${pl ? esc(plText(pl, ' · ')) : ''}</span></p>`;
  const placeSec = `<section id="tempat" aria-labelledby="h-tempat"${pl ? '' : ' hidden'}>\n      <p class="kicker">Tempat</p>\n      <h2 id="h-tempat">Tempat latihan</h2>\n` +
    `      <div class="card place"><span class="pin" aria-hidden="true"><svg class="i"><use href="#i-pin"/></svg></span><div style="min-width:0"><b>${pl ? esc(pl.name || pl.city) : ''}</b><span>${pl && pl.name ? esc(pl.city) : ''}</span></div>` +
    `<a class="btn ghost" href="${esc(maps)}" target="_blank" rel="noopener"><svg class="i" aria-hidden="true"><use href="#i-map"/></svg>Buka di Maps</a></div>\n    </section>`;
  const logo = c.logoFile ? `/${c.slug}/logo.${c.logoFile.ext}` : '';
  const ini = esc((c.brand.match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase());
  const mv = c.moved || null;   // T-3140: coach yang sudah pindah: data dari mesin baru, daftar ke portal baru
  const cfg = { exec: mv ? mv.exec : c.exec, slug: c.slug, brand: c.brand, klien: (o && o.klien) || (mv && mv.app + 'klien/') || c.klienUrl || c.url || `/${c.slug}/klien/`, place: pl };
  const swaps = {
    '__ACCENT_ATTR__': c.accent ? ` data-accent="${c.accent}"` : '',
    '__THEME_KEY__': JSON.stringify(c.storageSlug + ':xnk_theme'),
    '__TITLE__': esc(ptTitle), '__EYEBROW__': esc(pl ? 'Personal trainer · ' + pl.city : 'Personal trainer'),
    '__DESC__': esc(descFull), '__URL__': esc(url), '__BRAND__': esc(c.brand), '__KLIEN__': esc(cfg.klien),
    '<!--OGIMAGE-->': logo ? `<meta property="og:image" content="${esc(O + logo)}">` : '',
    // xnkcoach.id (Zan 2027-01-01): ikon XNK di tiap halaman coach; logo sendiri tetap menang.
    '<!--ICON-->': o && !logo ? '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">'
      : (o ? `<link rel="apple-touch-icon" href="${logo}">\n` : '') + `<link rel="icon" href="${logo || `/${c.slug}/icon.svg`}" type="${logo ? c.logoFile.type : 'image/svg+xml'}">`,
    '<!--MARK-->': `<span class="mark" aria-hidden="true">${logo ? `<img src="${logo}" alt="">` : ini}</span>`,
    '/*ACCENTS*/': accentCss(),
    '<!--PLACE-->': where, '<!--PLACESEC-->': placeSec, '<!--PLACENAV-->': pl ? '' : ' hidden',
    '/*__CFG__*/null': JSON.stringify(cfg).replace(/</g, '\\u003c'),
  };
  for (const [k, v] of Object.entries(swaps)) {
    if (!t.includes(k)) throw new Error('build-hub: penanda ' + k + ' tidak ada di hub-site/info.html');
    t = t.split(k).join(v);
  }
  if (/__[A-Z_]+__/.test(t)) throw new Error('build-hub: penanda tersisa di halaman info ' + c.slug);
  if (o && o.data) t = infoFill(t, o.data, cfg.klien);
  t = t.replace('</head>', () => infoLd(c, url, descFull, logo, ptTitle) + '</head>');
  // Foto coach dari Drive (lh3.googleusercontent.com / drive.google.com); data hanya ke Apps Script coach.
  const connect = mv ? mv.exec.match(/^https:\/\/[^/]+/)[0] : 'https://script.google.com https://script.googleusercontent.com';
  return cspStatic(t, { connect, img: 'https://drive.google.com https://*.googleusercontent.com' + (mv ? ' ' + connect : '') });
}

/**
 * Kembalikan { files, coaches } untuk seluruh hub.
 * opts.versions (T-2220, dari tools/hub-versions.js): { <slug>: { commit, dir } } — halaman coach itu dibangun dengan
 * build-tenant.js dari checkout XNK di `dir` (commit yang sama dengan Library di spreadsheet coach itu), supaya
 * halaman tidak memanggil fungsi yang belum ada di servernya. Tanpa entri = kode XNK yang menjalankan build ini.
 */
function build(cfg, opts) {
  opts = opts || {};
  const versions = opts.versions || {};
  const hub = readHub(cfg, { baseDir: opts.baseDir });
  const files = {};
  const built = {};
  let latest = null;   // sidik Library dari kode terbaru (dibaca "Cek kesehatan" di spreadsheet coach)
  for (const c of hub.coaches) {
    // T-2252: coach keluar = halaman pemberitahuan + worker pembersih; tidak ada aplikasi, tidak ada versi server.
    if (c.inactive) { Object.assign(files, inactiveFiles(c, hub.contact)); continue; }
    if (c.moved) { Object.assign(files, movedFiles(c)); built[c.slug] = { commit: 'pindah', hash: '' }; continue; }
    if (c.url) {
      if (c.logoFile) files[`${c.slug}/logo.${c.logoFile.ext}`] = c.logoFile.body;
      if (!c.infoUrl) files[c.slug + '/info/index.html'] = infoPage(c);
      for (const sub of ['', 'klien/'].concat(c.infoUrl ? ['info/'] : [])) {
        const to = sub === 'klien/' ? (c.klienUrl || c.url) : sub === 'info/' ? c.infoUrl : (c.panelUrl || c.url); files[`${c.slug}/${sub}index.html`] = cspStatic(['<!doctype html>', '<html lang="id">', '<head>',
        '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="robots" content="noindex">',
        `<meta http-equiv="refresh" content="0; url=${esc(to)}">`, `<title>${esc(c.brand)}</title>`, '</head>', '<body>',
        `<p style="font:16px/1.5 system-ui,sans-serif;text-align:center;padding:48px 16px"><a href="${esc(to)}">${esc(c.brand)}</a></p>`, '</body>', '</html>', ''].join('\n')); }
      continue;
    }
    const v = versions[c.slug];
    const t = tenantFor(v).build({ exec: c.exec, brand: c.brand });
    if (!v || !v.dir) latest = t.hash;
    const sub = {};
    for (const [n, body] of Object.entries(t.files)) {
      if (n === 'lib-latest.json' || n === '.nojekyll') continue;
      sub[c.slug + '/' + n] = body;
    }
    localLibs(sub, c.slug + '/');
    // T-2243: awalan penyimpanan dan cache = storageSlug (slug pertama coach), supaya ganti slug tidak mengeluarkan siapa pun.
    isolate(sub, c.slug + '/', c.storageSlug, 'panel', brandSig(c));
    isolate(sub, c.slug + '/klien/', c.storageSlug, 'klien', brandSig(c));
    brandPage(sub, c.slug + '/', c, 'panel');
    brandPage(sub, c.slug + '/klien/', c, 'klien');
    pushPage(sub, c.slug + '/', c);
    pushPage(sub, c.slug + '/klien/', c);
    if (c.logoFile) sub[`${c.slug}/logo.${c.logoFile.ext}`] = c.logoFile.body;
    sub[c.slug + '/info/index.html'] = infoPage(c);
    Object.assign(files, sub);
    built[c.slug] = { commit: v && v.commit || 'terbaru', hash: t.hash };
  }
  if (hub.coaches.length) {
    Object.assign(files, libFiles());
    if (!latest) latest = require('./build-lib').build().hash;
    // SITE_URL coach = xnk.web.id/<slug>; healthCheck membaca SITE_URL/lib-latest.json untuk tahu ada versi baru.
    const latestJson = JSON.stringify({ library: { hash: latest } }) + '\n';
    for (const c of hub.coaches) {
      if (c.url) continue;
      files[c.slug + '/lib-latest.json'] = latestJson;
      Object.assign(files, aliasFiles(c, latestJson));
    }
  }
  // Commit tiap coach yang terakhir dibangun: build berikutnya memakainya bila server coach tidak menjawab.
  files['_hub/versions.json'] = JSON.stringify(built, null, 1) + '\n';
  // T-2240: kunci publik push (bukan rahasia) untuk pemeriksaan; coach menerimanya dari XNK HQ (hubPushKey).
  if (hub.vapid) files['_hub/push.json'] = JSON.stringify({ vapidPublic: hub.vapid }) + '\n';
  Object.assign(files, landingFiles(hub));
  // Dasbor pemilik: halaman statis tanpa data; datanya dari XNK HQ setelah login PIN.
  if (hub.admin) {
    // HQ wave 4: the dashboard lives on xnkcoach.id now; this address only forwards (no data, no login here).
    const to = JSON.stringify(hub.admin);
    files['adminxnk/index.html'] = cspStatic(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${hub.admin}"><title>XNK HQ</title></head>
<body><p><a href="${hub.admin}">XNK HQ</a></p>
<script>location.replace(${to});</script></body></html>
`);
  } else {
    const adm = fs.readFileSync(path.join(SITE, 'adminxnk.html'), 'utf8')
      .split("'__PUSAT_URL__'").join(JSON.stringify(hub.pusat))
      .split('__HUB_COACHES__').join(JSON.stringify(Object.fromEntries(hub.coaches.filter(c => !c.url).map(c => [c.slug, c.brand]))).replace(/</g, '\\u003c'));
    if (adm.includes('__PUSAT_URL__') || adm.includes('__HUB_COACHES__')) throw new Error('build-hub: penanda adminxnk.html tersisa.');
    files['adminxnk/index.html'] = cspStatic(adm, pusatConnect(hub.pusat));
  }
  files['404.html'] = cspStatic(fs.readFileSync(path.join(SITE, '404.html'), 'utf8'));
  files['.nojekyll'] = '';
  return { files, coaches: hub.coaches };
}

/**
 * The landing page with its files (index.html, SEO files, icon, images, fonts, manifest, worker).
 * opts.base: origin for coach links (T-3131, xnkcoach.id): empty on the hub itself, 'https://xnk.web.id' elsewhere.
 */
function landingFiles(hub, opts) {
  const base = (opts && opts.base) || '';
  // Phase V (xnkcoach.id): origin = the site's own address (canonical, share preview, SEO files; default the hub);
  // dest = coaches whose apps moved off the hub ({slug: {panel, klien}}); demo = address of the demo.
  const origin = (opts && opts.origin) || HUB_ORIGIN;
  const dest = (opts && opts.dest) || {};
  const demo = opts && opts.demo;
  // Wave 8: pages = the coach pages live on this site at /<slug>/ (xnkcoach.id) instead of <base>/<slug>/info/.
  const pages = !!(opts && opts.pages);
  const pageRel = c => pages ? `/${c.slug}/` : `${base}/${c.slug}/info/`;
  const out = {};
  let landing = landingSales(fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'), hub);
  const contact = hub.contact
    ? `<a class="btn ghost" href="${esc(hub.contact)}" rel="noopener"><svg class="i" aria-hidden="true"><use href="#i-chat"/></svg>Hubungi XNK Coach</a>`
    : '';
  if (!landing.includes('<!--CONTACT-->')) throw new Error('build-hub: <!--CONTACT--> tidak ada di hub-site/index.html');
  landing = landing.split('<!--CONTACT-->').join(contact);
  // Daftar coach (di bagian Masuk): kosong = daftar itu dan tautan "Coach" di menu hilang.
  const sec = /\r?\n *<div class="coach-list" id="coach" data-coaches>[\s\S]*?<\/div><!--\/coaches-->/;
  if (!sec.test(landing) || !landing.includes('<!--COACHES-->')) throw new Error('build-hub: bagian data-coaches / <!--COACHES--> tidak ada di hub-site/index.html');
  // T-2252: coach yang tidak aktif lagi tidak tampil di halaman depan.
  const listed = hub.coaches.filter(c => !c.inactive);
  // T-3173: coaches who signed up on xnkcoach.id/daftar (engine list, no hub.json row): a card in Masuk and the city
  // filter only, opening their portal on app.xnkcoach.id. A hub coach with the same slug wins.
  for (const x of (opts && opts.extra) || []) if (x && x.slug && !listed.some(c => c.slug === x.slug)) listed.push(x);
  if (listed.length) {
    // T-2241/T-2242: kartu coach membuka halaman info; logo (bila ada) atau huruf pertama di atas warna aksen coach.
    // T-2260: tempat latihan (nama · kota) di bawah nama; data-city / data-q untuk cari dan saring kota di halaman.
    const low = s => s.toLowerCase();
    landing = landing.replace('<!--COACHES-->', () => listed.map(c =>
      `<a class="card coach" href="${esc(c.infoUrl || pageRel(c))}" data-city="${c.place ? esc(low(c.place.city)) : ''}" ${c.country ? `data-cc="${esc(c.country)}" ` : ''}${c.online ? 'data-online="1" ' : ''}data-q="${esc(low([c.brand, c.slug].concat(c.aliases || [], c.place ? [c.place.name, c.place.city] : []).join(' ')))}">` +
      `<span class="av${c.accent ? ' acc-' + c.accent : ''}${c.logoFile ? ' logo' : ''}" aria-hidden="true">` +
      (c.logoFile ? `<img src="${pages ? '' : base}/${c.slug}/logo.${c.logoFile.ext}" alt="" width="48" height="48">` : esc(c.brand.trim().charAt(0).toUpperCase() || '?')) + '</span>' +
      `<div><b>${esc(c.brand)}</b>` +
      (c.place ? `<span class="pl"><svg class="i" aria-hidden="true"><use href="#i-pin"/></svg><span>${c.place.name ? esc(c.place.name) + ' <em>· ' + esc(c.place.city) + '</em>' : esc(c.place.city)}</span></span>` : '') +
      `<span>${esc(c.url ? c.url.replace(/^https:\/\/|\/$/g, '') : (pages ? origin.replace(/^https:\/\//, '') : 'xnk.web.id') + '/' + c.slug)}</span></div><svg class="i go" aria-hidden="true"><use href="#i-arrow"/></svg></a>`).join(''));
    // Kotak cari (≥ 2 coach) dan pilihan kota (≥ 2 coach yang punya tempat). Kota sama tanpa beda huruf besar/kecil.
    const byCity = new Map();
    for (const c of listed) if (c.place) {
      const k = low(c.place.city);
      if (!byCity.has(k)) byCity.set(k, { label: c.place.city, n: 0 });
      byCity.get(k).n++;
    }
    const withPlace = listed.filter(c => c.place).length;
    // T-3406 (Phase AM): coaches who also coach online get an "Online" choice in the city list, and a country list
    // shows once coaches come from two or more countries (no country = Indonesia). Neither appears before that.
    const online = listed.filter(c => c.online).length;
    const byCc = new Map();
    for (const c of listed) { const k = c.country || 'ID'; byCc.set(k, (byCc.get(k) || 0) + 1); }
    let ccName = k => k;
    try { const dn = new Intl.DisplayNames(['id'], { type: 'region' }); ccName = k => dn.of(k) || k; } catch (e) {}
    const ccRow = byCc.size >= 2 ? `<div class="row city-row"><select id="countries" aria-label="Saring per negara"><option value="">Semua negara (${listed.length})</option>` +
      [...byCc.entries()].sort((a, b) => b[1] - a[1] || ccName(a[0]).localeCompare(ccName(b[0]), 'id')).map(([k, n]) =>
        `<option value="${esc(k)}" data-cc>${esc(ccName(k))} (${n})</option>`).join('') + '</select></div>' : '';
    // Pilihan kota = satu dropdown seperti kolom isian lain (pemilik: tidak ada deret tombol pil).
    const chips = ccRow + (withPlace >= 2 || (online && listed.length >= 2) ? `<div class="row city-row"><select id="cities" aria-label="Saring per kota"><option value="">Semua kota (${listed.length})</option>` +
      (online ? `<option value="@online">Online (${online})</option>` : '') +
      [...byCity.entries()].sort((a, b) => b[1].n - a[1].n || a[1].label.localeCompare(b[1].label, 'id')).map(([k, v]) =>
        `<option value="${esc(k)}">${esc(v.label)} (${v.n})</option>`).join('') + '</select></div>' : '');
    const find = listed.length >= 2 ? '<div class="find"><label class="row" for="coach-q" style="margin:0;font-weight:400"><svg class="i" aria-hidden="true"><use href="#i-search"/></svg>' +
      '<input id="coach-q" type="search" autocomplete="off" placeholder="Cari nama coach, tempat, atau kota" aria-label="Cari coach"></label>' + chips + '</div>' : '';
    if (!landing.includes('<!--FIND-->')) throw new Error('build-hub: <!--FIND--> tidak ada di hub-site/index.html');
    landing = landing.replace('<!--FIND-->', () => find);
  } else {
    landing = landing.replace(sec, '').split('<a href="#coach">Coach</a>').join('').replace('Bisa juga dicari lewat tombol Masuk, atau tanyakan', 'Bisa juga ditanyakan');
  }
  // T-2243: login yang tersimpan di awalan lama (storageSlug) membuka slug baru langsung, tanpa lewat halaman pengalih.
  if (!landing.includes('/*SLUGMAP*/{}')) throw new Error('build-hub: /*SLUGMAP*/{} tidak ada di hub-site/index.html');
  const slugMap = {};
  for (const c of hub.coaches) {
    if (c.storageSlug !== c.slug) slugMap[c.storageSlug] = c.slug;
    for (const a of c.aliases || []) if (!slugMap[a]) slugMap[a] = c.slug;
  }
  landing = landing.split('/*SLUGMAP*/{}').join(JSON.stringify(slugMap));
  // T-2252: awalan penyimpanan dan slug lama coach yang tidak aktif: login tersimpan tidak membuka situsnya otomatis.
  if (!landing.includes('/*SLUGOFF*/[]')) throw new Error('build-hub: /*SLUGOFF*/[] tidak ada di hub-site/index.html');
  const off = [];
  for (const c of hub.coaches) if (c.inactive) for (const n of [c.storageSlug].concat(c.aliases || [])) if (!off.includes(n)) off.push(n);
  landing = landing.split('/*SLUGOFF*/[]').join(JSON.stringify(off));
  if (!landing.includes('/*ACCENTS*/')) throw new Error('build-hub: /*ACCENTS*/ tidak ada di hub-site/index.html');
  landing = landing.replace('/*ACCENTS*/', Object.entries(ACCENTS).map(([k, v]) =>
    `.coach .av.acc-${k} { background: ${v[0]}; color: ${v[1]}; } @media (prefers-color-scheme: dark) { .coach .av.acc-${k} { background: ${v[2]}; color: ${v[3]}; } }`).join('\n  '));
  if (base) {
    // Another address (xnkcoach.id, T-3131): the coach apps still live on the hub, so opening a coach goes there,
    // except coaches in dest, whose panel and portal moved (the owner's xnk: xnkcoach.id/xnk/).
    const xu = 'var XU = function (s, k) { var d = ' + JSON.stringify(dest) + '[s]; return d ? (k ? d.klien : d.panel) : ' +
      JSON.stringify(base) + " + '/' + s + '/' + (k ? 'klien/' : ''); };";
    for (const [a, b] of [['      var MAP = ', '      ' + xu + '\n      var MAP = '],
      ["location.replace('/' + (MAP[s] || s) + '/' + (klien ? 'klien/' : ''))", 'location.replace(XU(MAP[s] || s, klien))'],
      ['  var RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;\n', '  var RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;\n  ' + xu + '\n'],
      ["location.href = '/' + s + '/' + (d === 'klien' ? 'klien/' : '')", "location.href = XU(s, d === 'klien')"],
      ["'xnk.web.id/' + last.s + (k ? '/klien' : '')", "XU(last.s, k).replace(/^https:\\/\\/|\\/$/g, '')"],
      [".href = '/' + last.s + '/' + (k ? 'klien/' : '')", '.href = XU(last.s, k)'],
      // a pasted link of either address ("xnkcoach.id/xnk", "https://xnk.web.id/vinna") still finds the coach
      ['.replace(/^xnk\\.web\\.id\\//, \'\')', '.replace(/^(https?:\\/\\/)?(www\\.)?(xnk\\.web\\.id|xnkcoach\\.id)\\//, \'\')']]) {
      if (!landing.includes(a)) throw new Error('build-hub: ' + a + ' tidak ada di hub-site/index.html');
      landing = landing.split(a).join(b);
    }
  }
  if (origin !== HUB_ORIGIN) {
    for (const a of ['<link rel="canonical" href="https://xnk.web.id/">', '<meta property="og:url" content="https://xnk.web.id/">']) {
      if (!landing.includes(a)) throw new Error('build-hub: ' + a + ' tidak ada di hub-site/index.html');
      landing = landing.split(a).join(a.replace(HUB_ORIGIN, origin));
    }
    landing = landing.split('content="' + HUB_ORIGIN + '/img/og.jpg"').join('content="' + origin + '/img/og.jpg"');
  }
  // Zan 2027-01-01: xnk.web.id tetap terbuka, tetapi memberi tahu Google bahwa xnkcoach.id alamat yang sebenarnya.
  if (origin === HUB_ORIGIN) landing = landing.replace('<link rel="canonical" href="https://xnk.web.id/">', '<link rel="canonical" href="https://xnkcoach.id/">');
  if (opts && opts.signup) landing = landingSignup(landing, opts.signup, origin);
  if (demo) {
    if (!landing.includes('"https://xnk.my.id/demo/')) throw new Error('build-hub: demo link tidak ada di hub-site/index.html');
    landing = landing.split('"https://xnk.my.id/demo/').join('"' + demo);
  }
  out['index.html'] = cspStatic(landingLd(landing, origin));
  Object.assign(out, seoFiles(hub, plain((landing.match(/<meta name="description" content="([^"]*)">/) || [])[1] || ''), base, origin, pages));
  out['favicon.ico'] = fs.readFileSync(path.join(SITE, 'desktop.ico'));
  // img/en/ (gambar berbahasa Inggris) hanya untuk xnkcoach.id: hub lama tidak punya halaman Inggris.
  for (const n of fs.readdirSync(path.join(SITE, 'img'))) {
    if (n !== 'en') out['img/' + n] = fs.readFileSync(path.join(SITE, 'img', n));
    else if (origin !== HUB_ORIGIN) for (const m of fs.readdirSync(path.join(SITE, 'img', n))) out['img/en/' + m] = fs.readFileSync(path.join(SITE, 'img', n, m));
  }
  // T-2265: huruf landing (Inter Tight, JetBrains Mono; OFL, berkas lisensi ikut), dari situs sendiri: tanpa Google, ikut offline.
  for (const n of fs.readdirSync(path.join(SITE, 'fonts'))) out['fonts/' + n] = fs.readFileSync(path.join(SITE, 'fonts', n));
  // Bisa dipasang (PWA): manifest + service worker yang hanya melayani halaman depan; nama cache ikut isi landing.
  out['manifest.webmanifest'] = fs.readFileSync(path.join(SITE, 'manifest.webmanifest'), 'utf8');
  const sw = fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8');
  if (!sw.includes('__HASH__')) throw new Error('build-hub: __HASH__ tidak ada di hub-site/sw.js');
  out['sw.js'] = sw.replace('__HASH__', sha(landing + out['manifest.webmanifest']));
  return out;
}

/**
 * T-3173 follow-up (xnkcoach.id, 2026-12-13): coaches sign up themselves at <signup> (Pro free for 14 days, then Free),
 * pay their plan from the panel, and every coach is backed up each night. Only the site that passes opts.signup
 * (build-xnkcoach.js) gets this; the hub (xnk.web.id) stays byte for byte the same. Every anchor must exist.
 */
const LANDING_DESC_OLD = 'Aplikasi resmi XNK Coach untuk personal trainer di Indonesia. Kelola booking jadwal, program latihan, gizi, progres, dan pembayaran klien dalam satu aplikasi.';
const LANDING_DESC_NEW = 'XNK Coach: aplikasi untuk personal trainer, trainer gym, dan fitness coach. Booking, program latihan, gizi, progres, dan pembayaran klien. Free untuk 3 klien.';

/** Two FAQ rows for xnkcoach.id: what it is and what it costs (numbers from hub-harga.js). */
function faqPrepend() {
  const t = k => harga.TIERS.find(x => x.key === k);
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const st = t('starter'), p30 = t('pro30');
  return '        <details><summary>Apa itu XNK Coach?</summary><p>Aplikasi untuk personal trainer, trainer gym, dan fitness coach di Indonesia. Coach mengatur jadwal, program latihan, gizi, progres, dan pembayaran klien. Klien booking dan mencatat latihan dari HP.</p></details>\n' +
    `        <details><summary>Berapa harga XNK Coach?</summary><p>Free untuk 3 klien aktif. Starter ${rp(st.bulanan)} per bulan untuk 10 klien. Pro 30 ${rp(p30.bulanan)} per bulan. Akun baru mencoba Pro 14 hari gratis.</p></details>\n` +
    '        <details><summary>Siapa yang membuat XNK Coach?</summary><p><a href="/tentang/yandura-jizdan/">Coach Yandura Jizdan</a>, personal trainer di Purwokerto.</p></details>\n';
}

function landingSignup(landing, signup, origin) {
  const host = origin.replace(/^https:\/\//, '');
  const S = esc(signup);
  const arrow = '<svg class="i go" aria-hidden="true"><use href="#i-arrow"/></svg>';
  const swaps = [
    // Daftar buttons open the sign-up page; the footer link still scrolls to the section.
    ['<a class="btn daftar" href="#daftar">Daftar</a>', `<a class="btn daftar" href="${S}">Daftar</a>`],
    ['<a class="btn ghost big" href="#daftar">Daftar</a>', `<a class="btn ghost big" href="${S}">Daftar</a>`],
    ['<a class="btn ghost" href="#daftar">Daftar</a></div>', `<a class="btn ghost" href="${S}">Daftar</a></div>`],
    ['<div><dt>Siap pakai</dt><dd>± 3 hari</dd></div>', '<div><dt>Coba Pro</dt><dd>14 hari gratis</dd></div>'],
    ['<h2 id="daftar-judul" data-split>Siap pakai<br>dalam ± 3 hari.</h2>', '<h2 id="daftar-judul" data-split>Daftar sendiri,<br>langsung pakai.</h2>'],
    ['<p class="mut" style="margin:0">Isi singkat, lalu pesannya terbuka di WhatsApp Anda. Kami balas untuk mengatur demo dan setup.</p>',
      '<p class="mut" style="margin:0">Dua menit, tanpa kartu.</p>'],
    [/<ol class="flow">[\s\S]*?<\/ol>/, '<ol class="flow">' +
      '<li><b>Isi data</b><span>Nama, email, alamat, PIN.</span></li>' +
      '<li><b>Kode email</b><span>Panel langsung terbuka.</span></li>' +
      '<li><b>Pro 14 hari gratis</b><span>Lalu Free, 3 klien.</span></li></ol>'],
    [/<div class="card form-card">\s*<form id="df"[\s\S]*?<\/form>\s*<\/div>|<div class="card form-card daftar-alt">[\s\S]*?<\/div>/,
      '<div class="card form-card"><h3 style="margin:0">Daftar coach</h3>' +
      `<p class="mut">${esc(host)}/namaanda</p>` +
      `<a class="btn big" href="${S}">Daftar sekarang ${arrow}</a>` +
      '<p class="note">Bayar nanti dari panel.</p></div>'],
    [/<summary>Saya coach\. Bagaimana cara bergabung\?<\/summary><p>[\s\S]*?<\/p>/,
      `<summary>Saya coach. Bagaimana cara bergabung?</summary><p>Daftar di <a href="${S}">${esc(host)}/daftar</a>. Pro gratis 14 hari, lalu Free.</p>` +
      '</details><details><summary>Bagaimana cara bayar paket?</summary><p>Di panel: Pengaturan → Akun → Bayar paket. Transfer, unggah bukti.</p>'],
    ['setelah <code>xnk.web.id/</code>.', `setelah <code>${esc(host)}/</code>.`],
    ['<p>Hanya Anda dan coach Anda. Data tidak dibagikan ke coach lain atau ke pihak luar.</p>',
      '<p>Hanya Anda dan coach Anda. Data tidak dibagikan ke coach lain atau ke pihak luar. Lihat <a href="/privasi/">Privasi</a>.</p>'],
    ['Alamat Anda ada di xnk.web.id/namaanda.', `Alamat Anda ada di ${esc(host)}/namaanda.`],
    ['<div class="card"><span class="ic"><svg class="i" aria-hidden="true"><use href="#i-wifioff"/></svg></span><b>Tetap jalan tanpa sinyal</b>',
      '<div class="card"><span class="ic"><svg class="i" aria-hidden="true"><use href="#i-down"/></svg></span><b>Cadangan tiap malam</b><p>Disalin tiap malam, diuji tiap bulan.</p></div>\n        ' +
      '<div class="card"><span class="ic"><svg class="i" aria-hidden="true"><use href="#i-wifioff"/></svg></span><b>Tetap jalan tanpa sinyal</b>'],
    ['<div class="row"><span>xnk.web.id/</span><input id="slug"', `<div class="row"><span>${esc(host)}/</span><input id="slug"`],
    // SEO/GEO (2026-12-14): a description that names the offer, and two answer-first questions that AI answer engines and
    // the FAQ rich result can quote as they are (prices from hub-harga.js, never typed here).
    // T-3181: the coach help page exists only on xnkcoach.id.
    ['<a href="#masuk">Masuk</a><a href="#tanya">Tanya jawab</a><a href="#aplikasi">Aplikasi</a>',
      '<a href="#masuk">Masuk</a><a href="#tanya">Tanya jawab</a><a href="/bantuan/">Bantuan</a><a href="#aplikasi">Aplikasi</a>'],
    [LANDING_DESC_OLD, LANDING_DESC_NEW],
    // Zan 2027-01-01 (docs/platform/SEO.md): the words people type, in the title and the line above the headline.
    ['XNK Coach | Aplikasi Personal Trainer &amp; Manajemen Klien', 'Aplikasi Personal Trainer &amp; Trainer Gym | XNK Coach'],
    ['<span class="eyebrow rise">Untuk personal trainer &amp; studio</span>', '<span class="eyebrow rise">Aplikasi personal trainer gym</span>'],
    ['<a href="#tanya">Tanya jawab</a><a href="/bantuan/">Bantuan</a>', '<a href="#tanya">Tanya jawab</a><a href="/personal-trainer/">Cari personal trainer</a><a href="/aplikasi/gratis/">Aplikasi gratis</a><a href="/aplikasi/manajemen-gym/">Untuk studio</a><a href="/artikel/">Artikel</a><a href="/bantuan/">Bantuan</a>'],
    // Zan 2027-01-01: one page per main feature (platform/tools/build-fitur.js), linked from the matching captions.
    ...[['jadwal', 'booking'], ['program', 'program-latihan'], ['uang', 'keuangan'], ['poster', 'cari-klien'], ['makan', 'gizi']].map(([k, page]) =>
      [new RegExp('(<div class="cap2" data-k="' + k + '">[\\s\\S]*?</ul>)</div>'), (m, a) => a + '<a class="lanjut" href="/fitur/' + page + '/">Selengkapnya ' + arrow + '</a></div>']),
    ['<div class="faq">\n', '<div class="faq">\n' + faqPrepend()],
  ];
  for (const [a, b] of swaps) {
    const hit = typeof a === 'string' ? landing.includes(a) : a.test(landing);
    if (!hit) throw new Error('build-hub: ' + a + ' tidak ada di hub-site/index.html');
    landing = typeof a === 'string' ? landing.split(a).join(b) : landing.replace(a, typeof b === 'function' ? b : () => b);
  }
  // "Pilih <paket>" opens sign-up too (everyone starts on the trial; paying is from the panel).
  landing = landing.split('href="#daftar" data-plan=').join(`href="${S}" data-plan=`);
  return landing;
}

/**
 * Wave 8 (xnkcoach.id): every active coach's public page at /<slug>/ (the hub's /<slug>/info/ page, same look), its
 * logo or letter icon next to it. klienOf(c) = the coach's portal address (moved coaches: the new app; others: the hub).
 * A coach with its own infoUrl (the owner: xnkbooking.my.id) keeps that page and gets none here.
 */
function coachPageFiles(hub, opts) {
  const origin = opts.origin, out = {};
  for (const c of hub.coaches) {
    if (c.inactive || c.infoUrl) continue;
    out[c.slug + '/index.html'] = infoPage(c, { origin, klien: opts.klienOf(c), data: opts.data && opts.data[c.slug] });
    if (c.logoFile) out[`${c.slug}/logo.${c.logoFile.ext}`] = c.logoFile.body;
  }
  return out;
}

/**
 * T-2265: harga (tools/hub-harga.js), form daftar lewat WhatsApp, tautan Instagram. Dijalankan sebelum <!--CONTACT-->
 * diganti, karena pengganti form (kontak bukan wa.me) memakai tombol kontak yang sama.
 */
function landingSales(landing, hub) {
  for (const k of ['<!--HARGA-->', '<!--DAFTAR-->', '<!--/DAFTAR-->', '<!--PAKET-->', '<!--IG-->', '<!--IG-FOOT-->', '{{mulai}}', '{{mulaiFakta}}']) {
    if (!landing.includes(k)) throw new Error('build-hub: ' + k + ' tidak ada di hub-site/index.html');
  }
  landing = landing.split('{{mulaiFakta}}').join(harga.mulaiFakta()).split('{{mulai}}').join(harga.mulai()).replace('<!--HARGA-->', () => harga.render());
  const block = /<!--DAFTAR-->([\s\S]*?)<!--\/DAFTAR-->/;
  if (WA_RE.test(hub.contact)) {
    landing = landing.replace(block, (m, form) => form.split('__WA__').join(esc(hub.contact)).replace('<!--PAKET-->', harga.planOptions()));
  } else {
    // Tanpa nomor WhatsApp: tidak ada form (pesan tidak bisa diisi otomatis); tombol kontak (bila ada) di kolom kiri.
    landing = landing.replace(block, '<div class="card form-card daftar-alt"><h3>Hubungi tim XNK</h3><p class="mut">Ceritakan nama, kota, jumlah klien, dan paket yang Anda minati. Kami atur demo 30 menit di HP Anda.</p></div>');
  }
  if (landing.includes('__WA__') || landing.includes('<!--PAKET-->')) throw new Error('build-hub: penanda form daftar tersisa di hub-site/index.html');
  const ig = hub.instagram, handle = ig ? '@' + ig.replace(/\/$/, '').split('/').pop() : '';
  return landing
    .split('<!--IG-->').join(ig ? `<a class="btn ghost" href="${esc(ig)}" rel="noopener"><svg class="i" aria-hidden="true"><use href="#i-insta"/></svg>${esc(handle)}</a>` : '')
    .split('<!--IG-FOOT-->').join(ig ? `<a href="${esc(ig)}" rel="noopener">Instagram</a>` : '');
}

/** Teks polos dari potongan HTML landing (tanpa tag, entitas dasar dikembalikan). */
function plain(s) {
  return String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

/**
 * T-2265: data terstruktur (schema.org) untuk mesin pencari: aplikasi + harga per paket, dan tanya jawab dari .faq.
 * <script type="application/ld+json"> tidak dijalankan browser, jadi tidak ikut sidik CSP; '<' ditulis \u003c.
 */
function landingLd(landing, origin) {
  const O = origin || HUB_ORIGIN;
  const desc = plain((landing.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '');
  const faqBox = (landing.match(/<div class="faq">([\s\S]*?)<\/div>/) || [])[1] || '';
  const faq = [...faqBox.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
    .map(m => ({ '@type': 'Question', name: plain(m[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) } }));
  const ld = [{ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'XNK Coach', url: O + '/', description: desc, inLanguage: 'id',
    applicationCategory: 'BusinessApplication', operatingSystem: 'Web, Android, Windows, macOS', image: O + '/img/og.jpg', offers: harga.offers(O + '/') }];
  ld.push({ '@context': 'https://schema.org', '@type': 'Organization', '@id': O + '/#org', name: 'XNK Coach', alternateName: 'XNK', url: O + '/',
    logo: O + '/img/icon-512.png', areaServed: 'ID',
    founder: { '@type': 'Person', name: 'Yandura Jizdan', homeLocation: { '@type': 'City', name: 'Purwokerto' } },
    address: { '@type': 'PostalAddress', addressLocality: 'Purwokerto', addressRegion: 'Jawa Tengah', addressCountry: 'ID' } },
  { '@context': 'https://schema.org', '@type': 'WebSite', '@id': O + '/#website', name: 'XNK Coach', alternateName: ['XNK', O.replace(/^https:\/\//, '')], url: O + '/', inLanguage: 'id', publisher: { '@id': O + '/#org' } });
  if (faq.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq });
  if (!landing.includes('</head>')) throw new Error('build-hub: </head> tidak ada di hub-site/index.html');
  return landing.replace('</head>', () => ld.map(o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>\n').join('') + '</head>');
}

/** Tempat sebagai teks: "nama<sep>kota", atau kota saja bila nama tempat kosong (coach yang daftar sendiri). */
function plText(pl, sep) { return pl.name ? pl.name + sep + pl.city : pl.city; }

/** Kota → bagian alamat: huruf kecil, tanpa aksen, tanda hubung. */
function citySlug(city) {
  return String(city).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'kota';
}

/** Coach aktif bertempat, dikelompokkan per kota: { slug: { city, coaches } }. */
function cityGroups(hub) {
  const g = {};
  for (const c of hub.coaches) {
    if (c.inactive || !c.place || !c.place.city) continue;
    const k = citySlug(c.place.city);
    (g[k] = g[k] || { city: c.place.city, coaches: [] }).coaches.push(c);
  }
  return g;
}

/**
 * SEO lokal: /personal-trainer/<kota>/ (satu halaman per kota, untuk pencarian "personal trainer <kota>") dan
 * /personal-trainer/ (semua kota). HTML statis tanpa skrip, hanya data publik hub.json.
 */
function cityPages(hub, base, origin, pages) {
  base = base || '';
  const O = origin || HUB_ORIGIN;
  const rel = c => pages ? `/${c.slug}/` : `${base}/${c.slug}/info/`;
  const abs = c => pages ? `${O}/${c.slug}/` : `${base || HUB_ORIGIN}/${c.slug}/info/`;
  const groups = cityGroups(hub), out = {};
  const keys = Object.keys(groups).sort();
  if (!keys.length) return out;
  const css = '<style>:root{color-scheme:light dark;--bg:#fafaf9;--fg:#0b0b0b;--mut:#5f5f5b;--line:#e2e2de;--card:#fff}' +
    '@media (prefers-color-scheme:dark){:root{--bg:#0b0b0b;--fg:#f5f5f3;--mut:#a3a39e;--line:#2a2a28;--card:#151514}}' +
    '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:1rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    'main{max-width:46rem;margin:0 auto;padding:2rem 1rem 3rem}nav.crumb{font-size:.875rem;color:var(--mut)}nav.crumb a{color:inherit}' +
    'h1{font-size:clamp(1.75rem,6vw,2.5rem);line-height:1.15;margin:.75rem 0}p.lead{color:var(--mut)}' +
    'ul.list{list-style:none;padding:0;margin:1.5rem 0;display:grid;gap:.75rem}ul.list a{display:block;padding:1rem 1.1rem;min-height:44px;border:1px solid var(--line);border-radius:1.1rem;background:var(--card);color:inherit;text-decoration:none}' +
    'ul.list b{display:block;font-size:1.1rem}ul.list span{color:var(--mut);font-size:.9rem}footer{margin-top:2rem;font-size:.875rem;color:var(--mut)}footer a{color:inherit}</style>';
  const page = (title, desc, url, body, ld) => cspStatic(['<!doctype html>', '<html lang="id">', '<head>', '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">', `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`, `<link rel="canonical" href="${esc(O === HUB_ORIGIN ? url.replace(HUB_ORIGIN, 'https://xnkcoach.id') : url)}">`,
    '<meta property="og:type" content="website">', '<meta property="og:locale" content="id_ID">', `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`, `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${O}/img/og.jpg">`, '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="icon" type="image/png" href="/img/icon-192.png">', css,
    ...ld.map(o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>'),
    '</head>', '<body>', '<main>', body,
    `<footer>Coach memakai <a href="${O}/">XNK Coach</a> untuk jadwal, program latihan, gizi, dan progres klien.</footer>`,
    '</main>', '</body>', '</html>', ''].join('\n'));
  for (const k of keys) {
    const { city, coaches } = groups[k];
    const url = `${O}/personal-trainer/${k}/`;
    const title = `Personal Trainer ${city} · ${coaches.length} coach`;
    const desc = `Cari personal trainer di ${city}: ${coaches.map(c => c.brand).join(', ')}. Lihat tempat latihan, paket, harga, dan jam kosong, lalu daftar online.`;
    const items = coaches.map(c => `<li><a href="${esc(c.infoUrl || rel(c))}"><b>${esc(c.brand)}</b><span>Personal trainer · ${esc(plText(c.place, ', '))}</span></a></li>`).join('\n');
    const body = `<nav class="crumb" aria-label="Remah roti"><a href="/">Beranda</a> › <a href="/personal-trainer/">Personal trainer</a> › ${esc(city)}</nav>\n` +
      `<h1>Personal Trainer di ${esc(city)}</h1>\n<p class="lead">${coaches.length} personal trainer di ${esc(city)}. Pilih coach untuk melihat tempat latihan, paket, harga, dan jam kosong.</p>\n<ul class="list">\n${items}\n</ul>`;
    const ld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Personal Trainer ' + city, url,
      itemListElement: coaches.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: c.infoUrl || abs(c), name: c.brand })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: O + '/' },
      { '@type': 'ListItem', position: 2, name: 'Personal trainer', item: O + '/personal-trainer/' },
      { '@type': 'ListItem', position: 3, name: city, item: url }] }];
    out[`personal-trainer/${k}/index.html`] = page(title, desc, url, body, ld);
  }
  const url = O + '/personal-trainer/';
  const items = keys.map(k => `<li><a href="/personal-trainer/${k}/"><b>Personal Trainer ${esc(groups[k].city)}</b><span>${groups[k].coaches.length} coach</span></a></li>`).join('\n');
  out['personal-trainer/index.html'] = page('Personal Trainer per kota · XNK Coach', 'Cari personal trainer di kota Anda: ' + keys.map(k => groups[k].city).join(', ') + '. Lihat paket, harga, dan jam kosong, lalu daftar online.', url,
    `<nav class="crumb" aria-label="Remah roti"><a href="/">Beranda</a> › Personal trainer</nav>\n<h1>Personal Trainer per kota</h1>\n<p class="lead">Pilih kota untuk melihat personal trainer di sana.</p>\n<ul class="list">\n${items}\n</ul>`,
    [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Personal Trainer per kota', url,
      itemListElement: keys.map((k, i) => ({ '@type': 'ListItem', position: i + 1, url: `${O}/personal-trainer/${k}/`, name: 'Personal Trainer ' + groups[k].city })) }]);
  return out;
}

/** SEO/GEO: data terstruktur halaman info coach (bisnis lokal + remah roti). Hanya data publik dari hub.json. */
function infoLd(c, url, desc, logo, ptTitle) {
  const pl = c.place || null;
  const biz = { '@context': 'https://schema.org', '@type': ['LocalBusiness', 'HealthAndBeautyBusiness'], '@id': url + '#coach',
    name: c.brand, url, description: desc, inLanguage: 'id', image: logo ? HUB_ORIGIN + logo : HUB_ORIGIN + '/img/og.jpg',
    knowsAbout: ['Personal training', 'Latihan beban', 'Gizi', 'Penurunan berat badan'], isPartOf: { '@id': HUB_ORIGIN + '/#website' } };
  if (pl) biz.address = Object.assign({ '@type': 'PostalAddress', addressLocality: pl.city, addressCountry: 'ID' }, pl.name ? { name: pl.name } : {});
  if (pl) biz.areaServed = { '@type': 'City', name: pl.city };
  if (c.contactUrl) biz.sameAs = [c.contactUrl].concat(c.instagramUrl ? [c.instagramUrl] : []);
  else if (c.instagramUrl) biz.sameAs = [c.instagramUrl];
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Beranda', item: HUB_ORIGIN + '/' },
    ...(pl ? [{ '@type': 'ListItem', position: 2, name: 'Personal Trainer ' + pl.city, item: `${HUB_ORIGIN}/personal-trainer/${citySlug(pl.city)}/` }] : []),
    { '@type': 'ListItem', position: pl ? 3 : 2, name: c.brand, item: url }] };
  const meta = '<meta property="og:locale" content="id_ID">\n' +
    `<meta name="twitter:title" content="${esc(ptTitle)}">\n<meta name="twitter:description" content="${esc(desc)}">\n` +
    '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">\n';
  return meta + [biz, crumbs].map(o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>\n').join('');
}

/**
 * GEO: /llms.txt (llmstxt.org) supaya asisten AI (ChatGPT, Claude, Perplexity, Gemini) bisa merangkum XNK dan
 * menyebut coach aktif dengan benar. Hanya data publik: nama, tempat, kota, alamat halaman info.
 */
function llmsTxt(hub, desc, origin, pages) {
  const O = origin || HUB_ORIGIN;
  const active = hub.coaches.filter(c => !c.inactive);
  const L = ['# XNK Coach', '', '> ' + desc, '',
    'XNK Coach dibuat oleh Yandura Jizdan di Purwokerto, Jawa Tengah. XNK Coach adalah aplikasi web untuk personal trainer di Indonesia dan klien mereka: jadwal dan booking sesi, program latihan dan pencatat latihan, gizi dan catatan makan, progres tubuh, laporan PDF, keuangan, serta pengingat. Klien memakai portal di ponsel; coach memakai panel di ponsel atau komputer. Bahasa: Indonesia.', '',
    '## Halaman utama', '', `- [XNK Coach](${O}/): fitur, harga paket coach, demo, dan pendaftaran lewat WhatsApp`];
  if (active.length) {
    L.push('', '## Coach di XNK', '');
    for (const c of active) {
      const pl = c.place ? ` — ${plText(c.place, ', ')}` : '';
      L.push(`- [${c.brand}](${c.infoUrl || (pages ? `${O}/${c.slug}/` : `${HUB_ORIGIN}/${c.slug}/info/`)}): personal trainer${pl}; paket, harga, jam kosong, daftar online`);
    }
  }
  const g = cityGroups(hub), ks = Object.keys(g).sort();
  if (ks.length) { L.push('', '## Personal trainer per kota', ''); for (const k of ks) L.push(`- [Personal Trainer ${g[k].city}](${O}/personal-trainer/${k}/): ${g[k].coaches.map(c => c.brand).join(', ')}`); }
  L.push('', '## Opsional', '', `- [Sitemap](${O}/sitemap.xml)`, '');
  return L.join('\n');
}

/**
 * T-2265: robots.txt dan sitemap.xml. Yang didaftarkan: halaman depan dan /<slug>/info/ coach aktif. Panel dan portal
 * coach (halaman masuk) tidak perlu dirayapi; halaman pengalih dan coach tidak aktif sudah noindex (dibiarkan terbaca
 * supaya noindex-nya terlihat). Tanpa lastmod, supaya build tetap sama byte demi byte.
 */
function seoFiles(hub, desc, base, origin, pages) {
  const O = origin || HUB_ORIGIN;
  const active = hub.coaches.filter(c => !c.inactive);
  const robots = ['User-agent: *', 'Allow: /', 'Disallow: /adminxnk/', 'Disallow: /_hub/', 'Disallow: /_lib/']
    .concat(...active.map(c => [`Disallow: /${c.slug}/`, `Allow: /${c.slug}/info/`]))
    .concat(['', `Sitemap: ${O}/sitemap.xml`, '']).join('\n');
  const cities = Object.keys(cityGroups(hub)).sort();
  // Only pages of this site: on another address (xnkcoach.id) the coach info pages stay on the hub.
  // Hub lama: halaman depan dan kota menunjuk xnkcoach.id sebagai alamat aslinya, jadi tidak masuk sitemap-nya.
  const urls = (O === HUB_ORIGIN ? [] : [O + '/'].concat(cities.length ? [O + '/personal-trainer/'] : [], cities.map(k => `${O}/personal-trainer/${k}/`))).concat( O === HUB_ORIGIN ? active.filter(c => !c.infoUrl).map(c => `${HUB_ORIGIN}/${c.slug}/info/`) : pages ? active.filter(c => !c.infoUrl).map(c => `${O}/${c.slug}/`) : []);
  const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n') + '\n</urlset>\n';
  return Object.assign({ 'robots.txt': robots, 'sitemap.xml': sitemap, 'llms.txt': llmsTxt(hub, desc, O, pages) }, cityPages(hub, base, O, pages));
}

/** build-tenant.js dari checkout XNK lain (commit coach itu), atau milik build ini. */
function tenantFor(v) {
  if (!v || !v.dir) return tenant;
  const file = path.join(path.resolve(v.dir), 'apps-script', 'xnk-library', 'tools', 'build-tenant.js');
  if (!fs.existsSync(file)) throw new Error('build-hub: ' + file + ' tidak ada (commit ' + v.commit + ').');
  return require(file);
}

function write(outDir, files) {
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [n, t] of Object.entries(files)) {
    const p = path.join(outDir, n);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, t);
  }
}

module.exports = { citySlug, cityGroups, plText, MOVED_EXEC_RE, build, write, readHub, movedTo, IG_RE, WA_RE, slugError, readLogo, cleanPlace, PLACE_MAX, imageKind, imageSize, RESERVED, SLUG_RE, SECRET_RE, CSP_APP, ACCENTS, ACCENT_NAMES, LOGO_MAX, VAPID_RE, pushPage, aliasFiles, inactiveFiles, landingFiles, coachPageFiles, infoPage, infoStatic };

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const cfgFile = flag('--config');
  const verFile = flag('--versions');
  const out = args[0];
  if (!out || !cfgFile) { console.error('pakai: build-hub.js <outDir> --config hub.json [--versions versions.json]'); process.exit(1); }
  try {
    const versions = verFile ? JSON.parse(fs.readFileSync(verFile, 'utf8')) : {};
    const r = build(JSON.parse(fs.readFileSync(cfgFile, 'utf8')), { versions, baseDir: path.dirname(path.resolve(cfgFile)) });
    write(path.resolve(out), r.files);
    console.log(`Hub XNK: ${r.coaches.length} coach (${r.coaches.map(c => c.slug).join(', ') || '-'}), ${Object.keys(r.files).length} berkas → ${out}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

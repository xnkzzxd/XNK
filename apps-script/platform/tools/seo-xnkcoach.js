'use strict';
// SEO + GEO for xnkcoach.id (2026-12-14), run by pt-scheduler/tools/build-xnkcoach.js on the built site (dist/xnkcoach).
// Only this site: the hub (xnk.web.id) build is untouched.
//   - share images (Open Graph 1200 × 630): front page and sign-up are committed (site/og/, made by
//     xnk-library/tools/build-og.js --static); each coach and city page gets its own address under /img/og/, first
//     filled with the front image, then drawn by build-og.js from og-jobs.json when the workflow has a browser
//   - meta: og:image size / type / alt, twitter large card, og tags on /daftar/, /privasi/, /syarat/
//   - structured data: coach pages point at xnkcoach.id (not the hub), app + organisation get publisher, features,
//     screenshots and profiles, sign-up and legal pages get WebPage + breadcrumbs
//   - sitemap (+ sign-up and legal pages), robots.txt (answer engines named, same rules), llms.txt (facts, prices, FAQ)
const fs = require('fs');
const path = require('path');

const OG_SRC = path.join(__dirname, '..', 'site', 'og');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

// Answer engines and AI crawlers, named so their own group keeps the same rules (a named group replaces "*").
const AI_BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'PerplexityBot', 'Perplexity-User', 'ClaudeBot', 'Claude-SearchBot',
  'Claude-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'meta-externalagent'];
const PRIVATE = ['/xnk/', '/demo/', '/adminxnk/'];

function ogMeta(O, img, alt) {
  return [`<meta property="og:image" content="${O}${img}">`, '<meta property="og:image:type" content="image/jpeg">',
    '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(alt)}">`, '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${O}${img}">`].join('\n');
}

/** Rewrites every JSON-LD block of a page through fn(obj) → obj (or null to drop it). */
function mapLd(html, fn) {
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (m, body) => {
    const o = fn(JSON.parse(body));
    return o ? ld(o) : '';
  });
}

/** Drops the page's og:image / twitter image tags (the new block goes after og:url or the canonical link). */
function stripImg(html) {
  return html.replace(/<meta (property|name)="(og:image(:[a-z]+)?|twitter:image(:alt)?|twitter:card)" content="[^"]*">\n?/g, '');
}

function putAfter(html, re, block) {
  const m = html.match(re);
  if (!m) throw new Error('seo-xnkcoach: anchor ' + re + ' not found');
  return html.replace(m[0], m[0] + '\n' + block);
}

function citySlug(city) {
  return String(city).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'kota';
}

function llms(O, hub, harga, coaches, cities) {
  const t = k => harga.TIERS.find(x => x.key === k);
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const L = ['# XNK Coach', '',
    '> XNK Coach adalah aplikasi untuk personal trainer di Indonesia: jadwal dan booking, program latihan, gizi, progres, dan pembayaran klien di satu tempat. Free untuk 3 klien; akun baru mencoba Pro 14 hari gratis.', '',
    'XNK Coach dibuat oleh Yandura Jizdan di Purwokerto, Jawa Tengah, Indonesia. Coach memakai panel di HP atau komputer; klien memakai portal di HP (masuk dengan nomor WhatsApp, tanpa kata sandi). Bahasa: Indonesia. Alamat resmi: xnkcoach.id (situs) dan app.xnkcoach.id (aplikasi). Alamat lama xnk.my.id dan xnk.web.id sudah tidak dipakai untuk pendaftaran baru.', '',
    '## Fakta singkat', '',
    '- Untuk: personal trainer, coach online, studio kecil, dan gym di Indonesia.',
    '- Fitur: booking dan jadwal oleh klien, program latihan dan pencatat latihan, rekor (PR), gizi dan target kalori, berat dan ukuran tubuh, foto progres, laporan PDF, keuangan (tagihan dan pembayaran), pengingat dan notifikasi push, halaman publik coach.',
    '- Daftar: sendiri di ' + O.replace(/^https:\/\//, '') + '/daftar, sekitar dua menit, tanpa kartu kredit.',
    '- Bayar paket: dari panel coach (transfer bank atau QRIS, unggah bukti).',
    '- Data: tiap coach punya tempat data sendiri; klien bisa mengunduh data, minta perbaikan, atau minta hapus akun.', '',
    '## Harga (per bulan, Rupiah)', ''];
  for (const x of harga.TIERS) L.push(`- ${x.name}: ${x.bulanan ? rp(x.bulanan) : 'gratis'} — ${x.limit}`);
  L.push('- Tahunan = 10 × bulanan. Akun baru: Pro 14 hari gratis, lalu Free (3 klien) bila tidak membayar.', '',
    '## Halaman utama', '',
    `- [XNK Coach](${O}/): fitur, harga, tanya jawab, demo`,
    `- [Daftar sebagai coach](${O}/daftar/): buat akun, Pro 14 hari gratis`,
    `- [Pasang aplikasi](${O}/aplikasi/): Android, Windows, Mac, iPhone ([English](${O}/en/aplikasi/))`,
    `- [Bantuan](${O}/bantuan/): jawaban singkat untuk coach (klien, jadwal, notifikasi, paket, data)`,
    `- [Kebijakan Privasi](${O}/privasi/): data apa yang disimpan dan hak pengguna`,
    `- [Syarat Layanan](${O}/syarat/)`);
  if (coaches.length) {
    L.push('', '## Coach di XNK Coach', '');
    for (const c of coaches) L.push(`- [${c.brand}](${c.infoUrl || `${O}/${c.slug}/`}): personal trainer${c.place ? ` — ${c.place.name ? c.place.name + ', ' : ''}${c.place.city}` : ''}; paket, harga, jam kosong, daftar online`);
  }
  if (cities.length) {
    L.push('', '## Personal trainer per kota', '');
    for (const g of cities) L.push(`- [Personal Trainer ${g.city}](${O}/personal-trainer/${g.key}/): ${g.coaches.map(c => c.brand).join(', ')}`);
  }
  L.push('', '## Tanya jawab', '',
    '- Apa itu XNK Coach? Aplikasi untuk personal trainer di Indonesia untuk mengatur jadwal, program latihan, gizi, progres, dan pembayaran klien.',
    `- Berapa harganya? Free untuk 3 klien aktif, Starter ${rp(t('starter').bulanan)}/bulan (10 klien), Pro 30 ${rp(t('pro30').bulanan)}/bulan, Pro Unlimited ${rp(t('pro').bulanan)}/bulan, Studio ${rp(t('studio').bulanan)}/bulan (5 coach).`,
    '- Apakah klien perlu mengunduh aplikasi? Tidak. Portal klien dibuka di browser HP dan bisa ditambahkan ke layar utama.',
    '- Bagaimana coach bergabung? Daftar di xnkcoach.id/daftar. Pro gratis 14 hari, lalu Free.', '',
    '## Opsional', '', `- [Sitemap](${O}/sitemap.xml)`, '');
  return L.join('\n');
}

/**
 * opts: { origin, hub (readHub result), harga (hub-harga.js) }. Edits the built files in out and returns the list of
 * images still to draw ([{ spec, out }], paths relative to out), also written to out/og-jobs.json.
 */
function seoXnkcoach(out, opts) {
  const O = opts.origin, hub = opts.hub, harga = opts.harga;
  const host = O.replace(/^https:\/\//, '');
  const rd = f => fs.readFileSync(path.join(out, f), 'utf8');
  const wr = (f, s) => fs.writeFileSync(path.join(out, f), s);
  const has = f => fs.existsSync(path.join(out, f));
  fs.mkdirSync(path.join(out, 'img', 'og', 'c'), { recursive: true });
  fs.mkdirSync(path.join(out, 'img', 'og', 'kota'), { recursive: true });
  for (const n of fs.readdirSync(OG_SRC)) fs.copyFileSync(path.join(OG_SRC, n), path.join(out, 'img', 'og', n));
  const fallback = path.join(OG_SRC, 'xnkcoach.jpg');
  const jobs = [];
  const job = (rel, spec) => { fs.copyFileSync(fallback, path.join(out, rel)); jobs.push({ spec, out: rel }); };
  const coaches = hub.coaches.filter(c => !c.inactive);
  const pageCoaches = coaches.filter(c => !c.infoUrl && has(c.slug + '/index.html'));

  // Front page: the new image, features and profiles in the structured data.
  if (has('index.html')) {
    let h = stripImg(rd('index.html')).replace(/<meta property="og:image:alt" content="[^"]*">\n?/, '');
    h = putAfter(h, /<meta property="og:url" content="[^"]*">/, ogMeta(O, '/img/og/xnkcoach.jpg', 'XNK Coach: aplikasi personal trainer. Free 3 klien, Starter 99 ribu per bulan, Pro 14 hari gratis.'));
    const same = [hub.instagram].filter(Boolean);
    h = mapLd(h, o => {
      if (o['@type'] === 'SoftwareApplication') {
        Object.assign(o, { '@id': O + '/#app', image: O + '/img/og/xnkcoach.jpg', publisher: { '@id': O + '/#org' },
          screenshot: ['coach-dashboard', 'coach-klien', 'klien-hari-ini', 'klien-latihan'].map(n => O + '/img/' + n + '.jpg'),
          featureList: ['Booking dan jadwal oleh klien', 'Program latihan dan pencatat latihan', 'Gizi dan target kalori', 'Progres tubuh dan foto',
            'Laporan PDF', 'Tagihan dan pembayaran', 'Pengingat dan notifikasi push', 'Halaman publik coach'],
          countriesSupported: 'ID', availableLanguage: 'id' });
      }
      if (o['@type'] === 'Organization') {
        Object.assign(o, { logo: { '@type': 'ImageObject', url: O + '/icon-512.png', width: 512, height: 512 }, slogan: 'Made to move',
          foundingLocation: { '@type': 'Place', name: 'Purwokerto, Jawa Tengah, Indonesia' } });
        if (same.length) o.sameAs = same;
        if (hub.contact) o.contactPoint = { '@type': 'ContactPoint', contactType: 'customer support', url: hub.contact, availableLanguage: ['id'], areaServed: 'ID' };
      }
      return o;
    });
    wr('index.html', h);
  }

  // Coach pages: own image, large card, structured data on this site instead of the hub.
  for (const c of pageCoaches) {
    const f = c.slug + '/index.html', img = `/img/og/c/${c.slug}.jpg`;
    const pl = c.place || null;
    let h = stripImg(rd(f));
    h = putAfter(h, /<meta property="og:url" content="[^"]*">/, ogMeta(O, img, `${c.brand}, personal trainer${pl ? ' di ' + pl.city : ''}`));
    h = mapLd(h, o => {
      const s = JSON.stringify(o).split('"https://xnk.web.id/').join('"' + O + '/');
      const x = JSON.parse(s);
      if (x['@id'] && /#coach$/.test(x['@id'])) {
        if (c.logoFile) x.logo = `${O}/${c.slug}/logo.${c.logoFile.ext}`;
        x.image = O + img;
        x.isPartOf = { '@id': O + '/#website' };
        x.makesOffer = { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Personal training', serviceType: 'Personal training' } };
      }
      return x;
    });
    wr(f, h);
    job(img.slice(1), { kind: 'coach', name: c.brand, city: pl && pl.city, place: pl && pl.name, url: host + '/' + c.slug,
      initial: (c.brand.match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase(),
      logo: c.logoFile ? { type: c.logoFile.type, file: `${c.slug}/logo.${c.logoFile.ext}` } : null });
  }

  // City pages.
  const groups = new Map();
  for (const c of coaches) if (c.place && c.place.city) {
    const k = citySlug(c.place.city);
    if (!groups.has(k)) groups.set(k, { key: k, city: c.place.city, coaches: [] });
    groups.get(k).coaches.push(c);
  }
  const cities = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
  for (const g of cities) {
    const f = `personal-trainer/${g.key}/index.html`;
    if (!has(f)) continue;
    const img = `/img/og/kota/${g.key}.jpg`;
    wr(f, putAfter(stripImg(rd(f)), /<meta property="og:url" content="[^"]*">/, ogMeta(O, img, 'Personal trainer di ' + g.city)));
    job(img.slice(1), { kind: 'city', city: g.city, count: g.coaches.length, url: `${host}/personal-trainer/${g.key}` });
  }
  if (has('personal-trainer/index.html')) {
    const img = '/img/og/kota.jpg';
    wr('personal-trainer/index.html', putAfter(stripImg(rd('personal-trainer/index.html')), /<meta property="og:url" content="[^"]*">/, ogMeta(O, img, 'Personal trainer per kota')));
    job(img.slice(1), { kind: 'cities', count: cities.length, url: host + '/personal-trainer' });
  }

  // Sign-up and legal pages: share tags + WebPage data.
  const pages = [['daftar', 'Daftar sebagai coach', '/img/og/daftar.jpg', 'Daftar XNK Coach: Pro 14 hari gratis'],
    ['aplikasi', 'Pasang aplikasi', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['en/aplikasi', 'Get the app', '/img/og/xnkcoach.jpg', 'XNK Coach'],
    ['bantuan', 'Bantuan', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['privasi', 'Kebijakan Privasi', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['syarat', 'Syarat Layanan', '/img/og/xnkcoach.jpg', 'XNK Coach']];
  for (const [slug, name, img, alt] of pages) {
    const f = slug + '/index.html';
    if (!has(f)) continue;
    let h = rd(f);
    const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || name;
    const desc = (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
    const url = `${O}/${slug}/`;
    h = putAfter(h, /<link rel="canonical" href="[^"]*">/, ['<meta property="og:type" content="website">', '<meta property="og:site_name" content="XNK Coach">',
      `<meta property="og:locale" content="${slug.startsWith('en/') ? 'en_US' : 'id_ID'}">`, `<meta property="og:title" content="${title}">`, `<meta property="og:description" content="${desc}">`,
      `<meta property="og:url" content="${url}">`, ogMeta(O, img, alt), `<meta name="twitter:title" content="${title}">`,
      `<meta name="twitter:description" content="${desc}">`].join('\n'));
    const data = [{ '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, name, inLanguage: slug.startsWith('en/') ? 'en' : 'id',
      isPartOf: { '@id': O + '/#website' }, about: { '@id': O + '/#app' }, primaryImageOfPage: O + img },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: O + '/' }, { '@type': 'ListItem', position: 2, name, item: url }] }];
    h = h.replace('</head>', () => data.map(ld).join('\n') + '\n</head>');
    wr(f, h);
  }

  // Sitemap: + sign-up and legal pages; robots: answer engines get the same rules by name.
  if (has('sitemap.xml')) {
    const extra = ['daftar', 'aplikasi', 'en/aplikasi', 'bantuan', 'privasi', 'syarat'].filter(s => has(s + '/index.html')).map(s => `  <url><loc>${O}/${s}/</loc></url>`);
    wr('sitemap.xml', rd('sitemap.xml').replace(`  <url><loc>${O}/</loc></url>\n`, m => m + extra.join('\n') + (extra.length ? '\n' : '')));
  }
  const rules = PRIVATE.map(p => 'Disallow: ' + p);
  wr('robots.txt', ['User-agent: *', ...rules, '',
    '# Search and AI answer engines are welcome; same rules.', ...AI_BOTS.map(b => 'User-agent: ' + b), 'Allow: /', ...rules, '',
    `Sitemap: ${O}/sitemap.xml`, ''].join('\n'));
  wr('llms.txt', llms(O, hub, harga, coaches, cities));

  wr('og-jobs.json', JSON.stringify(jobs, null, 1) + '\n');
  return jobs;
}

module.exports = { seoXnkcoach, AI_BOTS, llms };

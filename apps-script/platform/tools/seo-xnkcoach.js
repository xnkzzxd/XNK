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

const { fiturList } = require('./build-fitur.js');
const { halamanList } = require('./build-halaman.js');
const kota = require('./build-kota.js');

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

function llms(O, hub, harga, coaches, cities, en, data) {
  const t = k => harga.TIERS.find(x => x.key === k);
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const L = ['# XNK Coach', '',
    '> XNK Coach adalah aplikasi untuk personal trainer di Indonesia: jadwal dan booking, program latihan, gizi, progres, dan pembayaran klien di satu tempat. Free untuk 3 klien; akun baru mencoba Pro 14 hari gratis.', '',
    `XNK Coach dibuat oleh [Coach Yandura Jizdan](${O}/${kota.MAKER}/), personal trainer di Purwokerto, Jawa Tengah, Indonesia. ` + 'Coach memakai panel di HP atau komputer; klien memakai portal di HP (masuk dengan nomor WhatsApp, tanpa kata sandi). Bahasa: Indonesia dan Inggris. Alamat resmi: xnkcoach.id (situs), coach.xnkcoach.id (aplikasi coach), dan app.xnkcoach.id (aplikasi klien). Alamat lama xnk.my.id dan xnk.web.id sudah tidak dipakai untuk pendaftaran baru.', '',
    '## Fakta singkat', '',
    '- Untuk: personal trainer, coach online, studio kecil, dan gym di Indonesia.',
    '- Jadwal: klien melihat jam kosong, booking dan pindah jadwal sendiri; sesi 30–120 menit dengan jeda, seri mingguan, cuti coach, kelas grup (Studio), simpan ke kalender HP.',
    '- Latihan: program per klien, 30 template, lebih dari 1.400 gerakan (400+ dengan video), program otomatis, pencatat set dengan timer dan rekor (PR), jalan tanpa sinyal, impor dari Hevy, program jadi PDF atau gambar.',
    '- Gizi: target kalori dan makro, menu harian masakan Jawa dan Sunda, ganti menu, daftar belanja, catat makan (data TKPI dan USDA), catatan coach.',
    '- Progres: berat dan sembilan ukuran tubuh, foto pribadi, tes kebugaran, laporan awal dan laporan progres dalam PDF.',
    '- Keuangan: tagihan dengan jatuh tempo, rekening dan QRIS coach di aplikasi klien, bukti bayar, invoice dan kuitansi, pengeluaran, laba, bagi hasil coach. Klien membayar langsung ke coach.',
    '- Cari klien: halaman publik coach (paket, harga, jam kosong), poster jam kosong, ulasan klien, kartu bagikan.',
    '- Notifikasi push untuk coach dan klien, pesan WhatsApp siap kirim (dikirim coach sendiri), masuk dengan passkey atau PIN.',
    '- Perangkat: browser HP dan komputer, aplikasi Android, Windows, dan Mac, serta Layar Utama iPhone.',
    '- Daftar: sendiri di ' + O.replace(/^https:\/\//, '') + '/daftar, sekitar dua menit, tanpa kartu kredit.',
    '- Bayar paket: dari panel coach (transfer bank atau QRIS, unggah bukti).',
    '- Data: tiap coach punya tempat data sendiri; klien bisa mengunduh data, minta perbaikan, atau minta hapus akun.', '',
    '## Harga (per bulan, Rupiah)', ''];
  for (const x of harga.TIERS) L.push(`- ${x.name}: ${x.bulanan ? rp(x.bulanan) : 'gratis'} — ${x.limit}`);
  L.push('- Tahunan = 10 × bulanan. Akun baru: Pro 14 hari gratis, lalu Free (3 klien) bila tidak membayar.', '',
    '## Halaman utama', '',
    `- [XNK Coach](${O}/): fitur, harga, tanya jawab, demo`,
    ...fiturList(false).map(f => `- [${f.h1}](${O}/${f.dir}/): ${f.desc}`),
    ...halamanList({ hub, data }).filter(f => f.dir !== 'artikel').map(f => `- [${f.h1}](${O}/${f.dir}/): ${f.desc}`),
    `- [Daftar sebagai coach](${O}/daftar/): buat akun, Pro 14 hari gratis`,
    `- [Pasang aplikasi](${O}/aplikasi/): Android, Windows, Mac, iPhone ([English](${O}/en/aplikasi/))`,
    `- [Bantuan](${O}/bantuan/): jawaban singkat untuk coach (klien, jadwal, notifikasi, paket, data)`,
    `- [Kebijakan Privasi](${O}/privasi/): data apa yang disimpan dan hak pengguna`,
    `- [Syarat Layanan](${O}/syarat/)`);
  if (en) {
    L.push('', '## English', '', `- [XNK Coach in English](${O}/en/): personal trainer app, prices in US dollars`, `- [Sign up](${O}/en/signup/)`, `- [Help](${O}/en/help/)`,
      ...fiturList(true).filter(f => f.lang === 'en').map(f => `- [${f.h1}](${O}/${f.dir}/): ${f.desc}`));
  }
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

const CANON = /<link rel="canonical" href="[^"]*">/;
// What the app does now (docs/Features.md; dietitian features are the owner's account only and stay out).
const FEATURES = ['Booking dan pindah jadwal oleh klien', 'Kalender tanpa bentrok dan sisa sesi otomatis', 'Program latihan, 30 template, dan pencatat latihan', 'Program latihan otomatis', 'Kirim program sebagai PDF atau gambar',
  'Target kalori, menu harian, dan catat makan', 'Ukuran tubuh, foto progres, dan laporan PDF', 'Tagihan, QRIS, dan bukti bayar', 'Invoice, pengeluaran, dan laba', 'Halaman publik coach dan poster jam kosong', 'Ulasan klien',
  'Pengingat dan notifikasi push', 'Aplikasi Android, Windows, Mac, dan iPhone'];

/** Share tags (after the canonical link) and WebPage + breadcrumb data for a page that has none. */
function shareTags(h, O, slug, name, img, alt) {
  const en = slug.startsWith('en/');
  const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || name;
  const desc = (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
  const url = `${O}/${slug}/`;
  h = putAfter(h, CANON, ['<meta property="og:type" content="website">', '<meta property="og:site_name" content="XNK Coach">',
    `<meta property="og:locale" content="${en ? 'en_US' : 'id_ID'}">`, `<meta property="og:title" content="${title}">`, `<meta property="og:description" content="${desc}">`,
    `<meta property="og:url" content="${url}">`, ogMeta(O, img, alt), `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${desc}">`].join('\n'));
  const data = [{ '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, name, inLanguage: en ? 'en' : 'id',
    isPartOf: { '@id': O + '/#website' }, about: { '@id': O + '/#app' }, primaryImageOfPage: O + img },
  { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: en ? 'Home' : 'Beranda', item: O + (en ? '/en/' : '/') }, { '@type': 'ListItem', position: 2, name, item: url }] }];
  if (h.includes('"BreadcrumbList"')) data.pop();   // the page brings its own
  return h.replace('</head>', () => data.map(ld).join('\n') + '\n</head>');
}

const words = v => (Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\n]/)).map(x => String(x).trim()).filter(Boolean);

/** Offers of a coach page: every package with a price, or the general service when there is none. */
function packageOffers(d, url) {
  const svc = name => ({ '@type': 'Service', name, serviceType: 'Personal training' });
  const pk = ((d && d.prices && d.prices.packages) || []).filter(p => p && p.namaPaket && Number(p.harga) > 0).slice(0, 20);
  if (!pk.length) return { '@type': 'Offer', itemOffered: svc('Personal training') };
  return pk.map(p => Object.assign({ '@type': 'Offer', name: String(p.namaPaket), price: String(Math.round(Number(p.harga))), priceCurrency: 'IDR', url, itemOffered: svc(String(p.namaPaket)) },
    Number(p.jumlahSesi) > 0 ? { description: p.jumlahSesi + ' sesi' } : {}));
}

/** The one coach behind a page: Person with what the public profile shows. Never a phone number, and no rating
 *  (Google does not accept a business's own reviews of itself in structured data). */
function coachPerson(x, c, O) {
  const p = { '@type': 'Person', name: c.name, jobTitle: 'Personal Trainer', worksFor: { '@id': x['@id'] } };
  if (/^https:/.test(c.photo || '')) p.image = c.photo;
  const text = [c.headline, c.bio].map(s => String(s || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('. ');
  if (text) p.description = text.slice(0, 500);
  const ig = String(c.instagram || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(ig)) { p.sameAs = ['https://www.instagram.com/' + ig + '/']; if (!x.sameAs) x.sameAs = p.sameAs; }
  const spec = words(c.specialty);
  if (spec.length) { p.knowsAbout = spec; x.knowsAbout = ['Personal training'].concat(spec); }
  x.employee = p;
}

/** Up to two numbers on the share image: the lowest price and the client rating. */
function coachFacts(d, only) {
  if (!d) return [];
  const pk = ((d.prices && d.prices.packages) || []).filter(p => Number(p.harga) > 0), f = [];
  const k = n => n >= 1e6 ? String(Math.round(n / 1e4) / 100).replace('.', ',') + ' JT' : Math.round(n / 1000) + 'K';
  const per = pk.filter(p => Number(p.jumlahSesi) > 0).map(p => p.harga / p.jumlahSesi);
  if (per.length) f.push([k(Math.min(...per)), 'mulai per sesi']);
  else if (pk.length) f.push([k(Math.min(...pk.map(p => Number(p.harga)))), 'paket mulai']);
  if (only && only.rating && only.rating.avg != null) f.push([String(only.rating.avg).replace('.', ',') , only.rating.count + ' ulasan']);
  return f;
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
  fs.cpSync(OG_SRC, path.join(out, 'img', 'og'), { recursive: true });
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
          screenshot: ['coach-dashboard', 'coach-jadwal', 'coach-program', 'coach-keuangan', 'klien-hari-ini', 'klien-latihan', 'klien-makan'].map(n => O + '/img/' + n + '.jpg'),
          featureList: FEATURES, availableLanguage: ['id', 'en'] });
      }
      if (o['@type'] === 'Organization') {
        Object.assign(o, { logo: { '@type': 'ImageObject', url: O + '/icon-512.png', width: 512, height: 512 }, slogan: 'Made to move',
          foundingLocation: { '@type': 'Place', name: 'Purwokerto, Jawa Tengah, Indonesia' } });
        if (same.length) o.sameAs = same;
        o.founder = Object.assign({}, o.founder, kota.PERSON);
        if (hub.contact) o.contactPoint = { '@type': 'ContactPoint', contactType: 'customer support', url: hub.contact, availableLanguage: ['id', 'en'] };
      }
      return o;
    });
    wr('index.html', h);
  }

  // Coach pages: own image, large card, structured data on this site instead of the hub.
  for (const c of pageCoaches) {
    const f = c.slug + '/index.html', img = `/img/og/c/${c.slug}.jpg`;
    const pl = c.place || null, d = (opts.data && opts.data[c.slug]) || null;
    const only = d && d.coaches && d.coaches.length === 1 ? d.coaches[0] : null;
    let h = stripImg(rd(f));
    h = putAfter(h, /<meta property="og:url" content="[^"]*">/, ogMeta(O, img, `${c.brand}, personal trainer${pl ? ' di ' + pl.city : ''}`));
    h = mapLd(h, o => {
      const s = JSON.stringify(o).split('"https://xnk.web.id/').join('"' + O + '/');
      const x = JSON.parse(s);
      if (x['@id'] && /#coach$/.test(x['@id'])) {
        if (c.logoFile) x.logo = `${O}/${c.slug}/logo.${c.logoFile.ext}`;
        x.image = O + img;
        x.isPartOf = { '@id': O + '/#website' };
        x.makesOffer = packageOffers(d, `${O}/${c.slug}/`);
        if (only) coachPerson(x, only, O);
      }
      return x;
    });
    wr(f, h);
    job(img.slice(1), { kind: 'coach', name: c.brand, city: pl && pl.city, place: pl && pl.name, url: host + '/' + c.slug,
      initial: (c.brand.match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase(),
      logo: c.logoFile ? { type: c.logoFile.type, file: `${c.slug}/logo.${c.logoFile.ext}` } : null, photo: (d && d.photo) || '', facts: coachFacts(d, only) });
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

  // The page of the app's maker (its share tags come with the page).
  if (has(kota.MAKER + '/index.html')) {
    const f = kota.MAKER + '/index.html';
    wr(f, putAfter(rd(f), /<meta property="og:url" content="[^"]*">/, ogMeta(O, '/img/og/xnkcoach.jpg', 'XNK Coach')));
  }

  const halaman = halamanList({ hub, data: opts.data });
  // Sign-up and legal pages: share tags + WebPage data.
  const pages = [['daftar', 'Daftar sebagai coach', '/img/og/daftar.jpg', 'Daftar XNK Coach: Pro 14 hari gratis'],
    ['aplikasi', 'Pasang aplikasi', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['en/aplikasi', 'Get the app', '/img/og/xnkcoach.jpg', 'XNK Coach'],
    ['bantuan', 'Bantuan', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['privasi', 'Kebijakan Privasi', '/img/og/xnkcoach.jpg', 'XNK Coach'], ['syarat', 'Syarat Layanan', '/img/og/xnkcoach.jpg', 'XNK Coach'],
    ...fiturList(!!opts.en).map(f => [f.dir, f.nav, '/' + f.og, f.h1]), ...halaman.map(f => [f.dir, f.nav, '/img/og/xnkcoach.jpg', 'XNK Coach'])];
  for (const [slug, name, img, alt] of pages) if (has(slug + '/index.html')) wr(slug + '/index.html', shareTags(rd(slug + '/index.html'), O, slug, name, img, alt));

  // Sitemap: + sign-up and legal pages; robots: answer engines get the same rules by name.
  if (has('sitemap.xml')) {
    const extra = ['daftar', kota.MAKER, 'aplikasi', 'en/aplikasi', 'bantuan', 'privasi', 'syarat', ...fiturList(!!opts.en).map(f => f.dir), ...halaman.map(f => f.dir)].filter(s => has(s + '/index.html')).map(s => `  <url><loc>${O}/${s}/</loc></url>`);
    wr('sitemap.xml', rd('sitemap.xml').replace(`  <url><loc>${O}/</loc></url>\n`, m => m + extra.join('\n') + (extra.length ? '\n' : '')));
  }
  const rules = PRIVATE.map(p => 'Disallow: ' + p);
  wr('robots.txt', ['User-agent: *', ...rules, '',
    '# Search and AI answer engines are welcome; same rules.', ...AI_BOTS.map(b => 'User-agent: ' + b), 'Allow: /', ...rules, '',
    `Sitemap: ${O}/sitemap.xml`, ''].join('\n'));
  wr('llms.txt', llms(O, hub, harga, coaches, cities, !!opts.en, opts.data));

  wr('og-jobs.json', JSON.stringify(jobs, null, 1) + '\n');
  return jobs;
}

/**
 * English pages made after the Indonesian ones (build-xnkcoach.js, --en-site): share tags and page data for help and the legal
 * pages, the English share images, hreflang pairs, and /en/signup/ in the sitemap.
 */
const EN_PAGES = [['en/help', 'Help', 'bantuan'], ['en/terms', 'Terms of Service', 'syarat'], ['en/privacy', 'Privacy Policy', 'privasi'], ['en/dpa', 'Data Processing Agreement', '']];
function seoEnglish(out, opts) {
  const O = opts.origin;
  const file = d => path.join(out, d, 'index.html');
  const has = d => fs.existsSync(file(d)), rd = d => fs.readFileSync(file(d), 'utf8'), wr = (d, s) => fs.writeFileSync(file(d), s);
  for (const [dir, name, id] of EN_PAGES) {
    if (!has(dir)) continue;
    let h = rd(dir);
    if (!h.includes('property="og:title"')) h = shareTags(h, O, dir, name, '/img/og/xnkcoach-en.jpg', 'XNK Coach');
    if (id && has(id)) {
      const alt = [['id', id], ['en', dir], ['x-default', id]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${O}/${d}/">`).join('\n');
      const add = s => s.includes('hreflang="x-default"') ? s : putAfter(s.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?/g, ''), CANON, alt);
      h = add(h);
      wr(id, add(rd(id)));
    }
    wr(dir, h);
  }
  const daftar = '<link rel="alternate" hreflang="id" href="' + O + '/daftar/">\n<link rel="alternate" hreflang="en" href="' + O + '/en/signup/">';
  if (has('daftar') && !rd('daftar').includes('hreflang="en"')) wr('daftar', putAfter(rd('daftar'), CANON, daftar));
  // Same picture in English words; the alt text was translated with the page.
  for (const d of ['en', 'en/signup', 'en/aplikasi']) if (has(d)) wr(d, rd(d).split('/img/og/xnkcoach.jpg').join('/img/og/xnkcoach-en.jpg').split('/img/og/daftar.jpg').join('/img/og/daftar-en.jpg')
    .split('content="Daftar XNK Coach: Pro 14 hari gratis"').join('content="Sign up for XNK Coach: Pro free for 14 days"'));
  const sm = path.join(out, 'sitemap.xml');
  if (fs.existsSync(sm) && has('en/signup')) {
    const s = fs.readFileSync(sm, 'utf8');
    if (!s.includes(`<loc>${O}/en/signup/</loc>`)) fs.writeFileSync(sm, s.replace('</urlset>', `  <url><loc>${O}/en/signup/</loc></url>\n</urlset>`));
  }
}

module.exports = { seoXnkcoach, seoEnglish, AI_BOTS, llms };

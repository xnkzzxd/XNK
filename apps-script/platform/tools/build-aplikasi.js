'use strict';
// T-3551: the download page (xnkcoach.id/aplikasi/, English copy /en/aplikasi/, and Vinna's coachvin.my.id/aplikasi/).
// One static page: it finds the device and shows the one right button first, the other files below, short pictured
// first-open help, and three pictured steps for iPhone (Home Screen web app, no App Store). The files come from
// android/apps.json; sizes and the version come from version.json of release app-latest (workflow apps.yml), never typed.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const SITE = path.join(__dirname, '..', 'site');
const DL = 'https://github.com/xnkzzxd/XNK/releases/download/app-latest/';
const OLD_FILES = ['XNK-Android.apk', 'XNK-Windows.msi', 'XNK-macOS.dmg', 'XNK-Coach-Android.apk', 'XNK-Panel-Android.apk', 'XNK-Panel-Windows.msi', 'XNK-Panel-macOS.dmg'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXT = {
  id: {
    title: 'Pasang aplikasi', desc: 'Unduh aplikasi untuk Android, Windows, dan Mac, atau pasang di iPhone dari Safari.', h1: 'Pasang aplikasi',
    who: 'Pilih aplikasi', me: { coach: 'Saya coach', klien: 'Saya klien' }, caption: 'Jadwal, latihan, dan progres di satu aplikasi.', get: 'Unduh {app} untuk {os}', download: 'Unduh', others: 'Perangkat lain', version: 'Versi', open: 'Buka', browser: 'Buka di browser',
    help: 'Cara pasang', soon: 'Belum tersedia.',
    android: ['Buka berkasnya', 'Izinkan dari sumber ini', 'Pasang'],
    windows: ['Buka berkas .msi', 'More info (Info selengkapnya)', 'Run anyway (Tetap jalankan)'],
    mac: ['Buka aplikasinya, tutup peringatan', 'System Settings → Privacy & Security', 'Open Anyway'],
    ios: ['Di Safari, ketuk Bagikan', 'Tambah ke Layar Utama', 'Ketuk Tambah'],
    pic: { open: 'Buka', allow: 'Izinkan', install: 'Pasang', more: 'More info', run: 'Run anyway', done: 'Done', privacy: 'Privacy', anyway: 'Open Anyway', share: 'Bagikan', addHome: 'Layar Utama', add: 'Tambah' },
    notes: { android: 'Android 7 ke atas.', windows: 'Windows 10 dan 11. Diblokir tanpa tombol? Pakai dari browser.', mac: 'Mac dengan chip Apple (M1 ke atas).', ios: 'Tidak ada tombol Bagikan? Ketuk ⋯ dulu.' },
    notif: 'Notifikasi hanya jalan dari ikon di Layar Utama.',
    iosTitle: 'iPhone & iPad',
    other: 'Perangkat ini',
    openApp: 'Buka aplikasi', first: 'Buka dulu', then: 'Lalu di aplikasi itu',
  },
  en: {
    title: 'Get the app', desc: 'Download the app for Android, Windows and Mac, or add it to your iPhone from Safari.', h1: 'Get the app',
    who: 'Choose your app', me: { coach: "I'm a coach", klien: "I'm a client" }, caption: 'Schedule, workouts and progress in one app.', get: 'Download {app} for {os}', download: 'Download', others: 'Other devices', version: 'Version', open: 'Open', browser: 'Open in browser',
    help: 'How to install', soon: 'Not available yet.',
    android: ['Open the file', 'Allow from this source', 'Install'],
    windows: ['Open the .msi file', 'More info', 'Run anyway'],
    mac: ['Open the app, close the warning', 'System Settings → Privacy & Security', 'Open Anyway'],
    ios: ['In Safari, tap Share', 'Add to Home Screen', 'Tap Add'],
    pic: { open: 'Open', allow: 'Allow', install: 'Install', more: 'More info', run: 'Run anyway', done: 'Done', privacy: 'Privacy', anyway: 'Open Anyway', share: 'Share', addHome: 'Home Screen', add: 'Add' },
    notes: { android: 'Android 7 or newer.', windows: 'Windows 10 and 11. Blocked with no button? Use the browser.', mac: 'Macs with an Apple chip (M1 or newer).', ios: 'No Share button? Tap ⋯ first.' },
    notif: 'Notifications only work from the Home Screen icon.',
    iosTitle: 'iPhone & iPad',
    other: 'This device',
    openApp: 'Open the app', first: 'Open it first', then: 'Then, in that app',
  },
};

/** Which device the visitor has. iPadOS says "Macintosh" but has a touch screen. */
function detect(ua, touch) {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  return 'other';
}

/** "2,1 MB" (id) / "2.1 MB" (en); '' when unknown. */
function mb(bytes, lang) {
  if (!(bytes > 0)) return '';
  const s = (bytes / 1048576).toFixed(1);
  return (lang === 'id' ? s.replace('.', ',') : s) + ' MB';
}

/**
 * The apps a page offers. keys = [[role, key in apps.json]]; release = version.json ({code, files:{name:bytes}}).
 * A held app is left out. With a file list, a file not in the release is left out too.
 */
function appData(keys, release, cfg) {
  const apps = (cfg || require(path.join(ROOT, 'android', 'apps.json'))).apps;
  const files = release && release.files && typeof release.files === 'object' ? release.files : null;
  const one = name => (!name || (files && !(name in files)) ? null : { url: DL + name, size: (files && files[name]) || 0 });
  return {
    version: (release && Number(release.code)) || 0,
    apps: keys.map(([role, key]) => {
      const a = apps.find(x => x.key === key);
      if (!a || a.hold) throw new Error('build-aplikasi: aplikasi "' + key + '" tidak dirilis.');
      return { role, name: a.name, home: a.home, android: one(a.apk), windows: one(a.desktop && a.desktop.msi), mac: one(a.desktop && a.desktop.dmg) };
    }),
  };
}

// Small drawings of what each system shows; the highlighted box is the button to press.
function picture(kind, label) {
  const btn = (y, t) => `<rect x="14" y="${y}" width="92" height="24" rx="6" fill="var(--ink)"/><text x="60" y="${y + 16}" text-anchor="middle" fill="var(--on-ink)">${esc(t)}</text>`;
  const bar = y => `<rect x="14" y="${y}" width="92" height="7" rx="3" fill="var(--border-strong)"/>`;
  const frame = `<rect x="8" y="8" width="104" height="80" rx="8" fill="var(--surface)" stroke="var(--border)"/>`;
  const file = '<path d="M46 20h20l10 10v24H46z" fill="none" stroke="var(--fg)" stroke-width="2.5"/><path d="M66 20v10h10" fill="none" stroke="var(--fg)" stroke-width="2.5"/>';
  const share = '<path d="M60 18v30M50 28l10-10 10 10M46 40h-6v20h40V40h-6" fill="none" stroke="var(--fg)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
  const plus = '<rect x="44" y="20" width="32" height="32" rx="7" fill="none" stroke="var(--fg)" stroke-width="2.5"/><path d="M60 28v16M52 36h16" stroke="var(--fg)" stroke-width="3" stroke-linecap="round"/>';
  const body = {
    file: file + btn(60, label),
    dialog: bar(20) + bar(34) + btn(58, label),
    share: share + btn(64, label),
    plus: plus + btn(62, label),
    toggle: bar(24) + '<rect x="74" y="38" width="30" height="16" rx="8" fill="var(--ink)"/><circle cx="96" cy="46" r="6" fill="var(--on-ink)"/>' + bar(42).replace('width="92"', 'width="52"') + btn(62, label),
  }[kind];
  return `<svg viewBox="0 0 120 96" aria-hidden="true">${frame}${body}</svg>`;
}

const STEPS = {
  android: [['file', 'open'], ['toggle', 'allow'], ['dialog', 'install']],
  windows: [['file', 'open'], ['dialog', 'more'], ['dialog', 'run']],
  mac: [['dialog', 'done'], ['dialog', 'privacy'], ['dialog', 'anyway']],
  ios: [['share', 'share'], ['plus', 'addHome'], ['dialog', 'add']],
};

function stepsHtml(os, lang) {
  const t = TEXT[lang];
  return '<ol class="steps">' + STEPS[os].map((s, i) => '<li>' + picture(s[0], t.pic[s[1]]) + '<span>' + (i + 1) + '. ' + esc(t[os][i]) + '</span></li>').join('') + '</ol>';
}

// Runs in the browser. D = XNK_APPS (data + ready-made texts and pictures).
function pageScript(D) {
  var T = D.t, os = detect(navigator.userAgent, navigator.maxTouchPoints || 0);
  var NAMES = { android: 'Android', windows: 'Windows', mac: 'Mac', ios: T.iosTitle };
  var q = /[?&]untuk=([a-z]+)/.exec(location.search);
  // No ?untuk= = nobody chosen yet: show only the choice, so a client never gets the coach app by default (Zan, 24 Dec).
  var C = D.client;   // one coach's install page (/<slug>/pasang/): no choice, only this device
  if (C && C.last) { try { localStorage.setItem('xnk_app_last', JSON.stringify({ s: C.last, d: 'klien', p: 1 })); } catch (x) {} }
  var role = C ? 'klien' : q && D.apps.some(function (a) { return a.role === q[1]; }) ? q[1] : '', openHelp = '';
  var want = { '#iphone': 'ios', '#android': 'android', '#windows': 'windows', '#mac': 'mac' }[location.hash];   // the landing's tiles
  if (want) os = want;
  function $(id) { return document.getElementById(id); }
  function e(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function app() { return D.apps.filter(function (a) { return a.role === role; })[0]; }
  function meta(f) { return [mb(f.size, D.lang), D.version ? T.version + ' ' + D.version : ''].filter(Boolean).join(' · '); }
  function hint(s) { return '<p class="hint">' + e(s) + '</p>'; }
  function note(o) { return hint(T.notes[o]); }
  function label(s) { return '<span class="label">' + e(s) + '</span>'; }
  var BIG = 'btn btn-primary btn-lg';
  function draw() {
    var a = app(), main = '';
    $('main').hidden = $('others').hidden = !a;
    if (!a) return;
    if (C && os === 'ios') {
      main = label(T.first) + '<a class="' + BIG + '" href="' + e(a.home) + '">' + e(T.openApp) + '</a>' + label(T.then) + D.steps.ios + hint(T.notif) + note('ios');
    } else if (os === 'ios') {
      main = label(T.iosTitle) + D.steps.ios +
        '<a class="' + BIG + '" href="' + e(a.home) + '">' + e(T.open + ' ' + a.name) + '</a>' + hint(T.notif) + note('ios');
    } else if (os === 'other') {
      main = label(T.other) + '<a class="' + BIG + '" href="' + e(a.home) + '">' + e(T.browser) + '</a>';
    } else {
      var f = a[os];
      main = f ? '<a class="' + BIG + '" href="' + e(f.url) + '">' + e(T.get.replace('{app}', a.name).replace('{os}', NAMES[os])) + '</a>' + (meta(f) ? '<span class="meta">' + e(meta(f)) + '</span>' : '') + D.steps[os] + note(os)
        : hint(T.soon) + '<a class="' + BIG + '" href="' + e(a.home) + '">' + e(T.browser) + '</a>';
    }
    if (C && os !== 'ios' && os !== 'other') main += '<a class="btn btn-outline" href="' + e(a.home) + '">' + e(T.browser) + '</a>';
    $('main').innerHTML = main;
    if (C) { $('others').hidden = true; return; }
    var rows = '';
    ['android', 'windows', 'mac', 'ios'].forEach(function (o) {
      if (o === os) return;
      var f = o === 'ios' ? null : a[o];
      if (o !== 'ios' && !f) return;
      var open = openHelp === o;
      rows += '<div class="dl-item"><div class="dl-row"><div><b>' + e(NAMES[o]) + '</b>' + (f ? '<span class="meta">' + e(mb(f.size, D.lang)) + '</span>' : '') + '</div>' +
        '<button type="button" class="q" data-help="' + o + '" aria-expanded="' + open + '" aria-label="' + e(T.help + ' ' + NAMES[o]) + '">?</button>' +
        (f ? '<a class="btn btn-outline btn-sm" href="' + e(f.url) + '">' + e(T.download) + '</a>' : '') + '</div>' +
        (open ? '<div class="help">' + D.steps[o] + note(o) + (o === 'ios' ? hint(T.notif) : '') + '</div>' : '') + '</div>';
    });
    if (os !== 'other') rows += '<div class="dl-item"><div class="dl-row"><div><b>' + e(T.browser) + '</b></div><a class="btn btn-outline btn-sm" href="' + e(a.home) + '">' + e(T.open) + '</a></div></div>';
    $('others').innerHTML = '<span class="label">' + e(T.others) + '</span><div class="dl-list">' + rows + '</div>';
    var bs = document.querySelectorAll('[data-role]');
    for (var i = 0; i < bs.length; i++) {
      var on = bs[i].getAttribute('data-role') === a.role;
      bs[i].setAttribute('aria-pressed', String(on));
      bs[i].className = on ? 'active' : '';
    }
    // The coach apps have the white icon, the client apps the black one (same as their login pages).
    if (D.xnk) $('logo').style.cssText = a.role === 'coach' ? 'background:#eeeeee;color:#0b0b0b' : '';
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-role],[data-help]');
    if (!t) return;
    if (t.hasAttribute('data-role')) { role = t.getAttribute('data-role'); try { history.replaceState(null, '', '?untuk=' + role + location.hash); } catch (x) {} }
    else openHelp = openHelp === t.getAttribute('data-help') ? '' : t.getAttribute('data-help');
    draw();
  });
  draw();
}

function fill(html, map) {
  for (const [k, v] of Object.entries(map)) html = html.split(k).join(v);
  const left = html.match(/__[A-Z_]+__/);
  if (left) throw new Error('build-aplikasi: ' + left[0] + ' tidak terisi.');
  return html;
}

let theme;
/** The coach panel's theme file ({ name, body }), the same one its login page loads. */
function themeFile() {
  if (!theme) {
    const files = require(path.join(ROOT, 'apps-script', 'pt-scheduler', 'tools', 'build-static.js')).build({ site: 'app', exec: 'https://xnkcoach.id/' });
    const name = Object.keys(files).find(n => /^theme\.[0-9a-f]+\.css$/.test(n));
    if (!name) throw new Error('build-aplikasi: theme.<hash>.css tidak ada di build panel.');
    theme = { name, body: files[name] };
  }
  return theme;
}

/**
 * One page. o: lang ('id'|'en'), keys ([[role, app key]]), release (version.json or null), url (this page),
 * client ({ home, last }: one coach's install page for clients; last = slug the start page opens next, '' = none),
 * alt ({ lang, url } for the other language, or null), brand, logo (empty = the XNK mark), theme (address of the panel theme file).
 */
function page(o) {
  const lang = o.lang === 'en' ? 'en' : 'id', t = TEXT[lang], data = appData(o.keys, o.release);
  const steps = {};
  for (const os of Object.keys(STEPS)) steps[os] = stepsHtml(os, lang);
  const xnk = !o.logo;
  if (o.client) data.apps[0].home = o.client.home;
  const payload = Object.assign({ lang, xnk, steps, t: Object.assign({}, t) }, data, o.client ? { client: { last: o.client.last || '' } } : {});
  const script = [detect, mb, pageScript].map(String).join('\n') + '\npageScript(XNK_APPS);';
  const alt = o.alt;
  return fill(fs.readFileSync(path.join(SITE, 'aplikasi.html'), 'utf8'), {
    __THEME__: esc(o.theme),
    __MARK__: xnk ? '<span class="logo-mark"></span>' : `<img src="${esc(o.logo)}" alt="" width="56" height="56" style="border-radius:18px">`,
    __ART__: xnk ? '<span class="logo-mark art-logo"></span>' : `<img class="art-logo" src="${esc(o.logo)}" alt="">`,
    __CAPTION__: esc(t.caption),
    __LANG__: lang,
    __TITLE__: esc(t.title + ' · ' + o.brand),
    __DESC__: esc(t.desc),
    __CANONICAL__: esc(o.url),
    __ALTERNATE__: alt ? `<link rel="alternate" hreflang="${alt.lang}" href="${esc(alt.url)}">\n<link rel="alternate" hreflang="${lang}" href="${esc(o.url)}">\n` : '',
    __BRAND__: esc(o.brand),
    __SWITCH__: alt ? `<p class="hint dl-foot"><a href="${esc(new URL(alt.url).pathname)}" hreflang="${alt.lang}">${alt.lang === 'en' ? 'English' : 'Bahasa Indonesia'}</a></p>` : '',
    __H1__: esc(t.h1),
    __WHO__: esc(t.who),
    __WHOX__: o.client ? ' hidden style="display:none"' : '',
    __SEG__: o.client ? '' : data.apps.map(a => `<button type="button" data-role="${a.role}" aria-pressed="false">${xnk ? `<span class="dl-ic ${a.role}"><span class="logo-mark"></span></span>` : ''}<b>${esc(t.me[a.role])}</b><span>${esc(a.name)}</span></button>`).join(''),
    __NOSCRIPT__: data.apps.map(a => ['android', 'windows', 'mac'].filter(k => a[k]).map(k => `<a href="${a[k].url}">${esc(a.name)} · ${k}</a>`).join('<br>')).join('<br>'),
    __DATA__: JSON.stringify(payload).replace(/</g, '\\u003c'),
    __SCRIPT__: script,
  });
}

/** xnkcoach.id: /aplikasi/ and /en/aplikasi/. */
function aplikasiFiles(o) {
  const origin = (o && o.origin) || 'https://xnkcoach.id';
  const keys = [['coach', 'coach'], ['klien', 'xnk']];
  const url = { id: origin + '/aplikasi/', en: origin + '/en/aplikasi/' };
  const css = themeFile();
  const make = (lang, other) => page({ lang, keys, release: o && o.release, url: url[lang], alt: { lang: other, url: url[other] }, brand: 'XNK Coach', theme: '/aplikasi/' + css.name });
  return { ['aplikasi/' + css.name]: css.body, 'aplikasi/index.html': make('id', 'en'), 'en/aplikasi/index.html': make('en', 'id') };
}

/** version.json saved by the workflow; a missing or broken file = no sizes, not a failed build. */
function readRelease(file) {
  if (!file) return null;
  try {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    // A release from before T-3551 has no file list: offer only what it held, so no link leads to a missing file.
    if (r && r.code && !r.files) r.files = Object.fromEntries(OLD_FILES.map(n => [n, 0]));
    return r;
  } catch (e) { return null; }
}

module.exports = { page, aplikasiFiles, appData, readRelease, themeFile, detect, mb, TEXT, DL };

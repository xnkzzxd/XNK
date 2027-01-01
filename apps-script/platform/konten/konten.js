/* XNK Konten page (docs/apps/T-3553-content-social.md). Talks only to the engine route …/xnk-engine/konten with
   {fn, args} → {ok, data} (adapters/konten.js). It never calls XNK HQ and never receives coach, client or money data.
   KONTEN (rules.js) and POSTER (poster.js) stand in front of this file in the built script.
   Rules: every dynamic text through esc(); a save changes the screen first, waits in a queue on the device until the
   server has it, and a refused save says why; Zan posts by hand, the page prepares text and pictures. */
(function () {
  'use strict';
  var ENGINE = (document.querySelector('meta[name="konten-engine"]') || {}).content || '';
  var R = KONTEN, KEY = 'xnkkonten:token', KQ = 'xnkkonten:queue', KC = 'xnkkonten:copy';
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], HR = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  // ── Small helpers ──────────────────────────────────────────────────────────────────────────────────────────────
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function put(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function wib(ms) { var s = new Date(Date.now() + 7 * 3600e3 + (ms || 0)).toISOString(); return s.slice(0, 10) + ' ' + s.slice(11, 16); }
  function today() { return wib().slice(0, 10); }
  function dayAdd(ymd, n) { return new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function dow(ymd) { return new Date(ymd + 'T00:00:00Z').getUTCDay(); }
  function dNice(ymd) { var t = today(); return ymd === t ? 'Hari ini' : ymd === dayAdd(t, 1) ? 'Besok' : ymd === dayAdd(t, -1) ? 'Kemarin' : HR[dow(ymd)] + ', ' + Number(ymd.slice(8)) + ' ' + BLN[Number(ymd.slice(5, 7)) - 1]; }
  function dFull(ymd) { return HARI[dow(ymd)] + ', ' + Number(ymd.slice(8)) + ' ' + BULAN[Number(ymd.slice(5, 7)) - 1]; }
  function tm(t) { return String(t || '').replace(':', '.'); }
  function when(p) { return p.day ? dNice(p.day) + (p.time ? ' · ' + tm(p.time) : '') : 'Tanpa tanggal'; }
  function nets(p, long) { return p.networks.map(function (k) { return long ? R.NETS[k].name : R.NETS[k].short; }).join(', '); }
  function nf(n) { return Number(n).toLocaleString('id-ID'); }

  // Lucide-style line icons, drawn inline (no library on this page).
  var IC = {
    book: 'M12 7v14M3 4h6a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H3zM21 4h-6a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h7z',
    again: 'M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5',
    home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z', cal: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4', plus: 'M12 5v14M5 12h14', brush: 'M4 4h16v16H4zM4 15l4-4 4 4 3-3 5 5M15.5 8.5h.01',
    gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', x: 'M6 6l12 12M18 6 6 18', chev: 'M9 6l6 6-6 6', left: 'M15 6l-6 6 6 6', img: 'M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
    send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', copy: 'M9 9h12v12H9zM5 15H3V3h12v2', down: 'M12 3v12M7 10l5 5 5-5M4 21h16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', check: 'M5 12.5l4.5 4.5L19 7',
    bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', bulb: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.6-1 1.2-1 2H9c0-.8-.3-1.4-1-2',
    spark: 'M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9zM19 15.5v5M16.5 18h5', key: 'M15.5 3.5a5 5 0 1 1-4 8L4 19v2h4v-3h2.5l2-2.5M16 8h.01', phone: 'M7 2.5h10v19H7zM11 18.5h2',
    up: 'M12 19V5M6 11l6-6 6 6', cut: 'M8.6 8.6 20 20M8.6 15.4 20 4M6 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5M6 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5',
    dn: 'M12 5v14M6 13l6 6 6-6', chart: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
    dumb: 'M6.5 6v12M3.5 9v6M17.5 6v12M20.5 9v6M6.5 12h11',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', cloud: 'M17.5 19H7a5 5 0 1 1 1.2-9.8A6 6 0 0 1 20 11a4 4 0 0 1-2.5 8M12 11v4M12 17.5h.01', open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', upload: 'M12 15V3M7 8l5-5 5 5M4 21h16', paste: 'M8 4H5v17h14V4h-3M9 2h6v4H9zM12 10v7M9 14l3 3 3-3', smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  };
  function icon(n, size, sw) { return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IC[n] + '"/></svg>'; }
  var RING = '<svg class="ring" width="220" height="220" viewBox="0 0 220 220" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="110" cy="110" r="40"/><circle cx="110" cy="110" r="64"/><circle cx="110" cy="110" r="88"/><circle cx="110" cy="110" r="108"/></svg>';
  function chev() { return '<span class="chev">' + icon('chev') + '</span>'; }
  function tile(n) { return '<span class="tile">' + icon(n) + '</span>'; }
  function sw(on, act, label, extra) { return '<button type="button" class="sw" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '" data-act="' + act + '"' + (extra || '') + '></button>'; }
  function fld(label, inner) { return '<label class="fld"><span>' + label + '</span>' + inner + '</label>'; }
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function seg(id, list, cur, label) { return '<div class="seg" role="group" aria-label="' + esc(label) + '">' + list.map(function (s) { return '<button type="button" data-act="' + id + '" data-v="' + s[0] + '" aria-selected="' + (s[0] === cur) + '" aria-pressed="' + (s[0] === cur) + '">' + esc(s[1]) + '</button>'; }).join('') + '</div>'; }
  // Explanations stay behind a "?" (owner's rule): h2('Judul', 'key') draws the heading with the button.
  var HELP = {
    ingat: 'Muncul di jam posting. Di iPhone, tambahkan dulu halaman ini ke Layar Utama, lalu nyalakan dari sana.',
    teks: 'Caption dan hashtag disalin bersama. Instagram memakai paling banyak 5 hashtag, Threads 1 topik. Teks Threads yang kosong memakai caption.',
    ai: 'Carousel menulis slide, menggambarnya, lalu mengisi caption yang masih kosong. Slide AI yang lama diganti, gambar lain tetap.',
    kunci: 'Tempel kunci dari aistudio.google.com/apikey (Gemini), console.groq.com/keys (Groq), OpenAI, Anthropic atau OpenRouter. Paket, model dan langkahnya diatur sendiri. Satu kunci gratis aktif per AI.',
    langkah: 'Cadangan dipakai saat kunci utama gagal. Nyalakan "Atur otomatis" untuk mengembalikan pilihan ke otomatis.',
    gaya: 'Dipakai di semua tulisan AI jenis ini dan di Cek gaya. Pisahkan kata dengan koma.',
    layar: 'Dipakai AI untuk slide Layar HP. App coach dan App klien difoto ulang sendiri tiap aplikasi diperbarui, isinya orang contoh. Yang kamu unggah: beri nama yang jelas.',
    riset: 'Hanya panduan resmi, tinjauan sistematis dan meta-analisis. Kuat = panduan resmi, Cochrane, atau 10 studi ke atas. Sedang = 5 sampai 9 studi. Lemah = kurang dari itu atau studinya kurang baik. Yang menyala dipakai AI, dan sumbernya ditulis di slide dan caption. Ketuk risetnya untuk membaca.',
    cerita: 'AI hanya bercerita dari jawabanmu. Kosongkan kalau tidak ada. Jangan tulis nama klien.',
    pics: 'AI memilih dari nama dan kata kuncinya. Gambarnya sendiri tidak pernah dikirim ke AI. Foto baru bisa dipakai setelah ditandai setuju.',
    nama: 'Muncul di kiri bawah slide Coach, menggantikan logo XNK.',
    gambar: 'Urutan gambar = urutan slide. Ketuk gambar untuk mengubah atau memindahkannya. Maksimal 20.',
    terbit: 'Ketuk "Salin & bagikan": caption tersalin, gambar masuk ke lembar Bagikan. Pilih aplikasinya, tempel caption, lalu kembali dan tandai Terbit.',
  };
  function h2(t, help, more) { return '<div class="h2">' + esc(t) + (help ? helpBtn(help, t) : '') + (more || '') + '</div>' + (help ? tipBox(help) : ''); }
  function helpBtn(k, t) { return '<button type="button" class="help" data-act="help" data-k="' + k + '" aria-expanded="false" aria-label="Penjelasan ' + esc(t) + '"><i aria-hidden="true">?</i></button>'; }
  function tipBox(k) { return '<div class="tip" data-tip="' + k + '" hidden>' + esc(HELP[k]) + '</div>'; }

  // ── State ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var S = { tab: 'home', role: '', posts: null, from: '', pushKey: '', ai: [], nama: '', view: 'bulan', ym: today().slice(0, 7), day: today(), status: '', err: '', months: {} };
  var IMG = {};            // media id → promise of a data URL (memory only)
  var seq = 0;
  function owner() { return S.role === 'owner'; }
  function newKey() { return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + (seq++); }
  function byKey(k) { return (S.posts || []).filter(function (p) { return p.key === k; })[0] || null; }
  function sorted() { return (S.posts || []).slice().sort(function (a, b) { var x = (a.day || '9') + a.time, y = (b.day || '9') + b.time; return x < y ? -1 : x > y ? 1 : (a.id || 9e9) - (b.id || 9e9); }); }
  function kindOf(p) { return R.KINDS[p.kind] ? p.kind : 'xnk'; }
  function live(p) { return E && E.p === p ? E.d : p; }   // the text on screen while the post is open
  function blank(day, kind) { return { key: '', id: 0, kind: kind || slotKind(day), answers: '', story: '', hook: '', hookStyle: '', reply: '', formula: '', origin: '', marks: [], sources: [], title: '', day: day || '', time: day ? '19:00' : '', networks: ['instagram', 'tiktok'], status: 'ide', pillar: '', caption: '', hashtags: '', notes: '', threads: '', idea: '', approved: false, nMedia: 0, media: [], up: [] }; }
  /** Server rows replace ours; a post with a save still waiting keeps the text on this device. */
  function take(rows, all) {
    var had = {}; (S.posts || []).forEach(function (p) { if (p.id) had[p.id] = p; });
    var fresh = rows.map(function (r) { return merge(had[r.id] || { key: 'p' + r.id, up: [] }, r); });
    var ids = {}; fresh.forEach(function (p) { ids[p.id] = 1; });
    var keep = (S.posts || []).filter(function (p) { return !ids[p.id] && (!p.id || !all || Q[p.key]); });
    S.posts = fresh.concat(keep);
  }
  var TEXT = ['title', 'day', 'time', 'networks', 'status', 'pillar', 'caption', 'hashtags', 'notes', 'threads', 'idea', 'kind', 'answers', 'story', 'hook', 'hookStyle', 'reply', 'formula', 'origin'];
  function merge(p, r) {
    var wait = Q[p.key], thumbs = {};
    (p.media || []).forEach(function (m) { if (m.thumb) thumbs[m.id] = m.thumb; });
    Object.keys(r).forEach(function (k) { if (!(wait && TEXT.indexOf(k) !== -1)) p[k] = r[k]; });
    (p.media || []).forEach(function (m) { if (!m.thumb && thumbs[m.id]) m.thumb = thumbs[m.id]; });
    if (!p.up) p.up = [];
    return p;
  }
  function remember() { if (S.posts && S.role) put(KC, JSON.stringify({ role: S.role, from: S.from, pushKey: S.pushKey, ai: S.ai, nama: S.nama, hasil: S.hasil, formulas: S.formulas, ide: S.ide, posts: S.posts.filter(function (p) { return p.id; }).map(function (p) { return Object.assign({}, p, { up: [], busy: undefined }); }) })) || put(KC, ''); }

  // ── Server ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function tok() { return get(KEY); }
  function rpc0(fn, args) {
    var net = function (m) { var e = new Error(m || 'Tidak tersambung. Coba lagi sebentar.'); e.net = true; return e; };
    return fetch(ENGINE, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: fn, args: args || [] }), credentials: 'omit' })
      .then(function (r) { return r.json(); }).catch(function () { throw net(); })
      .then(function (j) {
        var same = args && args[0] && args[0] === tok();   // a late answer must not undo a logout or a newer login
        if (j && j.ok) { if (j.token && same) put(KEY, j.token); return j.data; }
        var m = (j && j.error) || 'Terjadi kesalahan.';
        if (j && j.auth && (same || !tok())) { put(KEY, ''); show(); }
        if (/sibuk/.test(m)) throw net(m);
        var e = new Error(m); e.auth = !!(j && j.auth); throw e;
      });
  }
  function call(fn) { return rpc0(fn, [tok()].concat([].slice.call(arguments, 1))); }
  var loading = null, loadedAt = 0;
  function load() {
    if (loading) return loading;
    loading = call('kontenBoot').then(function (d) {
      S.role = d.role; S.from = d.from; S.pushKey = d.pushKey; S.ai = d.ai || []; S.nama = d.nama || ''; S.hasil = d.hasil || null; S.formulas = d.formulas || []; S.ide = d.ide || null; S.err = ''; S.months = {}; loadedAt = Date.now();
      take(d.posts, true); remember();
    }, function (e) { S.err = e.message; if (S.posts) toast(e.message, 'bad'); }).then(function () { loading = null; render(); });
    return loading;
  }
  /** Months older than the first load are read when the calendar gets there. */
  function wantMonth() {
    if (!S.from || S.ym + '-01' >= S.from || S.months[S.ym]) return;
    var ym = S.ym; S.months[ym] = 1;
    call('kontenMonth', ym).then(function (d) { take(d.posts); render(); }, function (e) { delete S.months[ym]; toast(e.message, 'bad'); });
  }

  // ── Saves: Q[key] = the newest text of one post, kept on the device until the server answers ──
  var Q = {}, sending = '', retryT = 0, tries = 0, waiters = {};
  try { Q = JSON.parse(get(KQ) || '{}') || {}; } catch (e) { Q = {}; }
  function qSave() { put(KQ, Object.keys(Q).length ? JSON.stringify(Q) : ''); syncBtn(); }
  function syncBtn() { var n = Object.keys(Q).length, b = $('sync'); b.hidden = !(n && tries > 0); b.innerHTML = icon('cloud', 20); }
  function store(p) {
    var o = { id: p.id || 0, cid: p.key }; TEXT.forEach(function (k) { o[k] = p[k]; });
    Q[p.key] = o; qSave(); flush();
  }
  function flush() {
    clearTimeout(retryT);
    var k = Object.keys(Q)[0];
    if (sending || !k || !tok()) return;
    var o = Q[k], p = byKey(k); sending = k;
    if (p && p.id) o.id = p.id;
    call('kontenSave', o).then(function (r) {
      tries = 0; sending = '';
      if (Q[k] === o) delete Q[k];
      p = byKey(k);
      if (p) merge(p, r);
      qSave(); remember();
      (waiters[k] || []).forEach(function (w) { w.ok(r.id); }); delete waiters[k];
      render(); refreshLayers(k); flush();
    }, function (e) {
      sending = '';
      if (e.net || e.auth) { tries++; syncBtn(); if (e.net) retryT = setTimeout(flush, Math.min(120e3, 4000 * Math.pow(2, tries - 1))); if (tries === 1 && e.net) toast('Belum tersambung. Disimpan di perangkat ini dulu.'); return; }
      if (Q[k] === o) delete Q[k];
      qSave(); (waiters[k] || []).forEach(function (w) { w.no(e); }); delete waiters[k];
      toast(e.message, 'bad'); load(); flush();
    });
  }
  /** The post's number; a new post is saved first. */
  function idOf(p) {
    if (p.id) return Promise.resolve(p.id);
    if (!p.title) p.title = String(p.caption).split('\n')[0].slice(0, 60) || 'Post baru';
    return new Promise(function (ok, no) { (waiters[p.key] = waiters[p.key] || []).push({ ok: ok, no: no }); store(p); });
  }

  // ── Frame ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var TABS = [['home', 'Beranda', 'home'], ['cal', 'Kalender', 'cal'], ['poster', 'Poster', 'brush'], ['app', 'Aplikasi', 'phone'], ['riset', 'Riset', 'book'], ['set', 'Setelan', 'gear']];
  function plusName() { return S.tab === 'app' ? KIND[AP.kind][1] : S.tab === 'riset' ? 'Tambah riset' : 'Post baru'; }
  function frame() {
    var b = function (t) { return '<button type="button" data-act="tab" data-tab="' + t[0] + '"' + (S.tab === t[0] ? ' aria-current="page"' : '') + '>'; };
    var pt = function (t) { return b(t) + icon(t[2], 22) + '<span>' + t[1] + '</span></button>'; };
    $('tabbar').innerHTML = pt(TABS[0]) + pt(TABS[1]) + '<button type="button" class="fab" data-act="new" aria-label="' + plusName() + '">' + icon('plus', 24, 2.4) + '</button>' + pt(TABS[2]) + pt(TABS[3]);
    $('side-nav').innerHTML = TABS.map(function (t) { return b(t) + icon(t[2], 20) + t[1] + '</button>'; }).join('');
    var t = today(), name = TABS.filter(function (x) { return x[0] === S.tab; })[0][1];
    $('kicker').textContent = S.tab === 'home' ? dFull(t) : 'XNK Konten';
    $('title').textContent = S.tab === 'home' ? 'XNK Konten' : name;
    document.title = (S.tab === 'home' ? '' : name + ' · ') + 'XNK Konten';
    $('plus-pc').innerHTML = icon('plus', 18, 2.4) + plusName();
    $('book').innerHTML = icon('book', 20); $('book').hidden = S.tab === 'riset';
    $('gear').innerHTML = icon('gear', 20); $('gear').hidden = S.tab === 'set';   // phone: Setelan sits in the header, the bar keeps five places
    syncBtn();
  }
  function show() { var on = !!tok(); $('login').classList.toggle('hide', on); $('app').classList.toggle('hide', !on); if (!on) { dropLayers(); setTimeout(function () { $('pin').focus(); }, 0); } }
  var tT = 0, tFn = null;
  function toast(t, kind, act) {
    var el = $('toast'); clearTimeout(tT); tFn = act ? act.fn : null;
    el.innerHTML = '<span>' + esc(t) + '</span>' + (act ? '<button type="button" data-act="toast">' + esc(act.label) + '</button>' : '');
    el.className = 'toast show' + (kind ? ' ' + kind : '') + (act ? ' act' : '');
    tT = setTimeout(function () { el.className = 'toast'; tFn = null; }, act ? 7000 : kind === 'bad' ? 6000 : 2600);
  }

  // Layers (sheets on top of each other). history.state.d = how many are open, so the phone's back closes the top one.
  var L = [];
  function openLayer(o) {
    var el = document.createElement('div');
    el.className = 'sheet ' + (o.cls || ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', o.title);
    el.innerHTML = '<button type="button" class="sheet-scrim" data-act="close" aria-label="Tutup" tabindex="-1"></button><div class="sheet-card"><div class="sheet-head"><h2>' + esc(o.title) + '</h2>' + (o.head || '') +
      '<button type="button" class="icon-btn dark" data-act="close" aria-label="Tutup">' + icon('x', 20) + '</button></div>' + o.body + (o.foot ? '<div class="foot">' + o.foot + '</div>' : '') + '</div>';
    $('layers').appendChild(el);
    if (!tFn) $('toast').className = 'toast';   // an old message belongs to the screen below
    L.push({ el: el, o: o, from: document.activeElement });
    L.slice(0, -1).forEach(function (l) { l.el.inert = true; }); $('app').inert = true;
    history.pushState({ tab: S.tab, d: L.length }, '');
    if (o.after) o.after(el);
    var f = window.matchMedia('(min-width: 900px)').matches && el.querySelector('.sheet-body input:not([type=file]):not([type=range]), .sheet-body textarea');
    if (f) f.focus(); else el.querySelector('.sheet-head [data-act="close"]').focus({ preventScroll: true });
    return el;
  }
  function popLayer() {
    rcHush();
    var l = L.pop(); if (!l) return;
    if (l.o.closed) l.o.closed();
    l.el.remove();
    if (L.length) L[L.length - 1].el.inert = false; else $('app').inert = false;
    if (l.from && l.from.isConnected) l.from.focus({ preventScroll: true });
  }
  function dropLayers() { while (L.length) { L[L.length - 1].o.closed = null; popLayer(); } }
  var afterBack = null;
  /** Close n layers (1 when left out), then go on. */
  function back(then, n) { if (!L.length) { if (then) then(); return; } afterBack = then || null; history.go(-(n || 1)); }
  function top() { return L.length ? L[L.length - 1] : null; }
  function refreshLayers(key) { L.forEach(function (l) { if (l.o.refresh && (!key || l.o.key === key)) l.o.refresh(l.el); }); }

  // ── Rows ───────────────────────────────────────────────────────────────────────────────────────────────────────
  function late(p) { return p.day && p.time && p.status !== 'terbit' && p.status !== 'ide' && p.day + ' ' + p.time <= wib(); }
  function pic(p) { var m = p.media[0], t = (m && m.thumb) || (p.up[0] && p.up[0].thumb); return t ? '<img class="pic" alt="" src="' + esc(t) + '">' : '<span class="noimg">' + icon(p.status === 'ide' ? 'bulb' : 'img') + '</span>'; }
  function tag(p) { return overdue(p) && p.day < today() ? '<span class="tag late">Terlambat</span>' : p.status === 'siap' && !p.approved ? '<span class="tag">Perlu cek</span>' : '<span class="tag' + (p.status === 'siap' ? ' fill' : p.status === 'terbit' ? ' mut' : '') + '">' + R.STATUS[p.status] + '</span>'; }
  /** What a planned post still needs. */
  function lacks(p) { return p.status === 'terbit' || !p.day || p.status === 'ide' ? '' : [p.nMedia || p.up.length || nets(p) === 'TH' ? '' : 'gambar', p.time ? '' : 'jam', R.text(p) || R.text(p, 'threads') ? '' : 'caption'].filter(Boolean).join(', '); }
  function overdue(p) { return p.status !== 'terbit' && p.status !== 'ide' && !!p.day && (p.day < today() || late(p)); }
  function miss(p) { var l = lacks(p); return l ? '<span class="miss">Belum ada ' + l + '</span>' : ''; }
  function row(p, noDay) {
    var sub = [R.KINDS[kindOf(p)][0], noDay ? (p.time ? tm(p.time) : '') : when(p)].filter(Boolean).join(' · ');
    return '<button type="button" class="row" data-act="post" data-k="' + esc(p.key) + '">' + pic(p) + '<span class="grow"><span class="t">' + esc(p.title || 'Post baru') + '</span><span class="sub">' + esc(sub) + '</span>' + miss(p) + '</span>' + tag(p) + '</button>';
  }
  function list(rows, empty) { return '<div class="card">' + (rows.length ? rows.map(function (p) { return row(p); }).join('') : '<div class="empty">' + esc(empty) + '</div>') + '</div>'; }
  function skel(n) { var h = '<div class="skel hero-s"></div>'; for (var i = 0; i < n; i++) h += '<div class="skel"></div>'; return h; }
  function errBox() { return '<div class="card"><div class="empty">' + esc(S.err) + '</div><button type="button" class="row" data-act="retry"><span class="grow t">Coba lagi</span></button></div>'; }

  // ── Beranda ────────────────────────────────────────────────────────────────────────────────────────────────────
  function viewHome() {
    var all = sorted(), t = today(), open = all.filter(function (p) { return p.status !== 'terbit'; });
    var next = open.filter(function (p) { return p.day && p.status !== 'ide' && p.day >= dayAdd(t, -3); })[0];
    var n = function (s) { return all.filter(function (p) { return p.status === s && (s !== 'terbit' || p.day.slice(0, 7) === t.slice(0, 7)); }).length; };
    var hero = '<div class="hero">' + RING;
    if (next) {
      var isLate = late(next);
      hero += '<div class="next"><div><div class="lbl">' + (isLate ? 'Waktunya posting' : 'Berikutnya') + '</div><div class="next-t">' + esc(next.title) + '</div><div class="soft">' + esc([when(next), nets(next, true)].filter(Boolean).join(' · ')) + '</div>' + miss(next) + '</div>' + (next.media[0] && next.media[0].thumb ? pic(next) : '') + '</div>' +
        '<div class="acts"><button type="button" class="btn light" data-act="go" data-k="' + esc(next.key) + '">Posting</button><button type="button" class="btn dim" data-act="post" data-k="' + esc(next.key) + '">Ubah</button></div>';
    } else hero += '<div class="lbl">Berikutnya</div><div class="next-t">Belum ada post terjadwal</div><div class="acts"><button type="button" class="btn light" data-act="new">Buat post</button></div>';
    hero += '<div class="stats" style="--n:4">' + [['Ide', n('ide')], ['Draf', n('draf')], ['Siap', n('siap')], ['Terbit', n('terbit')]].map(function (x) { return '<div><div class="lbl">' + x[0] + '</div><div class="big num">' + x[1] + '</div></div>'; }).join('') + '</div></div>';
    var check = owner() ? open.filter(function (p) { return p.status === 'siap' && !p.approved && p.id; }) : [];
    var mon = dayAdd(t, -((dow(t) + 6) % 7)), nextMon = dayAdd(mon, 7), end = dayAdd(mon, 14), old = open.filter(function (p) { return p !== next && overdue(p) && p.day < t; });
    var later = open.filter(function (p) { return p !== next && p.day && p.day >= end; }).slice(0, 6), ideas = open.filter(function (p) { return !p.day; });
    var done = all.filter(function (p) { return p.status === 'terbit'; }).reverse().slice(0, 4);
    var remind = owner() && px.known && !px.on ? '<div class="card" style="margin-top:12px"><div class="row">' + tile('bell') + '<span class="grow t">Ingatkan saat waktunya posting</span>' + sw(px.on, 'push', 'Pengingat waktunya posting', px.busy ? ' disabled' : '') + '</div></div>' : '';
    return '<div class="cols"><div class="col">' + hero + remind + (old.length ? h2('Terlambat') + list(old) : '') + (check.length ? h2('Perlu cek') + list(check) : '') + hsDue() + weekHtml('Minggu ini', all, mon, next, old) + weekHtml('Minggu depan', all, nextMon, next, old) + (later.length ? h2('Nanti') + list(later) : '') + '</div>' +
      '<div class="col">' + h2('Ide') + '<div class="card">' + ideas.map(function (p) { return row(p); }).join('') + '<button type="button" class="row" data-act="new" data-day="">' + tile('plus') + '<span class="grow t">Tulis ide</span></button></div>' + rcHome() + idHome() + hsHome() + (done.length ? h2('Sudah terbit') + list(done) : '') + '</div></div>';
  }
  /** The owner's rhythm (rules.js KINDS): what a week still misses, and a good free day for it. */
  function weekGap(all, mon) { var end = dayAdd(mon, 7), out = []; Object.keys(R.KINDS).forEach(function (k) { var n = R.KINDS[k][1] - all.filter(function (p) { return p.day >= mon && p.day < end && kindOf(p) === k; }).length; while (n-- > 0) out.push(k); }); return out; }
  function slotDay(all, mon, skip) {
    var free = [1, 3, 5, 0, 2, 4, 6].map(function (i) { return dayAdd(mon, i); }).filter(function (d) { return d > today() && !all.some(function (p) { return p.day === d; }); });
    return free[skip || 0] || free[0] || (dayAdd(mon, 6) > today() ? dayAdd(mon, 6) : today());
  }
  function slotKind(day) { var d = day || today(); return weekGap(S.posts || [], dayAdd(d, -((dow(d) + 6) % 7)))[0] || 'coach'; }
  function weekHtml(name, all, mon, next, old) {
    var end = dayAdd(mon, 7), rows = all.filter(function (p) { return p.day >= mon && p.day < end && p !== next && old.indexOf(p) === -1; });
    return h2(name) + '<div class="card">' + rows.map(function (p) { return row(p); }).join('') + weekGap(all, mon).map(function (k, i) {
      var d = slotDay(all, mon, i);
      return '<button type="button" class="row" data-act="new" data-day="' + d + '" data-kind="' + k + '">' + tile('plus') + '<span class="grow"><span class="t">Post ' + R.KINDS[k][0] + '</span><span class="sub">' + esc(dNice(d)) + '</span></span>' + chev() + '</button>';
    }).join('') + (rows.length || weekGap(all, mon).length ? '' : '<div class="empty">Sudah lengkap.</div>') + '</div>';
  }

  // ── Kalender ───────────────────────────────────────────────────────────────────────────────────────────────────
  function monthName(ym) { return BULAN[Number(ym.slice(5)) - 1] + ' ' + ym.slice(0, 4); }
  function monthAdd(ym, n) { var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5)) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }
  function dayCard(day, posts) {
    return '<div class="h2">' + esc(dFull(day)) + '</div><div class="card">' + posts.map(function (p) { return row(p, true); }).join('') + '<button type="button" class="row" data-act="new" data-day="' + day + '">' + tile('plus') + '<span class="grow t">Tambah post</span></button></div>';
  }
  function viewCal() {
    var all = sorted(), ym = S.ym, inM = all.filter(function (p) { return p.day.slice(0, 7) === ym; }), t = today();
    var bar = seg('calview', [['bulan', 'Bulan'], ['daftar', 'Daftar']], S.view, 'Tampilan');
    var mon = '<div class="mon"><b>' + esc(monthName(ym)) + '</b><button type="button" class="icon-btn" data-act="mon" data-n="-1" aria-label="Bulan sebelumnya">' + icon('left', 22) + '</button><button type="button" class="icon-btn" data-act="mon" data-n="1" aria-label="Bulan berikutnya">' + icon('chev', 22) + '</button></div>';
    if (S.view === 'daftar') {
      var show = inM.filter(function (p) { return !S.status || p.status === S.status; }), by = {}, order = [];
      show.forEach(function (p) { if (!by[p.day]) { by[p.day] = []; order.push(p.day); } by[p.day].push(p); });
      var none = all.filter(function (p) { return !p.day && (!S.status || p.status === S.status); });
      return bar + '<div class="card" style="margin-top:12px">' + mon.replace('class="mon"', 'class="mon" style="border-bottom:0"') + '</div><div style="margin-top:12px"><label><span class="sr">Status</span><select class="in" id="f-status">' + opts([['', 'Semua status']].concat(R.STEPS.map(function (s) { return [s, R.STATUS[s]]; })), S.status) + '</select></label></div>' +
        (order.length ? order.map(function (d) { return '<div class="h2">' + esc(dFull(d)) + '</div><div class="card">' + by[d].map(function (p) { return row(p, true); }).join('') + '</div>'; }).join('') : '<div class="card" style="margin-top:12px"><div class="empty">Belum ada post di bulan ini.</div></div>') +
        (none.length ? h2('Tanpa tanggal') + list(none) : '');
    }
    var first = ym + '-01', lead = (dow(first) + 6) % 7, days = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate(), h = '';
    ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach(function (x) { h += '<div class="dow">' + x + '</div>'; });
    for (var i = 0; i < lead; i++) h += '<div class="day off"></div>';
    for (i = 1; i <= days; i++) {
      var d = ym + '-' + String(i).padStart(2, '0'), ps = inM.filter(function (p) { return p.day === d; }), sea = rcDay(d);
      h += '<div class="day' + (d === t ? ' today' : '') + (d === S.day ? ' on' : '') + sea.cls + '" role="button" tabindex="0" data-act="day" data-day="' + d + '" aria-label="' + esc(dFull(d) + sea.say + (ps.length ? ', ' + ps.length + ' post' : '')) + '"><span class="n">' + i + '</span><span class="marks">' + ps.slice(0, 3).map(function (p) { return '<i class="' + p.status + '"></i>'; }).join('') + '</span>' +
        ps.slice(0, 3).map(function (p) { return '<button type="button" class="ev ' + p.status + '" data-act="post" data-k="' + esc(p.key) + '">' + '<b>' + esc(p.title) + '</b></button>'; }).join('') + '</div>';
    }
    for (i = (lead + days) % 7; i && i < 7; i++) h += '<div class="day off"></div>';
    var sel = S.day.slice(0, 7) === ym ? S.day : '';
    return '<div class="cols cal-cols"><div class="col">' + bar + '<div class="card" style="margin-top:12px">' + mon + '<div class="cal">' + h + '</div><div class="legend"><span><i></i>Ide, draf</span><span><i class="siap"></i>Siap</span><span><i class="terbit"></i>Terbit</span>' + (RENCANA.inMonth(ym).length ? '<span><i class="rc-sea"></i>Musim</span>' : '') + '</div></div></div>' +
      '<div class="col">' + (sel ? dayCard(sel, inM.filter(function (p) { return p.day === sel; })) : h2('Bulan ini') + list(inM, 'Belum ada post di bulan ini.')) + rcMonth(ym) + '</div></div>';
  }

  // ── Poster ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function viewPoster(p) { return tplGrid(POSTER.ORDER) + h2('Slide carousel') + tplGrid(bnKinds(p), ' s4'); }
  function tplGrid(keys, cls) { return '<div class="tpls' + (cls || '') + '">' + keys.map(function (k) { return '<button type="button" class="card tpl" data-act="tpl" data-v="' + k + '"><canvas data-tpl="' + k + '" width="200" height="250" aria-hidden="true"></canvas><b>' + esc(POSTER.TPL[k].name) + '</b></button>'; }).join('') + '</div>'; }
  function drawTpls(root) { POSTER.fonts().then(function () { root.querySelectorAll('canvas[data-tpl]').forEach(function (c) { POSTER.draw(c, POSTER.fresh(c.getAttribute('data-tpl'), { kind: 'coach', nama: S.nama }), null, { scale: .45, edit: true }); }); }); }

  // ── Setelan ────────────────────────────────────────────────────────────────────────────────────────────────────
  function viewSet() {
    var h = '<div class="cols"><div class="col">';
    if (owner()) {
      h += '<div class="card"><div class="row">' + tile('bell') + '<span class="grow t">Waktunya posting</span>' + helpBtn('ingat', 'pengingat') + sw(px.on, 'push', 'Pengingat waktunya posting', px.busy ? ' disabled' : '') + '</div><div class="tip" data-tip="ingat" style="margin:0 14px 14px" hidden>' + esc(HELP.ingat) + '</div>' +
        (px.on ? '<button type="button" class="row" data-act="pushtest"><span class="grow t6">Kirim tes</span>' + chev() + '</button>' : '') + '</div>';
    }
    var link = function (act, ic, t) { return '<button type="button" class="row" data-act="' + act + '">' + tile(ic) + '<span class="grow t">' + t + '</span>' + chev() + '</button>'; };
    h += '<div class="card"' + (owner() ? ' style="margin-top:12px"' : '') + '>' + (owner() ? link('ai-keys', 'key', 'Kunci AI') + link('v-open', 'smile', 'Kata-kataku') + link('ai-style', 'edit', 'Gaya tulisan') : '') + link('pics', 'img', 'Foto dan meme') + link('screens', 'phone', 'Layar aplikasi') + '</div>';
    var app = '';
    try { app = window.xnkAppCard ? window.xnkAppCard.html({ wrap: function (t, s, b) { return '<div class="card pad" style="margin-top:12px"><b>' + t + '</b><div class="sub" style="margin:4px 0 12px">' + s + '</div>' + b + '</div>'; }, primary: 'btn primary wide', plain: 'btn ghost wide' }) : ''; } catch (e) { app = ''; }
    return h + app + '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="logout">' + tile('logout') + '<span class="grow t">Keluar</span></button></div></div></div>';
  }

  function render() {
    if (!tok()) return;
    frame();
    var v = $('view');
    if (S.tab === 'poster') { v.innerHTML = viewPoster(); drawTpls(v); return; }
    if (S.tab === 'set') { v.innerHTML = viewSet(); return; }
    if (S.tab === 'app') { v.innerHTML = viewApp(); appLoad(); return; }
    if (S.tab === 'riset') { v.innerHTML = viewRiset(); rsBind(v, RS.st); return; }
    v.innerHTML = !S.posts ? (S.err ? errBox() : skel(3)) : S.tab === 'cal' ? viewCal() : viewHome();
    if (S.tab === 'cal') wantMonth();
  }
  function go(tab) { if (tab === S.tab) { window.scrollTo(0, 0); return; } S.tab = tab; history.pushState({ tab: tab, d: 0 }, ''); render(); window.scrollTo(0, 0); $('main').scrollTop = 0; }

  // ── Post editor: closing saves ─────────────────────────────────────────────────────────────────────────────────
  var E = null;   // {p: post, d: text being edited, was: text at opening}
  function textOf(p) { p.kind = kindOf(p); ['answers', 'story', 'hook', 'hookStyle', 'reply', 'formula', 'origin'].forEach(function (k) { p[k] = p[k] || ''; }); var o = {}; TEXT.forEach(function (k) { o[k] = k === 'networks' ? p[k].slice() : p[k]; }); return o; }
  function times(cur) { var a = [['', 'Pilih jam']]; for (var m = 5 * 60; m < 24 * 60; m += 30) a.push(m); a = a.map(function (x) { if (typeof x !== 'number') return x; var s = String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); return [s, tm(s)]; }); if (cur && !a.some(function (x) { return x[0] === cur; })) a.push([cur, tm(cur)]); return a.sort(function (x, y) { return x[0] < y[0] ? -1 : 1; }); }
  function openPost(p) {
    if (!p.key) { p.key = newKey(); p.isNew = true; }
    E = { p: p, d: textOf(p), was: JSON.stringify(textOf(p)) };
    var d = E.d, lock = !owner() && p.status === 'terbit';
    var body = '<div class="sheet-body"><div class="two"><div>' +
      seg('kind', Object.keys(R.KINDS).map(function (k) { return [k, R.KINDS[k][0]]; }), kindOf(d), 'Jenis post') + '<div class="form" style="margin-top:12px">' + fld('Judul', '<input class="in" id="e-title" maxlength="120" autocomplete="off" value="' + esc(d.title) + '" placeholder="Hanya terlihat di sini">') +
      '<div class="grid2">' + fld('Tanggal', '<input class="in" id="e-day" type="date" value="' + esc(d.day) + '">') + fld('Jam (WIB)', '<select class="in" id="e-time">' + opts(times(d.time), d.time) + '</select>') + '</div></div>' +
      (!lock && (S.ai.length || owner()) ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="ai">' + tile('spark') + '<span class="grow t">Tulis dengan AI</span>' + chev() + '</button></div>' : '') +
      h2('Gambar', 'gambar') + '<div class="card" id="e-pics"></div><input type="file" id="e-file" accept="image/*" multiple hidden><div id="rc-pics"></div><div id="e-tanda"></div>' +
      h2('Status') + '<div id="e-status"></div><div id="rc-status"></div></div><div>' +
      h2('Teks', 'teks') + '<div class="form">' + fld('Caption', '<textarea class="in" id="e-caption" rows="8" maxlength="6000">' + esc(d.caption) + '</textarea>') + '<div class="card" id="e-caps" style="margin-bottom:12px" hidden></div>' + fld('Hashtag', '<input class="in" id="e-hashtags" maxlength="600" autocapitalize="none" autocomplete="off" spellcheck="false" value="' + esc(d.hashtags) + '">') +
      '<div id="e-thw">' + fld('Teks Threads', '<textarea class="in" id="e-threads" rows="4" maxlength="2000" placeholder="Kosong = pakai caption">' + esc(d.threads) + '</textarea>') + '<div class="card" id="e-alts" style="margin-bottom:12px" hidden></div>' + fld('Balasan pertama', '<textarea class="in" id="e-reply" rows="2" maxlength="400" placeholder="Boleh kosong">' + esc(d.reply) + '</textarea>') + '</div></div>' +
      '<div class="card" id="e-nets" style="margin-top:12px"></div>' + (lock ? '' : '<div class="card" id="e-cek" style="margin-top:12px"><button type="button" class="row" data-act="cek">' + icon('check', 20) + '<span class="grow t6">Cek gaya</span></button></div>' + (S.ai.indexOf('carousel') === -1 ? '' : '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="pn-skeptis">' + icon('smile', 20) + '<span class="grow t6">Cek skeptis</span>' + chev() + '</button></div>')) +
      '<div class="form" style="margin-top:16px">' + fld('Pilar', '<select class="in" id="e-pillar">' + opts([['', 'Pilih pilar']].concat(Object.keys(R.PILLARS).map(function (k) { return [k, R.PILLARS[k][0]]; })), d.pillar) + '</select>') +
      fld('Catatan', '<textarea class="in" id="e-notes" rows="3" maxlength="4000">' + esc(d.notes) + '</textarea>') + '</div></div></div></div>';
    openLayer({ title: p.isNew ? 'Post baru' : 'Ubah post', cls: 'wide tall', key: p.key, body: lock ? body.replace(/<(input|textarea|select) /g, '<$1 disabled ') : body,
      head: owner() && !p.isNew ? '<button type="button" class="icon-btn dark" data-act="del" aria-label="Hapus post">' + icon('trash', 20) + '</button>' : '',
      foot: '<button type="button" class="btn ghost" data-act="go" data-k="' + esc(p.key) + '">Posting</button><button type="button" class="btn primary" data-act="close">Simpan</button>',
      after: function () { drawPics(); drawNets(); drawStatus(); drawMarks(); drawAlts(); pnCapDraw(); }, refresh: function () { if (E) { drawPics(); drawMarks(); if (!!$('e-status').querySelector('[data-act="id-again"]') !== agCan(E.p)) drawStatus(); } }, closed: closePost });
  }
  function nowPost() { return Object.assign({}, E.d, { nMedia: E.p.media.length + E.p.up.length }); }
  function drawNets() {
    $('e-thw').hidden = E.d.networks.indexOf('threads') === -1;
    var c = {}; R.counts(Object.assign(nowPost(), { networks: R.ORDER })).forEach(function (x) { c[x.net] = x; });
    $('e-nets').innerHTML = R.ORDER.map(function (k) {
      var x = c[k], on = E.d.networks.indexOf(k) !== -1, bad = on && (x.over || x.overTags);
      return '<div class="row"><span class="grow"><span class="t">' + x.name + '</span>' + (on ? '<span class="cnt num' + (bad ? ' bad' : '') + '">' + nf(x.n) + ' / ' + nf(x.max) + (x.overTags ? ' · ' + x.tags + ' hashtag, maks. ' + x.maxTags : '') + '</span>' : '') + '</span>' + sw(on, 'net', x.name, ' data-v="' + k + '"') + '</div>';
    }).join('');
  }
  function drawStatus() {
    var steps = R.STEPS.filter(function (s) { return owner() || s !== 'terbit' || E.d.status === 'terbit'; });
    $('e-status').innerHTML = seg('status', steps.map(function (s) { return [s, R.STATUS[s]]; }), E.d.status, 'Status') +
      (owner() && E.p.id && E.p.status === 'siap' && E.d.status === 'siap' && !E.p.approved ? '<button type="button" class="btn primary wide" style="margin-top:12px" data-act="approve">Setujui</button>' : '') +
      (owner() && E.p.id && E.p.status === 'terbit' && E.d.status === 'terbit' ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="hs-open" data-k="' + esc(E.p.key) + '">' + icon('chart', 20) + '<span class="grow t6">Hasil post</span>' + chev() + '</button></div>' : '') +
      (agCan(E.p) ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="id-again" data-k="' + esc(E.p.key) + '">' + icon('again', 20) + '<span class="grow t6">Pakai lagi</span>' + chev() + '</button></div>' : '');
    rcDraw(E.p);
  }
  function picBox(m, i) { return '<button type="button" data-act="pic" data-id="' + esc(m.id) + '" aria-label="Gambar ' + (i + 1) + '"><img alt="" data-img="' + esc(m.id) + '"' + (m.thumb ? ' src="' + esc(m.thumb) + '"' : '') + '><span class="no">' + (i + 1) + '</span>' + ((m.cek || []).length ? '<span class="cek">Tanpa riset</span>' : '') + '</button>'; }
  function drawPics() {
    var p = E.p, el = $('e-pics'); if (!el) return;
    rcDraw(p);
    var box = el.querySelectorAll('[data-act="pic"]');
    if (box.length && box.length === p.media.length && el.querySelectorAll('.cek').length === p.media.filter(function (m) { return (m.cek || []).length; }).length && !p.up.length && !el.querySelector('.up')) {   // same number: the boxes stay, so a tap is never lost
      p.media.forEach(function (m, i) { var im = box[i].querySelector('img'); box[i].setAttribute('data-id', m.id); im.setAttribute('data-img', m.id); if (m.thumb) im.src = m.thumb; else im.removeAttribute('src'); var t = box[i].querySelector('.cek'); if (!!t !== !!(m.cek || []).length) { if (t) t.remove(); else box[i].insertAdjacentHTML('beforeend', '<span class="cek">Tanpa riset</span>'); } });
      fillPics(el); return;
    }
    el.innerHTML = (p.media.length + p.up.length ? '<div class="pics">' : '') + p.media.map(picBox).join('') + p.up.map(function (u) { return '<div class="up"><img alt="Sedang diunggah" src="' + esc(u.thumb) + '"></div>'; }).join('') + (p.media.length + p.up.length ? '</div>' : '') +
      (p.media.length + p.up.length < R.MAX_MEDIA ? '<div class="adds"><button type="button" class="add" data-act="upload">' + icon('upload', 22) + 'Unggah</button><button type="button" class="add" data-act="maker">' + icon('brush', 22) + 'Buat poster</button></div>' : '');
    fillPics(el);
  }
  /** Lists only carry the first small picture; the rest is read once and made small here. */
  function fillPics(el) {
    el.querySelectorAll('img[data-img]:not([src])').forEach(function (im) {
      image(im.getAttribute('data-img')).then(function (u) { return small(u); }).then(function (t) {
        im.src = t; (S.posts || []).forEach(function (p) { p.media.forEach(function (m) { if (m.id === nowId(im.getAttribute('data-img'))) m.thumb = t; }); });
      }, function () {});
    });
  }
  function closePost() {
    var e = E; E = null; if (!e) return;
    delete PNC[e.p.key];
    var p = e.p, d = e.d, had = p.isNew ? null : JSON.parse(e.was);
    if (JSON.stringify(d) === e.was && !(p.isNew && p.id)) { remark(p); return; }
    if (!String(d.title).trim()) d.title = String(d.caption).split('\n')[0].slice(0, 60).trim();
    if (!d.title && p.isNew && !p.id && !p.up.length) return;                // opened and left empty
    if (!d.title) d.title = 'Post baru';
    if (!d.day) d.time = '';
    var why = d.status === 'siap' ? R.notReady(Object.assign({}, d, { nMedia: p.media.length + p.up.length })) : '';
    if (why) d.status = 'draf';
    put1(p, d); remark(p);
    toast(why ? 'Disimpan sebagai Draf. ' + why : 'Disimpan.', why ? 'bad' : '', had && !why ? { label: 'Urungkan', fn: function () { put1(p, had); toast('Dikembalikan.'); } } : null);
  }
  /** Text of a post changes: on screen now, on the server in the background. */
  function put1(p, d) {
    var ok = p.approved && p.status === d.status;
    Object.assign(p, d, { networks: d.networks.slice() });
    p.approved = owner() ? d.status === 'siap' || d.status === 'terbit' : false; if (!owner()) ok = false;
    if (!byKey(p.key)) S.posts = (S.posts || []).concat(p);
    p.isNew = false; store(p); render();
    return ok;
  }

  // ── Pictures ───────────────────────────────────────────────────────────────────────────────────────────────────
  /** A slide that is drawn again gets a new id on the server; whoever still holds the old one (a box on screen, an open sheet) finds it here. */
  var NEWID = {};   // replaced picture id → its new id
  function nowId(id) { while (NEWID[id]) id = NEWID[id]; return id; }
  function mediaPut(p, m) {
    m.replace = m.replace ? nowId(m.replace) : '';
    return call('kontenMediaAdd', p.id, m).then(function (r) { if (m.replace) NEWID[m.replace] = r.added; return r; });
  }
  /** An open picture sheet, with the picture and its place as they are now. */
  function nowPic(x) { x.p.media.some(function (m, i) { if (m.id !== nowId(x.m.id)) return false; x.m = m; x.i = i; return true; }); return x; }
  function image(id) { id = nowId(id); if (!IMG[id]) IMG[id] = call('kontenMediaGet', id).then(function (d) { return d.data || drawStored(id, d.design); }, function (e) { delete IMG[id]; throw e; }); return IMG[id]; }
  /** A picture that has a design but no file yet (moved from the first XNK Konten): drawn here once and stored. */
  function drawStored(id, design) {
    var p = (S.posts || []).filter(function (x) { return x.media.some(function (m) { return m.id === id; }); })[0], k = { d: POSTER.tidy(design), im: null, mid: id };
    if (!p || !k.d) throw new Error('Gambar tidak ditemukan.');
    return Promise.all([designImg(k.d), POSTER.fonts()]).then(function (r) {
      k.im = r[0]; var m = asMedia(k);
      p.busy = (p.busy || Promise.resolve()).then(function () { return mediaPut(p, m); }).then(function (r2) { IMG[r2.added] = Promise.resolve(m.data); merge(p, r2); p.media.forEach(function (x) { if (x.id === r2.added) x.thumb = m.thumb; }); remember(); render(); refreshLayers(p.key); }, function () { delete IMG[id]; });
      return m.data;
    });
  }
  /** Slides carry their number and whose post it is. After moving, adding or changing the kind, those that say something else are drawn again. */
  function wantMark(p, i) { return POSTER.mark(kindOf(live(p)), S.nama, p.media.length > 1 ? (i + 1) + '/' + p.media.length : ''); }
  function remark(p) {
    var skip = {};
    var step = function () {
      var i = -1; p.media.some(function (m, j) { if (m.mark && !skip[m.id] && (m.mark !== wantMark(p, j) || bnBroken(p, j)) && (m.tpl !== 's-result' || owner())) { i = j; return true; } return false; });
      if (i === -1 || !p.id || p.status === 'terbit') return null;
      var m = p.media[i], to = wantMark(p, i), off = bnBroken(p, i); skip[m.id] = 1;
      return call('kontenMediaGet', m.id, 'poster').then(function (r) {
        var d = POSTER.tidy(r.design); if (!d || d.v !== 2) return null;
        return Promise.all([designImg(d), POSTER.fonts()]).then(function (x) {
          if ((d.pic || d.screen || d.move) && !x[0]) return null;   // its picture was deleted: the slide stays as it is
          if (off) bnPlain(d); d.mark = to; var f = asMedia({ d: d, im: x[0], mid: m.id });
          return mediaPut(p, f).then(function (r2) { IMG[r2.added] = Promise.resolve(f.data); merge(p, r2); p.media.forEach(function (y) { if (y.id === r2.added) y.thumb = f.thumb; }); });
        });
      }).then(step);
    };
    p.busy = (p.busy || Promise.resolve()).then(step).then(function () { remember(); render(); refreshLayers(p.key); }, function () {});   // no signal: tried again at the next save or posting
    return p.busy;
  }
  function imgEl(src) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { no(new Error('Gambar tidak bisa dibuka.')); }; im.src = src; }); }
  function shrink(im, max, q) {
    var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  }
  function small(u) { return imgEl(u).then(function (im) { return shrink(im, 260, .72).data; }); }
  /** A file of the device as a picture: three ways to open it, because a phone may hand over a file that is not really on it yet. */
  function fileImg(f) {
    var u = URL.createObjectURL(f), heic = /hei[cf]/i.test(f.type + ' ' + f.name);
    return imgEl(u).catch(function () {
      return new Promise(function (ok, no) { var rd = new FileReader(); rd.onload = function () { ok(rd.result); }; rd.onerror = function () { no(new Error('File tidak bisa dibaca. Simpan dulu ke perangkat, lalu pilih lagi.')); }; rd.readAsDataURL(f); })
        .then(function (d) { return imgEl(d).catch(function (e) { return window.createImageBitmap ? createImageBitmap(f).catch(function () { throw e; }) : Promise.reject(e); }); });
    }).then(function (im) { setTimeout(function () { URL.revokeObjectURL(u); }, 2000); return im; }, function (e) { throw heic ? new Error('Foto HEIC belum bisa dibuka di sini. Kirim sebagai JPG, atau pakai screenshot-nya.') : e; });
  }
  /** The number of an open post, which may not have been saved yet. */
  function stored(p) {
    if (E && E.p === p && !p.id) TEXT.forEach(function (k) { p[k] = k === 'networks' ? E.d[k].slice() : E.d[k]; });
    if (!p.id && p.status !== 'ide') p.status = 'draf';     // Siap waits for the picture
    return idOf(p);
  }
  /** m = {data, w, h, thumb, design, photo, replace}. Shown at once; the post is saved first when it is new. */
  function addMedia(p, m) {
    p.up.push(m); if (!byKey(p.key)) S.posts = (S.posts || []).concat(p);
    p.busy = (p.busy || Promise.resolve()).then(function () {
      return stored(p);
    }).then(function () { return mediaPut(p, m); }).then(function (r) {
      p.up.splice(p.up.indexOf(m), 1); IMG[r.added] = Promise.resolve(m.data);
      merge(p, r); p.media.forEach(function (x) { if (x.id === r.added) x.thumb = m.thumb; });
    }, function (e) { p.up.splice(p.up.indexOf(m), 1); toast('Gambar belum tersimpan. ' + e.message, 'bad'); })
      .then(function () { remember(); render(); refreshLayers(p.key); if (E && E.p === p) drawNets(); });
    render(); refreshLayers(p.key);
    return p.busy;
  }
  function upload(files) {
    var p = E.p, room = R.MAX_MEDIA - p.media.length - p.up.length;
    if (files.length > room) toast('Maksimal ' + R.MAX_MEDIA + ' gambar per post.', 'bad');
    [].slice.call(files, 0, room).reduce(function (q, f) {
      return q.then(function () { return openAny(f); }).then(function (im) { var a = shrink(im, 1920, .92); addMedia(p, { data: a.data, w: a.w, h: a.h, thumb: shrink(im, 260, .72).data }); }, function (e) { toast(e.message, 'bad'); });
    }, Promise.resolve());
  }
  function openPic(p, id) {
    var i = p.media.map(function (m) { return m.id; }).indexOf(nowId(id)), m = p.media[i]; if (!m) return;
    var r = function (act, ic, t, off) { return off ? '' : '<button type="button" class="row" data-act="' + act + '">' + icon(ic, 20) + '<span class="grow t6">' + t + '</span></button>'; };
    openLayer({ title: 'Gambar ' + (i + 1), pic: { p: p, m: m, i: i }, body: '<div class="sheet-body"><img class="view-img" alt="" ' + (m.thumb ? 'src="' + esc(m.thumb) + '"' : '') + '>' + ((m.cek || []).length ? h2('Tanpa riset', 'tanda') + '<div class="card" style="margin-bottom:12px">' + markRows(p, m) + '</div>' : '') + '<div class="card">' +
      r('pic-edit', 'edit', /^s-/.test(m.tpl) ? 'Ubah slide' : 'Ubah poster', !m.poster) + r('pn-mudah', 'spark', 'Kata lebih mudah', !pnCanEasy(p, m)) + r('pic-copy', 'copy', 'Duplikat', !m.poster) + bnRow(p, m, i) + r('rc-shape', 'img', 'Bentuk lain', !/^s-/.test(m.tpl)) + (i === 0 && coCan(p) ? r('id-cov', 'again', 'Sampul lain') : '') + r('pic-left', 'left', 'Geser ke depan', i === 0) + r('pic-right', 'chev', 'Geser ke belakang', i === p.media.length - 1) + r('pic-save', 'down', 'Simpan ke perangkat') +
      '<button type="button" class="row red" data-act="pic-del">' + icon('trash', 20) + '<span class="grow t6">Hapus gambar</span></button></div></div>',
      after: function (el) { image(id).then(function (u) { var x = el.querySelector('.view-img'); if (x) x.src = u; }, function (e) { toast(e.message, 'bad'); }); } });
  }
  function moveOrDrop(x, n) {
    nowPic(x);
    var p = x.p, old = p.media.slice(), a = p.media.slice(), m = a.splice(x.i, 1)[0];
    if (n) a.splice(x.i + n, 0, m);
    p.media = a; p.nMedia = a.length;
    p.busy = (p.busy || Promise.resolve()).then(function () { return n ? call('kontenMediaOrder', p.id, a.map(function (y) { return nowId(y.id); })) : call('kontenMediaRemove', nowId(m.id)); }).then(function (r) { merge(p, r); remember(); render(); refreshLayers(p.key); setTimeout(function () { bnMend(p); }, 0); }, function (e) { p.media = old.map(function (y) { return Object.assign({}, y, { id: nowId(y.id) }); }); p.nMedia = old.length; toast(e.message, 'bad'); render(); refreshLayers(p.key); });
    back(function () { render(); refreshLayers(p.key); });
  }

  // ── Share: Android app (XNKFiles), share sheet, or download ────────────────────────────────────────────────────
  function appFiles() { try { return window.XNKFiles && window.XNKFiles.ok() === '1' ? window.XNKFiles : null; } catch (e) { return null; } }
  function toFile(dataUrl, name) { var b = atob(dataUrl.split(',')[1]), a = new Uint8Array(b.length), t = /^data:([^;]+)/.exec(dataUrl)[1]; for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new File([a], name + (t === 'image/png' ? '.png' : t === 'image/webp' ? '.webp' : '.jpg'), { type: t }); }
  function saveFiles(list) {
    var nf1 = appFiles();
    list.forEach(function (x, i) {
      if (nf1) { nf1.save(x.data.split(',')[1], x.file.name, x.file.type); return; }
      setTimeout(function () { var u = URL.createObjectURL(x.file), a = document.createElement('a'); a.href = u; a.download = x.file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 8000); }, i * 350);
    });
  }
  /** Must run inside the tap. Resolves to 'share' | 'save' | 'stop'. */
  function shareFiles(list) {
    if (!list.length) return Promise.resolve('');
    var nf1 = appFiles(), files = list.map(function (x) { return x.file; });
    if (nf1) { if (nf1.share(JSON.stringify(list.map(function (x) { return { d: x.data.split(',')[1], n: x.file.name, m: x.file.type }; }))) === '1') return Promise.resolve('share'); }
    else if (navigator.canShare && window.matchMedia('(pointer: coarse)').matches && navigator.canShare({ files: files })) return navigator.share({ files: files }).then(function () { return 'share'; }, function (e) { if (e && e.name === 'AbortError') return 'stop'; saveFiles(list); return 'save'; });
    saveFiles(list); return Promise.resolve('save');
  }
  function copyText(t) {
    var old = function () { var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;left:0;top:0;opacity:0'; (top() ? top().el : document.body).appendChild(a); a.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } a.remove(); return ok; };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, old);
    return Promise.resolve(old());
  }
  function fname(p) { return 'xnk-' + (p.day || today()) + '-' + String(p.title || 'poster').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30); }

  // ── On the day ─────────────────────────────────────────────────────────────────────────────────────────────────
  var G = null;
  function openGo(p) {
    G = { p: p, files: null, net: '' };
    var only = p.networks.join() === 'threads' ? 'threads' : '', txt = R.text(p, only), th = !only && p.networks.indexOf('threads') !== -1 && String(p.threads || '').trim(), wait = p.media.length > 0, can = owner() && p.status !== 'terbit';
    G.net = only;
    openLayer({ title: 'Posting', cls: 'wide', key: p.key, closed: function () { G = null; },
      body: '<div class="sheet-body"><div class="h2">' + esc(p.title) + helpBtn('terbit', 'posting') + '</div>' + tipBox('terbit') + '<div class="sub" style="margin:-6px 4px 12px">' + esc([when(p), nets(p, true)].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="shots" id="g-shots">' + p.media.map(function () { return '<div class="skel"></div>'; }).join('') + '</div>' +
        (txt ? '<div class="card" style="margin-top:12px"><div class="capt">' + esc(txt) + '</div></div>' : '') +
        (th ? h2('Threads') + '<div class="card"><div class="capt">' + esc(th) + '</div><button type="button" class="row" data-act="g-copy" data-v="threads">' + icon('copy', 20) + '<span class="grow t6">Salin teks Threads</span></button></div>' : '') +
        (p.reply && p.networks.indexOf('threads') !== -1 ? h2('Balasan pertama', 'balas') + '<div class="card"><div class="capt">' + esc(p.reply) + '</div><button type="button" class="row" data-act="g-reply">' + icon('copy', 20) + '<span class="grow t6">Salin balasan</span></button></div>' : '') +
        (p.notes ? h2('Catatan') + '<div class="card"><div class="capt">' + esc(p.notes) + '</div></div>' : '') +
        '<div class="card" style="margin-top:12px">' + (txt ? '<button type="button" class="row" data-act="g-copy">' + icon('copy', 20) + '<span class="grow t6">Salin caption saja</span></button>' : '') + (wait ? '<button type="button" class="row" data-act="pn-alts">' + icon('img', 20) + '<span class="grow t6">Deskripsi gambar</span>' + chev() + '</button><button type="button" class="row" data-act="g-save">' + icon('down', 20) + '<span class="grow t6">Simpan gambar</span></button><button type="button" class="row" data-act="g-story" id="g-story" hidden><span class="story-l"></span><span class="grow t6">Bagikan ke Story</span></button>' : '') +
        p.networks.map(function (k) { return '<a class="row" style="text-decoration:none" href="' + R.NETS[k].app + '" target="_blank" rel="noopener noreferrer">' + icon('open', 20) + '<span class="grow"><span class="t6">Buka ' + R.NETS[k].name + '</span>' + (k === 'threads' ? '<span class="sub">Balas komentar yang masuk</span>' : '') + '</span></a>'; }).join('') + '</div></div>',
      foot: (can ? '<button type="button" class="btn ghost" data-act="g-done">Tandai terbit</button>' : '') + '<button type="button" class="btn primary" data-act="g-share" id="g-share"' + (wait ? ' disabled' : '') + '>' + (wait ? 'Menyiapkan…' : 'Salin caption') + '</button>' });
    if (!wait) return;
    var name = fname(p), g = G;
    remark(p).then(function () { return Promise.all(p.media.map(function (m, i) { return image(m.id).then(function (u) { return { data: u, file: toFile(u, name + (p.media.length > 1 ? '-' + String(i + 1).padStart(2, '0') : '')) }; }); })); }).then(function (fs) {
      if (G !== g) return;
      storyOf(p).then(function (u) { if (G !== g || !$('g-story')) return; return stSet(p).catch(function () { return []; }).then(function (more) {
        if (G !== g || !$('g-story')) return; var l = [u].concat(more).filter(Boolean); g.poll = !!more[1];
        g.story = l.map(function (x, i) { return { data: x, file: toFile(x, name + '-story' + (l.length > 1 ? '-' + (i + 1) : '')) }; }); $('g-story').hidden = false; $('g-story').querySelector('.story-l').innerHTML = l.map(function (x) { return '<img class="story-t" alt="" src="' + x + '">'; }).join(''); if (l.length > 1) $('g-story').querySelector('.t6').textContent = l.length + ' gambar Story';
      }); }, function () {});
      g.files = fs; $('g-shots').innerHTML = fs.map(function (f, i) { return '<img alt="Gambar ' + (i + 1) + '" src="' + f.data + '">'; }).join('');
      var b = $('g-share'); b.disabled = false; b.textContent = txt ? 'Salin & bagikan' : 'Bagikan';
    }, function (e) { if (G === g) { $('g-share').textContent = 'Gambar gagal dibuka'; toast(e.message, 'bad'); } });
  }
  /** The Story picture of a post, from its first picture. */
  function storyOf(p) {
    return Promise.all([call('kontenMediaGet', p.media[0].id, 'poster'), POSTER.fonts()]).then(function (r) {
      var d = POSTER.tidy(r[0].design), own = d && d.v === 2;
      return (own ? designImg(d) : imgEl(r[0].data)).then(function (im) {
        if (own && (d.pic || d.screen) && !im) { own = false; return imgEl(r[0].data); } return im;
      }).then(function (im) { var c = document.createElement('canvas'); POSTER.story(c, own ? d : null, im, { kind: kindOf(p), nama: S.nama }); return c.toDataURL('image/jpeg', .94); });
    });
  }
  function goShare() {
    var t = R.text(G.p, G.net), c = t ? copyText(t) : Promise.resolve(false);   // both start inside the same tap
    var s = shareFiles(G.files || []);
    Promise.all([c, s]).then(function (r) {
      if (r[1] === 'stop') return;
      toast([t ? (r[0] ? 'Caption tersalin.' : 'Caption belum tersalin.') : '', r[1] === 'save' ? 'Gambar disimpan.' : ''].filter(Boolean).join(' ') || 'Siap.', t && !r[0] ? 'bad' : '');
    });
  }
  function setStatus(p, s) { var d = textOf(p), was = p.status; d.status = s; put1(p, d); toast(s === 'terbit' ? 'Ditandai terbit.' : 'Status diubah.', '', { label: 'Urungkan', fn: function () { var x = textOf(p); x.status = was; put1(p, x); } }); }

  // ── Poster maker ───────────────────────────────────────────────────────────────────────────────────────────────
  var K = null;   // {d: design, im: photo element, photo: data URL, p: post or null, mid: picture being changed, at: photo box}
  function pickTpl(p) { openLayer({ title: 'Buat poster', cls: 'wide', pickFor: p, body: '<div class="sheet-body">' + viewPoster(p) + '</div>', after: drawTpls }); }
  /** Another slide layout: the same sheet drawn again around the same texts. */
  function who(p) { return { kind: p ? kindOf(live(p)) : 'xnk', nama: S.nama }; }
  /** On a saved slide every word is the owner's, also one that happens to equal a sample. */
  function reshape(tpl) {
    var k = K, x = POSTER.recast(k.d, tpl, who(k.p), k.f || (k.mid ? Object.assign({}, k.d.f) : null)), d = x.d; k.f = x.memo;
    k.d = d; k.im = null; relay();
    reImg(k);
  }
  /** The pictures of the slide that is open, after its kind, look or screen changed. */
  function reImg(k) { var d = k.d; designImg(d).then(function (im) { if (K === k && k.d === d) { k.im = im; drawMaker(); } }, function (e) { toast(e.message, 'bad'); }); }
  function relay() { var x = K, l = top(), n = makerBody(x); l.el.querySelector('.sheet-body').innerHTML = n; l.el.querySelector('.sheet-head h2').textContent = POSTER.TPL[x.d.tpl].name; $('k-lay').focus({ preventScroll: true }); drawMaker(); }
  function openMaker(k) {
    K = k; k.was = JSON.stringify(k.d) + (k.photo ? k.photo.length : '');
    var t = POSTER.TPL[k.d.tpl];
    openLayer({ title: t.name, cls: 'tall maker', closed: function () { var x = K; K = null; if (x && !x.saved && JSON.stringify(x.d) + (x.photo ? x.photo.length : '') !== x.was) toast('Poster belum disimpan.', '', { label: 'Buka lagi', fn: function () { openMaker(x); } }); },
      body: '<div class="maker-in"><div class="stage"><canvas id="k-cv" aria-label="Pratinjau poster" role="img"></canvas></div><div class="sheet-body">' + makerBody(k) + '</div></div>',
      foot: '<button type="button" class="btn ghost" data-act="k-share">Bagikan</button><button type="button" class="btn primary" data-act="k-save">' + (k.mid ? 'Simpan' : k.p ? 'Pakai di post' : 'Simpan ke post') + '</button>',
      after: function () { drawMaker(); dragPhoto(); } });
  }
  function glass(d) { return d.tpl === 's-phone' && d.look === 'f'; }
  function makerBody(k) {
    var t = POSTER.TPL[k.d.tpl], d = k.d;
    return '<div class="form">' +
        (t.slide ? fld('Bentuk', '<select class="in" id="k-lay">' + opts(bnKinds(k.p, d.tpl).map(function (x) { return [x, POSTER.TPL[x].name]; }), d.tpl) + '</select>') + (d.v === 2 ? '<div class="looks" role="group" aria-label="Tata letak">' + bnLooks(d).map(function (l) { return '<button type="button" data-act="k-look" data-v="' + l[0] + '" aria-pressed="' + (d.look === l[0]) + '" aria-label="' + l[1] + '"><canvas width="162" height="203"></canvas></button>'; }).join('') + '</div>' : '') + bnTop(k) + (t.pic ? '<div class="card"><button type="button" class="row" data-act="k-pic">' + tile('img') + '<span class="grow t" id="k-ph"></span>' + chev() + '</button></div>' : t.screen ? '<div class="card">' + (d.look === 'e' ? [['screen', 'Layar kiri'], ['screen2', 'Layar kanan']] : [['screen', d.screen ? 'Ganti layar' : 'Pilih layar']]).map(function (x) { return '<button type="button" class="row" data-act="k-screen" data-v="' + x[0] + '">' + tile('phone') + '<span class="grow t">' + x[1] + '</span>' + chev() + '</button>'; }).join('') + '</div>' : '') :
        seg('k-size', Object.keys(POSTER.SIZES).map(function (s) { return [s, POSTER.SIZES[s][0]]; }), d.size, 'Ukuran') + seg('k-tone', [['hitam', 'Hitam'], ['putih', 'Putih']], d.tone, 'Latar')) +
        (t.photo ? '<div class="card"><button type="button" class="row" data-act="k-photo">' + tile('img') + '<span class="grow t" id="k-ph"></span></button></div><input type="file" id="k-file" accept="image/*" hidden>' : '') +
        (t.photo || t.pic || glass(d) ? '<div id="k-zoomw">' + fld(glass(d) ? 'Isi kaca (geser di pratinjau)' : 'Perbesar (geser foto di pratinjau)', '<input type="range" id="k-zoom" min="' + (t.cut ? .4 : 1) + '" max="3" step="0.02" value="' + d.zoom + '">') + '</div>' : '') +
        (t.price ? '<div class="grid2">' + fld('Paket', '<select class="in" id="k-plan">' + opts([['', 'Semua']].concat(POSTER.PRICES.map(function (x) { return [x.key, x.name]; })), d.plan) + '</select>') + fld('Harga', '<select class="in" id="k-per">' + opts([['bulanan', 'Per bulan'], ['tahunan', 'Per tahun']], d.per) + '</select>') + '</div>' : '') +
        POSTER.fieldsOf(d).map(function (f) { return fld(f[1], f[2] === 'area' ? '<textarea class="in" rows="' + (f[0] === 'points' ? 4 : 2) + '" style="min-height:72px" data-kf="' + f[0] + '" maxlength="' + f[4] + '">' + esc(d.f[f[0]]) + '</textarea>' + (t.slide && f[0] !== 'body' ? '<small class="hint" id="k-n-' + f[0] + '" role="status"></small>' : '') : '<input class="in" autocomplete="off" data-kf="' + f[0] + '" maxlength="' + f[4] + '" value="' + esc(d.f[f[0]]) + '">'); }).join('') + bnBottom(k) +
        (t.slide && !bnPrivate(d.tpl) && S.ai.indexOf('carousel') !== -1 ? '<div class="fld"><span>Tulis ulang dengan AI</span><div class="keyadd"><input class="in" id="k-hint" maxlength="200" autocomplete="off" aria-label="Arahan" placeholder="Lebih santai"><button type="button" class="btn ghost" data-act="k-again">Tulis</button></div></div>' : '') + '</div>';
  }
  var kRaf = 0;
  function drawMaker() {
    cancelAnimationFrame(kRaf);
    kRaf = requestAnimationFrame(function () { POSTER.fonts().then(function () {
      var c = $('k-cv'); if (!K || !c) return;
      K.at = POSTER.draw(c, K.d, K.im, { edit: true }).photo; c.classList.toggle('drag', !!K.im);
      [].forEach.call(document.querySelectorAll('.looks button'), function (b) { POSTER.draw(b.firstChild, Object.assign({}, K.d, { look: b.getAttribute('data-v') }), K.im, { scale: .15 }); });
      tooLong(K.d);
      if ($('k-ph')) { var w = POSTER.TPL[K.d.tpl].pic ? ' gambar' : ' foto'; $('k-ph').textContent = (K.im ? 'Ganti' : 'Pilih') + w; } if ($('k-zoomw')) $('k-zoomw').hidden = !K.im;
    }); });
  }
  /** Says it when a title is longer than looks good; the picture still fits it on two lines. */
  function tooLong(d) {
    ['title', 'points'].forEach(function (k) { var n = $('k-n-' + k); if (n) n.textContent = longSay(d, k); });
  }
  function longSay(d, k) {
    var long = function (s) { return POSTER.words(s) > POSTER.WORDS; };
    if (k === 'title') return long(d.f.title) ? POSTER.words(d.f.title) + ' kata. Paling enak dibaca sampai ' + POSTER.WORDS + '.' : '';
    return k !== 'points' || ['s-cut', 's-chat', 's-table', 's-study', 's-chart', 's-result', 's-move'].indexOf(d.tpl) !== -1 ? '' : POSTER.points(d.f).some(function (s) { return s.replace(/^[^:→]{1,24}:/, '').replace(/\*\s*$/, '').split('→').some(long); }) ? 'Ada baris yang lebih dari ' + POSTER.WORDS + ' kata.' : '';
  }
  function dragPhoto() {
    var c = $('k-cv'), from = null;
    c.addEventListener('pointerdown', function (e) { if (!K.im || !K.at) return; from = { x: e.clientX, y: e.clientY, px: K.d.px, py: K.d.py }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', function (e) {
      if (!from || !K || !K.im) return;
      var k = POSTER.W / c.getBoundingClientRect().width, a = K.at, lim = function (v) { return Math.max(0, Math.min(100, v)); };
      if (a.glass) { var gz = K.im.length ? K.im[0] : K.im, gw = 1200 * K.d.zoom, gh = gw * gz.naturalHeight / gz.naturalWidth; K.d.px = lim(from.px - (e.clientX - from.x) * k / gw * 100); K.d.py = lim(from.py - (e.clientY - from.y) * k / gh * 100); drawMaker(); return; }
      if (a.free) { K.d.px = lim(from.px + (e.clientX - from.x) * k / a.w * 100); K.d.py = lim(from.py + (e.clientY - from.y) * k / a.h * 100); drawMaker(); return; }   // a cut-out moves freely
      var s = Math.max(a.w / K.im.naturalWidth, a.h / K.im.naturalHeight) * K.d.zoom, ox = K.im.naturalWidth * s - a.w, oy = K.im.naturalHeight * s - a.h;
      if (ox > 1) K.d.px = lim(from.px - (e.clientX - from.x) * k / ox * 100);
      if (oy > 1) K.d.py = lim(from.py - (e.clientY - from.y) * k / oy * 100);
      drawMaker();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function () { from = null; }); });
  }
  function makerPhoto(f) { var k = K; openAny(f).then(function (im) { var a = shrink(im, 1600, .88); k.photo = a.data; return imgEl(a.data); }).then(function (im) { k.im = im; k.d.zoom = 1; k.d.px = k.d.py = 50; if (K === k) { $('k-zoom').value = 1; drawMaker(); } }).catch(function (e) { toast(e.message, 'bad'); }); }
  function finished(k) {
    var c = document.createElement('canvas'), big = POSTER.TPL[k.d.tpl].slide, u;
    POSTER.draw(c, k.d, k.im, { scale: big ? 2 : 1 });
    u = big ? c.toDataURL('image/png') : ''; if (!u || u.length > 5e6) u = c.toDataURL('image/jpeg', .94);   // slides 2160 × 2700 without JPEG marks
    return { data: u, w: c.width, h: c.height, thumb: shrink(c, 260, .72).data }; }
  /** The marks whose words are still on the slide. */
  function keepCek(d) { var c = (d.cek || []).filter(function (x) { return x.f === 'points' ? POSTER.points(d.f).indexOf(x.text) !== -1 : d.f[x.f] === x.text; }); if (c.length) d.cek = c; else delete d.cek; }
  function asMedia(k) { keepCek(k.d); bnTidy(k.d); return Object.assign(finished(k), { design: k.d, photo: POSTER.TPL[k.d.tpl].slide ? '' : k.im && k.photo || '', replace: k.mid || '' }); }
  function makerSave() {
    var k = K; if (bnStop(k, k.p)) return;
    if (k.p) {
      var m = asMedia(k), n = 1; k.saved = true;
      for (var i = L.length - 2; i >= 0 && L[i].o.key !== k.p.key; i--) n++;       // back to the post, past the template sheet
      back(function () { if (k.mid) k.p.media = k.p.media.filter(function (x) { return x.id !== nowId(k.mid); }); addMedia(k.p, m).then(function () { return bnSync(k.p, m.design); }); }, n);
      return;
    }
    var list1 = sorted().filter(function (p) { return p.status !== 'terbit' && (k.d.tpl !== 's-result' || kindOf(p) === 'coach') && p.media.length + p.up.length < R.MAX_MEDIA; }).slice(0, 8);
    openLayer({ title: 'Simpan ke post', body: '<div class="sheet-body"><div class="card"><button type="button" class="row" data-act="k-to" data-k="">' + tile('plus') + '<span class="grow t">Post baru</span></button>' + list1.map(function (p) { return row(p).replace('data-act="post"', 'data-act="k-to"'); }).join('') + '</div></div>' });
  }
  function makerTo(key) {
    var k = K, p = key ? byKey(key) : blank(), m; if (!key && k.d.tpl === 's-result') p.kind = 'coach'; if (bnStop(k, p)) return;
    delete k.d.span; m = asMedia(k); k.saved = true;
    back(function () { openPost(p); addMedia(p, m); }, 2);
  }
  function editPoster(x, copy) {
    var id = nowId(x.m.id), get = function () { return call('kontenMediaGet', id, 'poster'); };
    get().catch(function (e) { return (x.p.busy || Promise.resolve()).then(function () { if (nowId(id) === id) throw e; id = nowId(id); return get(); }); }).then(function (r) {   // drawn again just now: asked once more
      var d = POSTER.tidy(r.design); if (d && copy) { if (d.span) bnPlain(d); delete d.ok; } if (!d) throw new Error('Desain poster ini tidak ditemukan.');
      return (r.photo ? imgEl(r.photo) : designImg(d)).then(function (im) { back(function () { openMaker({ d: d, im: im, photo: r.photo || '', p: x.p, mid: copy ? '' : id }); }); });
    }).catch(function (e) { toast(e.message, 'bad'); });
  }

  // ── App screens (gallery) ──────────────────────────────────────────────────────────────────────────────────────
  var SC = null, SCR = {};   // the list; id → promise of the picture (memory only)
  function screenImg(id) {
    if (!id) return Promise.resolve(null);
    var own = LAYAR.get(id), up = own && String(id).indexOf(LAYAR.PRE) === 0 ? own.was[0] : id;   // a screen of the app itself is always today's picture, also in an older draft
    if (!SCR[id]) SCR[id] = (own ? lyImg(own) : Promise.resolve(null)).then(function (im) { return im || (up ? call('kontenScreenGet', up) : null); }).then(function (d) { return !d ? null : d.nodeType ? d : imgEl(d.data); }).catch(function (e) { delete SCR[id]; if (e.net || e.auth) throw e; return null; });   // deleted: the slide shows a plain phone
    return SCR[id];
  }
  /** pick(id) = choose one for a slide; without it, manage the gallery. */
  function openScreens(pick) {
    openLayer({ title: pick ? 'Pilih layar' : 'Layar aplikasi', cls: 'wide', pick: pick, body: '<div class="sheet-body">' + (pick ? '' : h2('Layar', 'layar')) + '<div id="s-list"></div><div class="adds" style="padding:12px 0 0"><button type="button" class="add" data-act="s-add">' + icon('upload', 22) + 'Unggah</button></div><input type="file" id="s-file" accept="image/*" multiple hidden></div>',
      after: function (el) { drawScreens(el); lyLoad().then(function () { drawScreens(el); }); call('kontenScreens').then(function (l) { SC = l; drawScreens(el); }, function (e) { toast(e.message, 'bad'); }); }, screens: true });
  }
  function drawScreens(el) {
    var box = el.querySelector('#s-list'); if (!box) return;
    var pick = L.filter(function (l) { return l.el === el; }).map(function (l) { return l.o.pick; })[0], kind = pick && K && K.p ? kindOf(live(K.p)) : 'coach', all = LAYAR.list(kind, SC || []), one = function (x) { var k = x.id.slice(LAYAR.PRE.length), t = (SC || []).filter(function (y) { return y.id === x.id; })[0]; return '<button type="button" data-act="s-one" data-k="' + esc(x.id) + '"><img alt="" loading="lazy" src="' + esc(t ? t.thumb : lyUrl(k, true)) + '">' + esc(x.name) + '</button>'; };
    var grp = function (t, f, more) { var l = all.filter(f); return l.length || more ? h2(t) + (l.length ? '<div class="scrs">' + l.map(one).join('') + '</div>' : more) : ''; }, has = function (x) { return LY.keys.indexOf(x.id.slice(LAYAR.PRE.length)) !== -1; };
    box.innerHTML = grp('App coach', function (x) { return x.side === 'c' && has(x); }) + grp('App klien', function (x) { return x.side === 'k' && has(x); }) + grp('Dietisien', function (x) { return x.side === 'g' && has(x); }) + grp('Unggahanmu', function (x) { return !x.side; }, !SC ? skel(1) : '<div class="card"><div class="empty">Belum ada.</div></div>');
  }
  function redrawScreens() { L.forEach(function (l) { if (l.o.screens) drawScreens(l.el); }); }
  function addScreens(files) {
    files.reduce(function (q, f) {
      return q.then(function () { return openAny(f); }).then(function (im) {
        var fit = function (w, qy) { var iw = im.naturalWidth, k = Math.min(1, w / iw); return shrink(im, Math.max(iw, im.naturalHeight) * k, qy).data; };
        return call('kontenScreenAdd', { name: f.name.replace(/\.[^.]+$/, ''), data: fit(900, .84), thumb: fit(160, .7) });
      }).then(function (l) { SC = l; redrawScreens(); }).catch(function (e) { toast(e.message, 'bad'); });
    }, Promise.resolve());
  }
  function openScreen(x) {
    openLayer({ title: 'Layar', scr: x, body: '<div class="sheet-body"><img class="view-img" alt="" src="' + esc(x.thumb) + '"><div class="form">' + fld('Nama', '<input class="in" id="s-name" maxlength="60" autocomplete="off" value="' + esc(x.name) + '">') + '</div>' + (owner() ? '<div class="card" style="margin-top:12px"><button type="button" class="row red" data-act="s-del">' + icon('trash', 20) + '<span class="grow t6">Hapus layar</span></button></div>' : '') + '</div>',
      foot: '<button type="button" class="btn primary" data-act="s-save">Simpan</button>', after: function (el) { screenImg(x.id).then(function (im) { if (im) el.querySelector('.view-img').src = im.src; }, function () {}); } });
  }
  function screenChange(p, said) { p.then(function (l) { SC = l; redrawScreens(); toast(said); }, function (e) { toast(e.message, 'bad'); }); back(); }

  // ── Photos and memes (docs/konten/README.md): only marked photos can be used; no picture ever goes to an AI ──
  var PL = null, PT = 'foto', PIM = {}, PTYPES = [['foto', 'Foto'], ['meme', 'Meme'], ['lepas', 'Potongan']];   // the list; the open tab; id → promise of the picture
  function picImg(id) {
    if (!id) return Promise.resolve(null);
    if (!PIM[id]) PIM[id] = call('kontenPicGet', id).then(function (d) { return imgEl(d.data); }).catch(function (e) { delete PIM[id]; if (e.net || e.auth) throw e; return null; });
    return PIM[id];
  }
  /** The picture a design needs: an app screen or one of the library. */
  function designImg(d) { var t = POSTER.TPL[d.tpl]; if (d.tpl === 's-move') return bnMoveImg(d.move); if (t.screen && d.look === 'e' && (d.screen || d.screen2)) return Promise.all([screenImg(d.screen), screenImg(d.screen2)]).then(function (l) { return l[0] || l[1] ? l : null; }); return t.pic ? picImg(d.pic) : t.screen ? screenImg(d.screen) : Promise.resolve(null); }
  function openPics(pick, type) {
    if (type) PT = type;
    openLayer({ title: pick ? 'Pilih gambar' : 'Foto dan meme', cls: 'wide', pick: pick, pics: true, body: '<div class="sheet-body">' + seg('p-type', PTYPES, PT, 'Jenis gambar') + '<div id="p-list" style="margin-top:12px"></div><input type="file" id="p-file" accept="image/*" multiple hidden></div>',
      after: function (el) { drawPicsLib(el); call('kontenPics').then(function (l) { PL = l; drawPicsLib(el); }, function (e) { toast(e.message, 'bad'); }); } });
  }
  function drawPicsLib(el) {
    var box = el.querySelector('#p-list'), l = PL && PL.filter(function (x) { return x.type === PT; }); if (!box) return;
    var ups = PUP.filter(function (u) { return u.type === PT; }).map(function (u) { return '<button type="button" data-act="p-up" data-k="' + u.n + '" class="up"' + (u.bad ? '' : ' disabled') + '>' + (u.src ? '<img alt="" src="' + u.src + '">' : '<i class="hole">' + icon('img', 28) + '</i>') + (u.bad ? '<b>Belum tersimpan</b>' : '<span role="status">' + u.said + '</span>') + '</button>'; }).join('');
    box.innerHTML = (!l && !ups ? skel(1) : ups || l.length ? '<div class="scrs sq">' + ups + (l || []).map(function (x) { return '<button type="button" data-act="p-one" data-k="' + esc(x.id) + '"' + (x.ok ? '' : ' class="wait"') + '><img alt="" src="' + esc(x.thumb) + '"><span>' + esc(x.name) + '</span>' + (x.ok ? '' : '<b>Belum setuju</b>') + '</button>'; }).join('') + '</div>' : '<div class="card"><div class="empty">' + ({ meme: 'Belum ada meme.', lepas: 'Belum ada potongan. Latarnya dilepas otomatis.' }[PT] || 'Belum ada foto.') + '<span class="no-hp"> Seret ke sini, atau Ctrl+V.</span>' + '</div></div>') +
      '<div class="adds" style="padding:12px 0 0"><button type="button" class="add" data-act="p-add">' + icon('upload', 22) + 'Unggah</button>' + (navigator.clipboard && navigator.clipboard.read ? '<button type="button" class="add" data-act="p-paste">' + icon('paste', 22) + 'Tempel</button>' : '') + '</div>';
  }
  function gotPics(l) { PL = l; L.forEach(function (x) { if (x.o.pics) drawPicsLib(x.el); }); }
  /** A cut-out: the plain (or see-through) background around the picture becomes white, so it disappears on a white slide. null = no plain background. */
  function whiten(im) {
    var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    w = c.width = Math.max(1, Math.round(w * k)); h = c.height = Math.max(1, Math.round(h * k)); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
    var px = x.getImageData(0, 0, w, h), d = px.data, seen = new Uint8Array(w * h), go = [], edge = [], i;
    for (i = 0; i < w; i++) edge.push(i); for (i = 0; i < h; i++) edge.push(i * w, i * w + w - 1);   // top and sides: the picture itself may stand on the bottom edge
    var mid = [0, 1, 2].map(function (n) { var l = edge.map(function (p) { return d[p * 4 + n]; }).sort(function (a, b) { return a - b; }); return l[l.length >> 1]; });
    var near = function (p) { p *= 4; return Math.abs(d[p] - mid[0]) + Math.abs(d[p + 1] - mid[1]) + Math.abs(d[p + 2] - mid[2]) < 60; };
    var add = function (p) { if (!seen[p] && near(p)) { seen[p] = 1; go.push(p); } }, plain = edge.filter(near).length;
    if (plain < edge.length * (Math.min.apply(null, mid) > 235 ? .6 : .9)) return null;   // white paper may be busy at the sides; any other colour must go all the way around
    edge.forEach(add);
    while (go.length) { var p = go.pop(), at = p % w; if (at) add(p - 1); if (at < w - 1) add(p + 1); if (p >= w) add(p - w); if (p < w * (h - 1)) add(p + w); }
    for (i = 0; i < seen.length; i++) if (seen[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    x.putImageData(px, 0, 0); return c;
  }
/*__LATAR__*/
  var PUP = [], PUN = 0;   // pictures on their way into the library: shown at once, and a failed one stays until the owner decides
  function drawUps() { L.forEach(function (x) { if (x.o.pics) drawPicsLib(x.el); }); }
  /** One picture (a File, or one of seret.js) into the library → its id. step(text, small picture) tells how far it is; asIs = a cut-out keeps its background. */
  function addPic(f, type, step, asIs) {
    var at = 'buka', late = 0; step = step || function () {};
    return openAny(f).then(function (im) {
      step('Menyimpan…', shrink(im, 240, .72).data); if (type !== 'lepas' || asIs) return im;
      at = 'lepas'; step('Melepas latar…');
      return Promise.race([toCut(im), new Promise(function (ok, no) { late = setTimeout(function () { no(new Error('Melepas latar terlalu lama. Cek sinyal, lalu coba lagi.')); }, 90000); })]);
    }).then(function (im) {
      var a = shrink(im, 2160, .9); at = 'kirim'; step('Menyimpan…'); if (Math.max(im.naturalWidth || im.width, im.naturalHeight || im.height) < 500) toast('Gambarnya kecil, bisa terlihat buram.');
      return call('kontenPicAdd', { type: type, name: f.tries ? f.name : niceName(f.name), words: '', ok: false, data: a.data, w: a.w, h: a.h, thumb: shrink(im, 240, .72).data, one: true });
    }).then(function (r) { clearTimeout(late); gotPics(r.pics || [r.pic].concat(PL || [])); return r.id; }, function (e) {
      clearTimeout(late); var x = f.tries ? f.tries[0] : f;
      if (!e.net && !e.auth) call('kontenOops', { at: at, said: e.message, type: x.type || typeof x, size: x.size || 0 }).catch(function () {});   // no picture and no name: only why it failed
      throw e;
    });
  }
  function runUp(u) {
    u.bad = ''; u.said = 'Membuka…'; drawUps();
    return addPic(u.f, u.type, function (said, src) { u.said = said; if (src) u.src = src; drawUps(); }, u.asIs).then(function (id) { PUP = PUP.filter(function (x) { return x !== u; }); drawUps(); return id; },
      function (e) { u.bad = e.message; drawUps(); toast(e.message, 'bad'); return ''; });
  }
  function addPics(files, type) {
    var last = '', l = files.map(function (f) { return { n: ++PUN, f: f, type: type || PT, src: '', said: 'Menunggu…', bad: '' }; }); PUP = PUP.concat(l); drawUps();
    l.reduce(function (q, u) { return q.then(function () { return runUp(u); }).then(function (id) { last = id || last; }); }, Promise.resolve())
      .then(function () { if (files.length === 1 && last && top() && top().o.pics) openPicItem(last); else if (last) toast('Beri nama, supaya AI bisa memilih.'); });
  }
  /** A picture that did not get in: why, and what to do with it. */
  function openUp(n) {
    var u = PUP.filter(function (x) { return x.n === Number(n); })[0]; if (!u) return;
    var row = function (v, ic, t, red) { return '<button type="button" class="row' + (red ? ' red' : '') + '" data-act="p-upgo" data-v="' + v + '">' + icon(ic, 20) + '<span class="grow t6">' + t + '</span></button>'; };
    openLayer({ title: 'Belum tersimpan', up: u, body: '<div class="sheet-body">' + (u.src ? '<img class="view-img" alt="" src="' + u.src + '">' : '') + '<p class="t" style="margin:0 4px 12px">' + esc(u.bad) + '</p><div class="card">' + row('lagi', 'again', 'Coba lagi') + (u.type === 'lepas' && u.src ? row('utuh', 'img', 'Simpan dengan latarnya') : '') + row('buang', 'trash', 'Buang', true) + '</div></div>' });
  }
  function upGo(u, v) { back(function () { if (v === 'buang') { PUP = PUP.filter(function (x) { return x !== u; }); drawUps(); return; } u.asIs = v === 'utuh'; runUp(u).then(function (id) { if (id && top() && top().o.pics) openPicItem(id); }); }); }
  function openPicItem(id) {
    var x = (PL || []).filter(function (y) { return y.id === id; })[0]; if (!x) return;
    openLayer({ title: { meme: 'Meme', lepas: 'Potongan' }[x.type] || 'Foto', item: x, body: '<div class="sheet-body"><img class="view-img" alt="" src="' + esc(x.thumb) + '">' + (owner() ? (x.type === 'foto' ? '<div class="card" style="margin-bottom:12px"><div class="row"><span class="grow t">Semua orang di foto ini setuju</span>' + sw(x.ok, 'p-ok', 'Semua orang di foto ini setuju') + '</div></div>' : '') +
      (x.type === 'meme' || (x.type === 'foto' && x.ok) ? '<div class="card" style="margin-bottom:12px"><button type="button" class="row" data-act="p-cut">' + icon('cut', 20) + '<span class="grow t6">Lepas latar</span></button></div>' : '') +
      '<div class="form">' + h2('Untuk AI', 'pics') + fld('Nama', '<input class="in" id="p-name" maxlength="60" autocomplete="off" value="' + esc(x.name) + '" placeholder="' + (x.type !== 'foto' ? 'Kucing kaget' : 'Membetulkan posisi squat') + '">') + fld(x.type !== 'foto' ? 'Cocok untuk' : 'Isi foto', '<input class="in" id="p-words" maxlength="160" autocomplete="off" value="' + esc(x.words) + '" placeholder="' + (x.type !== 'foto' ? 'harga mahal, kaget, pura-pura' : 'squat, barbell, pemula') + '">') + '</div>' +
      '<div class="card" style="margin-top:12px"><button type="button" class="row red" data-act="p-del">' + icon('trash', 20) + '<span class="grow t6">Hapus</span></button></div>' : '') + '</div>',
      foot: owner() ? '<button type="button" class="btn primary" data-act="p-save">Simpan</button>' : '', after: function (el) { if (x.ok) picImg(x.id).then(function (im) { if (im) el.querySelector('.view-img').src = im.src; }, function () {}); } });
  }
  function picChange(p, said) { p.then(function (l) { gotPics(l); toast(said); }, function (e) { toast(e.message, 'bad'); }); back(); }

  // ── AI writer ──────────────────────────────────────────────────────────────────────────────────────────────────
  var W = null, WHAT = [['carousel', 'Carousel'], ['caption', 'Caption'], ['threads', 'Threads']];   // W = {p, run}
  var ASKED = {};   // post key → the AI's questions, so closing the sheet does not lose them
  /** Step 1: what to write and the idea. Step 2: the papers and the owner's own story. Then the AI writes. */
  /** story = the papers are chosen already: go on with the story questions. */
  function openAi(p, story, what) {
    var ok = S.ai.length;
    openLayer({ title: 'Tulis dengan AI', key: '', cls: 'wide', ai: { what: what || 'carousel', step: 1, n: 6, idea: E.d.idea || E.d.title, was: String(E.d.idea || '').trim(), fail: '' }, body: '<div class="sheet-body" id="a-box">' + (ok ? '' : '<div class="card"><div class="empty">Belum ada kunci AI yang siap.</div><button type="button" class="row" data-act="ai-keys">' + tile('key') + '<span class="grow t">Tambah kunci</span>' + chev() + '</button></div>') + '</div>',
      foot: ok ? '<button type="button" class="btn ghost" data-act="ai-back" id="a-back">Kembali</button><button type="button" class="btn primary" data-act="ai-go" id="a-go">Tulis</button>' : '', after: function () { if (ok) drawAi(); if (ok && story) aiReady(this.ai, false, true); }, closed: function () { if (E && ok) { readAi(this.ai); E.d.idea = this.ai.idea; } } });
  }
  function aiPrep(p, o) { return o.what === 'carousel' || !aiSlides(p).length; }   // a caption for slides that exist: they already hold the facts
  function readAi(o) {
    if ($('a-idea')) o.idea = $('a-idea').value;
    if ($('a-n')) o.n = Number($('a-n').value) || o.n;
    if (!E) return;
    readStory();
    if ($('a-story')) E.d.answers = $('a-story').value.trim();
    var qs = [].slice.call(document.querySelectorAll('[data-q]')); if (qs.length) E.d.answers = qs.map(function (x) { return x.value.trim() ? x.getAttribute('data-q') + ' ' + x.value.trim() : ''; }).filter(Boolean).join('\n');
  }
  var STR = { kuat: 'Kuat', sedang: 'Sedang', lemah: 'Lemah' };
  function drawAi() {
    var l = L.filter(function (x) { return x.o.ai; })[0], box = $('a-box'); if (!l || !box || !E) return;
    var o = l.o.ai, p = E.p;
    if (o.step === 1) {
      box.innerHTML = '<div class="form"><div class="h2" style="margin:0">Yang ditulis' + helpBtn('ai', 'AI') + '</div>' + tipBox('ai') + '<div id="a-what">' + seg('ai-what', WHAT, o.what, 'Yang ditulis') + '</div>' + fld('Ide', '<textarea class="in" id="a-idea" rows="4" maxlength="600" placeholder="' + (kindOf(E.d) === 'coach' ? 'Menurutku kardio tiap hari itu boros…' : 'Klien booking sendiri, tanpa chat') + '">' + esc(o.idea) + '</textarea>') +
        '</div>' + anglesHtml(o);
    } else if (o.step === 3) { box.innerHTML = storyHtml(o); fmDraw(box);
    } else {
      var src = p.sources || [], qs = ASKED[p.key];
      box.innerHTML = '<div class="two"><div>' + h2('Riset', 'riset') + '<div class="card">' + src.map(function (x) {
        return '<div class="row paper"><a class="grow" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer"><span class="t6">' + esc(x.answer || x.title) + '</span><span class="sub">' + esc([STR[x.strength], x.studies ? x.studies + ' studi' : '', x.by + ' ' + x.year].filter(Boolean).join(' · ')) + '</span></a>' + sw(x.pick, 'ai-src', 'Pakai ' + x.by + ' ' + x.year, ' data-v="' + esc(x.id) + '"') + '</div>';
      }).join('') + (src.length ? '' : '<div class="empty">' + esc(o.fail || (o.topic === false ? (kindOf(E.d) === 'xnk' ? 'Fitur aplikasi tidak butuh riset.' : 'Ide ini tidak butuh riset.') : 'Tidak ada riset yang kuat. AI tidak akan membuat klaim' + (kindOf(E.d) === 'xnk' ? ' soal tubuh.' : '.'))) + '</div>') + '<button type="button" class="row" data-act="ai-riset">' + icon('again', 20) + '<span class="grow t6">Cari riset lagi</span></button><button type="button" class="row" data-act="ai-pick">' + icon('book', 20) + '<span class="grow t6">Pilih dari database</span>' + chev() + '</button></div></div>' +
        '<div>' + h2('Ceritamu', 'cerita') + '<div class="form">' + (qs && !E.d.answers ? qs.map(function (q) { return fld(esc(q), '<textarea class="in" rows="2" style="min-height:72px" maxlength="500" data-q="' + esc(q) + '"></textarea>'); }).join('') : fld('Cerita nyata untuk post ini', '<textarea class="in" id="a-story" rows="4" maxlength="1500">' + esc(E.d.answers) + '</textarea>')) + '</div></div></div>';
    }
    rcMics(box); aiSay(W ? W.say : '');
  }
  function aiSay(t) {
    if (W) W.say = t;
    var b = $('a-go'), l = L.filter(function (x) { return x.o.ai; })[0]; if (!b || !l || !E) return;
    var o = l.o.ai; b.disabled = !!t; b.textContent = t || (o.step < 3 && aiPrep(E.p, o) ? 'Lanjut' : 'Tulis'); $('a-back').hidden = o.step === 1 || !!t;
  }
  /** Papers and questions for the idea, side by side. again = search once more. */
  function aiReady(o, again, story) {
    var p = E.p, d = E.d, idea = o.idea.trim();
    if (!again && !story && ((p.sources || []).length || d.answers || (ASKED[p.key] && o.done === idea))) { o.step = 2; drawAi(); return; }
    W = { p: p, say: '' }; aiSay(story ? 'Menyiapkan…' : 'Mencari riset…'); o.fail = ''; o.topic = true;
    var q = { title: d.title, idea: idea, kind: kindOf(d) };
    stored(p).then(function (id) {
      return Promise.all([story ? null : p.paper0 ? call('kontenPaperUse', id, p.paper0).then(function (r) { p.paper0 = ''; merge(p, r); }, function (e) { o.fail = e.message; }) : call('kontenRiset', Object.assign({ id: id }, q)).then(function (r) { o.topic = r.topic; merge(p, r); }, function (e) { o.fail = e.message; }),
        again ? null : call('kontenAiWrite', 'ask', q).then(function (r) { ASKED[p.key] = r.questions; }, function () { ASKED[p.key] = null; })]);
    }).then(function () { W = null; o.done = idea; o.step = 2; drawAi(); }, function (e) { W = null; aiSay(''); toast(e.message, 'bad'); });
  }
  /** New text for a post, in the open editor or straight into the plan. */
  function patch(p, o) {
    if (E && E.p === p) { Object.keys(o).forEach(function (k) { E.d[k] = o[k]; var i = $('e-' + k); if (i) i.value = o[k]; }); drawNets(); } else put1(p, Object.assign(textOf(p), o));
  }
  function aiSlides(p) { return p.media.filter(function (m) { return /^s-/.test(m.tpl || '') && !bnPrivate(m.tpl); }); }   // the same slides as slidesOf() on the server
  function aiGo() {
    var o = top().o.ai, p = E.p; if (W) return;
    readAi(o); var what = o.what, idea = o.idea.trim(), old = aiSlides(p), fm = fmOf(p).f, n = fm.slides ? fm.slides.length : o.n, issues = [];
    if (!idea) { toast('Tulis dulu idenya.', 'bad'); return; }
    if (what === 'carousel' && p.media.length - old.length + n > R.MAX_MEDIA) { toast('Terlalu banyak gambar. Maksimal ' + R.MAX_MEDIA + '.', 'bad'); return; }
    if (o.step === 1 && aiPrep(p, o)) { aiReady(o); return; }
    if (o.step === 2) { aiStory(o); return; }
    if (what === 'carousel' && old.length && !confirmed('ai')) { toast(old.length + ' slide lama akan diganti. Ketuk Tulis lagi.'); return; }
    var now = function () { return live(p); }, ask = function (step, more) { var d = now(); return call('kontenAiWrite', step, Object.assign({ id: p.id, kind: kindOf(d), answers: d.answers, title: d.title, idea: idea, pillar: d.pillar, caption: d.caption, threads: d.threads, story: o.step === 3 ? d.story : '', hook: o.step === 3 ? d.hook : '', what: what }, more)).then(function (r) { if (r.marks && (step === 'caption' || step === 'threads')) { p.marks = (p.marks || []).filter(function (x) { return x.f !== step; }).concat(r.marks); } (r.issues || []).forEach(function (x) { if (issues.indexOf(x) === -1) issues.push(x); }); return r; }); };
    W = { p: p, say: '' }; E.d.idea = idea;
    var before = { caption: E.d.caption, hashtags: E.d.hashtags, threads: E.d.threads }, slides = null, wait;
    var caption = function () { aiSay('Menulis caption…'); return ask('caption', slides ? { slides: slides } : null).then(function (r) { patch(p, { caption: r.caption, hashtags: r.hashtags || now().hashtags }); pnCaps(p, r); }); };
    var threads = function () { aiSay('Menulis Threads…'); return ask('threads', slides ? { slides: slides } : null).then(function (r) { if (r.alts) ALT[p.key] = r.alts; patch(p, Object.assign({ threads: r.threads }, r.reply && !String(now().reply).trim() ? { reply: r.reply } : null)); drawAlts(); }); };
    if (what === 'caption') wait = caption(); else if (what === 'threads') wait = threads(); else {
      aiSay('Menulis slide…');
      wait = lyLoad().then(function () { return ask('carousel', { count: n, formula: fm.key, hooks: ((CER[p.key] || {}).hooks || []).map(function (x) { return x.text; }) }); }).then(function (r) {
        slides = r.slides; COV[p.key] = r.covers || []; patch(p, { formula: fm.key }); if (r.title && !now().title) patch(p, { title: r.title });
        aiSay('Menggambar slide…');
        return POSTER.fonts();
      }).then(function () {
        var looks = POSTER.plan(slides, Number(p.id) || 0);
        return slides.reduce(function (q, x, i) {
          return q.then(function () { aiSay('Menggambar ' + (i + 1) + ' dari ' + slides.length + '…'); var d = POSTER.fresh('s-' + x.layout, who(p)); d.look = looks[i]; fillSlide(d, x); if (x.cek) d.cek = x.cek; d.screen = x.screen || ''; d.screen2 = x.screen2 || ''; d.pic = x.pic; if (glass(d)) spotTo(d); if (p.media.length === old.length) d.mark = POSTER.mark(kindOf(now()), S.nama, (i + 1) + '/' + slides.length); return designImg(d).then(function (im) { return addMedia(p, asMedia({ d: d, im: im, mid: old[i] ? old[i].id : '' })); }); });
        }, Promise.resolve());
      }).then(function () { return old.slice(slides.length).reduce(function (q, m) { return q.then(function () { return call('kontenMediaRemove', nowId(m.id)).then(function (r) { merge(p, r); }); }); }, Promise.resolve()); })
        .then(function () { return String(now().caption).trim() || S.ai.indexOf('caption') === -1 ? null : caption(); })
        .then(function () { return now().networks.indexOf('threads') === -1 || String(now().threads).trim() || S.ai.indexOf('threads') === -1 ? null : threads(); });
    }
    wait.then(function () {
      aiSay(''); W = null; if (what === 'carousel') remark(p); if (E && E.p === p) { showIssues(issues); drawMarks(); } var todo = issues.length + marksOf(p).length; remember(); render(); refreshLayers(p.key);
      var undo = what === 'carousel' || !(what === 'threads' ? before.threads : before.caption) ? null : { label: 'Urungkan', fn: function () { patch(p, before); delete PNC[p.key]; pnCapDraw(); } }, say = function () { toast((what === 'carousel' ? 'Slide jadi. ' : 'Sudah ditulis. ') + (todo ? todo + ' hal perlu kamu cek.' : what === 'carousel' ? 'Cek dulu sebelum Siap.' : ''), '', undo); };
      if (top() && top().o.ai) back(what === 'carousel' && coCan(p) ? function () { coOpen(p, true).then(todo ? say : null, say); } : say); else say();
    }, function (e) { aiSay(''); W = null; refreshLayers(p.key); toast(e.message, 'bad'); });
  }
  function cekGaya(b) {
    var e = E, box = $('e-cek'); b.disabled = true; b.querySelector('.t6').textContent = 'Memeriksa…';
    call('kontenAiWrite', 'style', { id: e.p.id, kind: kindOf(e.d), answers: e.d.answers, idea: e.d.idea, title: e.d.title, caption: e.d.caption, threads: e.d.threads }).then(function (r) { return r.issues; }, function (x) { toast(x.message, 'bad'); return null; }).then(function (l) {
      if (E !== e) return;
      b.disabled = false; b.querySelector('.t6').textContent = 'Cek gaya';
      showIssues(l ? (l.length ? l : ['Sudah sesuai gaya.']) : []);
    });
  }
  function showIssues(l) { var box = $('e-cek'); if (!box) return; [].forEach.call(box.querySelectorAll('.issue'), function (x) { x.remove(); }); box.insertAdjacentHTML('beforeend', l.map(function (t) { return '<div class="issue">' + esc(t) + '</div>'; }).join('')); }
  /** What the AI wrote into the texts this kind of slide has. */
  function fillSlide(d, x) { [['title', x.headline], ['hand', x.hand], ['body', x.body], ['joke', x.joke], ['points', x.points ? x.points.join('\n') : null], ['source', x.source]].forEach(function (f) { if (f[0] in d.f && f[1] != null) d.f[f[0]] = f[1]; }); }
  function slideAgain(b) {
    var k = K, d = k.d, i = k.mid && k.p ? aiSlides(k.p).map(function (m) { return m.id; }).indexOf(nowId(k.mid)) : -1;
    var me = { layout: d.tpl.slice(2), look: d.look, headline: d.f.title || '', hand: d.f.hand || '', body: d.f.body || '', joke: d.f.joke || '', points: POSTER.points(d.f), source: d.f.source || '' }, post = k.p ? (E && E.p === k.p ? E.d : k.p) : { title: '' };
    b.disabled = true; b.textContent = 'Menulis…';
    call('kontenAiWrite', 'slide', Object.assign({ kind: kindOf(post), answers: post.answers || '', title: post.title, hint: $('k-hint').value }, i === -1 ? { slides: [me], index: 0 } : { id: k.p.id, index: i })).then(function (r) {
      if (K !== k) return;
      if (r.points && !r.points.length && POSTER.points(d.f).length) delete r.points; fillSlide(d, r); d.cek = r.cek || []; if (d.cek.length) toast('Ada kalimat tanpa riset. Lihat tandanya setelah disimpan.'); else if ((r.issues || []).length) toast(r.issues[0], 'bad'); top().el.querySelectorAll('[data-kf]').forEach(function (x) { x.value = d.f[x.getAttribute('data-kf')]; }); bnWords(); drawMaker();
    }, function (e) { toast(e.message, 'bad'); }).then(function () { if (b.isConnected) { b.disabled = false; b.textContent = 'Tulis'; } });
  }

  // ── Setelan: AI keys and writing style (owner) ─────────────────────────────────────────────────────────────────
  var AI = null, ST = { ready: 'Siap', paused: 'Jeda', error: 'Bermasalah', checking: 'Dicek' }, TIER = { paid: 'Berbayar', free: 'Gratis', unknown: 'Belum dicek' };
  function openKeys() {
    openLayer({ title: 'Kunci AI', cls: 'wide tall', keys: true, body: '<div class="sheet-body" id="i-box"></div>', after: function () { drawKeys(); loadAi(); } });
  }
  function gotAi(d) { AI = d; S.ai = d.on; remember(); drawKeys(); return d; }
  function loadAi() { return call('kontenAiInfo').then(gotAi, function (e) { toast(e.message, 'bad'); }); }
  function drawKeys() {
    var b = $('i-box'); if (!b) return;
    if (!AI) { b.innerHTML = skel(3); return; }
    if (!AI.ready) { b.innerHTML = '<div class="card"><div class="empty">AI belum disiapkan di server.</div></div>'; return; }
    var names = AI.keys.map(function (k) { return [k.id, k.label + ' · ' + k.ai]; });
    b.innerHTML = '<div class="two"><div>' + h2('Kunci', 'kunci') + '<div class="keyadd"><input class="in" id="i-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Kunci AI" placeholder="Tempel kunci"><button type="button" class="btn primary" data-act="i-add">Tambah</button></div>' +
      '<div class="card" style="margin-top:12px">' + (AI.keys.length ? AI.keys.map(function (k) { return '<button type="button" class="row" data-act="i-one" data-k="' + k.id + '"><span class="grow"><span class="t">' + esc(k.label + ' · ' + k.ai) + '</span><span class="sub">' + esc([TIER[k.tier], k.model].filter(Boolean).join(' · ')) + '</span></span><span class="tag' + (k.status === 'ready' ? ' fill' : '') + '">' + (ST[k.status] || '') + '</span></button>'; }).join('') : '<div class="empty">Belum ada kunci.</div>') + '</div></div>' +
      '<div>' + h2('Langkah', 'langkah') + '<div class="card"><div class="row"><span class="grow t">Atur otomatis</span>' + sw(AI.auto, 'i-auto', 'Atur otomatis') + '</div></div>' + (names.length ? '<div class="form" style="margin-top:12px">' + AI.steps.map(function (s) {
        return '<div class="grid2">' + fld(esc(s.name), '<select class="in" data-step="' + s.id + '" data-side="main">' + opts([['', 'Tidak ada']].concat(names), s.main) + '</select>') + fld('Cadangan', '<select class="in" data-step="' + s.id + '" data-side="backup" aria-label="Cadangan ' + esc(s.name) + '">' + opts([['', 'Tidak ada']].concat(names), s.backup) + '</select>') + '</div>';
      }).join('') + '</div>' : '') + '</div></div>';
  }
  /** A change to keys or steps: the server answers with the new state. */
  function aiSet(said, fn) { return call.apply(null, [].slice.call(arguments, 1)).then(function (d) { gotAi(d); toast(said); return true; }, function (e) { drawKeys(); toast(e.message, 'bad'); }); }
  function openKey(k) {
    openLayer({ title: k.label + ' · ' + k.ai, k: k, body: '<div class="sheet-body"><div class="form">' + (k.note ? '<div class="tip" style="margin:0">' + esc(k.note) + '</div>' : '') + fld('Model', '<select class="in" id="i-model">' + opts((k.models || []).map(function (m) { return [m, m]; }), k.model) + '</select>') + '</div><div class="card" style="margin-top:12px"><div class="row"><span class="grow t6">Berakhiran</span><span class="val num">' + esc(k.last4) + '</span></div><div class="row"><span class="grow t6">Dipakai bulan ini</span><span class="val num">' + k.calls + '×</span></div><button type="button" class="row" data-act="i-check">' + icon('check', 20) + '<span class="grow t6">Cek ulang</span></button><button type="button" class="row red" data-act="i-del">' + icon('trash', 20) + '<span class="grow t6">Hapus kunci</span></button></div></div>' });
  }
  var SK = 'coach';   // whose rules are open
  function openStyle() {
    openLayer({ title: 'Gaya tulisan', cls: 'wide tall', style: true, body: '<div class="sheet-body" id="y-box">' + skel(3) + '</div>', foot: '<button type="button" class="btn primary" data-act="close">Simpan</button>', after: function () { (AI ? Promise.resolve(AI) : loadAi()).then(drawStyle); }, closed: function () { keepStyle(this); } });
  }
  /** Saves the open rules when they changed; also before the other kind is shown. */
  function keepStyle(o) {
    if (!AI || !$('y-suara')) return;
    var g = readStyle(), k = SK; if (JSON.stringify(g) === o.was) return;
    AI[k === 'coach' ? 'styleCoach' : 'style'] = Object.assign({}, AI[k === 'coach' ? 'styleCoach' : 'style'], g, { larangan: words(g.larangan), hindari: words(g.hindari) });
    call('kontenStyleSave', g, k).then(function (r) { AI[k === 'coach' ? 'styleCoach' : 'style'] = r.style; if (k === 'coach') { S.nama = r.style.nama; remember(); } toast('Gaya disimpan.'); }, function (e) { AI = null; toast('Gaya belum tersimpan. ' + e.message, 'bad'); });
  }
  function words(t) { return String(t || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function drawStyle() {
    var b = $('y-box'); if (!b || !AI) return;
    var s = SK === 'coach' ? AI.styleCoach : AI.style, inp = function (k, t, v) { return fld(t, '<input class="in" id="y-' + k + '" maxlength="300" autocomplete="off" value="' + esc(v) + '">'); }, area = function (k, t, v, r, m) { return fld(t, '<textarea class="in" id="y-' + k + '" rows="' + r + '" maxlength="' + m + '">' + esc(v) + '</textarea>'); };
    b.innerHTML = seg('y-kind', Object.keys(R.KINDS).map(function (k) { return [k, R.KINDS[k][0]]; }), SK, 'Jenis post') + (SK === 'coach' ? h2('Nama di slide', 'nama') + '<input class="in" id="y-nama" maxlength="31" autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="Nama di slide" placeholder="@namakamu" value="' + esc(s.nama || '') + '">' : '') +
      h2('Aturan', 'gaya') + '<div class="two"><div class="form">' + inp('suara', 'Suara', s.suara) + inp('pembaca', 'Pembaca dipanggil', s.pembaca) + inp('cta', 'Ajakan di akhir', s.cta) + inp('hashtag', 'Hashtag tetap', s.hashtag) +
      '<div class="grid2">' + fld('Emoji', '<select class="in" id="y-emoji">' + opts([['tanpa', 'Tanpa'], ['satu', 'Maksimal 1'], ['bebas', 'Secukupnya']], s.emoji) + '</select>') + fld('Caption', '<select class="in" id="y-panjang">' + opts([['pendek', 'Pendek'], ['sedang', 'Sedang'], ['panjang', 'Panjang']], s.panjang) + '</select>') + '</div></div><div class="form">' +
      area('larangan', 'Kata terlarang', s.larangan.join(', '), 2, 1500) + area('hindari', 'Hindari', s.hindari.join(', '), 2, 1500) + area('catatan', 'Aturan lain', s.catatan, 3, 1500) + '</div></div>';
    L.forEach(function (l) { if (l.o.style) l.o.was = JSON.stringify(readStyle()); });
  }
  function readStyle() { var o = {}; ['nama', 'suara', 'pembaca', 'cta', 'hashtag', 'emoji', 'panjang', 'larangan', 'hindari', 'catatan'].forEach(function (k) { if ($('y-' + k)) o[k] = $('y-' + k).value; }); return o; }

  // ── Reminder on this device ────────────────────────────────────────────────────────────────────────────────────
  var px = { on: false, busy: false };
  function appPush() { try { return !!(window.XNKPush && window.XNKPush.ok() === '1'); } catch (e) { return false; } }
  function webPush() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !(window.chrome && window.chrome.webview) && !window.__TAURI__; }
  function b64(s) { var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function label() { var u = navigator.userAgent; return /iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Perangkat'; }
  function pushLook() {
    if (appPush()) { try { px.on = !!get('xnkkonten:push') && window.XNKPush.perm() === 'granted'; } catch (e) { px.on = false; } return Promise.resolve(); }
    if (!webPush()) return Promise.resolve();
    return navigator.serviceWorker.register('sw.js').then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { px.on = !!s && !!get('xnkkonten:push'); }, function () {});
  }
  function pushOn() {
    if (appPush()) return new Promise(function (ok, no) {
      var t = setTimeout(function () { window.xnkNativePush = null; no(new Error('Izin notifikasi tidak diberikan.')); }, 60000);
      window.xnkNativePush = function (tk, perm) { clearTimeout(t); window.xnkNativePush = null; if (tk) ok({ fcm: String(tk) }); else no(new Error(perm === 'denied' ? 'Izin notifikasi tidak diberikan.' : 'Pengingat belum bisa dinyalakan. Coba lagi.')); };
      window.XNKPush.ask(location.origin + location.pathname);
    });
    if (!webPush()) return Promise.reject(new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'Tambahkan dulu ke Layar Utama.' : 'Perangkat ini belum bisa. Nyalakan di HP.'));
    if (!S.pushKey) return Promise.reject(new Error('Pengingat belum disiapkan di server.'));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Izin notifikasi tidak diberikan.');
      return navigator.serviceWorker.ready;
    }).then(function (r) { return r.pushManager.getSubscription().then(function (s) { return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(S.pushKey) }); }); }).then(function (s) { return s.toJSON(); });
  }
  function pushSwitch() {
    if (px.busy) return; px.busy = true;
    var on = !px.on; px.on = on; render();
    (on ? pushOn().then(function (s) { return call('kontenPushSave', s, label()); }).then(function () { put('xnkkonten:push', '1'); toast('Pengingat menyala.'); })
      : pushOff().then(function () { toast('Pengingat mati.'); }))
      .catch(function (e) { px.on = !on; toast(e.message, 'bad'); }).then(function () { px.busy = false; render(); });
  }
  function pushOff() {
    put('xnkkonten:push', '');
    if (appPush()) { var t = ''; try { t = String(window.XNKPush.token() || ''); } catch (e) { t = ''; } return (t ? call('kontenPushRemove', { fcm: t }) : Promise.resolve()).then(function () { try { window.XNKPush.forget(); } catch (e) { /* old app */ } }); }
    if (!webPush()) return Promise.resolve();
    return navigator.serviceWorker.getRegistration().then(function (r) { return r ? r.pushManager.getSubscription() : null; }).then(function (s) { return s ? call('kontenPushRemove', s.toJSON()).then(function () { return s.unsubscribe(); }) : null; });
  }
  function logout() {
    var n = Object.keys(Q).length + Object.keys(AQ).length;
    if (n && !confirmed('logout')) { toast(n + ' perubahan belum tersimpan. Ketuk Keluar lagi untuk membuangnya.', 'bad'); return; }
    (px.on ? pushOff().catch(function () {}) : Promise.resolve()).then(function () { px.on = false; Q = {}; qSave(); put(KEY, ''); put(KC, ''); put(RCVK, ''); IMG = {}; PIM = {}; PL = null; RS.list = null; RS.hits = null; RS.st = { q: '', topic: '' }; AP.items = null; AP.kind = 'tip'; AP.at = 0; AQ = {}; aqSave(); S.posts = null; S.role = ''; S.tab = 'home'; history.replaceState({ tab: 'home', d: 0 }, ''); show(); });
  }
  var sure = { k: '', at: 0 };
  function confirmed(k) { var ok = sure.k === k && Date.now() - sure.at < 6000; sure = { k: k, at: Date.now() }; return ok; }

  /** A reminder was tapped: "/?buka=<id>". */
  var wantOpen = '';
  function readBuka(u) { try { wantOpen = new URL(u, location.href).searchParams.get('buka') || wantOpen; } catch (e) { /* no address */ } }
  function openWanted() { if (!wantOpen || !S.posts) return; var p = S.posts.filter(function (x) { return String(x.id) === wantOpen; })[0]; if (!p) { if (loadedAt) wantOpen = ''; return; } wantOpen = ''; if (L.some(function (l) { return l.o.key === p.key; })) return; openGo(p); }

  // ── Events ─────────────────────────────────────────────────────────────────────────────────────────────────────
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var a = el.getAttribute('data-act'), val = el.getAttribute('data-v'), k = el.getAttribute('data-k'), t = top(), x = t && t.o.pic;
    if (a.indexOf('ap-') === 0 && appClick(a, el, k, val)) return;
    if (a.indexOf('rs-') === 0 && rsClick(a, el, k, val)) return;
    if (a.indexOf('rc-') === 0 && rcClick(a, el, k, val)) return;
    if (a.indexOf('v-') === 0 && voClick(a, el, k, val)) return;
    if (a.indexOf('al-') === 0 && alClick(a, el, val)) return;
    if (a.indexOf('id-') === 0 && idClick(a, el, k, val)) return;
    if (a.indexOf('pn-') === 0 && pnClick(a, el, k, val)) return;
    if (a.indexOf('bn-') === 0 && bnClick(a, el, k)) return;
    if (a.indexOf('hs-') === 0 && hsClick(a, el, k)) return;
    if (a.indexOf('cek-') === 0 && cekClick(a, el)) return;
    switch (a) {
      case 'tab': go(el.getAttribute('data-tab')); break;
      case 'retry': S.err = ''; render(); load(); break;
      case 'sync': flush(); toast('Mencoba menyimpan lagi…'); break;
      case 'toast': { var f = tFn; $('toast').className = 'toast'; tFn = null; if (f) f(); break; }
      case 'close': back(); break;
      case 'help': { var tip = (el.closest('.sheet') || $('view')).querySelector('[data-tip="' + k + '"]'); tip.hidden = !tip.hidden; el.setAttribute('aria-expanded', String(!tip.hidden)); break; }
      case 'new': if (S.tab === 'app') { appNew(); break; } if (S.tab === 'riset' && !el.hasAttribute('data-kind')) { rsNew(); break; } openPost(blank(el.hasAttribute('data-day') ? el.getAttribute('data-day') : S.tab === 'cal' && S.view === 'bulan' && S.day.slice(0, 7) === S.ym ? S.day : '', el.getAttribute('data-kind'))); break;
      case 'post': openPost(byKey(k)); break;
      case 'go': if (E && E.p.key === k) { var ek = k; back(function () { if (byKey(ek)) openGo(byKey(ek)); else toast('Isi dulu postnya.', 'bad'); }); } else openGo(byKey(k)); break;
      case 'calview': S.view = val; render(); break;
      case 'mon': S.ym = monthAdd(S.ym, Number(el.getAttribute('data-n'))); render(); break;
      case 'day': S.day = el.getAttribute('data-day'); render(); break;
      case 'net': { var i = E.d.networks.indexOf(val); if (i === -1) E.d.networks.push(val); else E.d.networks.splice(i, 1); drawNets(); break; }
      case 'status': { var why = val === 'siap' ? R.notReady(nowPost()) : ''; if (why) { toast(why, 'bad'); break; } var open = val === 'siap' ? marksOf(E.p).length : 0, warn = val === 'siap' && E.d.status !== 'siap' ? [open ? open + ' kalimat masih tanpa riset.' : '', twinSay()].filter(Boolean).join(' ') : ''; if (warn && !confirmed('siap' + E.p.key)) { toast(warn + ' Ketuk Siap lagi kalau memang begitu.'); break; } E.d.status = val; drawStatus(); break; }
      case 'approve': { var ap = E.p; ap.approved = true; drawStatus(); call('kontenApprove', ap.id, true).then(function (r) { merge(ap, r); render(); toast('Disetujui.'); }, function (e) { ap.approved = false; if (E) drawStatus(); toast(e.message, 'bad'); }); break; }
      case 'del': { var dp = E.p; openLayer({ title: 'Hapus post', body: '<div class="sheet-body"><div class="card pad">Post "' + esc(dp.title) + '" dan gambarnya dihapus.</div><div class="btns"><button type="button" class="btn danger-fill" data-act="del-go">Hapus</button></div></div>', post: dp }); break; }
      case 'del-go': { var gp = t.o.post; E = null; delete Q[gp.key]; qSave(); S.posts = S.posts.filter(function (y) { return y !== gp; }); back(render, 2); if (gp.id) call('kontenDelete', gp.id).then(function () { remember(); toast('Post dihapus.'); }, function (e) { S.posts.push(gp); render(); toast(e.message, 'bad'); }); break; }
      case 'upload': $('e-file').click(); break;
      case 'maker': pickTpl(E.p); break;
      case 'tpl': var nd = POSTER.fresh(val, who(t && t.o.pickFor)); if (nd.v === 2 && t && t.o.pickFor) { var ls = POSTER.LOOKS[val.slice(2)]; nd.look = ls[(t.o.pickFor.media || []).length % ls.length][0]; } openMaker({ d: nd, im: null, photo: '', p: (t && t.o.pickFor) || null }); break;
      case 'pic': openPic(E.p, el.getAttribute('data-id')); break;
      case 'pic-edit': editPoster(x); break;
      case 'pic-copy': editPoster(x, true); break;
      case 'pic-left': moveOrDrop(x, -1); break;
      case 'pic-right': moveOrDrop(x, 1); break;
      case 'pic-del': moveOrDrop(x, 0); break;
      case 'pic-save': image(nowPic(x).m.id).then(function (u) { saveFiles([{ data: u, file: toFile(u, fname(x.p) + '-' + (x.i + 1)) }]); toast('Gambar disimpan.'); }, function (e) { toast(e.message, 'bad'); }); break;
      case 'g-share': goShare(); break;
      case 'g-copy': copyText(R.text(G.p, val || G.net)).then(function (ok) { toast(ok ? (val ? 'Teks Threads tersalin.' : 'Caption tersalin.') : 'Belum tersalin.', ok ? '' : 'bad'); }); break;
      case 'g-reply': copyText(G.p.reply).then(function (ok) { toast(ok ? 'Balasan tersalin.' : 'Belum tersalin.', ok ? '' : 'bad'); }); break;
      case 'g-save': if (G.files) { saveFiles(G.files); toast('Gambar disimpan.'); } break;
      case 'g-story': if (G.story) shareFiles(G.story).then(function (r) { if (r === 'save' || (r !== 'stop' && G && G.poll)) toast((r === 'save' ? 'Gambar Story disimpan. ' : '') + (G && G.poll ? 'Tempel stiker Polling di gambar terakhir.' : '')); }); break;
      case 'g-done': { var p1 = G.p; back(function () { setStatus(p1, 'terbit'); }); break; }
      case 'k-size': K.d.size = val; press(el); drawMaker(); break;
      case 'k-tone': K.d.tone = val; press(el); drawMaker(); break;
      case 'k-photo': $('k-file').click(); break;
      case 'k-share': { if (bnStop(K, K.p)) break; var fi = finished(K); shareFiles([{ data: fi.data, file: toFile(fi.data, 'xnk-poster-' + K.d.tpl) }]).then(function (r) { if (r === 'save') toast('Gambar disimpan.'); }); break; }
      case 'k-save': makerSave(); break;
      case 'k-to': makerTo(k); break;
      case 'k-screen': openScreens(function (id) { K.d[val || 'screen'] = id; if (glass(K.d)) spotTo(K.d); reImg(K); }); break;
      case 'k-pic': openPics(usePic, POSTER.TPL[K.d.tpl].pic); break;
      case 'k-again': slideAgain(el); break;
      case 'k-look': { var two = K.d.look === 'e', had = POSTER.fieldsOf(K.d).length + (K.d.tpl === 's-phone' ? K.d.look : ''); K.d.look = val; if (POSTER.fieldsOf(K.d).length + (K.d.tpl === 's-phone' ? val : '') !== had) { if (glass(K.d)) spotTo(K.d); relay(); var lb = document.querySelector('.looks [aria-pressed="true"]'); if (lb) lb.focus({ preventScroll: true }); if (two || val === 'e') reImg(K); } else { press(el); drawMaker(); } break; }
      case 'ai': openAi(E.p); break;
      case 'ai-what': t.o.ai.what = val; press(el); if ($('id-serow')) $('id-serow').hidden = val !== 'carousel'; aiSay(''); break;
      case 'ai-back': readAi(t.o.ai); t.o.ai.step--; drawAi(); break;
      case 'ai-riset': if (!W) { readAi(t.o.ai); aiReady(t.o.ai, true); } break;
      case 'ai-pick': if (!W) { readAi(t.o.ai); rsPick(); } break;
      case 'ai-src': { var sp = E.p, ids = []; sp.sources.forEach(function (y) { if (y.id === val) y.pick = !y.pick; if (y.pick) ids.push(y.id); }); el.setAttribute('aria-checked', String(ids.indexOf(val) !== -1)); sp.busy = (sp.busy || Promise.resolve()).then(function () { return call('kontenSource', sp.id, ids); }).then(function (r) { merge(sp, r); }, function (e) { toast(e.message, 'bad'); }); break; }
      case 'ai-go': aiGo(); break;
      case 'cek': cekGaya(el); break;
      case 'ai-keys': if (top()) back(openKeys); else openKeys(); break;
      case 'ai-style': openStyle(); break;
      case 'y-kind': keepStyle(t.o); SK = val; drawStyle(); break;
      case 'i-add': { var ik = $('i-key').value.trim(); if (!ik) { toast('Tempel dulu kuncinya.', 'bad'); break; } el.disabled = true; el.textContent = 'Memeriksa…'; aiSet('Kunci ditambahkan.', 'kontenAiAdd', ik); break; }
      case 'i-one': openKey(AI.keys.filter(function (y) { return y.id === k; })[0]); break;
      case 'i-auto': AI.auto = !AI.auto; drawKeys(); aiSet(AI.auto ? 'Diatur otomatis.' : 'Otomatis mati.', 'kontenAiAuto', AI.auto); break;
      case 'i-check': toast('Memeriksa kunci…'); aiSet('Kunci sudah dicek.', 'kontenAiCheck', t.o.k.id); back(); break;
      case 'i-del': if (!confirmed('key' + t.o.k.id)) { toast('Ketuk lagi untuk menghapus kunci ini.'); break; } aiSet('Kunci dihapus.', 'kontenAiRemove', t.o.k.id); back(); break;
      case 'pics': openPics(); break;
      case 'p-type': PT = val; press(el); drawPicsLib(t.el); break;
      case 'p-add': $('p-file').click(); break;
      case 'p-paste': pasteBtn(); break;
      case 'p-up': openUp(k); break;
      case 'p-upgo': upGo(t.o.up, val); break;
      case 'b-type': { var bl = t.o.bring; back(function () { bring(bl, val); }); break; }
      case 'p-one': { var pp = t.o.pick, one = PL.filter(function (y) { return y.id === k; })[0]; if (pp && one.ok) back(function () { pp(k); }); else openPicItem(k); break; }
      case 'p-ok': el.setAttribute('aria-checked', String(el.getAttribute('aria-checked') !== 'true')); break;
      case 'p-save': { var sok = t.el.querySelector('[data-act="p-ok"]'); picChange(call('kontenPicSave', t.o.item.id, { name: $('p-name').value, words: $('p-words').value, ok: !!sok && sok.getAttribute('aria-checked') === 'true' }), 'Disimpan.'); break; }
      case 'p-cut': cutPic(t.o.item, el); break;
      case 'cut-way': press(el); t.o.cut.way(val); break;
      case 'cut-size': press(el); t.o.cut.size(val); break;
      case 'cut-undo': t.o.cut.undo(el); break;
      case 'cut-save': t.o.cut.save(el); break;
      case 'p-del': if (!confirmed('pic' + t.o.item.id)) { toast('Ketuk lagi untuk menghapus gambar ini.'); break; } picChange(call('kontenPicRemove', t.o.item.id), 'Gambar dihapus.'); break;
      case 'kind': if (val !== 'coach' && bnResults(E.p)) { toast('Post ini berisi hasil klien, jadi tetap post Coach.', 'bad'); break; } E.d.kind = val; press(el); break;
      case 'screens': openScreens(); break;
      case 's-add': $('s-file').click(); break;
      case 's-one': { var pk = t.o.pick; if (pk) back(function () { pk(k); }); else if (LAYAR.get(k) && k.indexOf(LAYAR.PRE) === 0) openLayer({ title: LAYAR.get(k).name, body: '<div class="sheet-body"><img class="view-img" alt="" src="' + esc(lyUrl(k.slice(LAYAR.PRE.length))) + '"></div>' }); else openScreen(SC.filter(function (y) { return y.id === k; })[0]); break; }
      case 's-save': screenChange(call('kontenScreenName', t.o.scr.id, $('s-name').value), 'Nama disimpan.'); break;
      case 's-del': if (!confirmed('scr' + t.o.scr.id)) { toast('Ketuk lagi untuk menghapus layar ini.'); break; } screenChange(call('kontenScreenRemove', t.o.scr.id), 'Layar dihapus.'); break;
      case 'push': pushSwitch(); break;
      case 'pushtest': call('kontenPushTest').then(function () { toast('Terkirim.'); }, function (e) { toast(e.message, 'bad'); }); break;
      case 'logout': logout(); break;
    }
  });
  function press(el) { [].forEach.call(el.parentNode.children, function (b) { b.setAttribute('aria-selected', String(b === el)); b.setAttribute('aria-pressed', String(b === el)); }); }
  document.addEventListener('input', function (ev) {
    var el = ev.target, id = el.id, kf = el.getAttribute('data-kf');
    if (el.hasAttribute('data-rc')) rcInput(el);
    else if (kf && K) { K.d.f[kf] = el.value; drawMaker(); }
    else if (id === 'k-zoom' && K) { K.d.zoom = Number(el.value); drawMaker(); }
    else if (id.indexOf('e-') === 0 && E && id !== 'e-file') { E.d[id.slice(2)] = el.value; if (id === 'e-caption' || id === 'e-hashtags' || id === 'e-threads') drawNets(); if ((id === 'e-caption' || id === 'e-threads') && (E.p.marks || []).length) drawMarks(); }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target, id = el.id;
    if (id === 'f-status') { S.status = el.value; render(); }
    else if (id === 'e-file') { if (el.files.length) upload([].slice.call(el.files)); el.value = ''; }
    else if (id === 'k-file') { if (el.files[0]) makerPhoto(el.files[0]); el.value = ''; }
    else if (id === 'p-file') { if (el.files.length) addPics([].slice.call(el.files)); el.value = ''; }
    else if (id === 's-file') { if (el.files.length) addScreens([].slice.call(el.files)); el.value = ''; }
    else if (id === 'i-model') { aiSet('Model diganti.', 'kontenAiModel', top().o.k.id, el.value); }
    else if (el.hasAttribute('data-step')) { var st = {}; $('i-box').querySelectorAll('[data-step="' + el.getAttribute('data-step') + '"]').forEach(function (y) { st[y.getAttribute('data-side')] = y.value; }); aiSet('Langkah diganti.', 'kontenAiStep', el.getAttribute('data-step'), st.main, st.backup); }
    else if (id === 'k-lay') reshape(el.value);
    else if (id === 'k-plan') { K.d.plan = el.value; drawMaker(); }
    else if (id === 'k-per') { K.d.per = el.value; drawMaker(); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && L.length) back();
    else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList.contains('day')) { ev.preventDefault(); ev.target.click(); }
  });
  window.addEventListener('popstate', function (ev) {
    var st = ev.state || { tab: 'home', d: 0 }, fn = afterBack; afterBack = null;
    while (L.length > (st.d || 0)) popLayer();
    if ((st.d || 0) > L.length) history.replaceState({ tab: S.tab, d: L.length }, '');   // forward to a closed sheet
    if (!L.length && st.tab && st.tab !== S.tab) { S.tab = st.tab; render(); }
    if (fn) fn();
  });
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (E && !E.p.isNew) keepDraft(); return; }
    flush(); if (tok() && Date.now() - loadedAt > 60e3 && !L.length) load().then(openWanted);
  });
  /** The phone may drop a hidden page: the text of an open post is stored like a normal save. */
  function keepDraft() { if (JSON.stringify(E.d) === E.was || !E.d.title) return; var o = { id: E.p.id || 0, cid: E.p.key }; TEXT.forEach(function (k) { o[k] = E.d[k]; }); if (o.status === 'siap' && R.notReady(nowPost())) o.status = 'draf'; Q[E.p.key] = o; qSave(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.xnk === 'buka') { readBuka(e.data.url); load().then(openWanted); } });

  $('login-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var pin = $('pin').value, b = $('login-go');
    if (!pin) { $('login-err').textContent = 'Isi PIN.'; return; }
    b.disabled = true; b.textContent = 'Masuk…'; $('login-err').textContent = '';
    rpc0('kontenLogin', [pin]).then(function (d) { put(KEY, d.token); S.role = d.role; $('pin').value = ''; show(); render(); flush(); load().then(openWanted); }, function (e) { $('login-err').textContent = e.message; }).then(function () { b.disabled = false; b.textContent = 'Masuk'; });
  });

/*__ISI__*/
/*__RISET__*/
/*__SUARA__*/
/*__ALUR__*/
/*__HASIL__*/
/*__IDE__*/
/*__PENA__*/
/*__BENTUK__*/
/*__RENCANA__*/
/*__SERET__*/
  // ── Start ──────────────────────────────────────────────────────────────────────────────────────────────────────
  readBuka(location.href);
  history.replaceState({ tab: 'home', d: 0 }, '', location.pathname);
  show();
  if (tok()) {
    try { var c = JSON.parse(get(KC) || 'null'); if (c && c.role) { S.role = c.role; S.from = c.from; S.pushKey = c.pushKey; S.ai = c.ai || []; S.nama = c.nama || ''; S.hasil = c.hasil || null; S.formulas = c.formulas || []; S.ide = c.ide || null; S.posts = c.posts; } } catch (e) { S.posts = null; }
    Object.keys(Q).forEach(function (k) { var o = Q[k], p = byKey(k); if (!p) { p = Object.assign(blank(), { key: k }); S.posts = (S.posts || []).concat(p); } TEXT.forEach(function (x) { p[x] = o[x]; }); });
    render(); flush(); load().then(openWanted);
  }
  pushLook().then(function () { px.known = appPush() || webPush() || /iPhone|iPad/.test(navigator.userAgent); if (S.tab === 'set' || S.tab === 'home') render(); });
})();

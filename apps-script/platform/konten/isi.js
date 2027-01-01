  // ── Tab Aplikasi (T-3554, docs/apps/T-3554-design.md): content inside the coach and client apps ─────────────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. Server: adapters/konten-app.js.
  // Three kinds: tips & news, fixes on library exercises, program templates. Closing an editor saves the draft (kept on the
  // device until the server has it); only the owner's Terbitkan changes what coaches and clients see, after one more look.
  Object.assign(HELP, {
    tips: 'Tampil di Info & Tips klien dan di lonceng coach, bertanda "Dari XNK", di samping isi milik coach. Klien yang Info & Tips-nya dikunci coach tidak melihatnya.',
    sumber: 'Wajib untuk topik Gizi dan Kesehatan: pedoman, position stand, atau meta-analisis. Contoh: ISSN Position Stand 2017.',
    gerakan: 'Perbaikan di atas pustaka bawaan. ID gerakan tetap, jadi riwayat dan rekor klien aman. Nama lama masih ketemu saat dicari.',
    langkah2: 'Satu langkah per baris, maksimal 8. Kosong = langkah bawaan.',
    video: 'Pakai video tanpa orang lain di layar. Diambil 15 detik pertama, tanpa suara, lalu dikecilkan di perangkat ini. Pakai Chrome atau Safari terbaru.',
    sembunyi: 'Tidak muncul lagi saat mencari, menukar, atau di template. Program dan riwayat yang sudah memakainya tetap jalan.',
    template: 'Muncul di Template XNK milik coach dan di Jelajahi klien. Yang bawaan bisa diubah atau disembunyikan, dan selalu bisa kembali.',
    isihari: 'Nama yang tampil adalah pilihan pertama. Saat dipakai, gerakan bawaan menyesuaikan alat dan level; gerakan yang kamu pilih sendiri dipakai lebih dulu.',
  });
  var LV = [['pemula-banget', 'Pemula banget'], ['pemula', 'Pemula'], ['menengah', 'Menengah'], ['lanjutan', 'Lanjutan']];
  var GOAL = [['otot', 'Bentuk otot'], ['kekuatan', 'Kekuatan'], ['fatloss', 'Turun lemak'], ['bugar', 'Kebugaran']];
  var ALAT = { full: 'Gym lengkap', katalog: 'Alat gym coach', dumbbell: 'Dumbbell di rumah', badan: 'Badan & band' };
  var UNTUK = [['semua', 'Coach & klien'], ['klien', 'Klien'], ['coach', 'Coach']], TIPE = [['tips', 'Tips'], ['pengumuman', 'Pengumuman'], ['video', 'Video']];
  var TOPIK = [['', 'Tanpa topik'], ['Latihan', 'Latihan'], ['Gizi', 'Gizi'], ['Kesehatan', 'Kesehatan'], ['Aplikasi', 'Aplikasi']];
  var KIND = { tip: ['Tips', 'Tips baru', 'bulb'], gerakan: ['Gerakan', 'Ubah gerakan', 'dumb'], template: ['Template', 'Template baru', 'cal'] };
  var LIBURL = 'https://xnk.my.id/exercises/', AQK = 'xnkkonten:app';
  var AP = { kind: 'tip', items: null, coaches: 0, src: null, lib: null, how: null, at: 0, err: '', find: '' }, A = null, AQ = {};
  try { AQ = JSON.parse(get(AQK) || '{}') || {}; } catch (e) { AQ = {}; }

  function name2(list, v) { var o = list.filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : ''; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function apItem(kind, ref) { return (AP.items || []).filter(function (x) { return x.kind === kind && x.ref === ref; })[0] || null; }
  function apPut(it) { AP.items = [it].concat((AP.items || []).filter(function (x) { return x.id !== it.id; })); }
  function exRow(id) { return AP.src ? AP.src.by[id] || null : null; }
  function baseTpl(ref) { return AP.src ? AP.src.templates.filter(function (t) { return t.id === ref; })[0] || null : null; }

  function appLoad(force) {
    if (!force && AP.items && Date.now() - AP.at < 60e3) return;
    AP.at = Date.now();
    var got = call('kontenAppList').then(function (d) {
      AP.items = d.items; AP.coaches = d.coaches; AP.err = '';
      Object.keys(AQ).forEach(function (id) { var q = AQ[id], o = AP.items.filter(function (x) { return x.id === id; })[0]; apPut(Object.assign(o || { id: id, kind: q.kind, ref: q.ref, live: false }, { draft: q.data, changed: !!(o && o.live) })); });
      appRender(); appFlush();
    }, function (e) { AP.err = e.message; AP.at = 0; if (AP.items) toast(e.message, 'bad'); appRender(); });
    if (AP.kind !== 'tip') appSource();
    return got;
  }
  function appRender() { if (S.tab === 'app') render(); }
  /** Library and built-in templates: once per visit. Built-in videos and steps come from the public library files. */
  var srcP = null;
  function appSource() {
    return srcP || (srcP = call('kontenAppSource').then(function (d) {
      d.by = {}; d.ex.forEach(function (x) { d.by[x[0]] = x; }); AP.src = d; appRender(); return d;
    }, function (e) { srcP = null; toast(e.message, 'bad'); throw e; }));
  }
  function appLib() {
    if (AP.lib) return Promise.resolve();
    var j = function (f) { return fetch(LIBURL + f, { credentials: 'omit' }).then(function (r) { return r.json(); }); };
    return Promise.all([j('exercises.min.json'), j('howto.min.json')]).then(function (a) { AP.lib = {}; a[0].items.forEach(function (x) { AP.lib[x.id] = { v: x.v || '', c: x.c || null }; }); AP.how = a[1]; }, function () {});
  }

  // Drafts: AQ[id] = the newest draft of one item, sent one by one; no signal = it waits on this device.
  var apSending = false, apT = 0, apWait = [];
  function aqSave() { put(AQK, Object.keys(AQ).length ? JSON.stringify(AQ) : ''); }
  function appFlush() {
    clearTimeout(apT);
    var id = Object.keys(AQ)[0];
    if (apSending || !tok()) return;
    if (!id) { apWait.splice(0).forEach(function (w) { w.ok(); }); return; }
    var q = AQ[id]; apSending = true;
    call('kontenAppSave', { id: id, kind: q.kind, ref: q.ref, data: q.data }).then(function (r) {
      apSending = false;
      if (AQ[id] === q) { delete AQ[id]; aqSave(); if (r.id !== id) AP.items = (AP.items || []).filter(function (x) { return x.id !== id; }); apPut(r); if (A && A.id === id) A.id = r.id; }
      appRender(); appFlush();
    }, function (e) {
      apSending = false;
      if (e.net || e.auth) { if (e.net) { apT = setTimeout(appFlush, 8000); toast('Belum tersambung. Disimpan di perangkat ini dulu.'); } } else { delete AQ[id]; aqSave(); toast(e.message, 'bad'); appLoad(true); }
      apWait.splice(0).forEach(function (w) { w.no(e); });
    });
  }
  function appStore() {   // the open editor's draft
    if (!A || JSON.stringify(A.d) === A.was || apEmpty()) return;
    A.was = JSON.stringify(A.d);
    AQ[A.id] = { kind: A.kind, ref: A.ref, data: clone(A.d) }; aqSave();
    var o = (AP.items || []).filter(function (x) { return x.id === A.id; })[0];
    apPut(Object.assign(o || { id: A.id, kind: A.kind, ref: A.ref, live: false }, { draft: clone(A.d), changed: !!(o && o.live) }));
    appFlush();
  }
  function apEmpty() { var d = A.d; return A.kind === 'tip' ? !d.judul && !d.isi && !d.url : A.kind === 'gerakan' ? !A.it && !Object.keys(cleanEx(d)).length : false; }
  function apSaved() { appStore(); return Object.keys(AQ).length || apSending ? new Promise(function (ok, no) { apWait.push({ ok: ok, no: no }); appFlush(); }) : Promise.resolve(); }

  // ── List ──
  function apTag(it) {
    if (!it) return chev();
    return it.live ? '<span class="tag fill">' + (it.changed ? 'Ada draf' : 'Terbit') + '</span>' : '<span class="tag">Draf</span>';
  }
  function apRow(kind, ref, it, title, sub) {
    return '<button type="button" class="row" data-act="ap-open" data-v="' + kind + '" data-k="' + esc(ref) + '" data-id="' + esc(it ? it.id : '') + '">' + tile(KIND[kind][2]) + '<span class="grow"><span class="t">' + esc(title) + '</span><span class="sub">' + esc(sub) + '</span></span>' + apTag(it) + '</button>';
  }
  function tplSub(d) { return [name2(LV, d.level), name2(GOAL, d.goal), (d.d || []).length + ' hari'].filter(Boolean).join(' · '); }
  function viewApp() {
    var bar = seg('ap-kind', Object.keys(KIND).map(function (k) { return [k, KIND[k][0]]; }), AP.kind, 'Jenis isi'), k = AP.kind, rows = '';
    if (AP.err && !AP.items) return bar + '<div class="card" style="margin-top:12px"><div class="empty">' + esc(AP.err) + '</div><button type="button" class="row" data-act="ap-retry"><span class="grow t">Coba lagi</span></button></div>';
    if (!AP.items || (k !== 'tip' && !AP.src)) return bar + '<div style="margin-top:12px">' + skel(2) + '</div>';
    var mine = AP.items.filter(function (x) { return x.kind === k; });
    if (k === 'tip') rows = mine.map(function (x) { return apRow(k, '', x, x.draft.judul || 'Tanpa judul', [name2(TIPE, x.draft.tipe), name2(UNTUK, x.draft.untuk), x.draft.kategori].filter(Boolean).join(' · ')); }).join('');
    else if (k === 'gerakan') rows = mine.map(function (x) { var b = exRow(x.ref), d = x.draft; return apRow(k, x.ref, x, d.n || (b ? b[1] : x.ref), [d.n && 'nama', d.c && 'langkah', d.v && 'video', d.h && 'disembunyikan'].filter(Boolean).join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) || 'Belum ada yang diubah'); }).join('');
    else {
      var by = {}; mine.forEach(function (x) { by[x.ref] = x; });
      rows = mine.filter(function (x) { return !baseTpl(x.ref); }).map(function (x) { return apRow(k, x.ref, x, x.draft.title || 'Template baru', tplSub(x.draft)); }).join('') +
        AP.src.templates.map(function (t) { var x = by[t.id], d = x && !x.draft.off ? x.draft : t; return apRow(k, t.id, x, d.title, (x && x.draft.off ? 'Disembunyikan · ' : '') + tplSub(d)); }).join('');
    }
    return bar + h2(KIND[k][0] === 'Tips' ? 'Tips & kabar' : KIND[k][0], k === 'tip' ? 'tips' : k) + '<div class="card">' + (rows || '<div class="empty">' + (k === 'tip' ? 'Belum ada tips.' : 'Belum ada gerakan yang diubah.') + '</div>') +
      '<button type="button" class="row" data-act="ap-new">' + tile('plus') + '<span class="grow t">' + KIND[k][1] + '</span>' + chev() + '</button></div>';
  }

  // ── Editors ──
  function appNew() {
    if (AP.kind === 'gerakan') { if (AP.src) pickEx('Pilih gerakan', function (id) { back(function () { openIsi('gerakan', id); }); }); return; }
    if (AP.kind === 'template') { openIsi('template', 't-' + newKey().slice(-9).replace(/[^a-z0-9]/g, 'x')); return; }
    openIsi('tip', '');
  }
  function cleanEx(d) { var o = {}; if (d.n) o.n = d.n; if (d.c && d.c.length) o.c = d.c; if (d.h) o.h = 1; if (d.v) { o.v = d.v; o.p = d.p; } return o; }
  function openIsi(kind, ref, id, from) {   // from = a filled draft with its id (a post as a tip, T-4075)
    var it = (id ? AP.items.filter(function (x) { return x.id === id; })[0] : kind === 'tip' ? null : apItem(kind, ref)) || null, base = kind === 'template' ? baseTpl(ref) : null;
    var d = it ? clone(it.draft) : kind === 'tip' ? { tipe: 'tips', untuk: 'semua', judul: '', isi: '', url: '', kategori: '', sumber: '', sampai: '' } : kind === 'gerakan' ? {} : base ? clone(base) : { title: '', level: 'pemula', goal: 'otot', d: [['Day 1', []]] };
    A = { id: it ? it.id : 'isi-' + newKey(), kind: kind, ref: ref, it: it, d: d, base: base };
    if (from) { A.id = from.id; d = A.d = Object.assign(d, from); delete d.id; }
    A.was = it || base ? JSON.stringify(d) : '';
    if (!it && kind === 'gerakan') A.was = JSON.stringify(d);
    var ex = kind === 'gerakan' ? exRow(ref) : null;
    openLayer({ title: kind === 'tip' ? (it ? 'Ubah tips' : 'Tips baru') : kind === 'gerakan' ? (ex ? ex[1] : ref) : base ? 'Ubah template' : it ? 'Ubah template' : 'Template baru', cls: 'wide tall', isi: true,
      head: owner() && it && !it.live ? '<button type="button" class="icon-btn dark" data-act="ap-del" aria-label="Hapus draf">' + icon('trash', 20) + '</button>' : '',
      body: '<div class="sheet-body"><div class="two"><div id="rc-tipslot">' + rcTipSay(A) + '</div><div id="ap-form">' + (kind === 'tip' ? tipForm(d) : kind === 'gerakan' ? exForm(d) : tplForm()) + '</div><div id="ap-side"></div></div></div>',
      foot: '<button type="button" class="btn ghost" data-act="close">Simpan draf</button>' + (owner() ? '<button type="button" class="btn primary" data-act="ap-pub">Terbitkan</button>' : ''),
      after: function () { apSide(); if (kind === 'gerakan') appLib().then(function () { if (A && A.kind === 'gerakan') { apSide(); var s = $('a-c'); if (s) s.placeholder = baseSteps().join('\n'); } }); },
      closed: function () { appStore(); A = null; appRender(); } });
  }
  function apState() {
    var it = A && (AP.items || []).filter(function (x) { return x.id === A.id; })[0], h = '';
    if (owner() && it && it.live) h = '<div class="card">' + (it.prev ? '<button type="button" class="row" data-act="ap-revert">' + tile('left') + '<span class="grow t">Kembalikan versi sebelumnya</span></button>' : '') + '<button type="button" class="row" data-act="ap-pull">' + tile('x') + '<span class="grow t">Tarik dari aplikasi</span></button></div>';
    return h;
  }
  /** Right side (below on a phone): how it looks, then what can be done with the published one. */
  function apSide() {
    var el = $('ap-side'); if (!el || !A) return;
    var see = A.see || 'klien', h = '';
    if (A.kind === 'tip') h = h2('Pratinjau') + '<div id="ap-see">' + seg('ap-see', [['klien', 'Klien'], ['coach', 'Coach']], see, 'Dilihat oleh') + '</div><div id="ap-prev" class="ap-prev">' + tipPrev(A.d, see) + '</div>';
    else if (A.kind === 'gerakan') h = h2('Pratinjau') + '<div id="ap-prev" class="ap-prev">' + exPrev(A.d) + '</div>';
    else if (wide()) h = A.d.off ? '' : h2('Pratinjau') + lookHtml();
    else h = '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="ap-look">' + tile('phone') + '<span class="grow t">Pratinjau</span>' + chev() + '</button></div>';
    el.innerHTML = h + '<div id="ap-state" style="margin-top:12px">' + apState() + '</div>';
    if ($('a-look')) lookLoad();
  }
  function wide() { return innerWidth >= 900; }   // a laptop shows the template's preview beside the form, a phone on its own screen
  function apPrev() { var p = $('ap-prev'); if (p && A) p.innerHTML = A.kind === 'tip' ? tipPrev(A.d, A.see || 'klien') : exPrev(A.d); }

  // Tips
  function tipForm(d) {
    return '<div class="form"><div class="grid2">' + fld('Untuk', '<select class="in" data-af="untuk">' + opts(UNTUK, d.untuk) + '</select>') + fld('Jenis', '<select class="in" data-af="tipe">' + opts(TIPE, d.tipe) + '</select>') + '</div>' +
      fld('Judul', '<input class="in" data-af="judul" maxlength="80" autocomplete="off" value="' + esc(d.judul) + '">') + fld('Isi', '<textarea class="in" data-af="isi" rows="7" maxlength="2000">' + esc(d.isi) + '</textarea>') +
      fld('Link', '<input class="in" data-af="url" type="url" inputmode="url" maxlength="300" autocomplete="off" placeholder="https://" value="' + esc(d.url) + '">') +
      '<div class="grid2">' + fld('Topik', '<select class="in" data-af="kategori">' + opts(TOPIK, d.kategori) + '</select>') + fld('Tampil sampai', '<input class="in" data-af="sampai" type="date" min="' + today() + '" value="' + esc(d.sampai) + '">') + '</div>' +
      '<div><div class="ap-lab"><label for="ap-src">Sumber</label>' + helpBtn('sumber', 'sumber') + '</div>' + tipBox('sumber') + '<input class="in" id="ap-src" data-af="sumber" maxlength="300" autocomplete="off" value="' + esc(d.sumber) + '"></div></div>';
  }
  function tipCard(d) {
    var ink = d.tipe === 'pengumuman', link = /^https:\/\/[^\s"'<>]+$/.test(d.url || '');
    return '<div class="ap-card' + (ink ? ' ink' : '') + '"><div class="ap-top"><span>' + esc([name2(TIPE, d.tipe), d.kategori].filter(Boolean).join(' · ')) + '</span><b>Dari XNK</b></div><div class="ap-t">' + esc(d.judul || 'Judul') + '</div>' + (d.isi ? '<div class="ap-b">' + esc(d.isi) + '</div>' : '') +
      (d.sumber ? '<div class="ap-s">Sumber: ' + esc(d.sumber) + '</div>' : '') + (link ? '<div class="ap-l">' + icon('open', 16) + (d.tipe === 'video' ? 'Tonton video' : 'Buka link') + '</div>' : '') + '</div>';
  }
  function tipPrev(d, see) {
    if (d.untuk !== 'semua' && d.untuk !== see) return '<div class="card"><div class="empty">' + (see === 'klien' ? 'Klien' : 'Coach') + ' tidak melihat ini.</div></div>';
    return (see === 'coach' ? '<div class="card"><div class="row">' + tile('bell') + '<span class="grow"><span class="t">' + esc(d.judul || 'Judul') + '</span><span class="sub">Dari XNK</span></span></div></div>' : '') + tipCard(d);
  }

  // Exercises
  function baseSteps() { var l = AP.lib && AP.lib[A.ref]; return (l && l.c) || (AP.how && AP.how[A.ref]) || []; }
  function exForm(d) {
    var ex = exRow(A.ref);
    return '<div class="form">' + fld('Nama (bahasa Inggris)', '<input class="in" id="a-n" maxlength="80" autocomplete="off" placeholder="' + esc(ex ? ex[1] : '') + '" value="' + esc(d.n || '') + '">') +
      '<div><div class="ap-lab"><label for="a-c">Langkah</label>' + helpBtn('langkah2', 'langkah') + '</div>' + tipBox('langkah2') + '<textarea class="in" id="a-c" rows="6" maxlength="2000" placeholder="' + esc(baseSteps().join('\n')) + '">' + esc((d.c || []).join('\n')) + '</textarea></div></div>' +
      h2('Video', 'video') + '<div class="card" id="a-vid">' + exVidRows(d) + '</div><input type="file" id="a-file" accept="video/*" hidden>' +
      '<div class="card" style="margin-top:12px"><div class="row"><span class="grow t">Sembunyikan</span>' + helpBtn('sembunyi', 'sembunyikan') + sw(!!d.h, 'ap-hide', 'Sembunyikan gerakan') + '</div><div class="tip" data-tip="sembunyi" style="margin:0 14px 14px" hidden>' + esc(HELP.sembunyi) + '</div></div>';
  }
  function exVidRows(d) {
    if (A.vid) return '<div class="row"><span class="grow t">' + esc(A.vid) + '</span></div>';
    return '<button type="button" class="row" data-act="ap-video">' + tile('upload') + '<span class="grow t">' + (d.v ? 'Ganti video' : 'Unggah video') + '</span>' + chev() + '</button>' + (d.v ? '<button type="button" class="row" data-act="ap-video-x">' + tile('left') + '<span class="grow t">Pakai video bawaan</span></button>' : '');
  }
  function exPrev(d) {
    var ex = exRow(A.ref), l = AP.lib && AP.lib[A.ref], v = d.v || (l && l.v ? LIBURL + 'media/' + l.v + '.mp4' : ''), p = d.p || (l && l.v ? LIBURL + 'media/' + l.v + '.jpg' : ''), st = d.c && d.c.length ? d.c : baseSteps();
    return '<div class="ap-card">' + (v ? '<video class="ap-vid" muted loop playsinline autoplay src="' + esc(v) + '" poster="' + esc(p) + '"></video>' : '<div class="ap-novid">Tanpa video</div>') + '<div class="ap-t">' + esc(d.n || (ex ? ex[1] : '')) + '</div>' +
      (st.length ? '<ol class="ap-ol">' + st.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' : '') + (d.h ? '<div class="ap-s">Disembunyikan dari pencarian.</div>' : '') + '</div>';
  }
  /** Any clip → the library's format, on this device: MP4 H.264, 480 px, 24 fps, no sound, first 15 seconds, and a square JPG. */
  function convert(file, say) {
    var type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'].filter(function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); })[0];
    if (!type) return Promise.reject(new Error('Browser ini belum bisa mengubah video. Pakai Chrome atau Safari terbaru.'));
    var v = document.createElement('video'), url = URL.createObjectURL(file), wait = function (ev) { return new Promise(function (ok, no) { v.addEventListener(ev, ok, { once: true }); v.addEventListener('error', function () { no(new Error('Video ini tidak bisa dibuka.')); }, { once: true }); }); };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    return wait('loadeddata').then(function () {
      var w = v.videoWidth, h = v.videoHeight, k = Math.min(1, 480 / w), c = document.createElement('canvas'), sq = document.createElement('canvas');
      if (!w || !h) throw new Error('Video ini tidak bisa dibuka.');
      c.width = Math.round(w * k / 2) * 2; c.height = Math.round(h * k / 2) * 2; sq.width = sq.height = 320;
      var x = c.getContext('2d'), q = sq.getContext('2d'), z = Math.min(320 / w, 320 / h), parts = [], len = Math.min(15, isFinite(v.duration) ? v.duration : 15);
      q.fillStyle = '#fff'; q.fillRect(0, 0, 320, 320); q.drawImage(v, (320 - w * z) / 2, (320 - h * z) / 2, w * z, h * z);
      x.drawImage(v, 0, 0, c.width, c.height);
      // 900 KB is the server's limit: the bit rate follows the length.
      var rec = new MediaRecorder(c.captureStream(24), { mimeType: type, videoBitsPerSecond: Math.min(700e3, Math.floor(780 * 1024 * 8 / Math.max(1, len))) });
      rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
      return new Promise(function (ok, no) {
        var stopped = false, stop = function () { if (stopped) return; stopped = true; clearInterval(t); v.pause(); rec.stop(); };
        rec.onstop = function () { ok(new Blob(parts, { type: 'video/mp4' })); }; rec.onerror = function () { stop(); no(new Error('Video ini tidak bisa diubah.')); };
        var t = setInterval(function () { x.drawImage(v, 0, 0, c.width, c.height); say('Mengubah video… ' + Math.min(99, Math.round(v.currentTime / len * 100)) + '%'); if (v.currentTime >= len || v.ended) stop(); }, 1000 / 24);
        rec.start(500); v.play().catch(function () { stop(); no(new Error('Video ini tidak bisa diputar.')); });
      }).then(function (b) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok({ video: r.result, poster: sq.toDataURL('image/jpeg', .82) }); }; r.onerror = no; r.readAsDataURL(b); }); });
    }).then(function (r) { URL.revokeObjectURL(url); return r; }, function (e) { URL.revokeObjectURL(url); throw e; });
  }
  function apVideo(file) {
    var a = A, say = function (t) { a.vid = t; if (A === a && $('a-vid')) $('a-vid').innerHTML = exVidRows(a.d); };
    say('Mengubah video…');
    convert(file, say).then(function (m) { say('Mengunggah…'); return call('kontenAppVideo', m); }).then(function (r) { a.d.v = r.v; a.d.p = r.p; say(''); if (A === a) { apPrev(); toast('Video siap.'); } }, function (e) { say(''); toast(e.message, 'bad'); });
  }

  // Templates
  function slotName(code) {
    if (code.indexOf('ex:') === 0) { var x = exRow(code.slice(3)); return x ? x[1] : code; }
    var s = AP.src.slots[code], rank = LV.map(function (l) { return l[0]; }).indexOf(A.d.level), c = s ? s.ex.filter(function (e) { return e[0] <= rank; })[0] || s.ex[0] : null;
    return c ? c[1] : code;
  }
  function isCardio(code) { if (code.indexOf('ex:') === 0) { var x = exRow(code.slice(3)); return !!(x && x[4]); } var s = AP.src.slots[code]; return !!s && s.c === 'kardio'; }
  function setOpts(code, n) { var a = []; if (isCardio(code)) for (var m = 5; m <= 60; m += 5) a.push([m, m + ' menit']); else for (var s = 1; s <= 5; s++) a.push([s, s + ' set']); if (!a.some(function (o) { return o[0] === n; })) a.unshift([n, n + (isCardio(code) ? ' menit' : ' set')]); return opts(a, n); }
  function tplForm() {
    var d = A.d;
    if (d.off) return '<div class="card"><div class="empty">Template ini disembunyikan.</div><button type="button" class="row" data-act="ap-off"><span class="grow t">Tampilkan lagi</span></button></div>';
    return '<div class="form">' + fld('Nama (bahasa Inggris)', '<input class="in" data-af="title" maxlength="60" autocomplete="off" value="' + esc(d.title) + '">') +
      '<div class="grid2">' + fld('Level', '<select class="in" data-af="level">' + opts(LV, d.level) + '</select>') + fld('Tujuan', '<select class="in" data-af="goal">' + opts(GOAL, d.goal) + '</select>') + '</div></div>' + h2('Isi per hari', 'isihari') +
      d.d.map(function (day, i) {
        return '<div class="card ap-day"><div class="ap-dh"><input class="in" data-day-n="' + i + '" maxlength="40" aria-label="Nama hari ' + (i + 1) + '" value="' + esc(day[0]) + '">' + (d.d.length > 1 ? '<button type="button" class="icon-btn" data-act="ap-day-x" data-k="' + i + '" aria-label="Hapus ' + esc(day[0]) + '">' + icon('trash', 20) + '</button>' : '') + '</div>' +
          day[1].map(function (it, j) { return '<div class="ap-it"><button type="button" class="ap-nm" data-act="ap-it" data-k="' + i + '.' + j + '">' + esc(slotName(it[0])) + '</button><select class="in" data-set="' + i + '.' + j + '" aria-label="Jumlah ' + esc(slotName(it[0])) + '">' + setOpts(it[0], it[1]) + '</select></div>'; }).join('') +
          (day[1].length < 12 ? '<button type="button" class="row" data-act="ap-add" data-k="' + i + '">' + icon('plus', 20) + '<span class="grow t6">Tambah gerakan</span></button>' : '') + '</div>';
      }).join('') + (d.d.length < 6 ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="ap-day">' + icon('plus', 20) + '<span class="grow t6">Tambah hari</span></button></div>' : '') +
      (A.base ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="ap-off">' + icon('x', 20) + '<span class="grow t6">Sembunyikan template ini</span></button></div>' : '');
  }
  function tplDraw() { var f = $('ap-form'); if (f) f.innerHTML = tplForm(); lookSoon(); }
  var lookT = 0;
  function lookSoon() { clearTimeout(lookT); lookT = setTimeout(function () { if (A && $('a-look')) lookLoad(); }, 500); }
  function at(k) { var p = String(k).split('.').map(Number); return { i: p[0], j: p[1], list: A.d.d[p[0]][1] }; }
  function openIt(k) {
    var p = at(k), b = function (act, ic, t) { return '<button type="button" class="row" data-act="' + act + '" data-k="' + k + '">' + tile(ic) + '<span class="grow t">' + t + '</span></button>'; };
    openLayer({ title: slotName(p.list[p.j][0]), body: '<div class="sheet-body"><div class="card">' + b('ap-swap', 'edit', 'Ganti gerakan') + (p.j ? b('ap-up', 'up', 'Naikkan') : '') + (p.j < p.list.length - 1 ? b('ap-down', 'dn', 'Turunkan') : '') + b('ap-rm', 'trash', 'Hapus dari hari ini') + '</div></div>' });
  }
  var PK = null;
  function pickEx(title, fn) {
    PK = fn;
    openLayer({ title: title, cls: 'tall', body: '<div class="sheet-body"><input class="in" id="a-find" type="search" autocomplete="off" placeholder="Cari, misalnya row dumbbell" aria-label="Cari gerakan"><div class="card" id="a-found" style="margin-top:12px"></div></div>', after: function () { found(''); }, closed: function () { PK = null; } });
  }
  function found(q) {
    var w = q.toLowerCase().split(/\s+/).filter(Boolean), l = AP.src.ex.filter(function (x) { var s = (x[1] + ' ' + x[2] + ' ' + x[3]).toLowerCase(); return w.every(function (y) { return s.indexOf(y) !== -1; }); });
    l.sort(function (a, b) { return w.length ? a[1].length - b[1].length : a[1] < b[1] ? -1 : 1; });
    $('a-found').innerHTML = l.slice(0, 30).map(function (x) { return '<button type="button" class="row" data-act="ap-pick" data-k="' + esc(x[0]) + '"><span class="grow"><span class="t">' + esc(x[1]) + '</span><span class="sub">' + esc(x[2] + ' · ' + x[3]) + '</span></span></button>'; }).join('') || '<div class="empty">Tidak ada yang cocok.</div>';
  }
  /** The template exactly as the engine will hand it out, for one kind of equipment. */
  function lookHtml() { return '<div class="form">' + fld('Alat', '<select class="in" id="a-eq">' + Object.keys(ALAT).map(function (k) { return '<option value="' + k + '">' + ALAT[k] + '</option>'; }).join('') + '</select>') + '</div><div id="a-look" class="ap-prev" style="margin-top:12px">' + skel(1) + '</div>'; }
  function lookLoad() {
    var box = $('a-look'), eq = $('a-eq').value, a = A; if (!box) return;
    if (!box.querySelector('.ap-card')) box.innerHTML = skel(1);
    call('kontenAppPreview', a.ref, a.d, eq).then(function (r) {
      if (!$('a-look') || $('a-eq').value !== eq) return;
      [].forEach.call($('a-eq').options, function (o) { o.hidden = r.profiles.indexOf(o.value) === -1; }); $('a-eq').value = r.equip;
      $('a-look').innerHTML = '<div class="ap-card"><div class="ap-top"><span>' + esc(tplSub(a.d)) + '</span></div><div class="ap-t">' + esc(a.d.title) + '</div>' + r.days.map(function (d, i) {
        return '<div class="ap-pd"><b>' + esc(d.hari) + '</b> <span class="sub">± ' + (r.minutes[i] || 0) + ' menit</span>' + d.items.map(function (x) { return '<div class="ap-pi"><span>' + esc(x.gerakan) + '</span><span>' + esc(x.jenis === 'waktu' && x.set === 1 ? 'waktu' : x.set + ' × ' + (x.repMin && x.repMax ? x.repMin + '–' + x.repMax : x.rep || x.skema || '')) + '</span></div>'; }).join('') + '</div>';
      }).join('') + '</div>';
    }, function (e) { if ($('a-look')) $('a-look').innerHTML = '<div class="card"><div class="empty">' + esc(e.message) + '</div></div>'; });
  }

  // ── Publish: one more look, then live for everyone ──
  function apPublish(el) {
    var a = A; el.disabled = true;
    if (a.kind === 'template' && !a.it && !a.d.off) a.was = '';   // an unchanged built-in template can be published too
    apSaved().then(function () {
      el.disabled = false; if (A !== a) return;
      var it = AP.items.filter(function (x) { return x.id === a.id; })[0], n = nf(AP.coaches), who = 'Langsung tampil untuk ' + (a.kind === 'tip' && a.d.untuk === 'coach' ? n + ' coach.' : a.kind === 'tip' && a.d.untuk === 'klien' ? 'semua klien dari ' + n + ' coach.' : n + ' coach dan semua kliennya.');
      if (!it) { toast('Belum ada yang diubah.', 'bad'); return; }
      if (it.why) { toast(it.why, 'bad'); return; }
      openLayer({ title: 'Terbitkan?', pub: a.id, body: '<div class="sheet-body"><div class="ap-prev">' + (a.kind === 'tip' ? tipCard(a.d) : a.kind === 'gerakan' ? exPrev(a.d) : a.d.off ? '<div class="card"><div class="empty">"' + esc(a.base.title) + '" hilang dari daftar template.</div></div>' : wide() ? '<div class="ap-card"><div class="ap-t">' + esc(a.d.title) + '</div><div class="ap-s">' + esc(tplSub(a.d)) + '</div></div>' : lookHtml()) + '</div><p class="ap-who">' + who + '</p></div>',
        foot: '<button type="button" class="btn ghost" data-act="close">Batal</button><button type="button" class="btn primary" data-act="ap-pub-go">Terbitkan</button>', after: function () { if (a.kind === 'template' && !a.d.off && !wide()) lookLoad(); } });
    }, function (e) { el.disabled = false; toast(e.message, 'bad'); });
  }
  function apDo(fn, id, said, layers) {
    return call(fn, id).then(function (r) { if (r && r.id) apPut(r); else AP.items = AP.items.filter(function (x) { return x.id !== id; }); if (A && A.id === id) A.was = JSON.stringify(A.d); back(function () { appRender(); toast(said); }, layers); }, function (e) { toast(e.message, 'bad'); throw e; });
  }
  /** Clicks of this tab; true = handled. */
  function appClick(a, el, k, val) {
    var p, x;
    switch (a) {
      case 'ap-kind': AP.kind = val; if (val !== 'tip') appSource(); render(); break;
      case 'ap-retry': AP.err = ''; appLoad(true); render(); break;
      case 'ap-new': appNew(); break;
      case 'ap-open': openIsi(val, k, el.getAttribute('data-id')); break;
      case 'ap-see': A.see = val; press(el); apPrev(); break;
      case 'ap-hide': if (A.d.h) delete A.d.h; else A.d.h = 1; el.setAttribute('aria-checked', String(!!A.d.h)); apPrev(); break;
      case 'ap-video': $('a-file').click(); break;
      case 'ap-video-x': delete A.d.v; delete A.d.p; $('a-vid').innerHTML = exVidRows(A.d); apPrev(); break;
      case 'ap-off': A.d = A.d.off ? clone(A.base) : { off: 1 }; tplDraw(); apSide(); break;
      case 'ap-day': A.d.d.push(['Day ' + (A.d.d.length + 1), []]); tplDraw(); break;
      case 'ap-day-x': if (A.d.d[Number(k)][1].length && !confirmed('day' + k)) { toast('Ketuk lagi untuk menghapus hari ini.'); break; } A.d.d.splice(Number(k), 1); tplDraw(); break;
      case 'ap-add': pickEx('Tambah gerakan', function (id) { x = exRow(id); A.d.d[Number(k)][1].push(['ex:' + id, x && x[4] ? 20 : 3]); back(tplDraw); }); break;
      case 'ap-it': openIt(k); break;
      case 'ap-swap': back(function () { pickEx('Ganti gerakan', function (id) { p = at(k); x = exRow(id); var c = isCardio(p.list[p.j][0]); p.list[p.j] = ['ex:' + id, !!(x && x[4]) === c ? p.list[p.j][1] : c ? 3 : 20]; back(tplDraw); }); }); break;
      case 'ap-up': case 'ap-down': p = at(k); x = p.list.splice(p.j, 1)[0]; p.list.splice(p.j + (a === 'ap-up' ? -1 : 1), 0, x); back(tplDraw); break;
      case 'ap-rm': p = at(k); p.list.splice(p.j, 1); back(tplDraw); break;
      case 'ap-pick': if (PK) PK(k); break;
      case 'ap-look': openLayer({ title: 'Pratinjau', cls: 'tall', body: '<div class="sheet-body">' + (A.d.off ? '<div class="card"><div class="empty">Tidak tampil untuk coach dan klien.</div></div>' : lookHtml()) + '</div>', after: function () { if (!A.d.off) lookLoad(); } }); break;
      case 'ap-pub': apPublish(el); break;
      case 'ap-pub-go': el.disabled = true; apDo('kontenAppPublish', top().o.pub, 'Terbit untuk ' + nf(AP.coaches) + ' coach.', 2).catch(function () { el.disabled = false; }); break;
      case 'ap-pull': if (!confirmed('pull' + A.id)) { toast('Ketuk lagi untuk menarik dari semua aplikasi.'); break; } apSaved().then(function () { return apDo('kontenAppPull', A.id, 'Ditarik. Isinya jadi draf.', 1); }).catch(function () {}); break;
      case 'ap-revert': if (!confirmed('rev' + A.id)) { toast('Ketuk lagi untuk kembali ke versi sebelumnya.'); break; } A.was = JSON.stringify(A.d); delete AQ[A.id]; aqSave(); apDo('kontenAppRevert', A.id, 'Versi sebelumnya terbit lagi.', 1).catch(function () {}); break;
      case 'ap-del': if (!confirmed('apdel' + A.id)) { toast('Ketuk lagi untuk menghapus draf ini.'); break; } A.was = JSON.stringify(A.d); delete AQ[A.id]; aqSave(); apDo('kontenAppDelete', A.id, 'Draf dihapus.', 1).catch(function () {}); break;
      default: return false;
    }
    return true;
  }
  document.addEventListener('input', function (ev) {
    var el = ev.target, f = el.getAttribute('data-af');
    if (el.id === 'a-find') { found(el.value); return; }
    if (!A) return;
    if (f) { A.d[f] = el.value; if (A.kind === 'tip') { apPrev(); $('rc-tipslot').innerHTML = rcTipSay(A); } else if (f === 'level' && el.tagName === 'SELECT') tplDraw(); else lookSoon(); }
    else if (el.id === 'a-n') { if (el.value.trim()) A.d.n = el.value.trim(); else delete A.d.n; apPrev(); }
    else if (el.id === 'a-c') { var c = el.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); if (c.length) A.d.c = c; else delete A.d.c; apPrev(); }
    else if (el.hasAttribute('data-day-n')) { A.d.d[Number(el.getAttribute('data-day-n'))][0] = el.value; lookSoon(); }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'a-eq') lookLoad();
    else if (el.id === 'a-file') { if (el.files[0]) apVideo(el.files[0]); el.value = ''; }
    else if (A && el.hasAttribute('data-set')) { var p = at(el.getAttribute('data-set')); p.list[p.j][1] = Number(el.value); lookSoon(); }
  });
  window.addEventListener('online', function () { appFlush(); });

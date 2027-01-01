  // ── New kinds of slides (T-4066, T-4067, T-4072, T-4073, T-4074, docs/konten/README.md) ──────────────────────────
  // Built into konten.js (tools/build-konten.js). slides.js draws them; here is what the slide editor needs: the client's
  // consent, the exercise of the library, the marked word, and one picture over two slides.
  Object.assign(HELP, {
    setuju: 'Tanpa nama dan tanpa foto wajah. Angka di slide ini tidak pernah dikirim ke AI.',
    gerakan: 'Gambar, otot dan tiga langkahnya dari perpustakaan gerakan XNK. Kalimatnya boleh kamu ubah.',
  });
  IC.sambung = 'M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8';
  var BNLIB = 'https://xnk.my.id/exercises/', BL = null, BM = {}, BNP = null;   // the library; media key → promise of the picture; what the open picker does
  var BNOTOT = { abs: 'Perut', quads: 'Paha depan', lats: 'Sayap (lats)', calves: 'Betis', pectorals: 'Dada', triceps: 'Trisep', glutes: 'Bokong', hamstrings: 'Paha belakang', adductors: 'Paha dalam', 'cardiovascular system': 'Jantung', spine: 'Punggung bawah', 'upper back': 'Punggung atas', biceps: 'Bisep', delts: 'Bahu', forearms: 'Lengan bawah', traps: 'Trapezius', 'serratus anterior': 'Sisi dada', abductors: 'Pinggul luar', 'levator scapulae': 'Leher' };

  // ── What a slide may not be saved without ──
  function bnPrivate(tpl) { return tpl === 's-result' || tpl === 's-move'; }   // the AI never writes or replaces these
  /** Kinds to choose from: a client's numbers only for the owner, and never on an XNK post. */
  function bnKinds(p, now) { return POSTER.SLIDES.filter(function (x) { return x === now || x !== 's-result' || owner() && (!p || kindOf(live(p)) === 'coach'); }); }
  function bnStop(k, p) {
    var d = k.d, why = '';
    if (d.tpl === 's-move' && !d.move) why = 'Pilih gerakannya dulu.';
    if (d.tpl === 's-result') why = !owner() ? 'Slide hasil klien hanya untuk pemilik.' : p && kindOf(live(p)) !== 'coach' ? 'Hasil klien hanya untuk post Coach.' : d.f.points === POSTER.fresh('s-result').f.points ? 'Isi dulu angka klienmu.' : d.ok !== true ? 'Nyalakan dulu "Klien setuju".' : '';
    if (d.tpl === 's-quiz' && p && p.media.filter(function (m) { return m.tpl === 's-quiz' && m.id !== k.mid; }).length > 1) why = 'Satu kuis per carousel: satu soal dan satu jawaban.';
    if (why) toast(why, 'bad');
    return !!why;
  }
  function bnResults(p) { return (p.media || []).some(function (m) { return m.tpl === 's-result'; }); }

  // ── The slide editor ──
  /** The looks to choose from; a half of a shared picture only has its own side, on white or on black. */
  function bnLooks(d) { return POSTER.LOOKS[d.tpl.slice(2)].filter(function (l) { return !d.span || POSTER.lookOf(Object.assign({}, d, { look: l[0] })) === l[0]; }); }
  function bnTop(k) {
    var d = k.d;
    return d.tpl !== 's-move' ? '' : '<div>' + h2('Gerakan', 'gerakan') + '<div class="card"><button type="button" class="row" data-act="bn-move">' + tile('img') + '<span class="grow t">' + (d.move ? 'Ganti gerakan' : 'Pilih gerakan') + '</span>' + chev() + '</button></div></div>';
  }
  function bnWordOpts(d) {
    var seen = {}, l = String(d.f.title || '').split(/\s+/).map(function (x) { return x.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''); }).filter(function (x) { var k = x.toLowerCase(); if (!x || seen[k]) return false; seen[k] = 1; return true; }), at = d.word ? d.word.w.toLowerCase() : '';
    return opts([['', 'Tidak ada']].concat(l.map(function (x) { return [x.toLowerCase(), x]; })), seen[at] ? at : '');
  }
  function bnBottom(k) {
    var d = k.d, t = POSTER.TPL[d.tpl], h = '';
    if (t.slide && d.v === 2 && d.tpl !== 's-number') h += '<div class="grid2">' + fld('Tandai kata', '<select class="in" id="bn-word">' + bnWordOpts(d) + '</select>') + fld('Dengan', '<select class="in" id="bn-how">' + opts([['circle', 'Lingkaran'], ['line', 'Garis bawah']], d.word ? d.word.k : 'circle') + '</select>') + '</div>';
    if (d.tpl === 's-result') h += '<div class="card"><div class="row"><span class="grow t">Klien setuju angkanya dipakai</span>' + helpBtn('setuju', 'klien setuju') + sw(d.ok === true, 'bn-ok', 'Klien setuju angkanya dipakai', owner() ? '' : ' disabled') + '</div><div class="tip" data-tip="setuju" style="margin:0 14px 14px" hidden>' + esc(HELP.setuju) + '</div></div>';
    return h;
  }
  /** The title changed: the words to choose from follow it. */
  function bnWords() { var el = $('bn-word'); if (el && K) el.innerHTML = bnWordOpts(K.d); }
  /** Before it is stored: a mark whose word is gone goes too, and a copy never keeps half a picture. */
  function bnTidy(d) { if (d.word && String(d.f.title || '').toLowerCase().split(/\s+/).every(function (x) { return x.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '') !== d.word.w.toLowerCase(); })) delete d.word; }
  document.addEventListener('change', function (ev) {
    var id = ev.target.id; if (!K || (id !== 'bn-word' && id !== 'bn-how')) return;
    var w = $('bn-word').value; if (w) K.d.word = { w: w, k: $('bn-how').value }; else delete K.d.word; drawMaker();
  });
  document.addEventListener('input', function (ev) { if (ev.target.id === 'bn-find') bnFound(ev.target.value); else if (K && ev.target.getAttribute('data-kf') === 'title') bnWords(); });

  // ── One exercise of the XNK library: our own pictures, never the GIFs of the old dataset ──
  function bnLib() {
    if (BL) return Promise.resolve(BL);
    var j = function (f) { return fetch(BNLIB + f, { credentials: 'omit' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
    return Promise.all([j('exercises.min.json'), j('langkah.min.json')]).then(function (a) {
      var words = a[0].pa || {}, pm = a[0].pm || {};
      BL = a[0].items.filter(function (x) { return x.v && !x.h && !x.off && a[1][x.id]; }).map(function (x) { var m = ((x.m || pm[x.p] || [[]])[0] || [])[0] || x.t; m = BNOTOT[m] || ''; return { id: x.id, v: x.v, n: x.n, m: m, c: a[1][x.id][0], s: [x.n, x.k, x.o, x.q, x.b, m, x.a, words[x.p]].join(' ').toLowerCase() }; });
      return BL;
    }, function () { throw new Error('Perpustakaan gerakan belum bisa dibuka. Cek sinyal.'); });
  }
  /** Asked for with CORS, so the finished slide can be saved as a picture. */
  function bnMoveImg(x) {
    if (!x) return Promise.resolve(null);
    if (!BM[x.v]) BM[x.v] = new Promise(function (ok, no) { var im = new Image(); im.crossOrigin = 'anonymous'; im.onload = function () { ok(im); }; im.onerror = function () { delete BM[x.v]; no(new Error('Gambar gerakan belum bisa diambil. Cek sinyal.')); }; im.src = BNLIB + 'media/' + x.v + '.jpg'; });
    return BM[x.v];
  }
  function bnPick(fn) {
    BNP = fn;
    openLayer({ title: 'Pilih gerakan', cls: 'tall', body: '<div class="sheet-body"><input class="in" id="bn-find" type="search" autocomplete="off" placeholder="Cari, misalnya squat atau dada" aria-label="Cari gerakan"><div class="card" id="bn-found" style="margin-top:12px">' + skel(1) + '</div></div>', closed: function () { BNP = null; },
      after: function (el) { bnLib().then(function () { if (el.isConnected) bnFound($('bn-find').value); }, function (e) { el.querySelector('#bn-found').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; }); } });
  }
  function bnFound(q) {
    if (!BL || !$('bn-found')) return;
    var w = q.toLowerCase().split(/\s+/).filter(Boolean), l = BL.filter(function (x) { return w.every(function (y) { return x.s.indexOf(y) !== -1; }); });
    var far = function (x) { var n = x.n.toLowerCase(); return w.filter(function (y) { return n.indexOf(y) === -1; }).length * 100 + x.n.length; };   // found by its name first, then by muscle or search words
    l.sort(function (a, b) { return w.length ? far(a) - far(b) : a.n < b.n ? -1 : 1; });
    $('bn-found').innerHTML = l.slice(0, 30).map(function (x) { return '<button type="button" class="row" data-act="bn-take" data-k="' + esc(x.id) + '"><img class="bn-th" alt="" loading="lazy" crossorigin="anonymous" src="' + esc(BNLIB + 'media/' + x.v + '.jpg') + '"><span class="grow"><span class="t">' + esc(x.n) + '</span><span class="sub">' + esc(x.m) + '</span></span></button>'; }).join('') || '<div class="empty">Tidak ada yang cocok.</div>';
  }
  function bnTake(id) {
    var x = BL.filter(function (y) { return y.id === id; })[0], fn = BNP; if (!x || !fn) return;
    back(function () { fn(x); });
  }
  function bnSetMove(x) {
    var k = K; if (!k) return;
    k.d.move = { id: x.id, v: x.v }; k.d.f.title = x.n; k.d.f.hand = x.m; k.d.f.points = x.c.join('\n'); delete k.d.word; k.im = null; relay(); reImg(k);
  }

  // ── One picture over two slides ── both store the picture, its place and the same key, so each is drawn on its own
  function bnHalf(p, i) {
    var s = p.media[i] && p.media[i].span, y = s && p.media[i + (s.side === 'r' ? 1 : -1)];
    return y && y.span && y.span.key === s.key && y.span.side !== s.side ? y : null;
  }
  /** Half of a picture whose other half is not next to it any more. */
  function bnBroken(p, i) { return !!(p.media[i] && p.media[i].span) && !bnHalf(p, i); }
  function bnPlain(d) { delete d.span; d.zoom = 1; d.px = d.py = 50; }
  /** After a move, a delete or another kind: what is left of a pair becomes an ordinary cut-out again. */
  function bnMend(p) {
    if (!p.media.some(function (m, i) { return bnBroken(p, i); })) return;
    toast('Gambar sambungan dilepas: kedua slidenya tidak bersebelahan lagi.'); remark(p);
  }
  function bnLoad(id) { return call('kontenMediaGet', nowId(id), 'poster').then(function (r) { var d = POSTER.tidy(r.design); if (!d) throw new Error('Desain slide ini tidak ditemukan.'); return d; }); }
  /** Draws d and puts it in the place of picture id. */
  function bnStore(p, id, d) {
    return Promise.all([designImg(d), POSTER.fonts()]).then(function (x) {
      if ((d.pic || d.screen) && !x[0]) throw new Error('Gambar di slide ini sudah dihapus. Pilih gambar lain dulu.');
      var f = asMedia({ d: d, im: x[0], mid: id });
      return mediaPut(p, f).then(function (r) { IMG[r.added] = Promise.resolve(f.data); merge(p, r); p.media.forEach(function (y) { if (y.id === r.added) y.thumb = f.thumb; }); });
    });
  }
  function bnQueue(p, fn) { p.busy = (p.busy || Promise.resolve()).then(fn).then(function () { remember(); render(); refreshLayers(p.key); return true; }, function (e) { toast(e.message, 'bad'); render(); refreshLayers(p.key); }); return p.busy; }
  function bnRow(p, m, i) {
    if (m.tpl !== 's-cut' || p.status === 'terbit') return '';
    return '<button type="button" class="row" data-act="' + (bnHalf(p, i) ? 'bn-unspan' : 'bn-span') + '">' + icon('sambung', 20) + '<span class="grow t6">' + (bnHalf(p, i) ? 'Lepas gambar sambungan' : 'Sambung gambar ke slide berikut') + '</span></button>';
  }
  function bnSpan(x) {
    nowPic(x); var p = x.p, a = x.m, b = p.media[x.i + 1];
    if (!b || b.tpl !== 's-cut') { toast(b ? 'Slide berikutnya harus bentuk Meme potongan.' : 'Belum ada slide berikutnya.', 'bad'); return; }
    if (!a.pic) { toast('Pilih gambarnya dulu di slide ini.', 'bad'); return; }
    bnQueue(p, function () {
      return Promise.all([bnLoad(a.id), bnLoad(b.id)]).then(function (d) {
        if (d.some(function (y) { return String(y.f.points || '').trim() || String(y.f.bar || '').trim(); })) throw new Error('Slide dengan hitungan atau garis angka tidak bisa disambung.');
        var key = Date.now().toString(36), look = d[0].look; d.forEach(bnPlain);
        d[1].pic = d[0].pic; d[1].look = look; d[0].span = { side: 'r', key: key }; d[1].span = { side: 'l', key: key };
        d = d.map(function (y) { return POSTER.tidy(y); });
        return bnStore(p, a.id, d[0]).then(function () { return bnStore(p, b.id, d[1]); });
      });
    }).then(function (ok) { if (ok) { toast('Gambarnya menyambung ke slide ' + (x.i + 2) + '.'); bnMend(p); } });
    back();
  }
  function bnUnspan(x) {
    nowPic(x); var p = x.p, two = [x.m, bnHalf(p, x.i)].filter(Boolean);
    bnQueue(p, function () { return two.reduce(function (q, m) { return q.then(function () { return bnLoad(m.id); }).then(function (d) { bnPlain(d); return bnStore(p, m.id, d); }); }, Promise.resolve()); }).then(function (ok) { if (ok) toast('Sambungan dilepas. Gambarnya sekarang ada di kedua slide.'); });
    back();
  }
  /** One half was changed in the editor: the other half takes the same picture, size, place and colour. */
  function bnSync(p, d) {
    var i = -1; if (d.span) p.media.some(function (m, j) { if (m.span && m.span.key === d.span.key && m.span.side === d.span.side) { i = j; return true; } return false; });
    var y = i === -1 ? null : bnHalf(p, i); if (!y) { bnMend(p); return Promise.resolve(); }
    return bnQueue(p, function () {
      return bnLoad(y.id).then(function (o) {
        var was = JSON.stringify(o); ['pic', 'zoom', 'px', 'py', 'look'].forEach(function (k) { o[k] = d[k]; }); o = POSTER.tidy(o);
        return JSON.stringify(o) === was ? null : bnStore(p, y.id, o);
      });
    });
  }

  function bnClick(a, el, k) {
    var t = top();
    switch (a) {
      case 'bn-ok': K.d.ok = K.d.ok !== true; el.setAttribute('aria-checked', String(K.d.ok)); break;
      case 'bn-move': bnPick(bnSetMove); break;
      case 'bn-take': bnTake(k); break;
      case 'bn-span': bnSpan(t.o.pic); break;
      case 'bn-unspan': bnUnspan(t.o.pic); break;
      default: return false;
    }
    return true;
  }

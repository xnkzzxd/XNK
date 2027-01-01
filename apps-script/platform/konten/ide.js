  // ── Formulas, ideas and everything around a carousel (Phase AX, T-4050…T-4062, docs/konten/README.md) ─────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. FORMULA (formula.js) and LAYAR (layar.js)
  // stand in front of the page script and are the same files the server reads.
  Object.assign(HELP, {
    formula: 'Urutan slide. "Pilihkan" mencari yang cocok dengan ide, riset dan ceritamu, dan tidak mengulang yang baru dipakai. Yang pudar masih butuh sesuatu.',
    bank: 'Riset dan fitur yang belum pernah kamu jadikan post. Fitur baru muncul di atas selama 45 hari. Yang sudah dipakai hilang sendiri.',
    tanyaklien: 'Nama, nomor dan akun dibuang di perangkat ini sebelum dikirim ke AI. Baca lagi sebelum lanjut, siapa tahu masih ada yang tersisa.',
    sampul: 'Slide 1 dengan hook, gambar dan sisi yang beda. Yang dipilih langsung menggantikan slide 1.',
    seri: 'Satu topik jadi 3 post yang saling menyambung. Slide terakhir tiap post mengarah ke bagian berikutnya.',
    lagi: 'Ide dan risetnya dibawa ke post baru. Post yang ini tidak berubah.',
  });
  var IX = null, IT = 'papers';   // the whole bank once it was opened; its open tab

  // ── Screens of the app itself (layar.js): pictures next to this page, made again at every release ──
  var LYP = null, LY = { v: '', keys: [], spot: {} };
  function lyLoad() { if (!LYP) LYP = fetch('layar/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (j) { LY = j; }).catch(function () { LYP = null; }); return LYP; }
  function lyUrl(key, small) { return 'layar/' + key + (small ? '-s' : '') + '.jpg?v=' + LY.v; }
  /** The picture of a screen the app shows itself, or null when it is not there. */
  function lyImg(x) { return lyLoad().then(function () { return LY.keys.indexOf(x.key) === -1 ? null : imgEl(lyUrl(x.key)).catch(function () { return null; }); }); }
  /** The magnifying glass goes to the button this screen is about. Needs lyLoad(). */
  function spotTo(d) { var x = LAYAR.get(d.screen), s = x && LY.spot[x.key]; d.px = s ? s[0] : 50; d.py = s ? s[1] : 25; d.zoom = 1; }

  // ── Formula ──
  function slidesOwn(p) { return aiSlides(p).length; }
  function fmHave(p, d) {
    var s = (p.sources || []).filter(function (x) { return x.pick; }), app = kindOf(d) === 'xnk' ? 1 : 0;
    return { papers: s.length, numbers: Math.max.apply(null, s.map(function (x) { return FORMULA.numbersIn(x.quotes); }).concat(0)), answers: String(d.answers || '').trim() ? 1 : 0, screens: app * 9, glass: app, pairs: app * LAYAR.PAIRS.length };
  }
  /** The formula a post is written with: the chosen one when it fits, else the one that fits best. */
  function fmOf(p) {
    var d = live(p), have = fmHave(p, d), f = d.formula && FORMULA.get(d.formula, S.formulas);
    if (f && (!f.kind || f.kind === kindOf(d)) && !FORMULA.lacks(f, have)) return { f: f, own: true };
    var used = (S.posts || []).filter(function (x) { return x !== p && x.formula && x.media.length; }).sort(function (a, b) { return (b.id || 9e9) - (a.id || 9e9); }).map(function (x) { return x.formula; });
    return { f: FORMULA.choose(Object.assign({ kind: kindOf(d), idea: d.idea + ' ' + d.title, used: used, own: S.formulas }, have)), own: false };
  }
  var FMIM = {};
  /** Small pictures for the strips: cut-outs of the library and screens of the app. */
  function fmPics() {
    if (!FMIM.at) FMIM.at = Promise.all([PL ? PL : call('kontenPics').then(function (l) { return (PL = l); }, function () { return []; }), lyLoad()]).then(function (r) {
      return Promise.all([Promise.all(r[0].filter(function (x) { return x.type === 'lepas' && x.ok; }).slice(0, 3).map(function (x) { return imgEl(x.thumb).catch(function () { return null; }); })), Promise.all(['c-jadwal', 'k-jadwal', 'c-program'].map(function (k) { return LY.keys.indexOf(k) === -1 ? null : imgEl(lyUrl(k, true)).catch(function () { return null; }); }))]);
    });
    return FMIM.at;
  }
  function fmStrip(f) { var l = f.slides || [['cut'], ['cut'], ['number'], ['title'], ['end']]; return '<span class="fm-s" data-fm="' + esc(f.key) + '" aria-hidden="true">' + l.slice(0, 7).map(function () { return '<canvas width="86" height="108"></canvas>'; }).join('') + '</span>'; }
  function fmDraw(root) {
    Promise.all([POSTER.fonts(), fmPics()]).then(function (r) {
      var cuts = r[1][0].filter(Boolean), scr = r[1][1];
      root.querySelectorAll('[data-fm]').forEach(function (b) {
        var f = FORMULA.get(b.getAttribute('data-fm'), S.formulas); if (!f) return;
        var l = (f.slides || [['cut'], ['cut'], ['number'], ['title'], ['end']]).slice(0, 7), looks = POSTER.plan(l.map(function (x) { return { layout: x[0], look: x[1] || '', headline: '' }; }), 1);
        b.querySelectorAll('canvas').forEach(function (c, i) {
          var t = 's-' + l[i][0], d = POSTER.fresh(t, { kind: f.kind || 'coach', nama: S.nama }); d.look = looks[i];
          POSTER.draw(c, d, POSTER.TPL[t].screen ? (looks[i] === 'e' ? [scr[0], scr[1]] : scr[i % 2 ? 0 : 2]) : POSTER.TPL[t].cut && cuts.length ? cuts[i % cuts.length] : null, { scale: .08, edit: true });
        });
      });
    });
  }
  /** On the story screen: what the carousel will look like. */
  function fmCard(o) {
    var x = fmOf(E.p); o.formula = x.f.key;
    return h2('Formula', 'formula') + '<div class="card"><button type="button" class="row" data-act="id-fm"><span class="grow"><span class="t">' + esc(x.f.name) + '</span><span class="sub">' + (x.own ? '' : 'Dipilihkan · ') + esc(x.f.sub) + '</span>' + fmStrip(x.f) + '</span>' + chev() + '</button></div>' +
      (x.f.slides ? '' : '<div class="form" style="margin-top:12px">' + fld('Jumlah slide', '<select class="in" id="a-n">' + opts([3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return [n, n]; }), o.n) + '</select>') + '</div>');
  }
  function fmOpen() {
    var d = E.d, have = fmHave(E.p, d), on = d.formula ? fmOf(E.p) : null, l = FORMULA.all(kindOf(d), S.formulas);
    var one = function (f) {
      var why = FORMULA.lacks(f, have), mine = /^my-/.test(f.key);
      return '<div class="fm' + (why ? ' no' : '') + '"><button type="button" class="row" role="radio" aria-checked="' + !!(on && on.own && on.f.key === f.key) + '" data-act="id-fm1" data-v="' + esc(f.key) + '"' + (why ? ' disabled' : '') + '><span class="radio"></span><span class="grow"><span class="t">' + esc(f.name) + '</span><span class="sub">' + esc(why || f.sub) + '</span>' + fmStrip(f) + '</span></button>' + (mine && owner() ? '<button type="button" class="icon-btn" data-act="id-fmdel" data-v="' + esc(f.key) + '" aria-label="Hapus ' + esc(f.name) + '">' + icon('trash', 20) + '</button>' : '') + '</div>';
    };
    openLayer({ title: 'Formula', cls: 'wide tall', body: '<div class="sheet-body" role="radiogroup" aria-label="Formula"><div class="card"><button type="button" class="row" role="radio" aria-checked="' + !(on && on.own) + '" data-act="id-fm1" data-v=""><span class="radio"></span><span class="grow"><span class="t">Pilihkan</span><span class="sub">Yang paling cocok dan belum sering dipakai</span></span></button></div>' +
      FORMULA.GROUPS.map(function (g) { var x = l.filter(function (f) { return f.group === g; }); return x.length ? h2(g) + '<div class="card fms">' + x.map(one).join('') + '</div>' : ''; }).join('') + '</div>', after: fmDraw });
  }

  // ── Ideas ──
  function idRow(kind, x, first) {
    var s = kind === 'facts' && x.screen && LY.keys.indexOf(x.screen) !== -1 ? '<img class="pic" alt="" src="' + esc(lyUrl(x.screen, true)) + '">' : tile(kind === 'facts' ? 'phone' : 'book'), f = FORMULA.get(x.formula);
    return '<button type="button" class="row" data-act="id-use" data-g="' + kind + '" data-k="' + esc(x.id || x.key) + '">' + s + '<span class="grow"><span class="t6 id-t">' + esc(x.text) + '</span><span class="sub">' + esc([f ? f.name : '', x.by || ''].filter(Boolean).join(' · ')) + '</span></span>' + (x.fresh && !first ? '<span class="tag fill">Baru</span>' : '') + '</button>';
  }
  /** On the home screen: new features first (they are news only for a while), then one paper and one feature. */
  function idHome() {
    var b = S.ide; if (!b) return ''; if (!LYP) lyLoad().then(function () { if (LY.v && S.tab === 'home' && !L.length) render(); });   // pictures of the screens
    var fresh = b.facts.filter(function (x) { return x.fresh; }).slice(0, 1), rest = b.papers.slice(0, 2).map(function (x) { return idRow('papers', x); }).concat(fresh.length ? [] : b.facts.slice(0, 1).map(function (x) { return idRow('facts', x); }));
    return (fresh.length ? h2('Fitur baru, belum dipost') + '<div class="card">' + fresh.map(function (x) { return idRow('facts', x, true); }).join('') + '</div>' : '') +
      h2('Bank ide', 'bank') + '<div class="card">' + rest.join('') + '<button type="button" class="row" data-act="id-all">' + tile('bulb') + '<span class="grow t">Semua ide</span>' + chev() + '</button>' + pnHome() + (S.ai.length ? '<button type="button" class="row" data-act="id-ask">' + tile('paste') + '<span class="grow t">Jawab pertanyaan klien</span>' + chev() + '</button>' : '') + '</div>';
  }
  function idAll() {
    openLayer({ title: 'Bank ide', cls: 'wide tall', body: '<div class="sheet-body">' + seg('id-tab', [['papers', 'Riset'], ['facts', 'Aplikasi']], IT, 'Asal ide') + '<div id="id-box" style="margin-top:12px">' + skel(4) + '</div></div>',
      after: function () { idDraw(); Promise.all([call('kontenIdeas'), lyLoad()]).then(function (r) { IX = r[0]; S.ide = { papers: IX.papers.slice(0, 3), facts: IX.facts.slice(0, 3) }; idDraw(); }, function (e) { toast(e.message, 'bad'); }); } });
  }
  function idDraw() {
    var b = $('id-box'); if (!b || !IX) return;
    b.innerHTML = '<div class="card">' + (IX[IT].length ? IX[IT].map(function (x) { return idRow(IT, x); }).join('') : '<div class="empty">Semua sudah jadi post.</div>') + '</div>';
  }
  /** A short name for the lists, cut at a word. */
  function nameOf(t) { t = String(t).split('\n')[0].replace(/[.]$/, ''); return t.length <= 60 ? t : t.slice(0, 60).replace(/\s+\S*$/, '') + '…'; }
  /** A new post with its idea filled in, and the AI sheet on top of it. o = fields of the post; paper = id to put on it at the next step. */
  function idStart(o, paper, what) {
    var go2 = function () { var p = o.id ? o : Object.assign(blank('', o.kind), o); if (paper) p.paper0 = paper; openPost(p); if (S.ai.length) openAi(p, false, what); };
    if (L.length) back(go2, L.length); else go2();
  }
  function idUse(g, k) {
    var x = (IX || S.ide || { papers: [], facts: [] })[g].concat((S.ide || {})[g] || []).filter(function (y) { return (y.id || y.key) === k; })[0]; if (!x) return;
    idStart(g === 'papers' ? { kind: 'coach', title: nameOf(x.text), idea: x.text, origin: 'riset:' + x.id, formula: x.formula } : { kind: 'xnk', title: nameOf(x.text), idea: x.text, origin: 'fakta:' + x.key, formula: x.formula }, g === 'papers' ? x.id : '');
  }
  function askOpen() {
    openLayer({ title: 'Pertanyaan klien', body: '<div class="sheet-body"><div class="h2" style="margin-top:0">Tempel chatnya' + helpBtn('tanyaklien', 'pertanyaan klien') + '</div>' + tipBox('tanyaklien') + '<textarea class="in" id="id-q" rows="7" maxlength="2000" aria-label="Pertanyaan klien" placeholder="Coach, kalau lagi haid boleh latihan berat nggak?"></textarea></div>',
      foot: '<button type="button" class="btn primary" data-act="id-ask1">Lanjut</button>' });
  }
  function askGo() {
    var i = $('id-q'), was = i.value.trim(), t = FORMULA.anon(was); if (!t) { toast('Tempel dulu pertanyaannya.', 'bad'); return; }
    if (t !== was) { i.value = t; toast('Nama dan nomor dibuang. Baca lagi, lalu ketuk Lanjut.'); return; }
    if (t.length > 600) { toast('Terlalu panjang. Sisakan pertanyaannya saja.', 'bad'); return; }
    idStart({ kind: 'coach', title: nameOf(t), idea: t, origin: 'tanya', formula: 'tanya' });
  }

  // ── A post once more ──
  function agCan(p) { return !!p.id && (p.status === 'terbit' || slidesOwn(p) >= 2); }
  function agOpen(id, p) {
    var n = p ? slidesOwn(p) : 0, r = function (act, ic, t, s) { return '<button type="button" class="row" data-act="' + act + '">' + tile(ic) + '<span class="grow"><span class="t">' + t + '</span><span class="sub">' + s + '</span></span>' + chev() + '</button>'; };
    openLayer({ title: 'Pakai lagi', again: { id: id, p: p, cid: newKey() }, body: '<div class="sheet-body">' + h2('Jadi post baru', 'lagi') + '<div class="card">' + r('id-re', 'img', 'Carousel', 'Ide yang sama, formula lain') + r('id-re-th', 'edit', 'Threads', 'Ide yang sama, teks saja') + '</div>' +
      (owner() && n >= 2 ? h2('Urutan slidenya') + '<div class="card"><button type="button" class="row" data-act="id-fmnew">' + tile('spark') + '<span class="grow"><span class="t">Simpan jadi formulaku</span><span class="sub">' + n + ' slide, muncul di daftar Formula</span></span></button></div><div id="id-fmname"></div>' : '') + '</div>' });
  }
  function agGo(o, threads) {
    var was = o.p ? o.p.formula : '', kind = o.p ? kindOf(o.p) : '';
    var f = threads ? '' : FORMULA.choose({ kind: kind, idea: o.p ? o.p.idea + ' ' + o.p.title : '', used: [was || 'tanya'], papers: o.p && (o.p.sources || []).some(function (x) { return x.pick; }) ? 1 : 0, screens: 9, glass: 1, pairs: 5 }).key;
    return call('kontenRemix', o.id, o.cid, { threads: threads, formula: o.p ? f : '' }).then(function (r) { take([r]); remember(); var p = S.posts.filter(function (x) { return x.id === r.id; })[0]; idStart(p, '', threads ? 'threads' : 'carousel'); });
  }

  // ── One topic in three parts ──
  function seGo(o) {
    if (W) return; readAi(o); var p = E.p, d = E.d; if (!o.idea.trim()) { toast('Tulis dulu idenya.', 'bad'); return; }
    W = { p: p, say: '' }; aiSay('Membagi jadi 3…');
    call('kontenAiWrite', 'seri', { kind: kindOf(d), idea: o.idea.trim(), title: d.title, answers: d.answers }).then(function (r) {
      W = null; aiSay(''); if (!E || E.p !== p) return;
      openLayer({ title: 'Seri 3 bagian', cls: 'wide', series: o, body: '<div class="sheet-body">' + h2('Isi tiap bagian', 'seri') + r.parts.map(function (x, i) { return '<div class="form" style="margin-bottom:16px">' + fld('Bagian ' + (i + 1), '<input class="in" data-se="' + i + '" maxlength="80" autocomplete="off" value="' + esc(x.title) + '">') + '<textarea class="in" data-sei="' + i + '" rows="2" maxlength="300" aria-label="Isi bagian ' + (i + 1) + '">' + esc(x.idea) + '</textarea></div>'; }).join('') + '</div>',
        foot: '<button type="button" class="btn primary" data-act="id-se">Buat 3 post</button>' });
    }, function (e) { W = null; aiSay(''); toast(e.message, 'bad'); });
  }
  /** The open post becomes part 1; parts 2 and 3 are new posts, two days apart when there is a date. */
  function seMake(l) {
    var o = l.o.series, p = E.p, d = E.d, kind = kindOf(d), get1 = function (s, i) { return l.el.querySelector('[' + s + '="' + i + '"]').value.trim(); };
    var parts = [0, 1, 2].map(function (i) { return { title: get1('data-se', i), idea: get1('data-sei', i) }; });
    if (parts.some(function (x) { return !x.title || !x.idea; })) { toast('Isi ketiga bagiannya.', 'bad'); return; }
    var used = [], pick = function (x) { var f = FORMULA.choose({ kind: kind, idea: x.title + ' ' + x.idea, used: used, papers: kind === 'coach' ? 1 : 0, screens: 9, glass: 1, pairs: 5 }).key; used = [f].concat(used); return f; };
    parts.forEach(function (x, i) {
      var f = { title: x.title, idea: x.idea, origin: 'seri:' + p.key + ':' + (i + 1), formula: pick(x) };
      if (!i) { Object.assign(E.d, f, { story: '', hook: '', hookStyle: '' }); ['title'].forEach(function (k) { var e = $('e-' + k); if (e) e.value = f[k]; }); o.idea = x.idea; o.was = ''; if ($('a-idea')) $('a-idea').value = x.idea; return; }
      var n = Object.assign(blank(d.day ? dayAdd(d.day, i * 2) : '', kind), f, { time: d.day ? d.time || '19:00' : '', networks: d.networks.slice(), pillar: d.pillar, key: newKey() });
      put1(n, textOf(n));
    });
    back(function () { toast('Bagian 2 dan 3 ada di daftar Ide. Ini bagian 1.'); });
  }

  // ── Three covers ──
  var COV = {};   // post key → other first lines, checked by the editor: [{text, cek}]
  function coCan(p) { var m = p.media[0]; return !!m && /^s-(cut|title|photo|pic)$/.test(m.tpl || '') && p.status !== 'terbit'; }
  function coOpen(p, auto) {
    var at = Promise.all([call('kontenMediaGet', nowId(p.media[0].id), 'poster'), p.media[1] && /^s-/.test(p.media[1].tpl) ? call('kontenMediaGet', nowId(p.media[1].id), 'poster') : null, PL ? PL : call('kontenPics').then(function (l) { return (PL = l); }), POSTER.fonts()]);
    return at.then(function (r) {
      var d0 = POSTER.tidy(r[0].design), d1 = r[1] && POSTER.tidy(r[1].design); if (!d0) throw new Error('Slide 1 tidak ditemukan.');
      var near = d1 && d1.tpl === 's-cut' ? d1.look : '', late = (S.posts || []).filter(function (x) { return x !== p && x.media.length; }).sort(function (a, b) { return (b.id || 9e9) - (a.id || 9e9); }).slice(0, 4), used = [p].concat(late).reduce(function (l, x) { return l.concat(x.media.map(function (m) { return m.pic; })); }, []), cuts = PL.filter(function (x) { return x.type === 'lepas' && x.ok && used.indexOf(x.id) === -1; });
      var texts = (COV[p.key] || []).filter(function (x) { return x.text !== d0.f.title; }), looks = (near === 'e' || near === 'd' || near === 'f' ? ['b', 'a', 'c'] : ['e', 'b', 'd', 'a']).filter(function (k) { return k !== near && !(d0.tpl === 's-cut' && k === d0.look); });
      var l = [{ d: d0, now: true }];
      [0, 1].forEach(function (i) {
        var c = cuts.length ? cuts[((Number(p.id) || 0) + i * 7) % cuts.length] : null, t = texts[i], d;
        if (c) { cuts = cuts.filter(function (x) { return x !== c; }); d = POSTER.recast(d0, 's-cut', who(p)).d; d.look = looks[i]; d.pic = c.id; d.px = d.py = 50; d.zoom = 1; if ('points' in d.f) d.f.points = ''; if ('bar' in d.f) d.f.bar = ''; d.f.joke = ''; } else { d = POSTER.recast(d0, 's-title', who(p)).d; d.look = ['a', 'c'][i]; d.pic = ''; }
        d.cek = null; if (t) { d.f.title = t.text; d.cek = (t.cek || []).slice(); } else if (d0.cek) d.cek = d0.cek.slice();
        if (!d.cek || !d.cek.length) delete d.cek;
        l.push({ d: d });
      });
      return Promise.all(l.map(function (x) { return designImg(x.d); })).then(function (ims) {
        l.forEach(function (x, i) { x.im = ims[i]; });
        openLayer({ title: 'Pilih sampul', cls: 'wide', covers: { p: p, l: l }, body: '<div class="sheet-body">' + h2(auto ? 'Carousel jadi. Sampulnya yang mana?' : 'Sampul', 'sampul') + '<div class="covs">' + l.map(function (x, i) { return '<button type="button" data-act="id-co" data-v="' + i + '" aria-label="Sampul ' + (i + 1) + ': ' + esc(x.d.f.title) + '"><canvas></canvas><span>' + (x.now ? 'Sekarang' : 'Pilihan ' + (i + 1)) + '</span>' + ((x.d.cek || []).length ? '<b>Tanpa riset</b>' : '') + '</button>'; }).join('') + '</div></div>',
          after: function (el) { el.querySelectorAll('canvas').forEach(function (c, i) { POSTER.draw(c, l[i].d, l[i].im, { scale: .5 }); }); } });
      });
    });
  }
  function coTake(o, i) {
    var x = o.l[i], p = o.p; if (x.now) { back(); return; }
    var hk = ((CER[p.key] || {}).hooks || []).filter(function (h) { return h.text === x.d.f.title; })[0]; if (hk) patch(p, { hook: hk.text, hookStyle: hk.style });
    var n = 1; for (var j = L.length - 2; j >= 0 && L[j].o.pic; j--) n++;
    back(function () { var m = asMedia({ d: x.d, im: x.im, mid: p.media[0].id }); p.busy = (p.busy || Promise.resolve()).then(function () { return mediaPut(p, m); }).then(function (r) { IMG[r.added] = Promise.resolve(m.data); merge(p, r); p.media.forEach(function (y) { if (y.id === r.added) y.thumb = m.thumb; }); remember(); render(); refreshLayers(p.key); toast('Sampul diganti.'); bnMend(p); }, function (e) { p.busy = null; toast(e.message, 'bad'); }); }, n);
  }

  // ── Story set: the cover, one fact, and a question with room for the Poll sticker ──
  function stSet(p) {
    var own = p.media.filter(function (m) { return /^s-/.test(m.tpl || ''); }); if (own.length < 2) return Promise.resolve([]);
    return Promise.all([POSTER.fonts(), Promise.all(own.map(function (m) { return call('kontenMediaGet', nowId(m.id), 'poster').then(function (r) { return POSTER.tidy(r.design); }); }))]).then(function (r) {
      var l = r[1].filter(Boolean).map(function (d) {   // two sides: the second one is the fact
        var b = d.tpl === 's-vs' && POSTER.points(d.f)[1]; return b ? { tpl: d.tpl, f: { title: b.replace(/^[^:]{1,16}:\s*/, ''), body: d.f.title || 'Bukan: ' + POSTER.points(d.f)[0].replace(/^[^:]{1,16}:\s*/, ''), source: d.f.source || '' } } : d;
      }), txt = function (d) { return String(d.f.body || '').trim(); }, mid = l.slice(1).filter(function (d) { return d.f.title && txt(d) && ['s-chat', 's-end'].indexOf(d.tpl) === -1; });
      var fact = mid.filter(function (d) { return d.f.source; })[0] || mid[0], qs = [String(l[l.length - 1].f.title || ''), txt(l[l.length - 1])].concat(String(p.caption || '').split(/\n|(?<=[.?!])\s+/).reverse(), String(l[0].f.title || ''));
      var q = qs.map(function (x) { return x.trim(); }).filter(function (x) { return /\?$/.test(x) && x.length <= 90; })[0], one = function (t, ask) { var c = document.createElement('canvas'); POSTER.storyText(c, t, { kind: kindOf(p), nama: S.nama }, ask); return c.toDataURL('image/jpeg', .94); };
      return [fact ? one({ small: fact.f.source ? 'kata risetnya' : 'singkatnya', title: fact.f.title, body: txt(fact), source: fact.f.source || '' }) : '', q ? one({ small: 'kalau kamu?', title: q }, true) : ''];
    });
  }

  // ── Before a post is set to Siap ──
  function twinSay() { var t = FORMULA.twin(Object.assign({}, E.d, { key: E.p.key, sources: E.p.sources }), S.posts || []); return t ? 'Mirip "' + nameOf(t.post.title) + '", ' + (t.days ? 'cuma beda ' + t.days + ' hari' : 'di hari yang sama') + '.' : ''; }

  function idClick(a, el, k, val) {
    var l = top();
    switch (a) {
      case 'id-fm': readAi(l.o.ai); fmOpen(); break;
      case 'id-fm1': E.d.formula = val; back(drawAi); break;
      case 'id-fmdel': if (!confirmed('fm' + val)) { toast('Ketuk lagi untuk menghapus formula ini.'); break; } el.disabled = true; call('kontenFormulaRemove', val).then(function (x) { S.formulas = x; remember(); if (E && E.d.formula === val) E.d.formula = ''; if (top() === l) back(drawAi); }, function (e) { el.disabled = false; toast(e.message, 'bad'); }); break;
      case 'id-all': idAll(); break;
      case 'id-tab': IT = val; press(el); idDraw(); break;
      case 'id-use': idUse(el.getAttribute('data-g'), k); break;
      case 'id-ask': askOpen(); break;
      case 'id-ask1': askGo(); break;
      case 'id-again': { var ap = byKey(k); agOpen(ap.id, ap); break; }
      case 'id-best': { var bi = Number(k), bp = (S.posts || []).filter(function (x) { return x.id === bi; })[0]; agOpen(bi, bp || null); break; }
      case 'id-re': case 'id-re-th': el.disabled = true; agGo(l.o.again, a === 'id-re-th').catch(function (e) { el.disabled = false; toast(e.message, 'bad'); }); break;
      case 'id-fmnew': $('id-fmname').innerHTML = '<div class="form" style="margin-top:12px">' + fld('Nama formula', '<input class="in" id="id-name" maxlength="40" autocomplete="off" placeholder="Curhat lalu angka">') + '<button type="button" class="btn primary wide" data-act="id-fmsave">Simpan</button></div>'; $('id-name').focus(); break;
      case 'id-fmsave': { var nm = $('id-name').value.trim(); if (!nm) { toast('Isi namanya.', 'bad'); break; } el.disabled = true; call('kontenFormulaSave', l.o.again.id, nm).then(function (x) { S.formulas = x; remember(); if (top() === l) back(); toast('Formula disimpan.'); }, function (e) { el.disabled = false; toast(e.message, 'bad'); }); break; }
      case 'id-seri': seGo(l.o.ai); break;
      case 'id-se': seMake(l); break;
      case 'id-cov': { var cp = l.o.pic.p; el.disabled = true; coOpen(cp).catch(function (e) { toast(e.message, 'bad'); }).then(function () { el.disabled = false; }); break; }
      case 'id-co': coTake(l.o.covers, Number(val)); break;
      default: return false;
    }
    return true;
  }

  // ── Writing help (T-4063, T-4064, T-4069…T-4071) ───────────────────────────────────────────────────────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. Names here start with pn.
  // Nothing in this file changes a post before the owner taps the button that says so.
  Object.assign(HELP, {
    pola: 'Semua judul slide pertama dan hook dari postmu. Ketuk satu untuk memakai pola yang sama di topik baru: cara membukanya ditiru, klaim dan angkanya tidak. Angka di bawahnya adalah jumlah yang kamu isi sendiri, bukan perbandingan.',
    mudah: 'Istilah gym diganti kata sehari-hari. Arti, angka dan sumbernya tetap. Belum dipakai sampai kamu ketuk Pakai.',
    alt: 'Dibacakan HP untuk orang yang tidak bisa melihat gambar, dan membantu post ditemukan di pencarian. Di Instagram: Setelan lanjutan, lalu Tulis teks alternatif. Disusun dari teks di slide, tanpa AI yang melihat gambar.',
    skeptis: 'Yang mungkin didebat orang di komentar. Jawabannya hanya dari riset yang dipilih di post ini. Tidak ada yang diubah otomatis.',
  });

  // ── Hook library ──
  var PNH = null;   // the list, kept while the page is open
  function pnHome() { return owner() ? '<button type="button" class="row" data-act="pn-hooks">' + tile('edit') + '<span class="grow t">Hook-ku</span>' + chev() + '</button>' : ''; }
  function pnNum(g) { return [['views', 'tayangan'], ['saves', 'simpan'], ['shares', 'bagikan'], ['comments', 'komentar']].filter(function (x) { return g[x[0]] != null; }).slice(0, 3).map(function (x) { return nf(g[x[0]]) + ' ' + x[1]; }).join(' · '); }
  function pnHooks() {
    openLayer({ title: 'Hook-ku', cls: 'wide tall', body: '<div class="sheet-body"><div id="pn-list">' + skel(4) + '</div></div>',
      after: function () { pnHooksDraw(); call('kontenHooks').then(function (l) { PNH = l; pnHooksDraw(); }, function (e) { toast(e.message, 'bad'); if (!PNH && $('pn-list')) $('pn-list').innerHTML = '<div class="card"><div class="empty">Daftar belum bisa dibuka.</div></div>'; }); } });
  }
  function pnHooksDraw() {
    var b = $('pn-list'); if (!b || !PNH) return;
    var part = function (t, l, help) { return l.length ? h2(t, help) + '<div class="card">' + l.map(function (x) { return '<button type="button" class="row" data-act="pn-hook" data-k="' + x.id + '"><span class="grow"><span class="t">' + esc(x.hook) + '</span><span class="sub num">' + esc(x.got ? pnNum(x.got) : [(R.KINDS[x.kind] || [''])[0], R.STATUS[x.status]].filter(Boolean).join(' · ')) + '</span></span>' + chev() + '</button>'; }).join('') + '</div>' : ''; };
    var got = PNH.filter(function (x) { return x.got; }), rest = PNH.filter(function (x) { return !x.got; });
    b.innerHTML = PNH.length ? part('Ada hasilnya', got, 'pola') + part(got.length ? 'Belum ada hasil' : 'Semua hook', rest, got.length ? '' : 'pola') : '<div class="card"><div class="empty">Belum ada hook. Nanti terisi dari slide pertama postmu.</div></div>';
  }
  function pnHook(k) {
    var x = PNH.filter(function (y) { return String(y.id) === k; })[0], ai = S.ai.indexOf('carousel') !== -1; if (!x) return;
    openLayer({ title: 'Pakai pola ini', pola: x, body: '<div class="sheet-body"><div class="card"><div class="capt"><b>' + esc(x.hook) + '</b>' + (x.title && x.title !== x.hook ? '\n' + esc(x.title) : '') + (x.got ? '\n<span class="num">' + esc(pnNum(x.got)) + '</span>' : '') + '</div></div>' +
      (ai ? '<div class="form" style="margin-top:12px">' + fld('Topik baru', '<textarea class="in" id="pn-topik" rows="3" maxlength="600" placeholder="Apa yang mau kamu bahas?"></textarea>') + '</div>' : '') + '</div>',
      foot: ai ? '<button type="button" class="btn primary" data-act="pn-pakai">Pakai pola ini</button>' : '' });
  }

  // ── Two captions and the search words ──
  var PNC = {};   // post key → {full, short, on, cari}: until the post is closed
  function pnCaps(p, r) { if (r.short || r.cari) PNC[p.key] = { full: r.caption, short: r.short || '', on: 'full', cari: r.cari || [] }; else delete PNC[p.key]; pnCapDraw(); }
  function pnCapDraw() {
    var b = $('e-caps'), c = E && PNC[E.p.key]; if (!b) return;
    var low = c ? String(E.d.caption).toLowerCase() : '', cari = c ? c.cari.filter(function (x) { return low.indexOf(x) !== -1; }) : [], to = c && c.on === 'full' ? 'short' : 'full';
    b.hidden = !c || !(c.short || cari.length); if (b.hidden) { b.innerHTML = ''; return; }
    b.innerHTML = (c.short ? '<button type="button" class="row" data-act="pn-cap">' + icon('again', 20) + '<span class="grow"><span class="t6">' + (to === 'short' ? 'Pakai versi pendek' : 'Pakai versi lengkap') + '</span><span class="sub id-t">' + esc(c[to].split('\n\nSumber')[0]) + '</span></span></button>' : '') +
      (cari.length ? '<div class="row"><span class="grow"><span class="sub">Kata pencarian di caption</span><span class="t6">' + esc(cari.join(', ')) + '</span></span></div>' : '');
  }
  function pnCapSwap() { var c = E && PNC[E.p.key]; if (!c || !c.short) return; c[c.on] = E.d.caption; c.on = c.on === 'full' ? 'short' : 'full'; patch(E.p, { caption: c[c.on] }); pnCapDraw(); drawMarks(); }

  // ── Simpler words on one slide ──
  function pnCanEasy(p, m) { return /^s-(?!result|move)/.test(m.tpl || '') && S.ai.indexOf('carousel') !== -1 && (owner() || p.status !== 'terbit'); }
  function pnMe(d) { return { layout: d.tpl.slice(2), look: d.look, headline: d.f.title || '', hand: d.f.hand || '', body: d.f.body || '', joke: d.f.joke || '', points: POSTER.points(d.f), source: d.f.source || '' }; }
  function pnWords(x) { return esc([x.headline, x.body, x.points.join('\n')].filter(Boolean).join('\n')); }
  function pnDesign(m) { return call('kontenMediaGet', nowId(m.id), 'poster').then(function (r) { var d = POSTER.tidy(r.design); if (!d) throw new Error('Slide ini tidak ditemukan.'); return d; }); }
  function pnEasy(x) {
    var p = x.p, d = live(p), o = { title: 'Kata lebih mudah', easy: { p: p, m: x.m }, body: '<div class="sheet-body" id="pn-easy" aria-live="polite">' + skel(2) + '</div>', foot: '<button type="button" class="btn primary" data-act="pn-easy1" id="pn-easy1" disabled>Menulis…</button>' };
    openLayer(o);
    (p.busy || Promise.resolve()).then(function () { return pnDesign(x.m); }).then(function (g) {
      o.easy.was = pnMe(g); return call('kontenAiWrite', 'mudah', { id: p.id, kind: kindOf(d), title: d.title, answers: d.answers, slides: [o.easy.was], index: 0 });
    }).then(function (r) {
      var b = $('pn-easy'); if (!b || !top() || top().o !== o) return;
      var go = $('pn-easy1'); if (r.same) { b.innerHTML = '<div class="card"><div class="capt">' + pnWords(o.easy.was) + '</div></div><div class="sub" style="margin:12px 4px">Sudah mudah. Tidak ada yang perlu diganti.</div>'; go.textContent = 'Tutup'; go.setAttribute('data-act', 'close'); go.disabled = false; return; }
      o.easy.to = r; go.textContent = 'Pakai'; go.disabled = false;
      b.innerHTML = h2('Sebelum') + '<div class="card"><div class="capt">' + pnWords(o.easy.was) + '</div></div>' + h2('Sesudah', 'mudah') + '<div class="card"><div class="capt" id="pn-to">' + pnWords(r) + '</div>' + (r.cek.length ? '<div class="issue">Tanpa riset: ' + esc(r.cek.map(function (c) { return c.text; }).join(' ')) + '</div>' : '') + (r.issues || []).map(function (t) { return '<div class="issue">' + esc(t) + '</div>'; }).join('') + '</div>';
    }, function (e) { if (top() && top().o === o) back(function () { toast(e.message, 'bad'); }); });
  }
  /** Marks follow their line to its new words: only proof or the owner takes a mark away. was, to = the slide before and after. */
  function pnCek(cek, was, to) {
    var out = (cek || []).map(function (c) { var i = was.points.indexOf(c.text), t = c.f === 'points' ? (i < 0 ? '' : to.points[i]) : c.f === 'title' ? to.headline : to.body; return t ? Object.assign({}, c, { text: t }) : null; }).filter(Boolean);
    (to.cek || []).forEach(function (c) { if (!out.some(function (y) { return y.f === c.f && y.text === c.text; })) out.push(c); });
    return out;
  }
  function pnEasyGo(el) {
    var t = top(), y = t.o.easy, p = y.p, to = y.to; if (!to) return; el.disabled = true; el.textContent = 'Menggambar…';
    p.busy = (p.busy || Promise.resolve()).then(function () {
      return pnDesign(y.m).then(function (d) {
        return Promise.all([designImg(d), POSTER.fonts()]).then(function (q) {
          if ((d.pic || d.screen) && !q[0]) throw new Error('Gambar di slide ini sudah dihapus. Pilih gambar lain dulu.');
          d.cek = pnCek(d.cek, pnMe(d), to); if ('title' in d.f) d.f.title = to.headline; if ('body' in d.f) d.f.body = to.body; if ('points' in d.f && to.points.length) d.f.points = to.points.join('\n');
          var f = asMedia({ d: d, im: q[0], mid: y.m.id });
          return mediaPut(p, f).then(function (r) { IMG[r.added] = Promise.resolve(f.data); merge(p, r); p.media.forEach(function (m) { if (m.id === r.added) m.thumb = f.thumb; }); });
        });
      });
    });
    p.busy.then(function () { remember(); render(); refreshLayers(p.key); drawMarks(); if (top() === t) markDone(function () { toast('Slide diganti.'); }); }, function (e) { p.busy = null; el.disabled = false; el.textContent = 'Pakai'; toast(e.message, 'bad'); });
  }

  // ── The sceptic ──
  function pnDoubt() {
    var p = E.p, o = { title: 'Cek skeptis', cls: 'tall', body: '<div class="sheet-body" id="pn-doubt" aria-live="polite">' + skel(3) + '</div>', doubt: [] }; openLayer(o);
    stored(p).then(function (id) { return (p.busy || Promise.resolve()).then(function () { var d = live(p); return call('kontenAiWrite', 'kritik', { id: id, kind: kindOf(d), title: d.title, idea: d.idea, pillar: d.pillar, answers: d.answers, caption: d.caption, threads: d.threads }); }); }).then(function (r) {
      var b = $('pn-doubt'); if (!b || !top() || top().o !== o) return; o.doubt = r.points;
      var copy = function (i, f, t) { return '<button type="button" class="row" data-act="pn-copy" data-k="' + i + '" data-v="' + f + '">' + icon('copy', 20) + '<span class="grow"><span class="sub">' + t + '</span><span class="t6">' + esc(r.points[i][f]) + '</span></span></button>'; };
      b.innerHTML = r.points.map(function (x, i) {
        return h2('Poin ' + (i + 1), i ? '' : 'skeptis') + '<div class="card"><div class="capt"><b>' + esc(x.doubt) + '</b>' + (x.line ? '\n<span class="sub">Soal: ' + esc(x.line) + '</span>' : '') + '</div>' + (x.answer ? copy(i, 'answer', 'Jawaban' + (x.by ? ' · ' + esc(x.by) : '')) : '<div class="issue">Riset di post ini belum menjawabnya.</div>') + (x.fix ? copy(i, 'fix', 'Kalimat yang lebih aman') : '') + '</div>';
      }).join('') + (r.issues || []).map(function (t) { return '<div class="sub" style="margin:12px 4px">' + esc(t) + '</div>'; }).join('');
    }, function (e) { if (top() && top().o === o) back(function () { toast(e.message, 'bad'); }); else toast(e.message, 'bad'); });
  }

  // ── A description per picture, from the words on the slide ──
  var PNK = { number: 'Angka besar', list: 'Daftar', vs: 'Perbandingan', table: 'Tabel', chart: 'Grafik batang', step: 'Tangga', pick: 'Pilihan', study: 'Hasil riset', chat: 'Percakapan chat', phone: 'Layar HP' };
  /** pics = names of the library pictures and app screens in it. Only what is written on the slide, nothing about what a picture looks like. */
  function pnAlt(d, pics) {
    var f = d.f || {}, lay = String(d.tpl).replace(/^s-/, ''), flat = function (t) { return String(t || '').replace(/\s+/g, ' ').trim(); }, end = function (t) { t = t.charAt(0).toUpperCase() + t.slice(1); return !t ? '' : /[.?!…]$/.test(t) ? t : t + '.'; }, all = /^s-/.test(d.tpl);
    var pts = String(f.points || '').split('\n').map(function (x) { return flat(x.replace(/\*/g, '').replace(/\s*\|\s*/g, ', ')); }).filter(Boolean).join('; ');
    var words = all ? [flat(f.title), flat(f.body), pts, flat(f.hand), flat(f.joke)] : Object.keys(f).filter(function (k) { return !/^(nomor|link|kanan)$/.test(k); }).map(function (k) { return flat(String(f[k] || '').split('\n').join(', ')); });
    words = words.filter(Boolean).map(end).join(' '); if (!words) return '';
    var names = (pics || []).map(function (n) { return flat(n).replace(/[\s_-]*\d+$/, ''); }).filter(function (n, i, l) { return n && !/^(?:img|dsc|pxl|foto|meme|potongan|screenshot|whatsapp image|image)?[\s_\d.-]*$/i.test(n) && l.indexOf(n) === i; });
    return ((all && PNK[lay] ? PNK[lay] + '. ' : '') + words + (names.length ? ' Gambar: ' + names.join(', ') + '.' : '') + (f.source && all ? ' ' + end('Sumber: ' + flat(f.source).replace(/^sumber\s*:\s*/i, '')) : '')).slice(0, 600);
  }
  function pnAltName(d) { var n = (PL || []).filter(function (x) { return x.id === d.pic; })[0], s = [d.screen, d.screen2].map(function (k) { var x = k && LAYAR.get(k); return x ? 'layar ' + x.name : ''; }); return [d.pic && n ? n.name : ''].concat(s).filter(Boolean); }
  function pnAltOpen(p) {
    var o = { title: 'Deskripsi gambar', cls: 'tall', alts: [], body: '<div class="sheet-body">' + h2('Satu per gambar', 'alt') + '<div id="pn-alts">' + skel(3) + '</div></div>' }; openLayer(o);
    (p.busy || Promise.resolve()).then(function () { return Promise.all(p.media.map(function (m) { return m.poster ? call('kontenMediaGet', nowId(m.id), 'poster').then(function (r) { return POSTER.tidy(r.design); }) : null; })); }).then(function (l) {
      var need = l.some(function (d) { return d && d.pic; }); return (need && !PL ? call('kontenPics').then(function (x) { PL = x; }, function () {}) : Promise.resolve()).then(function () { return l; });
    }).then(function (l) {
      var b = $('pn-alts'); if (!b || !top() || top().o !== o) return;
      o.alts = l.map(function (d) { return d ? pnAlt(d, pnAltName(d)) : ''; });
      b.innerHTML = '<div class="card">' + o.alts.map(function (t, i) { return t ? '<button type="button" class="row" data-act="pn-alt1" data-k="' + i + '" aria-label="Salin deskripsi gambar ' + (i + 1) + '"><span class="grow"><span class="sub">Gambar ' + (i + 1) + '</span><span class="capt" style="display:block;padding:2px 0 0">' + esc(t) + '</span></span>' + icon('copy', 20) + '</button>' : '<div class="row"><span class="grow"><span class="sub">Gambar ' + (i + 1) + '</span><span class="t6">Gambar unggahan: tulis sendiri di Instagram.</span></span></div>'; }).join('') + '</div>';
    }, function (e) { if (top() && top().o === o) back(function () { toast(e.message, 'bad'); }); });
  }

  function pnClick(a, el, k, val) {
    var l = top(), say = function (ok) { toast(ok ? 'Tersalin.' : 'Belum bisa menyalin.', ok ? '' : 'bad'); };
    switch (a) {
      case 'pn-hooks': pnHooks(); break;
      case 'pn-hook': pnHook(k); break;
      case 'pn-pakai': { var t = $('pn-topik').value.trim(), x = l.o.pola; if (!t) { toast('Tulis dulu topiknya.', 'bad'); break; } idStart({ kind: x.kind, title: nameOf(t), idea: t, pnPola: x.hook }, '', 'carousel'); break; }
      case 'pn-cap': pnCapSwap(); break;
      case 'pn-mudah': nowPic(l.o.pic); pnEasy(l.o.pic); break;
      case 'pn-easy1': pnEasyGo(el); break;
      case 'pn-skeptis': pnDoubt(); break;
      case 'pn-alts': pnAltOpen(G.p); break;
      case 'pn-alt1': copyText(l.o.alts[Number(k)]).then(say); break;
      case 'pn-copy': copyText(l.o.doubt[Number(k)][val]).then(say); break;
      default: return false;
    }
    return true;
  }

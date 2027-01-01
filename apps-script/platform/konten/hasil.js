  // ── Results and what works (T-3956, T-3957, docs/konten/README.md) ──────────────────────────────────────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. The numbers are typed by hand (V6);
  // the server compares them (rules.js works), this file only draws. S.hasil = {due: [post ids], works} for the owner.
  Object.assign(HELP, {
    hasil: 'Buka Insight atau Statistik post di aplikasinya, lalu salin angkanya. Yang tidak ada, kosongkan. Di Threads, Bagikan = posting ulang, kutipan dan bagikan.',
    jalan: 'Dihitung dari simpan dan bagikan per tayangan (Threads: komentar dan bagikan), dibanding post tengahmu sendiri di jaringan yang sama. 1,5× = satu setengah kali biasanya. Butuh minimal 5 post per kelompok. Ini petunjuk, bukan bukti sebab.',
  });
  var RG = { hook: ['Hook', function (k) { return HK[k]; }], pillar: ['Pilar', function (k) { return (R.PILLARS[k] || [k])[0]; }], kind: ['Jenis', function (k) { return (R.KINDS[k] || [k])[0]; }], formula: ['Formula', function (k) { var f = FORMULA.get(k, S.formulas); return f ? f.name : 'Formula lama'; }], hour: ['Jam posting', function (k) { return R.BANDS[k] || k; }] };
  var RG1 = ['hook', 'formula', 'hour'], RG2 = ['hook', 'formula', 'hour', 'pillar', 'kind'];   // on the home screen; in the sheet
  function hsX(x) { return (Math.round(x * 10) / 10).toLocaleString('id-ID') + '×'; }

  function hsDue() {
    var l = (S.hasil && S.hasil.due || []).map(function (id) { return (S.posts || []).filter(function (p) { return p.id === id && p.status === 'terbit'; })[0]; }).filter(Boolean).slice(0, 3);
    return l.length ? h2('Isi hasil', 'hasil') + '<div class="card">' + l.map(function (p) { return '<button type="button" class="row" data-act="hs-open" data-k="' + esc(p.key) + '">' + pic(p) + '<span class="grow"><span class="t">' + esc(p.title) + '</span><span class="sub">' + esc([when(p), nets(p)].filter(Boolean).join(' · ')) + '</span></span>' + chev() + '</button>'; }).join('') + '</div>' : '';
  }
  function hsHome() {
    var w = S.hasil && S.hasil.works; if (!w || !w.n) return '';
    return h2('Yang berhasil', 'jalan') + '<div class="card">' + RG1.map(function (g) {
      var b = R.winner(w.groups[g]);
      return '<button type="button" class="row" data-act="hs-works"><span class="grow"><span class="sub">' + RG[g][0] + (b.x ? ' · ' + hsX(b.x) + ' dari ' + esc(RG[g][1](b.over)) : '') + '</span><span class="t">' + (b.key ? esc(RG[g][1](b.key)) : b.same ? 'Hampir sama' : 'Belum cukup data') + '</span></span>' + chev() + '</button>';
    }).join('') + '</div>';
  }
  function hsWorks() {
    var w = S.hasil.works;
    openLayer({ title: 'Yang berhasil', body: '<div class="sheet-body">' + RG2.map(function (g, i) {
      var l = w.groups[g], max = Math.max.apply(null, l.map(function (x) { return x.x || 0; }).concat(1));
      return h2(RG[g][0], i ? '' : 'jalan') + '<div class="card pad">' + (l.length ? l.map(function (x) {
        return '<div class="meter"><div class="mh"><span>' + esc(RG[g][1](x.key)) + '</span><span class="num">' + (x.x == null ? x.n + ' dari ' + w.need + ' post' : hsX(x.x)) + '</span></div>' + (x.x == null ? '' : '<div class="bar"><i style="width:' + Math.round(x.x / max * 100) + '%"></i></div>') + '</div>';
      }).join('') : '<div class="sub">Belum ada.</div>') + '</div>';
    }).join('') + (w.best.length ? h2('Post terbaikmu') + '<div class="card">' + w.best.slice(0, 3).map(function (x) { return '<button type="button" class="row" data-act="id-best" data-k="' + x.id + '"><span class="grow"><span class="t">' + esc(x.hook || x.title) + '</span>' + (x.hook && x.hook !== x.title ? '<span class="sub">' + esc(x.title) + '</span>' : '') + '</span><b class="num">' + hsX(x.x) + '</b>' + icon('again', 20) + '</button>'; }).join('') + '</div>' : '') + '</div>' });
  }
  function hsOpen(p) {
    var due = (S.hasil && S.hasil.due || []).indexOf(p.id) !== -1;
    openLayer({ title: 'Hasil', hs: p, body: '<div class="sheet-body" id="hs-box">' + (due ? hsForm(p, {}) : skel(2)) + '</div>',
      foot: (due ? '<button type="button" class="btn ghost" data-act="hs-skip">Lewati</button>' : '') + '<button type="button" class="btn primary" data-act="hs-save" id="hs-save"' + (due ? '' : ' disabled') + '>Simpan</button>',
      after: function () { if (due) return; call('kontenResult', p.id).then(function (d) { if (!$('hs-box') || top().o.hs !== p) return; $('hs-box').innerHTML = hsForm(p, d.rows); $('hs-save').disabled = false; }, function (e) { toast(e.message, 'bad'); }); } });
  }
  /** A network that was switched off later still shows when it has numbers. */
  function hsForm(p, rows) {
    return '<div class="h2">' + esc(p.title) + helpBtn('hasil', 'hasil') + '</div>' + tipBox('hasil') + R.ORDER.filter(function (k) { return p.networks.indexOf(k) !== -1 || rows[k]; }).map(function (k) {
      return h2(R.NETS[k].name) + '<div class="form"><div class="grid2">' + R.RESULT[k].map(function (c) { var v = rows[k] && rows[k][c]; return fld(R.COUNTS[c], '<input class="in" data-r="' + k + '.' + c + '" inputmode="numeric" autocomplete="off" maxlength="14" value="' + (v == null ? '' : nf(v)) + '">'); }).join('') + '</div></div>';
    }).join('');
  }
  function hsClick(a, el, k) {
    var l = top(), p = l && l.o.hs, got = function (d) { S.hasil = d; remember(); if (top() === l) back(); render(); };
    switch (a) {
      case 'hs-open': hsOpen(byKey(k)); break;
      case 'hs-works': hsWorks(); break;
      case 'hs-save': {
        var q = {}, bad = null; l.el.querySelectorAll('[data-r]').forEach(function (i) { var x = i.getAttribute('data-r').split('.'); (q[x[0]] = q[x[0]] || {})[x[1]] = i.value; if (!bad && isNaN(R.count(i.value))) bad = i; });
        if (bad) { toast('Isi dengan angka saja.', 'bad'); bad.focus(); break; }
        el.disabled = true; el.textContent = 'Menyimpan…';
        call('kontenResultSave', p.id, q).then(function (d) { got(d); toast('Hasil disimpan.'); }, function (e) { el.disabled = false; el.textContent = 'Simpan'; toast(e.message, 'bad'); }); break; }
      case 'hs-skip': el.disabled = true; call('kontenResultSkip', p.id).then(function (d) { got(d); toast('Dilewati. Masih bisa diisi dari postnya.'); }, function (e) { el.disabled = false; toast(e.message, 'bad'); }); break;
      default: return false;
    }
    return true;
  }

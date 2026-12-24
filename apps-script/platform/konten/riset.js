  // ── Riset (T-3656, docs/konten/README.md): the paper database ───────────────────────────────────────────────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. Server: adapters/konten.js kontenPaper*.
  Object.assign(HELP, {
    datariset: 'Panduan resmi, tinjauan sistematis dan meta-analisis yang sudah dicek. AI mencari di sini dulu, dan riset kuat yang AI temukan ikut tersimpan. Kuat = panduan resmi, Cochrane, atau 10 studi ke atas. Sedang = 5 sampai 9 studi. Lemah = kurang dari itu atau studinya kurang baik.',
    tambahriset: 'Tempel link DOI atau PubMed untuk menambah satu riset. Tulis pertanyaan untuk mencari di Europe PMC; hanya riset yang kuat yang disimpan.',
  });
  var RTYPE = { panduan: 'Panduan resmi', cochrane: 'Tinjauan Cochrane', meta: 'Meta-analisis', tinjauan: 'Tinjauan sistematis', ulasan: 'Ulasan', studi: 'Satu studi' };
  var RS = { list: null, at: 0, err: '', busy: false, hits: null, st: { q: '', topic: '' } };   // hits = {t, ids}: what the last search or link gave

  function rsLoad(force) {
    if (!force && RS.list && Date.now() - RS.at < 300e3) return;
    RS.at = Date.now();
    call('kontenPapers').then(function (d) { RS.list = d.papers; RS.err = ''; rsAll(); }, function (e) { RS.at = 0; RS.err = e.message; if (RS.list) toast(e.message, 'bad'); rsAll(); });
  }
  function rsAll() { document.querySelectorAll('.rs').forEach(rsDraw); }
  function rsPaper(id) { return (RS.list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function rsTag(x) { return '<span class="tag' + (x.strength === 'kuat' ? ' fill' : x.strength === 'lemah' ? ' mut' : '') + '">' + esc(x.strength.charAt(0).toUpperCase() + x.strength.slice(1)) + '</span>'; }
  function rsRow(x) {
    return '<button type="button" class="row" data-act="rs-open" data-k="' + esc(x.id) + '"><span class="grow"><span class="t6">' + esc(x.answer) + '</span><span class="rs-m">' + rsTag(x) + '<span class="sub">' + esc([RTYPE[x.type], x.by + ' ' + x.year, x.studies ? x.studies + '\u00a0studi' : ''].filter(Boolean).join(' · ')) + '</span></span></span></button>';
  }
  function rsHtml(st) {
    return '<div class="rs"><div class="rs-bar' + (st.pick ? ' pick' : '') + '"><input class="in" type="search" data-rs="q" maxlength="300" autocomplete="off" aria-label="Cari riset" placeholder="Cari, misalnya kreatin" value="' + esc(st.q) + '"><select class="in" data-rs="topic" aria-label="Topik">' +
      opts([['', 'Semua topik']].concat(Object.keys(R.TOPICS).map(function (k) { return [k, R.TOPICS[k]]; })), st.topic) + '</select>' + (st.pick ? '' : helpBtn('datariset', 'database riset')) + '</div>' + (st.pick ? '' : tipBox('datariset')) + '<div class="rs-list"></div></div>';
  }
  function rsFind(st) {
    var w = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    return RS.list.filter(function (x) {
      if (st.topic && x.topic !== st.topic) return false;
      var t = [x.answer, x.title, x.by, x.year, x.journal, x.id, R.TOPICS[x.topic]].join(' ').toLowerCase();
      return w.every(function (y) { return t.indexOf(y) !== -1; });
    });
  }
  function rsDraw(el) {
    var st = el.st, box = el.querySelector('.rs-list'); if (!st) return;
    if (!RS.list) { box.innerHTML = RS.err ? '<div class="card"><div class="empty">' + esc(RS.err) + '</div><button type="button" class="row" data-act="rs-again">' + icon('again', 20) + '<span class="grow t6">Coba lagi</span></button></div>' : skel(3); return; }
    var all = rsFind(st), plain = !st.q.trim() && !st.topic, card = function (t, l, more) { return h2(t) + '<div class="card">' + l.map(rsRow).join('') + (more || '') + '</div>'; }, h = '';
    if (plain) {
      var hits = RS.hits && RS.list.filter(function (x) { return RS.hits.ids.indexOf(x.id) !== -1; });
      if (hits && hits.length) h += card(RS.hits.t, hits);
      // Two columns of about the same height on a wide screen; three papers per topic, the rest one tap away.
      var cols = [['', 0], ['', 0]];
      Object.keys(R.TOPICS).forEach(function (k) {
        var l = all.filter(function (x) { return x.topic === k; }); if (!l.length) return;
        var c = cols[0][1] <= cols[1][1] ? cols[0] : cols[1];
        c[0] += card(R.TOPICS[k], l.slice(0, 3), l.length > 3 ? '<button type="button" class="row" data-act="rs-topic" data-v="' + k + '"><span class="grow t6">Semua ' + l.length + ' riset</span>' + chev() + '</button>' : ''); c[1] += Math.min(l.length, 4) + 1;
      });
      h += '<div class="cols">' + cols.map(function (c) { return '<div class="col">' + c[0] + '</div>'; }).join('') + '</div>';
    } else {
      h = (all.length ? '<div class="card rs-res">' + all.map(rsRow).join('') + '</div>' : st.q.trim() ? '' : '<div class="card"><div class="empty">Belum ada riset di topik ini.</div></div>') +
        (st.q.trim().length > 2 ? '<div class="card" style="margin-top:12px">' + (all.length ? '' : '<div class="empty">Belum ada di database.</div>') + '<button type="button" class="row" data-act="rs-hunt"' + (RS.busy ? ' disabled' : '') + '>' + icon('again', 20) + '<span class="grow t6">' + (RS.busy ? 'Mencari…' : 'Cari di jurnal: ' + esc(st.q.trim())) + '</span></button></div>' : '');
    }
    box.innerHTML = h;
  }
  function viewRiset() { return rsHtml(RS.st); }
  function rsBind(root, st) { var el = root.querySelector('.rs'); el.st = st; rsDraw(el); rsLoad(); }

  /** A link or a question → the server reads or searches; the list then shows what came of it. */
  function rsAdd(text) {
    if (RS.busy) return Promise.reject(new Error('Tunggu sebentar.'));
    RS.busy = true; rsAll();
    return call('kontenPaperNew', text).then(function (r) {
      RS.busy = false; RS.list = r.papers; RS.at = Date.now();
      if (r.ids.length) RS.hits = { t: r.had ? 'Sudah ada di database' : 'Hasil pencarian', ids: r.ids };
      return r;
    }, function (e) { RS.busy = false; rsAll(); throw e; });
  }
  function rsNew() {
    if (!S.ai.length) { toast('Belum ada kunci AI yang siap.', 'bad'); return; }
    openLayer({ title: 'Tambah riset', body: '<div class="sheet-body">' + h2('Link atau pertanyaan', 'tambahriset') + '<div class="form"><textarea class="in" id="rs-new" rows="3" maxlength="400" aria-label="Link atau pertanyaan" placeholder="https://doi.org/… atau: apakah kreatin aman?"></textarea></div></div>',
      foot: '<button type="button" class="btn primary" data-act="rs-save">Tambah</button>' });
  }
  function rsOpen(x, st) {
    var li = function (k, v) { return v ? '<div class="row"><span class="grow sub">' + k + '</span><span class="t6 rs-v">' + esc(v) + '</span></div>' : ''; };
    openLayer({ title: 'Riset', cls: 'wide', paper: x, pickFor: st && st.pick, body: '<div class="sheet-body"><div class="two"><div><div class="card pad"><div class="rs-a">' + esc(x.answer) + '</div>' + rsTag(x) + '</div>' +
      '<div class="card" style="margin-top:12px">' + li('Jenis', RTYPE[x.type]) + li('Studi digabung', x.studies ? nf(x.studies) : '') + li('Penulis', x.by) + li('Terbit', x.journal + ' ' + x.year) + li('Bisa dibaca', x.open ? 'Artikel lengkap' : 'Ringkasan') + '</div></div>' +
      '<div>' + h2('Kalimat aslinya') + '<div class="card pad"><b class="rs-t">' + esc(x.title) + '</b>' + x.quotes.map(function (q) { return '<p class="rs-q" lang="en">' + esc(q) + '</p>'; }).join('') + '</div>' +
      (owner() && !(st && st.pick) ? '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="rs-del">' + icon('trash', 20) + '<span class="grow t6">Hapus dari database</span></button></div>' : '') + '</div></div></div>',
    foot: '<a class="btn ghost" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">Buka jurnal</a><button type="button" class="btn primary" data-act="rs-use">' + (st && st.pick ? 'Pakai' : 'Buat post') + '</button>' });
  }
  /** From the AI writer: choose a paper from the database for this post. */
  function rsPick() {
    var st = { q: '', topic: '', pick: E.p };
    openLayer({ title: 'Pilih riset', cls: 'wide', body: '<div class="sheet-body">' + rsHtml(st) + '</div>', after: function (el) { rsBind(el, st); } });
  }
  function rsUse(l, el) {
    var x = l.o.paper, p = l.o.pickFor;
    if (p) {
      el.disabled = true;
      stored(p).then(function (id) { return call('kontenPaperUse', id, x.id); }).then(function (r) { merge(p, r); back(drawAi, 2); }, function (e) { el.disabled = false; toast(e.message, 'bad'); });
      return;
    }
    // A new coach post about this paper: the paper is on, the AI writer opens with its idea.
    back(function () {
      var n = blank('', 'coach'); n.idea = x.answer; n.title = x.answer.slice(0, 80).replace(/\s+\S*$/, function (s) { return x.answer.length > 80 ? '' : s; });
      openPost(n); var q = E.p;
      stored(q).then(function (id) { return call('kontenPaperUse', id, x.id); }).then(function (r) { merge(q, r); if (E && E.p === q && top().o.key === q.key && S.ai.length) openAi(q, true); }, function (e) { toast(e.message, 'bad'); });
    });
  }
  function rsClick(a, el, k, val) {
    var w = el.closest('.rs'), st = w && w.st, l = top();
    switch (a) {
      case 'rs-open': rsOpen(rsPaper(k), st); break;
      case 'rs-again': RS.err = ''; rsAll(); rsLoad(true); break;
      case 'rs-topic': st.topic = val; w.querySelector('[data-rs="topic"]').value = val; rsDraw(w); w.scrollIntoView({ block: 'nearest' }); if (!l) window.scrollTo(0, 0); break;
      case 'rs-hunt': rsAdd(st.q.trim()).then(function (r) { if (r.ids.length) { st.q = ''; st.topic = ''; w.querySelector('[data-rs="q"]').value = ''; w.querySelector('[data-rs="topic"]').value = ''; } else toast('Tidak ada riset yang kuat untuk ini.'); rsAll(); }, function (e) { toast(e.message, 'bad'); }); break;
      case 'rs-save': { var t = $('rs-new').value.trim(); if (!t) { toast('Tempel link atau tulis pertanyaan.', 'bad'); break; } el.disabled = true; el.textContent = 'Membaca riset…';
        rsAdd(t).then(function (r) { if (!r.ids.length) { el.disabled = false; el.textContent = 'Tambah'; toast('Tidak ada riset yang kuat untuk ini.'); rsAll(); return; } RS.st.q = ''; RS.st.topic = ''; if (top() === l) back(function () { render(); toast(r.had ? 'Sudah ada di database.' : r.ids.length + ' riset siap dipakai.'); }); else render(); },
          function (e) { el.disabled = false; el.textContent = 'Tambah'; toast(e.message, 'bad'); }); break; }
      case 'rs-use': rsUse(l, el); break;
      case 'rs-del': { if (!confirmed('rs')) { toast('Ketuk Hapus lagi untuk menghapus riset ini.'); break; } var id = l.o.paper.id; RS.list = RS.list.filter(function (x) { return x.id !== id; }); back(rsAll);
        call('kontenPaperRemove', id).then(function (d) { RS.list = d.papers; toast('Riset dihapus.'); rsAll(); }, function (e) { toast(e.message, 'bad'); rsLoad(true); }); break; }
      default: return false;
    }
    return true;
  }
  document.addEventListener('input', function (ev) { var k = ev.target.getAttribute('data-rs'), w = k && ev.target.closest('.rs'); if (w) { w.st[k] = ev.target.value; rsDraw(w); } });


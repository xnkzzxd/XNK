  // ── Planning and reuse: all slides at once, seasons, tips, earlier versions, voice, other shapes (T-4065…T-4078) ───
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above; names start with rc. RENCANA = rencana-data.js.
  Object.assign(IC, { mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', past: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2' });
  Object.assign(HELP, {
    semuaslide: 'Hanya slide yang kamu ubah yang digambar ulang. Gaya dan gambarnya tetap. Kolom yang kosong ada di Ubah slide.',
    musim: 'Muncul dari dua minggu sebelumnya. Tanggal Ramadan dan Lebaran bisa bergeser satu hari, tunggu pengumuman resmi.',
    versi: 'Teks dan desain slide sebelum diganti, paling banyak 10. Slide digambar lagi dari desainnya. Gambar yang kamu unggah tetap ada, tapi yang sudah dihapus tidak bisa kembali.',
    tipssemua: 'Tips dibaca klien SEMUA coach di XNK. Jadi jangan ada cerita "aku", nama layananmu, ajakan atau harga. Tips baru tampil setelah kamu ketuk Terbitkan.',
    suara: 'Suaramu dikirim browser ke Google (di Edge: Microsoft) untuk diubah jadi teks. Kami hanya menyimpan teksnya.',
    bentuk: 'Digambar ulang dari teks slide ini, jadi tidak ada yang terpotong. Post-nya tidak berubah.',
  });
  function rcRow(act, ic, t, more) { return '<button type="button" class="row" data-act="' + act + '"' + (more || '') + '>' + icon(ic, 20) + '<span class="grow t6">' + t + '</span>' + chev() + '</button>'; }
  function rcSlides(p) { return p.media.filter(function (m) { return m.poster && /^s-/.test(m.tpl) && (m.tpl !== 's-result' || owner()); }); }
  /** Both places for these rows in an open post; only written when they change, so a tap is never lost. */
  function rcDraw(p) {
    [['rc-pics', rcPics(p)], ['rc-status', rcStatus(p)]].forEach(function (x) { var b = $(x[0]); if (b && b.rcHtml !== x[1]) { b.rcHtml = x[1]; b.innerHTML = x[1]; } });
  }
  function rcLocked(p) { return !owner() && p.status === 'terbit'; }
  /** The row under the pictures of an open post. */
  function rcPics(p) { return rcSlides(p).length > 1 && !rcLocked(p) ? '<div class="card" style="margin-top:12px">' + rcRow('rc-all', 'edit', 'Ubah teks semua slide') + '</div>' : ''; }
  /** The rows under the status of an open post. */
  function rcStatus(p) {
    var d = live(p), l = (p.id && !rcLocked(p) ? rcRow('rc-vers', 'past', 'Versi sebelumnya') : '') + (p.id && kindOf(d) === 'coach' && (d.status === 'siap' || d.status === 'terbit') && String(d.caption).trim() ? rcRow('rc-tip', 'bulb', 'Jadikan tips di aplikasi') : '');
    return l ? '<div class="card" style="margin-top:12px">' + l + '</div>' : '';
  }
  function rcDesign(id) { id = nowId(id); return call('kontenMediaGet', id, 'design').then(function (r) { var d = POSTER.tidy(r.design); if (!d) throw new Error('Desain slide ini tidak ditemukan.'); return d; }); }
  function rcAfter(p) { remember(); render(); refreshLayers(p.key); drawMarks(); }

  // ── All slides at once (T-4065) ──
  var RCA = null;   // {p, l: [{id, n, d, was: {field: text}}], busy, saved}
  function rcAll(p, again) {
    var a = RCA = again || { p: p, l: null };
    openLayer({ title: 'Teks semua slide', cls: 'wide tall', body: '<div class="sheet-body"><div class="h2" style="margin-top:0">' + rcSlides(p).length + ' slide' + helpBtn('semuaslide', 'teks semua slide') + '</div>' + tipBox('semuaslide') + '<div id="rc-all">' + skel(2) + '</div></div>',
      foot: '<button type="button" class="btn ghost" data-act="close">Batal</button><button type="button" class="btn primary" data-act="rc-all-go" id="rc-go">Simpan</button>',
      after: function () {
        if (a.l) { rcAllDraw(a); return; }
        $('rc-go').disabled = true;
        (p.busy || Promise.resolve()).then(function () { return Promise.all(rcSlides(p).map(function (m) { return rcDesign(m.id).then(function (d) { return { id: m.id, n: p.media.indexOf(m) + 1, d: d, was: Object.assign({}, d.f) }; }); })); })
          .then(function (l) { a.l = l; if (RCA === a) rcAllDraw(a); }, function (e) { if (RCA === a) $('rc-all').innerHTML = '<div class="card"><div class="empty">' + esc(e.message) + '</div></div>'; });
      },
      closed: function () { RCA = null; if (!a.saved && !a.busy && rcChanged(a).length) setTimeout(function () { toast('Teks slide belum disimpan.', '', { label: 'Buka lagi', fn: function () { rcAll(p, a); } }); }, 0); } });
  }
  function rcChanged(a) { return (a.l || []).filter(function (x) { return Object.keys(x.was).some(function (k) { return x.d.f[k] !== x.was[k]; }); }); }
  function rcAllDraw(a) {
    var b = $('rc-all'); if (!b) return; $('rc-go').disabled = false;
    b.innerHTML = a.l.map(function (x, i) {
      var shown = POSTER.fieldsOf(x.d).filter(function (f) { return f[0] === 'title' || x.d.f[f[0]] || x.was[f[0]]; });
      return '<div class="rc-slide"><div class="rc-see"><img alt="Slide ' + x.n + '" data-img="' + esc(nowId(x.id)) + '"></div><div class="form">' + shown.map(function (f) {
        return fld(f[1], '<textarea class="in" rows="' + (f[0] === 'points' ? 4 : 2) + '" data-rc="' + i + '" data-f="' + f[0] + '" maxlength="' + f[4] + '">' + esc(x.d.f[f[0]]) + '</textarea><small class="hint" role="status">' + longSay(x.d, f[0]) + '</small>');
      }).join('') + '</div></div>';
    }).join('');
    fillPics(b);
  }
  function rcInput(el) {
    var x = RCA && RCA.l && RCA.l[Number(el.getAttribute('data-rc'))]; if (!x) return;
    var f = el.getAttribute('data-f'); x.d.f[f] = f === 'points' ? el.value : el.value.replace(/\n{2,}/g, '\n'); el.nextElementSibling.textContent = longSay(x.d, f);
  }
  /** One slide with new words: drawn and stored under a new id; its look, picture and the marks of lines that stayed are kept (asMedia). */
  function rcPut(p, id, d) {
    return Promise.all([designImg(d), POSTER.fonts()]).then(function (y) {
      if ((d.pic || d.screen) && !y[0]) throw new Error('Gambar di slide ini sudah dihapus. Pilih gambar lain dulu.');
      var f = asMedia({ d: d, im: y[0], mid: id });
      return mediaPut(p, f).then(function (r) { IMG[r.added] = Promise.resolve(f.data); merge(p, r); p.media.forEach(function (m) { if (m.id === r.added) m.thumb = f.thumb; }); });
    });
  }
  function rcAllGo() {
    var a = RCA, p = a.p, l = rcChanged(a), b = $('rc-go'), n = 0; if (a.busy) return;
    if (!l.length) { back(); return; }
    if (l.some(function (x) { return 'title' in x.was && x.was.title.trim() && !x.d.f.title.trim(); })) { toast('Ada judul yang kosong.', 'bad'); return; }
    a.busy = true; b.disabled = true;
    p.busy = l.reduce(function (q, x) {
      return q.then(function () { n++; if (b.isConnected) b.textContent = 'Menggambar ' + n + ' dari ' + l.length + '…'; return rcPut(p, x.id, x.d); }).then(function () { x.was = Object.assign({}, x.d.f); });
    }, (p.busy || Promise.resolve())).then(function () {
      a.busy = false; a.saved = true; rcAfter(p); var said = function () { toast(l.length + ' slide diganti.'); }; if (RCA === a) back(said); else said();
    }, function (e) { a.busy = false; rcAfter(p); if (RCA === a) { b.disabled = false; b.textContent = 'Simpan'; } toast(e.message, 'bad'); });
  }

  // ── Seasons (T-4068): a fixed table, so home still opens with its one call ──
  function rcDates(s) { var f = function (d) { return Number(d.slice(8)) + ' ' + BLN[Number(d.slice(5, 7)) - 1]; }; return (s.about ? 'Kira-kira ' : '') + f(s.from) + (s.to !== s.from ? ' – ' + f(s.to) : ''); }
  function rcHome() {
    var s = RENCANA.now(today()); if (!s) return '';
    var l = RENCANA.ideas(s, (S.posts || []).map(function (p) { return p.origin; }));
    return l.length ? h2(s.name, 'musim') + '<div class="card">' + l.map(function (x) { return '<button type="button" class="row" data-act="rc-idea" data-k="' + x.origin + '">' + tile('cal') + '<span class="grow"><span class="t id-t">' + esc(x.text) + '</span><span class="sub">' + esc(R.KINDS[x.kind][0] + ' · ' + rcDates(s)) + '</span></span>' + chev() + '</button>'; }).join('') + '</div>' : '';
  }
  function rcIdea(k) { var s = RENCANA.now(today()), x = s && RENCANA.ideas(s, []).filter(function (y) { return y.origin === k; })[0]; if (x) idStart({ kind: x.kind, title: nameOf(x.text), idea: x.text, origin: x.origin }); }
  function rcDay(d) { var s = RENCANA.on(d); return s ? { cls: ' rc-sea', say: ', ' + s.name } : { cls: '', say: '' }; }
  function rcMonth(ym) { var l = RENCANA.inMonth(ym); return l.length ? h2('Musim', 'musim') + '<div class="card">' + l.map(function (s) { return '<div class="row">' + tile('cal') + '<span class="grow"><span class="t">' + esc(s.name) + '</span><span class="sub">' + esc(rcDates(s)) + '</span></span></div>'; }).join('') + '</div>' : ''; }

  // ── Post → tip (T-4075): a draft in the tip editor (isi.js), published there or not at all ──
  function rcTip(p) {
    var d = live(p), x = RENCANA.tip(Object.assign({}, d, { sources: p.sources })), id = 'isi-post-' + p.id, go2 = function () {
      if ((AP.items || []).some(function (y) { return y.id === id; })) { openIsi('tip', '', id); toast('Tips dari post ini sudah ada.'); return; }
      openIsi('tip', '', '', Object.assign({ tipe: 'tips', untuk: 'klien', url: '', kategori: '', sampai: '' }, x, { id: id }));
    };
    if (AP.items) go2(); else Promise.resolve(appLoad(true)).then(function () { if (AP.items) go2(); else toast(AP.err, 'bad'); });
  }
  /** Next to the draft: who reads it, and the sentences that don't belong there. */
  function rcTipSay(a) {
    if (!/^isi-post-/.test(a.id)) return '';
    var l = RENCANA.personal(a.d);
    return h2('Klien semua coach', 'tipssemua') + '<div class="card" id="rc-tipsay">' + (l.length ? l.slice(0, 6).map(function (t) { return '<div class="row">' + icon('edit', 20) + '<span class="grow"><span class="t6">' + esc(t) + '</span><span class="sub">Cerita atau layananmu sendiri. Ubah atau hapus.</span></span></div>'; }).join('') : '<div class="row">' + icon('check', 20) + '<span class="grow t6">Tidak ada cerita "aku", ajakan atau harga</span></div>') + '</div>';
  }

  // ── Earlier versions (T-4076) ──
  var RCW = { teks: 'Sebelum teks diganti', slide: 'Sebelum slide diganti', kembali: 'Sebelum versi lama dikembalikan' };
  function rcWhen(at) { var s = new Date(Date.parse(at) + 7 * 36e5).toISOString(); return dNice(s.slice(0, 10)) + ' · ' + tm(s.slice(11, 16)); }
  function rcVers(p) {
    var l = null;
    openLayer({ title: 'Versi sebelumnya', rcv: { p: p }, body: '<div class="sheet-body"><div class="h2" style="margin-top:0">10 terakhir' + helpBtn('versi', 'versi sebelumnya') + '</div>' + tipBox('versi') + '<div id="rc-vers">' + skel(1) + '</div></div>', after: function (el) {
      var o = top().o.rcv;
      (p.busy || Promise.resolve()).then(function () { return call('kontenVersions', p.id); }).then(function (r) {
        o.l = l = r; var b = el.querySelector('#rc-vers');
        b.innerHTML = '<div class="card">' + (l.length ? l.map(function (v) { return '<button type="button" class="row" data-act="rc-ver" data-k="' + v.id + '">' + tile('past') + '<span class="grow"><span class="t">' + esc(rcWhen(v.at)) + '</span><span class="sub">' + esc((RCW[v.why] || '') + (v.slides.length ? ' · ' + v.slides.length + ' gambar' : '')) + '</span></span>' + chev() + '</button>'; }).join('') : '<div class="empty">Belum ada yang diganti.</div>') + '</div>';
      }, function (e) { var b = el.querySelector('#rc-vers'); b.innerHTML = '<div class="card"><div class="empty">' + esc(e.message) + '</div></div>'; });
    } });
  }
  function rcVer(id) {
    var o = top().o.rcv, v = o.l.filter(function (x) { return String(x.id) === id; })[0]; if (!v) return;
    var text = function (h, t) { return String(t || '').trim() ? h2(h) + '<div class="card pad rc-old">' + esc(t) + '</div>' : ''; };
    openLayer({ title: rcWhen(v.at), cls: 'wide', rcv: { p: o.p, id: v.id }, body: '<div class="sheet-body">' + (v.slides.length ? h2('Slide') + '<div class="card">' + v.slides.map(function (t, i) { return '<div class="row"><b class="num">' + (i + 1) + '</b><span class="grow t6">' + esc(t || 'Gambar') + '</span></div>'; }).join('') + '</div>' : '') + text('Caption', v.caption) + text('Threads', v.threads) + '</div>',
      foot: '<button type="button" class="btn ghost" data-act="close">Batal</button><button type="button" class="btn primary" data-act="rc-ver-go">Kembalikan</button>' });
  }
  /** What is still on its way (or typed in the open editor) reaches the server first, so it becomes a version too. */
  function rcSaved(p) {
    var e = E && E.p === p && JSON.stringify(E.d) !== E.was; if (!e && !Q[p.key]) return Promise.resolve();
    return new Promise(function (ok, no) {
      (waiters[p.key] = waiters[p.key] || []).push({ ok: ok, no: no });
      if (!e) { flush(); return; }
      if (E.d.status === 'siap' && R.notReady(nowPost())) E.d.status = 'draf';
      put1(p, E.d); E.was = JSON.stringify(E.d);
    });
  }
  function rcVerGo(b) {
    var o = top().o.rcv, p = o.p; b.disabled = true; b.textContent = 'Mengembalikan…';
    rcSaved(p).then(function () { return p.busy; }).then(function () { return call('kontenVersionBack', p.id, o.id); }).then(function (r) {
      merge(p, r.post);
      if (E && E.p === p) { E.d = textOf(p); E.was = JSON.stringify(E.d); ['caption', 'hashtags', 'threads', 'reply'].forEach(function (k) { var i = $('e-' + k); if (i) i.value = E.d[k]; }); drawNets(); drawStatus(); }
      var say = function () { rcAfter(p); toast(r.lost ? r.lost + ' gambar unggahan sudah dihapus dan tidak bisa kembali.' : 'Versi lama kembali.' + (r.rest ? ' Gambar yang kamu unggah ada di belakang.' : '')); };
      if (top() && top().o.rcv === o) back(say, 2); else say();
    }, function (e) { if (b.isConnected) { b.disabled = false; b.textContent = 'Kembalikan'; } toast(e.message, 'bad'); });
  }

  // ── Write by voice (T-4077): only where the browser itself can do it ──
  var RCV = null, RCVK = 'xnkkonten:suara';   // {r: recognition, el: field, b: button}
  function rcHear() {
    var ua = navigator.userAgent, C = window.SpeechRecognition || window.webkitSpeechRecognition;
    return C && /Chrome\//.test(ua) && !/XNKAndroid|; wv\)|Pake|Tauri|Electron/i.test(ua) && !window.XNKFiles && !window.XNKApp && !(('__TAU' + 'RI__') in window) && !(window.chrome && window.chrome.webview) ? C : null;   // elsewhere the microphone of the keyboard works
  }
  /** A microphone under each field for the owner's own story in box. */
  function rcMics(box) {
    if (RCV && !RCV.el.isConnected) rcHush();
    if (!box || !rcHear()) return;
    [].forEach.call(box.querySelectorAll('#a-story, [data-q], #c-said, #q-text'), function (t) {
      var at = t.closest('.fld') || t; if (at.nextElementSibling && at.nextElementSibling.classList.contains('rc-mic')) return;
      at.insertAdjacentHTML('afterend', '<div class="rc-mic"><button type="button" class="btn ghost" data-act="rc-mic" aria-pressed="false">' + icon('mic', 20) + '<span>Bicara</span></button><button type="button" class="help" data-act="rc-why" aria-expanded="false" aria-label="Penjelasan bicara"><i aria-hidden="true">?</i></button></div><div class="tip" hidden>' + esc(HELP.suara) + '</div>');
    });
  }
  function rcHush() { var v = RCV; RCV = null; if (!v) return; try { v.r.stop(); } catch (e) { /* already stopped */ } if (v.b.isConnected) { v.b.setAttribute('aria-pressed', 'false'); v.b.querySelector('span').textContent = 'Bicara'; } }
  function rcMic(b) {
    if (RCV) { var same = RCV.b === b; rcHush(); if (same) return; }
    if (get(RCVK) !== '1') {
      openLayer({ title: 'Bicara', rcmic: b, body: '<div class="sheet-body"><div class="card pad">' + esc(HELP.suara) + '</div></div>', foot: '<button type="button" class="btn ghost" data-act="close">Batal</button><button type="button" class="btn primary" data-act="rc-mic-ok">Setuju, mulai</button>' });
      return;
    }
    var C = rcHear(), f = b.parentNode.previousElementSibling, el = f && (f.matches('textarea') ? f : f.querySelector('textarea')); if (!C || !el) return;
    var r = new C(), v = { r: r, el: el, b: b }; r.lang = 'id-ID'; r.interimResults = false; r.continuous = !/Android/.test(navigator.userAgent);   // on Android one sentence at a time: there it repeats itself
    r.onresult = function (ev) {
      if (!el.isConnected) { rcHush(); return; }
      var t = ''; for (var i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) t += ' ' + ev.results[i][0].transcript.trim();
      t = t.trim(); if (!t) return;
      var old = el.value.replace(/\s+$/, ''), max = Number(el.getAttribute('maxlength')) || 1500;
      if (!old || /[.!?\n]$/.test(el.value.trim())) t = t.charAt(0).toUpperCase() + t.slice(1);
      el.value = (old ? old + ' ' : '') + t; if (el.value.length > max) { el.value = el.value.slice(0, max); toast('Kolomnya sudah penuh.', 'bad'); if (RCV === v) rcHush(); }
      el.dispatchEvent(new Event('input', { bubbles: true })); el.scrollTop = el.scrollHeight;
    };
    r.onerror = function (ev) { if (ev.error === 'no-speech' || ev.error === 'aborted') return; toast(ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'Izinkan mikrofon dulu di browser ini.' : ev.error === 'audio-capture' ? 'Mikrofon tidak ditemukan.' : 'Suara belum bisa diubah jadi teks. Coba lagi.', 'bad'); };
    r.onend = function () { if (RCV === v) rcHush(); };
    try { r.start(); } catch (e) { toast('Mikrofon belum bisa dipakai.', 'bad'); return; }
    RCV = v; b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'Berhenti';
  }

  // ── A slide in another shape (T-4078) ──
  var RCF = [['kotak', 'Kotak', '1080 × 1080'], ['lebar', 'Lebar', '1200 × 628'], ['status', 'Status WA', '1080 × 1920']];
  function rcShape(x) {
    var o = { p: x.p, size: 'kotak', data: {} };
    openLayer({ title: 'Bentuk lain', cls: 'wide', rcf: o, body: '<div class="sheet-body">' + seg('rc-size', RCF, o.size, 'Bentuk') + '<div class="h2"><span id="rc-px" class="num"></span>' + helpBtn('bentuk', 'bentuk lain') + '</div>' + tipBox('bentuk') + '<div id="rc-see"><div class="skel"></div></div></div>',
      foot: '<button type="button" class="btn ghost" data-act="rc-save" disabled>Simpan</button><button type="button" class="btn primary" data-act="rc-share" disabled>Bagikan</button>',
      after: function (el) {
        rcDesign(x.m.id).then(function (d) { return Promise.all([d, designImg(d), POSTER.fonts()]); }).then(function (r) {
          RCF.forEach(function (f) { var c = document.createElement('canvas'); POSTER.format(c, r[0], r[1], f[0]); o.data[f[0]] = c.toDataURL('image/jpeg', .94); });
          el.querySelectorAll('.foot .btn').forEach(function (b) { b.disabled = false; }); if (el.isConnected) rcSee(o);
        }).catch(function (e) { toast(e.message, 'bad'); });
      } });
    $('rc-px').textContent = RCF[0][2];
  }
  function rcSee(o) { var f = RCF.filter(function (y) { return y[0] === o.size; })[0], b = $('rc-see'); $('rc-px').textContent = f[2]; if (b && o.data[o.size]) b.innerHTML = '<img class="view-img" alt="Slide dalam bentuk ' + f[1] + '" src="' + o.data[o.size] + '">'; }

  function rcClick(a, el, k, val) {
    var t = top();
    switch (a) {
      case 'rc-all': rcAll(E.p); return true;
      case 'rc-all-go': rcAllGo(); return true;
      case 'rc-idea': rcIdea(k); return true;
      case 'rc-tip': rcTip(E.p); return true;
      case 'rc-vers': rcVers(E.p); return true;
      case 'rc-ver': rcVer(k); return true;
      case 'rc-ver-go': rcVerGo(el); return true;
      case 'rc-why': { var tip = el.parentNode.nextElementSibling; tip.hidden = !tip.hidden; el.setAttribute('aria-expanded', String(!tip.hidden)); return true; }
      case 'rc-mic': rcMic(el); return true;
      case 'rc-mic-ok': { var b = t.o.rcmic; put(RCVK, '1'); back(function () { if (b.isConnected) rcMic(b); }); return true; }
      case 'rc-shape': rcShape(nowPic(t.o.pic)); return true;
      case 'rc-size': t.o.rcf.size = val; press(el); rcSee(t.o.rcf); return true;
      case 'rc-save': case 'rc-share': {
        var o = t.o.rcf, d = o.data[o.size], f = d && [{ data: d, file: toFile(d, fname(o.p) + '-' + o.size) }]; if (!f) return true;
        if (a === 'rc-save') { saveFiles(f); toast('Tersimpan.'); } else shareFiles(f).then(function (x) { if (x === 'save') toast('Tersimpan.'); });
        return true;
      }
    }
    return false;
  }

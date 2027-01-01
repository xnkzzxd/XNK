  // ── Story, hook and lines without proof (T-3953…T-3955, docs/konten/README.md) ─────────────────────────────────────
  // Built into konten.js (tools/build-konten.js). Server: aiWrite steps sudut, cerita, bukti, alami and kontenUnmark.
  Object.assign(HELP, {
    alur: 'AI menulis dari alur ini, jadi betulkan di sini dulu kalau ada yang melenceng. Satu baris satu langkah: yang orang kira, yang sebenarnya, yang sebaiknya dilakukan.',
    hook: 'Kalimat pembuka. Yang kamu pilih dipakai persis di slide 1. Opini hanya muncul kalau ada risetnya, cerita hanya dari jawabanmu sendiri. Paling enak dibaca sampai 6 kata.',
    tanda: 'Kalimat ini tidak ada di riset yang dipilih, jadi AI menandainya dan kamu yang menentukan. Tandanya tidak ikut tergambar di slide.',
    balas: 'Kirim sebagai balasan pertama setelah post Threads terbit, supaya obrolannya jalan.',
  });
  var HK = { opini: 'Opini', tanya: 'Pertanyaan', cerita: 'Cerita nyata', sendiri: 'Tulisanmu' };
  var CER = {}, ALT = {};   // per post: hooks for what was asked; other openings of the Threads text

  // ── Angles: three ways to look at a subject ──
  function anglesHtml(o) {
    return '<div class="card" id="a-angles" style="margin-top:12px"><button type="button" class="row" data-act="al-sudut">' + icon(o.angles ? 'again' : 'bulb', 20) + '<span class="grow t6">' + (o.angles ? '3 sudut lain' : 'Kasih 3 sudut') + '</span></button>' + (o.angles || []).map(function (x, i) {
      return '<button type="button" class="row" data-act="al-sudut1" data-v="' + i + '"><span class="grow"><span class="t6">' + esc(x.idea) + '</span><span class="sub">' + esc([x.flips ? 'Orang kira: ' + x.flips : '', x.by].filter(Boolean).join(' · ')) + '</span></span></button>';
    }).join('') + '<button type="button" class="row" data-act="id-seri" id="id-serow"' + (o.what === 'carousel' ? '' : ' hidden') + '>' + icon('copy', 20) + '<span class="grow t6">Jadikan seri 3 bagian</span></button></div>';
  }
  function angles(o) {
    if (W) return; readAi(o); var p = E.p, d = E.d; W = { p: p, say: '' }; aiSay('Mencari sudut…');
    call('kontenAiWrite', 'sudut', { kind: kindOf(d), idea: o.idea.trim(), title: d.title, answers: d.answers }).then(function (r) { W = null; readAi(o); o.angles = r.angles; if (E && E.p === p) drawAi(); }, function (e) { W = null; aiSay(''); toast(e.message, 'bad'); });
  }
  /** An angle becomes the idea; its paper is switched on for this post. */
  function takeAngle(o, x) {
    if (W) return; var p = E.p; o.idea = x.idea; o.angles = null;
    if (!x.paper) { drawAi(); return; }
    W = { p: p, say: '' }; drawAi(); aiSay('Menyiapkan riset…');
    stored(p).then(function (id) { return call('kontenPaperUse', id, x.paper); }).then(function (r) { merge(p, r); }, function (e) { toast(e.message, 'bad'); }).then(function () { W = null; aiSay(''); });
  }

  // ── The story and three hooks, on one screen ──
  function storyKey(o) { var d = E.d; return [E.p.pnPola || '', o.what, o.idea.trim(), kindOf(d), d.answers, (E.p.sources || []).filter(function (x) { return x.pick; }).map(function (x) { return x.id; }).join()].join('|'); }
  /** again = ask for another story. Without it, one that still fits is shown as it was. */
  function aiStory(o, again) {
    var p = E.p, d = E.d, k = storyKey(o), c = CER[p.key];
    if (!again && d.story && d.hook && (c ? c.k === k : o.idea.trim() === o.was)) { o.step = 3; drawAi(); return; }
    W = { p: p, say: '' }; aiSay('Menyusun alur…');
    stored(p).then(function (id) { return (p.busy || Promise.resolve()).then(function () { return call('kontenAiWrite', 'cerita', { id: id, kind: kindOf(d), title: d.title, idea: o.idea.trim(), pillar: d.pillar, answers: d.answers, what: o.what, pattern: p.pnPola || '' }); }); }).then(function (r) {
      W = null; if (!E || E.p !== p) return;
      CER[p.key] = { k: k, hooks: r.hooks }; d.story = r.story; d.hook = r.hooks[0].text; d.hookStyle = r.hooks[0].style; o.step = 3; drawAi();
      var b = document.querySelector('#a-box'); if (b) b.scrollTop = 0;
    }, function (e) { W = null; aiSay(''); toast(e.message, 'bad'); });
  }
  function storyHtml(o) {
    var d = E.d, l = ((CER[E.p.key] || {}).hooks || []).slice(), own = d.hookStyle === 'sendiri';
    if (d.hook && !own && !l.some(function (x) { return x.text === d.hook; })) l.unshift({ style: d.hookStyle || 'tanya', text: d.hook });
    return '<div class="two"><div>' + h2('Alur', 'alur') + '<textarea class="in" id="a-alur" rows="7" maxlength="700" aria-label="Alur">' + esc(d.story) + '</textarea><div class="card" style="margin-top:12px"><button type="button" class="row" data-act="al-lagi">' + icon('again', 20) + '<span class="grow t6">Alur dan hook lain</span></button></div></div>' +
      '<div>' + h2('Hook', 'hook') + (E.p.pnPola ? '<div class="sub" style="margin:-4px 4px 10px">Pola: ' + esc(E.p.pnPola) + '</div>' : '') + '<div class="card" role="radiogroup" aria-label="Hook">' + l.map(function (x, i) {
        return '<button type="button" class="row" role="radio" aria-checked="' + (!own && x.text === d.hook) + '" data-act="al-hook" data-v="' + esc(x.style) + '"><span class="radio"></span><span class="grow"><span class="t">' + esc(x.text) + '</span><span class="sub">' + HK[x.style] + '</span></span></button>';
      }).join('') + '</div><div class="form" style="margin-top:12px">' + fld('Atau tulis sendiri', '<input class="in" id="a-hook" maxlength="90" autocomplete="off" value="' + esc(own ? d.hook : '') + '">') + '</div>' + (o.what === 'carousel' ? fmCard(o) : '') + '</div></div>';
  }
  function readStory() {
    if (!$('a-alur')) return;
    E.d.story = $('a-alur').value.trim(); var own = $('a-hook').value.trim(), on = document.querySelector('[data-act="al-hook"][aria-checked="true"]');
    if (own) { E.d.hook = own; E.d.hookStyle = 'sendiri'; } else if (on) { E.d.hook = on.querySelector('.t').textContent; E.d.hookStyle = on.getAttribute('data-v'); }
  }

  // ── Threads: other first sentences ──
  function firstLine(t) { var m = /^[^\n]*?(?:[.?!…]+(?=\s|$)|(?=\n)|$)/.exec(String(t || '').trim()); return m ? m[0] : ''; }
  function drawAlts() {
    var b = $('e-alts'); if (!b || !E) return;
    var a = ALT[E.p.key] || []; b.hidden = !a.length;
    b.innerHTML = a.map(function (t, i) { return '<button type="button" class="row" data-act="al-alt" data-v="' + i + '">' + icon('again', 20) + '<span class="grow"><span class="t6">' + esc(t) + '</span><span class="sub">Ganti pembuka</span></span></button>'; }).join('');
  }
  function useAlt(i) { var a = ALT[E.p.key], was = firstLine(E.d.threads), t = a[i]; if (!was) return; a[i] = was; patch(E.p, { threads: t + E.d.threads.trim().slice(was.length) }); drawAlts(); }

  // ── Lines without proof ──
  /** Marks of a post whose words are still there. A mark of a slide carries its picture (m). */
  function marksOf(p, only) {
    var d = live(p), out = [];
    p.media.forEach(function (m, i) { if (!only || only.id === m.id) (m.cek || []).forEach(function (c) { out.push(Object.assign({ m: m, at: 'Slide ' + (i + 1) }, c)); }); });
    if (!only) (p.marks || []).forEach(function (c) { if (String(d[c.f] || '').indexOf(c.text) !== -1) out.push(Object.assign({ at: c.f === 'threads' ? 'Threads' : 'Caption' }, c)); });
    return out;
  }
  function markRows(p, only) {
    return marksOf(p, only).map(function (c) { return '<button type="button" class="row" data-act="cek-one" data-id="' + esc(c.m ? c.m.id : '') + '" data-f="' + c.f + '" data-v="' + esc(c.text) + '"><span class="grow"><span class="t6">' + esc(c.text) + '</span><span class="sub">' + esc(c.at + (c.app ? ' · belum ada di daftar fitur' : '')) + '</span></span>' + chev() + '</button>'; }).join('');
  }
  function drawMarks() { var b = $('e-tanda'); if (!b || !E) return; var r = markRows(E.p); b.innerHTML = r ? h2('Tanpa riset', 'tanda') + '<div class="card">' + r + '</div>' : ''; }
  function openMark(p, c) {
    var r = function (act, ic, t, s) { return '<button type="button" class="row" data-act="' + act + '">' + icon(ic, 20) + '<span class="grow"><span class="t6">' + t + '</span>' + (s ? '<span class="sub">' + esc(s) + '</span>' : '') + '</span></button>'; };
    var vs = c.m && c.m.tpl === 's-vs';
    openLayer({ title: c.at, cek: { p: p, c: c }, body: '<div class="sheet-body"><div class="card"><div class="capt">' + esc(c.text) + '</div></div><div class="card" style="margin-top:12px" id="c-acts">' +
      (c.safe ? r('cek-safe', 'check', 'Pakai versi aman', c.safe) : '') +
      (c.app ? (owner() ? r('cek-ada', 'phone', 'Fitur ini memang ada', 'Ditulis di Catatan') : '') : r('cek-riset', 'book', 'Cari riset')) + (c.app ? '' : r('cek-aku', 'smile', 'Ini pengalamanku')) + r('cek-ubah', 'edit', 'Ubah sendiri') +
      (c.f === 'title' || vs ? '' : '<button type="button" class="row red" data-act="cek-hapus">' + icon('trash', 20) + '<span class="grow t6">Hapus kalimat</span></button>') + '</div><div id="c-aku"></div></div>' });
  }
  /** Changes the line where it stands: in the text, or in the slide, which is then drawn again. to = '' takes it out, null keeps it and only drops the mark. */
  function setLine(p, c, to, more) {
    if (!c.m) {
      if (to === null) { drawMarks(); return Promise.resolve(); }
      var d = live(p), o = {}; o[c.f] = String(d[c.f]).split(c.text).join(to).replace(/[ \t]{2,}/g, ' ').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      patch(p, o); drawMarks(); return Promise.resolve();
    }
    p.busy = (p.busy || Promise.resolve()).then(function () {
      return call('kontenMediaGet', nowId(c.m.id), 'poster').then(function (r) {
        var x = POSTER.tidy(r.design); if (!x) throw new Error('Slide ini tidak ditemukan.');
        return Promise.all([designImg(x), POSTER.fonts()]).then(function (y) {
          if ((x.pic || x.screen) && !y[0]) throw new Error('Gambar di slide ini sudah dihapus. Pilih gambar lain dulu.');
          if (to !== null) { if (c.f === 'points') x.f.points = POSTER.points(x.f).map(function (t) { return t === c.text ? to : t; }).filter(Boolean).join('\n'); else x.f[c.f] = to; }
          x.cek = (x.cek || []).filter(function (k) { return !(k.f === c.f && k.text === c.text); });
          if (more && more.source && 'source' in x.f) x.f.source = more.source;
          var f = asMedia({ d: x, im: y[0], mid: c.m.id });
          return mediaPut(p, f).then(function (r2) { IMG[r2.added] = Promise.resolve(f.data); merge(p, r2); p.media.forEach(function (m) { if (m.id === r2.added) m.thumb = f.thumb; }); });
        });
      });
    });
    return p.busy.then(function () { remember(); render(); refreshLayers(p.key); drawMarks(); }, function (e) { p.busy = null; toast(e.message, 'bad'); });
  }
  /** After an answer about one line: back to the post. A slide needs its open sheets closed too. */
  function markDone(then) { var n = 1; for (var i = L.length - 2; i >= 0 && L[i].o.pic; i--) n++; back(then, n); }
  function markBusy(el, t) { el.parentNode.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); el.querySelector('.t6').textContent = t; }
  function cekClick(a, el) {
    if (a === 'cek-one') { var x = top().o.pic, p0 = x ? x.p : E.p, id = el.getAttribute('data-id'), f = el.getAttribute('data-f'), v = el.getAttribute('data-v'), c0 = marksOf(p0).filter(function (c) { return (c.m ? c.m.id : '') === id && c.f === f && c.text === v; })[0]; if (c0) openMark(p0, c0); return true; }
    var o = top() && top().o.cek; if (!o) return false;
    var p = o.p, c = o.c;
    switch (a) {
      case 'cek-safe': markDone(function () { setLine(p, c, c.safe); }); break;
      case 'cek-hapus': markDone(function () { setLine(p, c, ''); }); break;
      case 'cek-ubah': markDone(function () { if (c.m) { var i = p.media.map(function (m) { return m.id; }).indexOf(nowId(c.m.id)); if (i !== -1) { openPic(p, c.m.id); editPoster(top().o.pic); } } else if ($('e-' + c.f)) { var t = $('e-' + c.f), s = t.value.indexOf(c.text); t.focus(); if (s !== -1) t.setSelectionRange(s, s + c.text.length); } }); break;
      case 'cek-ada': { var n = String(live(p).notes || '').trim(); patch(p, { notes: (n ? n + '\n' : '') + c.text }); (c.m ? Promise.resolve() : call('kontenUnmark', p.id, c.text).then(function (r) { merge(p, r); })).then(function () { markDone(function () { setLine(p, c, null); toast('Ditulis di Catatan.'); }); }, function (e) { toast(e.message, 'bad'); }); break; }
      case 'cek-riset': markBusy(el, 'Mencari riset…'); call('kontenAiWrite', 'bukti', { id: p.id, kind: kindOf(live(p)), text: c.text }).then(function (r) {
        if (r.ok) { merge(p, r.post); var cap = live(p).caption; if (String(cap).trim()) patch(p, { caption: cap.replace(/\n*^\s*sumber\s*:[\s\S]*$/im, '').trim() + '\n\n' + r.refs }); }
        if (!top() || top().o.cek !== o) return;
        if (r.ok) markDone(function () { setLine(p, c, null, { source: r.source }); toast('Ada risetnya: ' + r.source); }); else noProof(el);
      }, function (e) { toast(e.message, 'bad'); if (top() && top().o.cek === o) { noProof(el); el.disabled = false; el.querySelector('.t6').textContent = 'Cari riset'; } }); break;
      case 'cek-aku': $('c-aku').innerHTML = '<div class="form" style="margin-top:12px">' + fld('Apa yang kamu lihat sendiri?', '<textarea class="in" id="c-said" rows="3" maxlength="500" placeholder="Tanpa nama klien"></textarea>') + '<button type="button" class="btn primary wide" data-act="cek-aku2">Tulis ulang</button></div>'; rcMics($('c-aku')); $('c-said').focus(); $('c-aku').scrollIntoView({ block: 'nearest' }); break;
      case 'cek-aku2': {
        var said = $('c-said').value.trim(); if (!said) { toast('Tulis dulu apa yang kamu alami.', 'bad'); break; }
        el.disabled = true; el.textContent = 'Menulis…';
        call('kontenAiWrite', 'alami', { id: p.id, kind: kindOf(live(p)), text: c.text, said: said, f: c.f }).then(function (r) {
          var ans = String(live(p).answers || '').trim(); patch(p, { answers: ((ans ? ans + '\n' : '') + said).slice(0, 1500) });
          if (top() && top().o.cek === o) markDone(function () { setLine(p, c, r.text); });
        }, function (e) { toast(e.message, 'bad'); el.disabled = false; el.textContent = 'Tulis ulang'; }); break;
      }
      default: return false;
    }
    return true;
  }
  function noProof(el) { el.parentNode.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); el.disabled = true; el.querySelector('.t6').textContent = 'Belum ada riset kuat'; }
  function alClick(a, el, val) {
    var o = top() && top().o.ai;
    switch (a) {
      case 'al-sudut': angles(o); break;
      case 'al-sudut1': takeAngle(o, o.angles[Number(val)]); break;
      case 'al-lagi': if (!W) { readAi(o); aiStory(o, true); } break;
      case 'al-hook': $('a-hook').value = ''; [].forEach.call(el.parentNode.children, function (b) { b.setAttribute('aria-checked', String(b === el)); }); break;
      case 'al-alt': useAlt(Number(val)); break;
      default: return false;
    }
    return true;
  }

  // ── Drop and paste (docs/konten/README.md): pictures from a folder, another website or the clipboard, anywhere on the page ──
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. A picture is {name, tries}: the first try
  // that opens is used. A try is a File, a data: address, or a web address that the server fetches (kontenPicUrl).
  /** Opens a File or one of the pictures below. */
  function openAny(x) {
    if (!x.tries) return fileImg(x);
    var i = 0, next = function () {
      var t = x.tries[i++], more = function (e) { if (e.auth || e.net || i >= x.tries.length) throw e; return next(); };
      return (typeof t !== 'string' ? fileImg(t) : /^data:/.test(t) ? imgEl(t) : call('kontenPicUrl', t).then(function (d) { return imgEl(d.data); })).catch(more);
    };
    return next();
  }
  /** A name the AI can use, or '' for the names that cameras, phones and websites make up. */
  function niceName(s) {
    s = String(s || '').replace(/\.[^.]+$/, '').replace(/[_+-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.length > 60 || /^(img|dsc|pxl|image|images|photo|wa|whatsapp|screenshot|download|unduhan|unnamed|original|maxresdefault|hqdefault|th|\d)\b/i.test(s) || /\d{5}|[0-9a-f]{10}/i.test(s) || !/[a-z]{3}/i.test(s) ? '' : s;
  }
  function urlName(u) { try { return niceName(decodeURIComponent(new URL(u).pathname.split('/').pop())); } catch (e) { return ''; } }
  /** Picture addresses in what another page gave us, the largest first. */
  function links(html, uri) {
    var out = [], put1 = function (u) { u = String(u || '').trim(); if (/^\/\//.test(u)) u = 'https:' + u; if (/^(https?:\/\/|data:image\/)/i.test(u) && out.indexOf(u) === -1) out.push(u); };
    var first = String(uri || '').split(/\r?\n/).filter(function (l) { return l && l[0] !== '#'; })[0] || '';
    var im = html ? new DOMParser().parseFromString(html, 'text/html').querySelector('img') : null, a = im && im.closest('a');   // parsed only: nothing in it runs or loads
    [a && a.getAttribute('href'), first].forEach(function (u) { try { put1(new URL(u).searchParams.get('imgurl')); } catch (e) { /* no address */ } });   // Google Images: the original behind the small one
    if (im) {
      var set = String(im.getAttribute('srcset') || '').split(/,\s+/).map(function (s) { s = s.trim().split(/\s+/); return [s[0], parseFloat(s[1]) || 1]; }).sort(function (x, y) { return y[1] - x[1]; })[0];
      if (set) put1(set[0]);
      put1(im.getAttribute('src'));
    }
    put1(first);
    return out.slice(0, 4);
  }
  /** What was dropped or pasted, as pictures. */
  function grab(dt) {
    var files = [].filter.call(dt.files || [], function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif|bmp|heic)$/i.test(f.name || ''); });
    var web = links(dt.getData('text/html'), dt.getData('text/uri-list'));
    if (files.length > 1 || (files.length && !web.length)) return files.map(function (f) { return { name: niceName(f.name), tries: [f] }; });
    if (!files.length && !web.length) return [];
    var big = web.length && /[?&]imgurl=/.test(dt.getData('text/uri-list') + dt.getData('text/html')) ? [web[0]] : [];
    return [{ name: niceName(files.length ? files[0].name : '') || urlName(big[0] || web[0]), tries: files.length ? big.concat(files, web.slice(big.length)) : web }];
  }
  /** Where a picture goes now: the open sheet that takes pictures, or '' = ask whether it is a meme or a photo. */
  function spot() {
    var t = top(); if (!t) return '';
    if (t.o.pics || t.o.item) return 'pics';
    if (t.o.screens) return 'screens';
    if (K && t.el.querySelector('#k-cv')) { var x = POSTER.TPL[K.d.tpl]; return x.pic ? 'slide' : x.photo ? 'photo' : 'none'; }
    if (E && t.el.querySelector('#e-pics')) return !owner() && E.p.status === 'terbit' ? 'none' : 'post';
    return '';
  }
  function usePic(id) { var k = K; k.d.pic = id; k.d.zoom = 1; k.d.px = k.d.py = 50; picImg(id).then(function (im) { k.im = im; if (K === k) { $('k-zoom').value = 1; drawMaker(); } }, function (e) { toast(e.message, 'bad'); }); }
  function bring(list, type) {
    var s = spot();
    if (!list.length) { toast('Itu bukan gambar.', 'bad'); return; }
    if (s === 'none') { toast('Bagian ini tidak memakai foto atau meme.', 'bad'); return; }
    if (list.some(function (x) { return typeof x.tries[0] === 'string' && !/^data:/.test(x.tries[0]); })) toast('Mengambil gambar…');
    if (s === 'post') upload(list);
    else if (s === 'photo') makerPhoto(list[0]);
    else if (s === 'screens') addScreens(list);
    else if (s === 'pics') addPics(list, top().o.item ? top().o.item.type : PT);
    else if (s === 'slide') {
      var t = POSTER.TPL[K.d.tpl].pic, k = K;
      if (t === 'meme') addPic(list[0], t).then(function (r) { gotPics(r.pics); if (K === k) usePic(r.id); }).catch(function (e) { toast(e.message, 'bad'); });
      else { openPics(usePic, t); addPics(list, t); }   // a photo needs its mark first
    } else if (type) { openPics(null, type); addPics(list, type); }
    else openLayer({ title: 'Simpan sebagai', bring: list, body: '<div class="sheet-body"><div class="card">' + PTYPES.slice().reverse().map(function (x) { return '<button type="button" class="row" data-act="b-type" data-v="' + x[0] + '">' + tile(x[0] === 'meme' ? 'smile' : 'img') + '<span class="grow t">' + x[1] + '</span>' + chev() + '</button>'; }).join('') + '</div></div>' });
  }

  var dropOff = 0, inside = false;
  function dropBox() {
    var b = $('drop'), two = !spot(), key = two ? 'two' : 'one';
    if (!b) { b = document.createElement('div'); b.id = 'drop'; b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b); }
    if (b.getAttribute('data-k') !== key) { b.setAttribute('data-k', key); b.innerHTML = (two ? [['meme', 'smile', 'Meme'], ['foto', 'img', 'Foto']] : [['', 'upload', 'Lepas di sini']]).map(function (x) { return '<div data-v="' + x[0] + '">' + icon(x[1], 32) + '<b>' + x[2] + '</b></div>'; }).join(''); }
    b.hidden = false; return b;
  }
  function dropHide() { clearTimeout(dropOff); if ($('drop')) $('drop').hidden = true; }
  function dropOn(ev) { var z = dropBox().children; return z[z.length > 1 && ev.clientX > window.innerWidth / 2 ? 1 : 0]; }   // each half of the page counts, edges too
  function typing(el) { return !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(range|file|checkbox)$/.test(el.type); }
  /** A file always counts; a web address only outside a text box, where it may be meant as text. */
  function wanted(ev) { var t = [].slice.call((ev.dataTransfer || {}).types || []), f = t.indexOf('Files') !== -1; return !inside && (f || (t.indexOf('text/uri-list') !== -1 && (($('drop') && !$('drop').hidden) || !typing(ev.target)))); }
  document.addEventListener('dragstart', function () { inside = true; });   // something of this page itself
  document.addEventListener('dragend', function () { inside = false; });
  document.addEventListener('dragover', function (ev) {
    if (!wanted(ev)) return;
    ev.preventDefault(); if (!tok()) { ev.dataTransfer.dropEffect = 'none'; return; }
    ev.dataTransfer.dropEffect = 'copy';
    var z = dropOn(ev); [].forEach.call($('drop').children, function (x) { x.classList.toggle('on', x === z); });
    clearTimeout(dropOff); dropOff = setTimeout(dropHide, 600);   // dragover repeats while the picture is over the page
  });
  document.addEventListener('drop', function (ev) {
    if (!wanted(ev)) { inside = false; return; }
    ev.preventDefault(); if (!tok()) return;   // never let the browser open the file in place of the page
    var type = dropOn(ev).getAttribute('data-v'); dropHide();
    bring(grab(ev.dataTransfer), type);
  });
  document.addEventListener('paste', function (ev) {
    var dt = ev.clipboardData; if (!dt || !tok()) return;
    var text = dt.getData('text/plain').trim(), list;
    if (typing(ev.target) && (text || !(dt.files || []).length)) return;   // text goes where the cursor is
    list = grab(dt);
    if (!list.length && /^https?:\/\/\S+$/.test(text)) list = [{ name: urlName(text), tries: [text] }];
    if (!list.length) return;
    ev.preventDefault(); bring(list);
  });
  /** The Tempel button, for phones. */
  function pasteBtn() {
    var none = function () { toast('Belum ada gambar yang disalin.', 'bad'); };
    navigator.clipboard.read().then(function (items) {
      var it = items[0], ty = it ? [].slice.call(it.types) : [], pic = ty.filter(function (t) { return /^image\//.test(t); })[0], get1 = function (t) { return ty.indexOf(t) === -1 ? '' : it.getType(t).then(function (b) { return b.text(); }); };
      if (pic) return it.getType(pic).then(function (b) { bring([{ name: '', tries: [b] }]); });
      return Promise.all([get1('text/html'), get1('text/plain')]).then(function (r) { var u = links(r[0], r[1].trim()); if (u.length) bring([{ name: urlName(u[0]), tries: u }]); else none(); });
    }).catch(none);
  }

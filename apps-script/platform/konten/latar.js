  // ── Background remover (docs/konten/README.md, T-3658): a picture → its subject on white, made on this device ──
  // Built into konten.js (tools/build-konten.js). The model (U²-Net small, 320 × 320) and its runner are files of this site,
  // loaded at first use (±8 MB, then kept by the browser). No picture leaves the device for it.
  var CUT = null, CUT_N = 320;   // new files in latar-N/ = a new folder number (the browser keeps them for a year)
  function cutModel() {
    return CUT = CUT || new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'latar-1/ort.wasm.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s);
    }).then(function () {
      var o = window.ort, at = new URL('latar-1/ort-wasm-simd-threaded', location.href).href; o.env.wasm.wasmPaths = { mjs: at + '.js', wasm: at + '.wasm' }; o.env.wasm.numThreads = 1;
      return o.InferenceSession.create('latar-1/u2netp.onnx', { executionProviders: ['wasm'] });
    }).catch(function () { CUT = null; throw new Error('Penghapus latar belum bisa dimuat. Cek sinyal, lalu coba lagi.'); });
  }
  function cutCanvas(im, w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); return { c: c, x: x, d: x.getImageData(0, 0, w, h) }; }
  /** How sure the model is that a point belongs to the subject: 320 × 320 numbers from 0 to 1. The picture is looked at four
   *  times (also mirrored and with its dark parts lifted) and the best guess per point counts: one look often misses dark clothes. */
  function cutGuess(im) {
    var n = CUT_N * CUT_N, M = [.485, .456, .406], S = [.229, .224, .225], best = null, d;
    var look = function (run, flip, lift) {
      var a = new Float32Array(n * 3), feed = {}, at = function (i) { return flip ? i - 2 * (i % CUT_N) + CUT_N - 1 : i; };
      for (var i = 0; i < n; i++) for (var k = 0; k < 3; k++) a[k * n + i] = (Math.pow(d[at(i) * 4 + k] / 255, lift) - M[k]) / S[k];
      feed[run.inputNames[0]] = new window.ort.Tensor('float32', a, [1, 3, CUT_N, CUT_N]);
      return run.run(feed).then(function (r) {
        var g = r[run.outputNames[0]].data, lo = Infinity, hi = -Infinity, i; for (i = 0; i < n; i++) { if (g[i] < lo) lo = g[i]; if (g[i] > hi) hi = g[i]; }
        if (hi < .3) return;
        best = best || new Float32Array(n); for (i = 0; i < n; i++) best[i] = Math.max(best[i], (g[at(i)] - lo) / (hi - lo));
      }).then(function () { return new Promise(function (ok) { setTimeout(function () { ok(run); }, 30); }); });   // the page may draw in between
    };
    return cutModel().then(function (run) {
      d = cutCanvas(im, CUT_N, CUT_N).d.data;
      return look(run, false, 1).then(function () { return look(run, true, 1); }).then(function () { return look(run, false, .55); }).then(function () { return look(run, true, .55); });
    }).then(function () { return best; });
  }
  /** Stretches the guess to clear yes and no, and drops loose pieces smaller than 1/12 of the largest one. null = nothing found. */
  function cutMask(g) {
    if (!g) return null;
    var n = g.length, i, m = new Float32Array(n), of = new Int32Array(n), size = [0], big = 0;
    for (i = 0; i < n; i++) m[i] = Math.min(1, Math.max(0, (g[i] - .1) / .4));
    for (i = 0; i < n; i++) {
      if (m[i] < .6 || of[i]) continue;
      var id = size.length, go = [i]; size.push(0); of[i] = id;
      while (go.length) {
        var p = go.pop(), x = p % CUT_N; size[id]++;
        [x ? p - 1 : -1, x < CUT_N - 1 ? p + 1 : -1, p - CUT_N, p + CUT_N].forEach(function (q) { if (q >= 0 && q < n && !of[q] && m[q] >= .6) { of[q] = id; go.push(q); } });
      }
      big = Math.max(big, size[id]);
    }
    if (big < n * .01) return null;
    // the soft edge around a piece belongs to the piece next to it
    for (var turn = 0; turn < 6; turn++) { var was = of.slice(); for (i = 0; i < n; i++) if (!was[i] && m[i] > 0) of[i] = (i % CUT_N && was[i - 1]) || (i % CUT_N < CUT_N - 1 && was[i + 1]) || was[i - CUT_N] || was[i + CUT_N] || 0; }
    for (i = 0; i < n; i++) if (!of[i] || size[of[i]] < big / 12) m[i] = 0;
    return m;
  }
  /** The mean around each point (a window of 2r + 1), in two passes. */
  function cutMean(a, w, h, r) {
    var one = function (src, len, lines, step, jump) {
      var out = new Float32Array(src.length), clip = function (v) { return v < 0 ? 0 : v >= len ? len - 1 : v; };
      for (var l = 0; l < lines; l++) {
        var at = l * jump, s = 0, i;
        for (i = -r; i <= r; i++) s += src[at + clip(i) * step];
        for (i = 0; i < len; i++) { out[at + i * step] = s / (2 * r + 1); s += src[at + clip(i + r + 1) * step] - src[at + clip(i - r) * step]; }
      }
      return out;
    };
    return one(one(a, w, h, 1, w), h, w, w, 1);
  }
  /** The rough guess, pulled to the real edges of the picture (guided filter, He et al. 2010). */
  function cutEdges(px, m, w, h) {
    var n = w * h, I = new Float32Array(n), P = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n), i, r = Math.max(4, Math.round(Math.max(w, h) / 100));
    for (i = 0; i < n; i++) {
      I[i] = (px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114) / 255;
      var x = Math.min(CUT_N - 1.001, Math.max(0, (i % w + .5) * CUT_N / w - .5)), y = Math.min(CUT_N - 1.001, Math.max(0, ((i / w | 0) + .5) * CUT_N / h - .5)), x0 = x | 0, y0 = y | 0, q = y0 * CUT_N + x0;
      P[i] = (m[q] * (1 - x + x0) + m[q + 1] * (x - x0)) * (1 - y + y0) + (m[q + CUT_N] * (1 - x + x0) + m[q + CUT_N + 1] * (x - x0)) * (y - y0);
      a[i] = I[i] * P[i]; b[i] = I[i] * I[i];
    }
    var mi = cutMean(I, w, h, r), mp = cutMean(P, w, h, r); a = cutMean(a, w, h, r); b = cutMean(b, w, h, r);
    for (i = 0; i < n; i++) { var k = (a[i] - mi[i] * mp[i]) / (b[i] - mi[i] * mi[i] + 1e-4); a[i] = k; b[i] = mp[i] - k * mi[i]; }
    a = cutMean(a, w, h, r); b = cutMean(b, w, h, r);
    for (i = 0; i < n; i++) a[i] = Math.min(1, Math.max(0, (a[i] * I[i] + b[i] - .3) / .45));
    return a;
  }
  /** A picture and which part of it stays: {im = canvas, px = its pixels, a = 0 to 1 per pixel, w, h}. */
  function cutOut(im) {
    var W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height, k = Math.min(1, 1200 / Math.max(W0, H0)), w = Math.max(1, Math.round(W0 * k)), h = Math.max(1, Math.round(H0 * k));
    return cutGuess(im).then(function (g) {
      var m = cutMask(g), f = cutCanvas(im, w, h);
      return { im: f.c, px: f.d.data, a: m ? cutEdges(f.d.data, m, w, h) : new Float32Array(w * h), w: w, h: h, none: !m };
    });
  }
  /** What stays, on white and cropped to it. null = nothing stays. */
  function cutDone(s) {
    var c = document.createElement('canvas'), x = c.getContext('2d'), o = x.createImageData(s.w, s.h), d = o.data, x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
    for (var i = 0; i < s.a.length; i++) {
      var v = s.a[i], q = i * 4; for (var k = 0; k < 3; k++) d[q + k] = Math.round(s.px[q + k] * v + 255 * (1 - v)); d[q + 3] = 255;
      if (v > .1) { var X = i % s.w, Y = i / s.w | 0; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
    }
    if (x1 < 0) return null;
    c.width = x1 - x0 + 1; c.height = y1 - y0 + 1; x.putImageData(o, -x0, -y0); return c;
  }
  /** Many memes carry an empty bar for a caption: a plain strip that ends in a straight line. It is cut off, so it does not count as background. */
  function noBars(im) {
    var W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, k = Math.min(1, 400 / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), d = cutCanvas(im, w, h).d.data, box = [0, 0, w, h];   // left, top, right, bottom
    /** The part of line n (0 = the edge) on one side that differs from the colour of that edge. */
    var differ = function (side, n) {
      var row = side % 2, at = side < 2 ? box[side] + n : box[side] - 1 - n, from = row ? box[0] : box[1], to = row ? box[2] : box[3], edge = side < 2 ? box[side] : box[side] - 1, mid = from + to >> 1, c = (row ? edge * w + mid : mid * w + edge) * 4, bad = 0;
      for (var i = from; i < to; i++) { var p = (row ? at * w + i : i * w + at) * 4; if (Math.abs(d[p] - d[c]) + Math.abs(d[p + 1] - d[c + 1]) + Math.abs(d[p + 2] - d[c + 2]) > 75) bad++; }
      return bad / (to - from);
    };
    [1, 3, 0, 2, 1, 3].forEach(function (side) {
      var len = side % 2 ? box[3] - box[1] : box[2] - box[0], n = 0;
      while (n < len * .6 && differ(side, n) < .02) n++;
      if (!n || n >= len * .6 || Math.max(differ(side, n + 1), differ(side, n + 2)) < .85) return;
      box[side] += (side < 2 ? 1 : -1) * (n + 1);
    });
    if (box[2] - box[0] === w && box[3] - box[1] === h) return im;
    var c = document.createElement('canvas'), x = Math.round(box[0] / k), y = Math.round(box[1] / k); c.width = Math.round((box[2] - box[0]) / k); c.height = Math.round((box[3] - box[1]) / k); c.getContext('2d').drawImage(im, -x, -y); return c;
  }
  /** A picture ready to correct: a plain background is only made white, any other one is removed. */
  function cutStart(im) {
    var b = noBars(im), p = whiten(b); if (!p) return cutOut(b);
    var f = cutCanvas(p, p.width, p.height); return Promise.resolve({ im: f.c, px: f.d.data, a: new Float32Array(p.width * p.height).fill(1), w: p.width, h: p.height });
  }
  /** A cut-out for the library, without a look by the owner first. */
  function toCut(im) {
    var b = noBars(im), p = whiten(b); if (p) return Promise.resolve(p);
    toast('Melepas latar…'); return cutOut(b).then(function (s) { var c = s.none ? null : cutDone(s); if (!c) throw new Error('Tidak ketemu orang atau benda yang jelas. Coba gambar lain.'); return c; });
  }
  /** "Lepas latar" on an open picture: the cut-out opens, ready to correct; the picture itself stays. */
  function cutPic(x, el) {
    if (el.disabled) return;
    var t = top(), said = el.querySelector('span'), was = said.textContent, rest = function () { el.disabled = false; said.textContent = was; }; el.disabled = true; said.textContent = 'Melepas latar…';
    picImg(x.id).then(cutStart).then(function (s) { rest(); if (top() === t) cutFix(x, s); }, function (e) { rest(); toast(e.message, 'bad'); });
  }
  /** One dab of the brush. The middle always counts; near the rim only what looks like the middle does, so the brush can go over an edge. */
  function cutDab(s, cx, cy, r, on) {
    var px = s.px, c = [0, 0, 0], n = 0, x, y, i, k;
    for (y = Math.max(0, cy - 2); y <= Math.min(s.h - 1, cy + 2); y++) for (x = Math.max(0, cx - 2); x <= Math.min(s.w - 1, cx + 2); x++) { i = (y * s.w + x) * 4; for (k = 0; k < 3; k++) c[k] += px[i + k]; n++; }
    for (y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) for (x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) {
      var far = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / r; if (far > 1) continue;
      i = y * s.w + x; var off = n ? Math.abs(px[i * 4] - c[0] / n) + Math.abs(px[i * 4 + 1] - c[1] / n) + Math.abs(px[i * 4 + 2] - c[2] / n) : 0;
      var v = far < (on ? .45 : .75) ? 1 : Math.min(1, Math.max(0, (75 - off) / 25)) * Math.min(1, (1 - far) * 6);
      s.a[i] = on ? Math.max(s.a[i], v) : Math.min(s.a[i], 1 - v);
    }
  }
  /** Crumbs an eraser stroke leaves, or pinholes a restoring one leaves, inside the box it went over: the small ones follow the stroke. */
  function cutCrumbs(s, box, on) {
    var x0 = Math.max(0, box[0]), y0 = Math.max(0, box[1]), x1 = Math.min(s.w, box[2]), y1 = Math.min(s.h, box[3]), seen = new Uint8Array(s.w * s.h), most = s.w * s.h / 500;
    var odd = function (i) { return on ? s.a[i] < .5 : s.a[i] > 0; };
    for (var Y = y0; Y < y1; Y++) for (var X = x0; X < x1; X++) {
      var i = Y * s.w + X; if (seen[i] || !odd(i)) continue;
      var got = [i], n = 0; seen[i] = 1;
      while (n < got.length) {
        var p = got[n++], x = p % s.w;
        [x ? p - 1 : -1, x < s.w - 1 ? p + 1 : -1, p - s.w, p + s.w].forEach(function (q) { if (q >= 0 && q < seen.length && !seen[q] && odd(q)) { seen[q] = 1; got.push(q); } });
      }
      if (got.length < most) got.forEach(function (q) { s.a[q] = on ? 1 : 0; });
    }
  }
  /** The cut-out with a brush: erase what should go, bring back what is missing. */
  function cutFix(x, s) {
    var on = s.none, size = 'm', old = [], view = null, vx, out, last = null, box = null, SIZES = [['s', 'Kecil'], ['m', 'Sedang'], ['l', 'Besar']];
    /** Draws a part again. While bringing back, what is gone shows through faintly. */
    var draw = function (x0, y0, x1, y1) {
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(s.w, x1); y1 = Math.min(s.h, y1); if (x1 <= x0 || y1 <= y0) return;
      for (var Y = y0; Y < y1; Y++) for (var X = x0; X < x1; X++) { var i = Y * s.w + X, v = on ? .3 + .7 * s.a[i] : s.a[i]; for (var k = 0; k < 3; k++) out.data[i * 4 + k] = s.px[i * 4 + k] * v + 255 * (1 - v); out.data[i * 4 + 3] = 255; }
      vx.putImageData(out, 0, 0, x0, y0, x1 - x0, y1 - y0);
    };
    var all = function () { draw(0, 0, s.w, s.h); };
    openLayer({ title: 'Rapikan', cls: 'wide', cut: {
      way: function (v) { on = v === 'on'; all(); }, size: function (v) { size = v; },
      undo: function (b) { if (old.length) s.a = old.pop(); b.disabled = !old.length; all(); },
      save: function (b) {
        var c = cutDone(s); if (!c) { toast('Belum ada yang tersisa.', 'bad'); return; }
        b.disabled = true;
        call('kontenPicAdd', { type: 'lepas', name: x.name, words: x.words, ok: false, data: shrink(c, 2160, .92).data, w: c.width, h: c.height, thumb: shrink(c, 240, .72).data }).then(function (r) {
          gotPics(r.pics); PT = 'lepas'; back(function () { openPicItem(r.id); toast('Tersimpan di Potongan.'); }, 2);
        }, function (e) { b.disabled = false; toast(e.message, 'bad'); });
      } },
      body: '<div class="sheet-body cut-body"><div class="cut-tools">' + seg('cut-way', [['off', 'Hapus'], ['on', 'Kembalikan']], on ? 'on' : 'off', 'Kuas') + seg('cut-size', SIZES, size, 'Ukuran kuas') + '</div><div class="cut-box"><canvas class="cut-view" width="' + s.w + '" height="' + s.h + '" role="img" aria-label="Potongan"></canvas></div></div>',
      foot: '<button type="button" class="btn ghost" data-act="cut-undo" disabled>Urungkan</button><button type="button" class="btn primary" data-act="cut-save">Simpan</button>',
      after: function (el) {
        view = el.querySelector('.cut-view'); vx = view.getContext('2d'); out = vx.createImageData(s.w, s.h); all(); if (s.none) toast('Tidak ketemu otomatis. Usap yang mau dipakai.');
        var to = function (e) {
          var b = view.getBoundingClientRect(), k = s.w / b.width, X = Math.round((e.clientX - b.left) * k), Y = Math.round((e.clientY - b.top) * k), r = Math.max(3, Math.round({ s: 9, m: 20, l: 40 }[size] * k)), from = last || [X, Y];
          var steps = Math.max(1, Math.ceil(Math.max(Math.abs(X - from[0]), Math.abs(Y - from[1])) / (r / 3)));
          for (var i = 1; i <= steps; i++) cutDab(s, Math.round(from[0] + (X - from[0]) * i / steps), Math.round(from[1] + (Y - from[1]) * i / steps), r, on);
          draw(Math.min(X, from[0]) - r, Math.min(Y, from[1]) - r, Math.max(X, from[0]) + r + 1, Math.max(Y, from[1]) + r + 1); last = [X, Y];
          box = box ? [Math.min(box[0], X - r), Math.min(box[1], Y - r), Math.max(box[2], X + r), Math.max(box[3], Y + r)] : [X - r, Y - r, X + r, Y + r];
        };
        view.addEventListener('pointerdown', function (e) { if (e.button || last) return; e.preventDefault(); view.setPointerCapture(e.pointerId); old.push(s.a.slice()); if (old.length > 12) old.shift(); el.querySelector('[data-act="cut-undo"]').disabled = false; to(e); });
        view.addEventListener('pointermove', function (e) { if (last && view.hasPointerCapture(e.pointerId)) to(e); });
        ['pointerup', 'pointercancel'].forEach(function (n) { view.addEventListener(n, function () { if (last) { cutCrumbs(s, box, on); all(); } last = box = null; }); });
      } });
  }

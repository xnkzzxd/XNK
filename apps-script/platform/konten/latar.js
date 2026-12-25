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
  /** How sure the model is that a point belongs to the subject: 320 × 320 numbers from 0 to 1. */
  function cutGuess(im) {
    return cutModel().then(function (run) { return new Promise(function (ok) { setTimeout(function () { ok(run); }, 60); }); }).then(function (run) {   // let the page show "Melepas latar…" first
      var n = CUT_N * CUT_N, d = cutCanvas(im, CUT_N, CUT_N).d.data, a = new Float32Array(n * 3), M = [.485, .456, .406], S = [.229, .224, .225], feed = {};
      for (var i = 0; i < n; i++) for (var k = 0; k < 3; k++) a[k * n + i] = (d[i * 4 + k] / 255 - M[k]) / S[k];
      feed[run.inputNames[0]] = new window.ort.Tensor('float32', a, [1, 3, CUT_N, CUT_N]);
      return run.run(feed).then(function (r) { return r[run.outputNames[0]].data; });
    });
  }
  /** Stretches the guess to clear yes and no, and drops loose bits smaller than 1/20 of the largest piece. null = nothing found. */
  function cutMask(g) {
    var n = g.length, lo = Infinity, hi = -Infinity, i, m = new Float32Array(n), of = new Int32Array(n), size = [0], big = 0;
    for (i = 0; i < n; i++) { if (g[i] < lo) lo = g[i]; if (g[i] > hi) hi = g[i]; }
    if (hi < .3) return null;
    for (i = 0; i < n; i++) m[i] = Math.min(1, Math.max(0, ((g[i] - lo) / (hi - lo) - .1) / .4));
    for (i = 0; i < n; i++) {
      if (m[i] < .3 || of[i]) continue;
      var id = size.length, go = [i]; size.push(0); of[i] = id;
      while (go.length) {
        var p = go.pop(), x = p % CUT_N; size[id]++;
        [x ? p - 1 : -1, x < CUT_N - 1 ? p + 1 : -1, p - CUT_N, p + CUT_N].forEach(function (q) { if (q >= 0 && q < n && !of[q] && m[q] >= .3) { of[q] = id; go.push(q); } });
      }
      big = Math.max(big, size[id]);
    }
    if (big < n * .01) return null;
    for (i = 0; i < n; i++) if (size[of[i]] < big / 20) m[i] = 0;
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
  /** The subject of a picture on white, cropped to it. */
  function cutOut(im) {
    var W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height, k = Math.min(1, 1200 / Math.max(W0, H0)), w = Math.max(1, Math.round(W0 * k)), h = Math.max(1, Math.round(H0 * k));
    return cutGuess(im).then(function (g) {
      var m = cutMask(g); if (!m) throw new Error('Tidak ketemu orang atau benda yang jelas. Coba gambar lain.');
      var f = cutCanvas(im, w, h), d = f.d.data, a = cutEdges(d, m, w, h), x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (var i = 0; i < a.length; i++) {
        for (var c = 0; c < 3; c++) d[i * 4 + c] = Math.round(d[i * 4 + c] * a[i] + 255 * (1 - a[i]));
        if (a[i] > .1) { var x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) throw new Error('Tidak ketemu orang atau benda yang jelas. Coba gambar lain.');
      f.x.putImageData(f.d, 0, 0);
      var o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(f.c, -x0, -y0); return o;
    });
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
  /** A cut-out for the library: a plain background is only made white, any other one is removed. */
  function toCut(im) { var b = noBars(im), p = whiten(b); if (p) return Promise.resolve(p); toast('Melepas latar…'); return cutOut(b); }
  /** "Lepas latar" on an open picture: a new cut-out beside it; the picture itself stays. */
  function cutPic(x, el) {
    if (el.disabled) return;
    var t = top(), said = el.querySelector('span'), was = said.textContent; el.disabled = true; said.textContent = 'Melepas latar…';
    picImg(x.id).then(toCut).then(function (c) {
      return call('kontenPicAdd', { type: 'lepas', name: x.name, words: x.words, ok: false, data: shrink(c, 2160, .92).data, w: c.width, h: c.height, thumb: shrink(c, 240, .72).data });
    }).then(function (r) {
      gotPics(r.pics); PT = 'lepas'; if (top() !== t) { toast('Tersimpan di Potongan.'); return; }
      back(function () { openPicItem(r.id); toast('Tersimpan di Potongan.'); });
    }, function (e) { el.disabled = false; said.textContent = was; toast(e.message, 'bad'); });
  }

  // ── Kata-kataku (T-3950, docs/konten/README.md): the owner's own words, the AI's example of how to sound ────────────
  // Built into konten.js (tools/build-konten.js), so it shares the helpers above. Server: adapters/konten.js kontenVoice*.
  // A WhatsApp chat is read on the device (KONTENWA, wa.js): only the owner's own ticked messages are sent to the server.
  Object.assign(HELP, {
    kata: 'AI meniru cara ngomong dari tulisan ini. Tiap kali menulis, dipilih paling banyak 5 yang paling cocok. Isinya dikirim ke AI gratis, jadi jangan simpan nama klien. Fakta dan angka di sini tidak dipakai AI.',
    tempelkata: 'Tempel tulisan yang kamu tulis sendiri, bukan buatan AI. Boleh banyak sekaligus: beri garis --- di antara dua tulisan. Bisa juga bicara lewat tombol mikrofon di keyboard HP.',
    walink: 'Di WhatsApp: buka chat, Info atau ⋮, Ekspor chat, Tanpa media. Chat dibaca di perangkat ini saja. Pesan orang lain tidak disimpan dan tidak dikirim.',
  });
  var VUSE = { caption: 'Caption', threads: 'Threads', cerita: 'Cerita', chat: 'Chat', slide: 'Slide' }, VFROM = { tempel: 'Ditempel', wa: 'WhatsApp', wawancara: 'Wawancara', edit: 'Dari postmu' };
  var VASK = ['Saran gym apa yang paling bikin kamu kesal?', 'Kenapa kamu jadi coach?', 'Apa yang paling sering ditanya klien baru?', 'Kesalahan apa yang dulu kamu sendiri lakukan waktu latihan?', 'Ceritakan satu klien yang bikin kamu bangga. Tanpa nama.', 'Kalau teman mau mulai gym besok, kamu bilang apa?',
    'Apa yang orang kira penting, padahal tidak?', 'Kapan terakhir kamu malas latihan, dan kamu ngapain?', 'Apa yang kamu bilang ke klien yang mau menyerah?', 'Makanan apa yang menurutmu salah dimusuhi?', 'Kenapa kamu bikin aplikasi sendiri?', 'Apa satu hal yang kamu harap semua orang tahu soal latihan?'];
  var VO = { d: null, show: '', all: false };   // d = {list, habits, need}

  function voLoad() { return call('kontenVoice').then(voGot, function (e) { toast(e.message, 'bad'); }); }
  function voGot(d) { VO.d = d; voDraw(); return d; }
  function openVoice() {
    VO.all = false;
    openLayer({ title: 'Kata-kataku', cls: 'wide tall', voice: true, body: '<div class="sheet-body" id="v-box">' + skel(3) + '</div>', after: function () { voDraw(); voLoad(); } });
  }
  function voDraw() {
    var b = $('v-box'), d = VO.d; if (!b || !d) return;
    var own = d.list.filter(function (x) { return !x.before; }), fix = d.list.length - own.length, h = d.habits, act = function (a, ic, t, s) { return '<button type="button" class="row" data-act="' + a + '">' + tile(ic) + '<span class="grow"><span class="t">' + t + '</span><span class="sub">' + s + '</span></span>' + chev() + '</button>'; };
    var asked = VASK.filter(function (q) { return d.list.some(function (x) { return x.ask === q; }); }).length;
    var l = d.list.filter(function (x) { return !VO.show || x.origin === VO.show; }), some = VO.all ? l : l.slice(0, 30);
    b.innerHTML = '<div class="two"><div>' + h2('Yang AI pelajari', 'kata') + '<div class="card pad"><div class="vo-n"><b class="num">' + own.length + '</b> tulisan' + (fix ? ' · <b class="num">' + fix + '</b> koreksi' : '') + '</div><div class="sub">' +
      (h ? 'Kalimatmu rata-rata ' + Math.round(h.length) + ' kata.' + (h.casual.length ? ' Sering: ' + esc(h.casual.slice(0, 6).join(', ')) + '.' : '') : own.length ? 'Tambah sampai minimal ' + d.need + ' tulisan supaya gayamu terbaca.' : 'Belum ada tulisanmu. AI belum tahu cara kamu ngomong.') + '</div></div>' +
      '<div class="card" style="margin-top:12px">' + act('v-paste', 'edit', 'Tempel tulisan', 'Caption atau Threads lama') + act('v-wa', 'phone', 'Dari WhatsApp', 'Hanya pesanmu sendiri') + act('v-ask', 'smile', 'Jawab pertanyaan', asked ? asked + ' dari ' + VASK.length + ' dijawab' : VASK.length + ' pertanyaan, boleh dilewati') + '</div></div><div>' +
      h2('Tulisan') + (d.list.length ? '<select class="in" id="v-show" aria-label="Saring tulisan">' + opts([['', 'Semua']].concat(Object.keys(VFROM).map(function (k) { return [k, VFROM[k]]; })), VO.show) + '</select>' : '') +
      '<div class="card" style="margin-top:12px">' + some.map(function (x) { return '<button type="button" class="row" data-act="v-one" data-k="' + esc(x.id) + '"><span class="grow"><span class="t6 vo-t">' + esc(x.text) + '</span><span class="sub">' + esc([VUSE[x.use], x.before ? 'Koreksi' : VFROM[x.origin], x.active ? '' : 'tidak dipakai'].filter(Boolean).join(' · ')) + '</span></span>' + chev() + '</button>'; }).join('') +
      (l.length > some.length ? '<button type="button" class="row" data-act="v-all"><span class="grow t6">Semua ' + l.length + ' tulisan</span>' + chev() + '</button>' : '') + (l.length ? '' : '<div class="empty">' + (d.list.length ? 'Belum ada di sini.' : 'Mulai dari 10 caption lama yang kamu suka.') + '</div>') + '</div></div></div>';
  }
  /** Texts → the server, in parts small enough for one request. */
  function voAdd(list) {
    var parts = [[]], n = 0;
    list.forEach(function (x) { var s = JSON.stringify(x).length; if (n + s > 24000 || parts[parts.length - 1].length >= 50) { parts.push([]); n = 0; } parts[parts.length - 1].push(x); n += s; });
    var added = 0;
    return parts.reduce(function (q, p) { return q.then(function () { return call('kontenVoiceAdd', p).then(function (d) { added += d.added; voGot(d); }); }); }, Promise.resolve()).then(function () { return added; });
  }
  function voSaid(n) { return n ? n + ' tulisan disimpan.' : 'Semua sudah ada.'; }
  function voKind(cur) { return fld('Untuk post', '<select class="in" id="v-kind">' + opts([['both', 'Semua']].concat(Object.keys(R.KINDS).map(function (k) { return [k, R.KINDS[k][0]]; })), cur || 'both') + '</select>'); }
  function voUse(cur) { return fld('Jenis tulisan', '<select class="in" id="v-use">' + opts(['caption', 'threads', 'cerita', 'chat'].map(function (k) { return [k, VUSE[k]]; }), cur) + '</select>'); }

  function voPaste() {
    openLayer({ title: 'Tempel tulisan', body: '<div class="sheet-body">' + h2('Tulisanmu sendiri', 'tempelkata') + '<div class="form"><textarea class="in" id="v-text" rows="9" aria-label="Tulisanmu" placeholder="Tempel di sini"></textarea><div class="sub" id="v-n" role="status"></div><div class="grid2">' + voUse('caption') + voKind() + '</div></div></div>', foot: '<button type="button" class="btn primary" data-act="v-save">Simpan</button>' });
  }
  function voWa() {
    openLayer({ title: 'Dari WhatsApp', cls: 'wide', wa: { chat: null, me: '', list: [], on: {} }, body: '<div class="sheet-body" id="w-box"></div>', foot: '<button type="button" class="btn primary" data-act="v-wago" id="w-go">Baca</button>', after: function () { waDraw(this.wa); } });
  }
  function waDraw(w) {
    var b = $('w-box'), go = $('w-go'); if (!b) return;
    if (!w.chat) { b.innerHTML = h2('Chat', 'walink') + '<div class="card"><button type="button" class="row" data-act="v-file">' + tile('upload') + '<span class="grow t">Buka file chat</span>' + chev() + '</button></div><input type="file" id="w-file" accept=".txt,.zip,text/plain,application/zip" hidden><div class="form" style="margin-top:12px">' + fld('Atau tempel chat', '<textarea class="in" id="w-text" rows="7" placeholder="12/12/26, 10.11 - Nama: pesan"></textarea>') + '</div>'; go.textContent = 'Baca'; go.disabled = false; return; }
    var n = w.list.filter(function (t, i) { return w.on[i]; }).length;
    b.innerHTML = '<div class="form">' + fld('Kamu yang mana?', '<select class="in" id="w-me">' + opts([['', 'Pilih namamu']].concat(KONTENWA.names(w.chat).map(function (x) { return [x, x]; })), w.me) + '</select>') + '</div>' +
      (w.me ? h2('Pesanmu', '', '') + '<div class="sub" style="margin-bottom:8px">Nyalakan yang boleh dipelajari AI. Lewati yang menyebut klien atau hal pribadi.</div><div class="card">' + (w.list.length ? '<button type="button" class="row" data-act="v-every">' + icon('check', 20) + '<span class="grow t6" id="w-every">' + (n === w.list.length ? 'Lepas semua' : 'Pilih semua') + '</span></button>' + w.list.map(function (t, i) { return '<div class="row"><span class="grow t6 vo-t">' + esc(t) + '</span>' + sw(w.on[i], 'v-tick', 'Pakai pesan ' + (i + 1), ' data-v="' + i + '"') + '</div>'; }).join('') : '<div class="empty">Tidak ada pesan yang cukup panjang.</div>') + '</div>' : '');
    go.textContent = n ? 'Simpan ' + n + ' pesan' : 'Simpan'; go.disabled = !n;
  }
  function waRead(w, text) {
    var chat = KONTENWA.read(text); if (!chat.length) { toast('Ini tidak terbaca sebagai chat WhatsApp.', 'bad'); return; }
    w.chat = chat; waDraw(w);
  }
  function waFile(f) { var w = top().o.wa; (/\.zip$/i.test(f.name) || /zip/.test(f.type) ? f.arrayBuffer().then(KONTENWA.unzip) : f.text()).then(function (t) { if (top() && top().o.wa === w) waRead(w, t); }, function (e) { toast(e.message, 'bad'); }); }

  /** One question at a time; the next one that has no answer yet. */
  function voAsk() {
    openLayer({ title: 'Jawab pertanyaan', ask: { left: voLeft() }, body: '<div class="sheet-body" id="q-box"></div>', foot: '<button type="button" class="btn ghost" data-act="v-skip">Lewati</button><button type="button" class="btn primary" data-act="v-answer">Simpan</button>', after: function () { voAskDraw(this.ask); } });
  }
  function voLeft() { return VASK.filter(function (q) { return !VO.d || !VO.d.list.some(function (x) { return x.ask === q; }); }); }
  function voAskDraw(a) {
    var b = $('q-box'), q = a.left[0]; if (!b) return;
    if (!q) { back(function () { toast('Semua pertanyaan sudah lewat. Makasih!'); }); return; }
    b.innerHTML = '<div class="vo-q">' + esc(q) + '</div><div class="form"><textarea class="in" id="q-text" rows="7" maxlength="1500" aria-label="' + esc(q) + '" placeholder="Jawab seperti ngobrol. Boleh bicara lewat mikrofon keyboard."></textarea></div>';
    rcMics(b); $('q-text').focus({ preventScroll: true });
  }
  function voOne(x) {
    openLayer({ title: x.before ? 'Koreksi' : VFROM[x.origin], vo: x, body: '<div class="sheet-body">' + (x.before ? h2('AI menulis') + '<div class="card pad vo-full">' + esc(x.before) + '</div>' + h2('Kamu mengubah jadi') : x.ask ? '<div class="sub" style="margin-bottom:8px">' + esc(x.ask) + '</div>' : '') + '<div class="card pad vo-full">' + esc(x.text) + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><span class="grow t6">Dipakai AI</span>' + sw(x.active, 'v-on', 'Dipakai AI') + '</div><button type="button" class="row red" data-act="v-del">' + icon('trash', 20) + '<span class="grow t6">Hapus</span></button></div></div>' });
  }
  function voClick(a, el, k, val) {
    var l = top(), w = l && l.o.wa, busy = function (t) { el.disabled = true; el.textContent = t; }, free = function (t) { return function (e) { el.disabled = false; el.textContent = t; toast(e.message, 'bad'); }; };
    switch (a) {
      case 'v-open': openVoice(); break;
      case 'v-paste': voPaste(); break;
      case 'v-wa': voWa(); break;
      case 'v-ask': if (voLeft().length) voAsk(); else toast('Semua pertanyaan sudah dijawab.'); break;
      case 'v-all': VO.all = true; voDraw(); break;
      case 'v-one': voOne(VO.d.list.filter(function (x) { return x.id === k; })[0]); break;
      case 'v-save': { var t = KONTENWA.split($('v-text').value), use = $('v-use').value, kind = $('v-kind').value; if (!t.length) { toast('Tempel dulu tulisannya.', 'bad'); break; } busy('Menyimpan…');
        voAdd(t.map(function (x) { return { text: x, use: use, kind: kind, origin: 'tempel' }; })).then(function (n) { if (top() === l) back(); toast(voSaid(n)); }, free('Simpan')); break; }
      case 'v-file': $('w-file').click(); break;
      case 'v-tick': w.on[val] = !w.on[val]; waTick(w, el, val); break;
      case 'v-every': { var every = w.list.every(function (t, i) { return w.on[i]; }); w.list.forEach(function (t, i) { w.on[i] = !every; }); waDraw(w); break; }
      case 'v-wago': if (!w.chat) { waRead(w, $('w-text').value); break; } busy('Menyimpan…');
        voAdd(w.list.filter(function (x, i) { return w.on[i]; }).map(function (x) { return { text: x, use: 'chat', kind: 'both', origin: 'wa' }; })).then(function (n) { if (top() === l) back(); toast(voSaid(n)); }, free('Simpan')); break;
      case 'v-skip': l.o.ask.left.shift(); voAskDraw(l.o.ask); break;
      case 'v-answer': { var said = $('q-text').value.trim(), q = l.o.ask.left[0]; if (said.split(/\s+/).length < 3) { toast('Jawab sedikit lebih panjang, atau Lewati.', 'bad'); break; } busy('Menyimpan…');
        voAdd([{ text: said, use: 'cerita', kind: 'both', origin: 'wawancara', ask: q }]).then(function () { el.disabled = false; el.textContent = 'Simpan'; l.o.ask.left.shift(); if (top() === l) voAskDraw(l.o.ask); }, free('Simpan')); break; }
      case 'v-on': { var x = l.o.vo; x.active = !x.active; el.setAttribute('aria-checked', String(x.active)); voDraw(); call('kontenVoiceSet', x.id, { active: x.active }).then(voGot, function (e) { toast(e.message, 'bad'); voLoad(); }); break; }
      case 'v-del': if (!confirmed('v' + l.o.vo.id)) { toast('Ketuk Hapus lagi untuk menghapus tulisan ini.'); break; }
        { var id = l.o.vo.id; VO.d.list = VO.d.list.filter(function (y) { return y.id !== id; }); back(voDraw); call('kontenVoiceRemove', id).then(function (d) { voGot(d); toast('Tulisan dihapus.'); }, function (e) { toast(e.message, 'bad'); voLoad(); }); } break;
      default: return false;
    }
    return true;
  }
  function waTick(w, el, i) { el.setAttribute('aria-checked', String(!!w.on[i])); var n = w.list.filter(function (t, j) { return w.on[j]; }).length, go = $('w-go'); go.textContent = n ? 'Simpan ' + n + ' pesan' : 'Simpan'; go.disabled = !n; $('w-every').textContent = n === w.list.length ? 'Lepas semua' : 'Pilih semua'; }
  document.addEventListener('change', function (ev) {
    var i = ev.target.id;
    if (i === 'v-show') { VO.show = ev.target.value; VO.all = false; voDraw(); }
    else if (i === 'w-file') { if (ev.target.files[0]) waFile(ev.target.files[0]); ev.target.value = ''; }
    else if (i === 'w-me') { var w = top().o.wa; w.me = ev.target.value; w.list = w.me ? KONTENWA.of(w.chat, w.me) : []; w.on = {}; waDraw(w); }
  });
  document.addEventListener('input', function (ev) { if (ev.target.id !== 'v-text') return; var n = KONTENWA.split(ev.target.value).length; $('v-n').textContent = n > 1 ? 'Terbaca ' + n + ' tulisan.' : ''; });

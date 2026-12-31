// =============================================================================
// Fase AT gelombang 3 (T-3846): rencana makan tertulis untuk satu klien.
//   - Disimpan di RencanaGizi: bagian 'menu' (draf) dan 'menu-kirim' (salinan yang dilihat klien; kosong = ditarik kembali).
//   - Isi: { waktu: [{k, n, j, kal}], hari: [{ <k>: { it: [[id makanan, gram]], alt: [[[id, gram], …]], cat } }], cat, mulai }.
//     1–7 hari yang berulang: 7 hari = Senin–Minggu, kurang dari 7 = berputar mulai tanggal kirim (`mulai`).
//   - Klien tanpa rencana yang dikirim tetap memakai menu otomatis (Nutrisi.gs), tidak berubah.
//   - Pemilik dan dietisien menulis untuk semua kliennya; coach hanya untuk klien yang punya dietisien (keputusan pemilik 2026-12-30).
//   - Serat, natrium dan gula hanya dihitung di layar dari foods.min.json (tools/build-mikro.js); yang belum ada datanya ditulis apa adanya.
//   - Template: sheet TemplateMenu, dipakai bersama satu akun, tanpa data klien.
// =============================================================================

const MG = { waktuMax: 8, hariMax: 7, itemMax: 15, altMax: 3, gramMax: 1500, catMax: 300, namaMax: 30, templateMax: 60, gulaMax: 50 };
const MG_TPL_SHEET = 'TemplateMenu';
const MG_TPL_HEADERS = ['ID', 'Nama', 'Isi', 'Oleh', 'Dibuat Pada'];
const MG_WAKTU = [['w1', 'Sarapan', '07:00', 0.25], ['w2', 'Makan siang', '12:30', 0.35], ['w3', 'Camilan', '16:00', 0.10], ['w4', 'Makan malam', '19:00', 0.30]];

/** Waktu catatan makan (sarapan | siang | malam | camilan) untuk satu waktu makan: dari namanya, lalu jamnya. */
function _mgLog_(w) {
  if (/camilan|cemilan|snack|selingan|kudapan/i.test(w.n)) return 'camilan';
  if (/sahur|sarapan/i.test(w.n)) return 'sarapan';
  if (/siang/i.test(w.n)) return 'siang';
  if (/malam|buka/i.test(w.n)) return 'malam';
  const h = Number(String(w.j).slice(0, 2)) || 0;
  return h < 10 ? 'sarapan' : h < 16 ? 'siang' : 'malam';
}

/** Murni: rencana dari browser → bersih (galat Indonesia). lengkap = setiap hari harus berisi (sebelum dikirim). */
function _mgClean_(x, lengkap) {
  x = x || {};
  const ws = Array.isArray(x.waktu) ? x.waktu : [], hs = Array.isArray(x.hari) ? x.hari : [], seen = {};
  if (!ws.length || ws.length > MG.waktuMax) throw new Error('Waktu makan harus 1 sampai ' + MG.waktuMax + '.');
  if (!hs.length || hs.length > MG.hariMax) throw new Error('Rencana makan harus 1 sampai ' + MG.hariMax + ' hari.');
  const waktu = ws.map(function(w) {
    const k = String((w || {}).k || ''), n = _careStr_(w.n, MG.namaMax, 'Nama waktu makan'), j = String(w.j || ''), kal = Math.round(Number(w.kal));
    if (!/^w\d{1,3}$/.test(k) || seen[k]) throw new Error('Waktu makan tidak valid.');
    seen[k] = true;
    if (!n) throw new Error('Beri nama setiap waktu makan.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(j)) throw new Error('Isi jam ' + n + '.');
    if (!(kal >= 0 && kal <= 4000)) throw new Error('Kalori ' + n + ' harus antara 0 dan 4.000.');
    return { k: k, n: n, j: j, kal: kal };
  }).sort(function(a, b) { return a.j < b.j ? -1 : a.j > b.j ? 1 : 0; });
  const items = function(list) {
    list = Array.isArray(list) ? list : [];
    if (list.length > MG.itemMax) throw new Error('Satu waktu makan paling banyak ' + MG.itemMax + ' makanan.');
    return list.map(function(i) {
      const id = String((i || [])[0]), g = _nutR1_(Number((i || [])[1]));
      if (!_nutF_(id)) throw new Error('Makanan tidak dikenal.');
      if (!(g >= 1 && g <= MG.gramMax)) throw new Error('Porsi ' + _nutF_(id).n + ' harus antara 1 dan ' + MG.gramMax + ' gram.');
      return [id, g];
    });
  };
  const hari = hs.map(function(d, i) {
    const out = {};
    waktu.forEach(function(w) {
      const m = (d || {})[w.k];
      if (!m) return;
      const it = items(m.it), alt = (Array.isArray(m.alt) ? m.alt : []).map(items).filter(function(a) { return a.length; }), cat = _careStr_(m.cat, MG.catMax, 'Catatan');
      if (alt.length > MG.altMax) throw new Error('Pilihan lain paling banyak ' + MG.altMax + ' per waktu makan.');
      if (!it.length && !alt.length && !cat) return;
      if (lengkap && !it.length && alt.length) throw new Error('Hari ' + (i + 1) + ', ' + w.n + ': isi menu utamanya dulu.');
      out[w.k] = { it: it, alt: alt, cat: cat };
    });
    if (lengkap && !Object.keys(out).some(function(k) { return out[k].it.length; })) throw new Error('Hari ' + (i + 1) + ' masih kosong.');
    return out;
  });
  return { waktu: waktu, hari: hari, cat: _careStr_(x.cat, 600, 'Catatan rencana') };
}

/** Murni: makanan yang bertabrakan dengan pantangan klien → [{ hari, k, id, n }]. */
function _mgRisk_(plan, pantangan) {
  const ban = pantangan || [], out = [];
  if (!ban.length) return out;
  plan.hari.forEach(function(d, hi) {
    Object.keys(d).forEach(function(k) {
      [d[k].it].concat(d[k].alt).forEach(function(list) { list.forEach(function(i) {
        const f = _nutF_(i[0]);
        if ((f.a.some(function(a) { return ban.indexOf(a) !== -1; }) || (ban.indexOf('laktosa') !== -1 && f.lak)) && !out.some(function(o) { return o.hari === hi && o.k === k && o.id === i[0]; })) out.push({ hari: hi, k: k, id: i[0], n: f.n });
      }); });
    });
  });
  return out;
}

/** Murni: hari ke berapa (0…) yang berlaku pada tanggal iso. 7 hari mengikuti Senin–Minggu. */
function _mgIndex_(plan, iso) {
  const n = plan.hari.length;
  if (n === 7) return _nutDaysBetween_(_nutMonday_(iso), iso);
  const d = _nutDaysBetween_(plan.mulai || iso, iso);
  return ((d % n) + n) % n;
}

/** Bagian piring untuk satu makanan (dipakai layar dan saran tukar). */
function _mgSlot_(id) {
  const g = _nutF_(id).g;
  return /^Karbo/.test(g) ? 'karbo' : /^Sayur/.test(g) ? 'sayur' : g === 'Buah' ? 'buah' : /^(Lauk|Ikan|Telur)/.test(g) ? 'protein' : 'pelengkap';
}
function _mgItems_(list) { return list.map(function(i) { return _nutItem_(i[0], _mgSlot_(i[0]), i[1]); }); }

/** Murni: satu hari rencana dalam bentuk yang sama dengan _nutMenu_ (key = waktu catatan makan), ditambah jam, catatan dan pilihan lain. */
function _mgDay_(plan, iso) {
  const d = plan.hari[_mgIndex_(plan, iso)] || {}, meals = [];
  plan.waktu.forEach(function(w) {
    const m = d[w.k];
    if (!m) return;
    const its = _mgItems_(m.it);
    meals.push({ key: _mgLog_(w), k: w.k, label: w.n, jam: w.j, items: its, totals: _nutSum_(its), paket: null, cat: m.cat || '',
      alt: m.alt.map(function(a) { const x = _mgItems_(a); return { items: x, totals: _nutSum_(x) }; }) });
  });
  return { meals: meals, totals: _nutSum_([].concat.apply([], meals.map(function(m) { return m.items; }))), rencana: true };
}

/** Rencana yang sedang dilihat klien, atau null. */
function _mgSent_(memberId) {
  const s = _rgOf_(memberId)['menu-kirim'];
  if (s && s.isi && _pkzOver_(memberId)) return null;   // paket gizi lewat masa tambahannya: kembali ke menu otomatis, rencananya tetap tersimpan
  return s && s.isi ? { plan: s.isi, tgl: s.tgl, by: s.by } : null;
}

/** Boleh menulis rencana makan untuk klien ini? Coach hanya bila klien punya dietisien. */
function _mgMay_(row) {
  const who = _rgWho_();
  return who === 'pemilik' || _isGiziId_(who) || !!_memberGiziOf_(row);
}

/** Isi rencana sama dengan yang sudah dikirim (tanggal mulai tidak dihitung). */
function _mgSame_(a, b) {
  const strip = function(x) { const y = Object.assign({}, x); delete y.mulai; return JSON.stringify(y); };
  return strip(a) === strip(b);
}
/** Bagian getClientBundle.rencana.menu. */
function _mgForAdmin_(ctx, names) {
  const p = ctx.parts, d = p.menu && p.menu.isi ? p.menu : null, s = p['menu-kirim'] && p['menu-kirim'].isi ? p['menu-kirim'] : null;
  const meta = function(x) { return { tgl: x.tgl, by: x.by, name: names[x.by] || '' }; };
  return {
    boleh: _mgMay_(ctx.row), draf: d ? d.isi : null, oleh: d ? meta(d) : null,
    kirim: s ? Object.assign(meta(s), { mulai: s.isi.mulai, sama: !!d && _mgSame_(d.isi, s.isi) }) : null,
    aturan: _rmOf_(p), aturanDef: RM_DEF, makanan: _mfList_(), tukar: s ? _tkRows_(ctx.id, _addDaysIso_(ctx.c.today, -TK_DAYS + 1)).map(function(x) { return _tkOut_(x, names); }) : [],
    pantangan: ctx.c.profile.pantangan, hindari: ctx.asm ? ctx.asm.data.hindari || '' : '', waktu: MG_WAKTU, gulaMax: MG.gulaMax
  };
}

/** Bagian getPortalMore.nutrition.rencana: seluruh rencana (ringkas, nama makanan dari daftar di HP) untuk tampilan seminggu dan PDF. */
function _mgForClient_(sent, today, tk) {
  const all = _rgNames_(), n = all[sent.by];
  return { waktu: sent.plan.waktu, hari: sent.plan.hari, cat: sent.plan.cat, tgl: sent.tgl, oleh: sent.by === 'pemilik' ? '' : n || '', hariIni: _mgIndex_(sent.plan, today),
    makanan: _mfUsed_(sent.plan), tukar: (tk || []).filter(function(x) { return x.jawab; }).slice(0, 5).map(function(x) { return _tkOut_(x, all); }) };
}

/** Isi slide "Contoh menu": hari pertama rencana (yang dikirim, kalau belum: draf). */
function _mgSlide_(parts) {
  const p = (parts['menu-kirim'] && parts['menu-kirim'].isi) || (parts.menu && parts.menu.isi);
  if (!p) return null;
  const day = _mgDay_({ waktu: p.waktu, hari: [p.hari[0]] }, '2026-01-01'), meals = day.meals.filter(function(m) { return m.items.length; });
  return meals.length ? { kal: day.totals.kal, meals: meals.map(function(m) { return { n: m.label, j: m.jam, kal: m.totals.kal, it: m.items.map(function(i) { return i.n; }) }; }) } : null;
}

/** Dipanggil saveNutPlan (di dalam _locked_): simpan draf, kirim, atau tarik kembali. */
function _mgSave_(id, row, bagian, data) {
  if (!_mgMay_(row)) throw new Error('Rencana makan hanya untuk klien yang punya dietisien.');
  if (bagian === 'menu') { _rgAppend_(id, 'menu', data ? _mgClean_(data, false) : null); return; }
  if (!data) { _rgAppend_(id, 'menu-kirim', null); return; }
  const plan = _mgClean_(data.isi, true), risk = _mgRisk_(plan, _nutProfileFrom_(row).pantangan);
  if (risk.length && data.sadar !== true) throw new Error('Ada pantangan klien di rencana ini: ' + risk.map(function(r) { return r.n; }).filter(function(n, i, a) { return a.indexOf(n) === i; }).slice(0, 3).join(', ') + '. Ganti dulu atau centang peringatannya.');
  _rgAppend_(id, 'menu', plan);
  _rgAppend_(id, 'menu-kirim', Object.assign({}, plan, { mulai: _todayWib_() }));
}

/** Gram yang enak ditulis: kelipatan 5 (di bawah 20 g per 1 g). */
function _mgRound_(g) { return g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5; }

/**
 * Panel: draf dari aplikasi, tanpa menyimpan. req = { waktu, n }. Makan utama memakai menu otomatis (pantangan, anggaran, batas mingguan),
 * diskalakan ke kalori tiap waktu; camilan = buah atau camilan ringan. Jawaban: { hari: [...] }.
 */
function previewNutMenu(token, memberId, req) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const row = _memberRowOrThrow_(memberId).row, c = _nutComputeFor_(row);
  if (!_mgMay_(row)) throw new Error('Rencana makan hanya untuk klien yang punya dietisien.');
  if (!c.target.ok) throw new Error('Lengkapi data gizi dulu: ' + c.target.missingLabels.join(', ') + '.');
  const n = Math.max(1, Math.min(MG.hariMax, Math.floor(Number((req || {}).n) || 1)));
  const waktu = _mgClean_({ waktu: (req || {}).waktu, hari: [{}] }, false).waktu.filter(function(w) { return w.kal > 0; });
  if (!waktu.length) throw new Error('Isi kalori tiap waktu makan dulu.');
  const total = waktu.reduce(function(s, w) { return s + w.kal; }, 0), acak = Math.max(0, Math.min(999, Math.floor(Number((req || {}).acak) || 0)));
  const main = {}, extra = [];   // satu sarapan, siang dan malam dari menu otomatis; sisanya camilan
  waktu.forEach(function(w) { const l = _mgLog_(w); if (l === 'camilan' || main[l]) extra.push(w); else main[l] = w; });
  const mk = Object.keys(main), mainKal = mk.reduce(function(s, k) { return s + main[k].kal; }, 0);
  const hari = [], limits = _rmLimits_(_rmOf_(_rgOf_(c.id)));
  for (let i = 0; i < n; i++) hari.push({});
  if (mk.length) {
    const target = Object.assign({}, c.target, { kal: mainKal, protein: Math.round(c.target.protein * (1 + mainKal / total) / 2) });
    const shares = mk.map(function(k) { return [k, main[k].n, main[k].kal / mainKal]; });
    _nutPlanDays_(target, function(iso) { return { pantangan: c.profile.pantangan, anggaran: c.profile.anggaran, gaya: c.profile.gaya, seed: c.id + '|rm' + acak + '|' + iso, shares: shares, limits: limits }; }, '2026-01-05', n)
      .forEach(function(menu, i) { menu.meals.forEach(function(m) { hari[i][main[m.key].k] = { it: m.items.map(function(x) { return [x.id, _mgRound_(x.gram)]; }), alt: [], cat: '' }; }); });
  }
  const pool = _nutAllowed_(NUT_SLOTS.buah.concat(Object.keys(NUT_FOODS).filter(function(id) { return /^(JP011|JP006|HR001|CP005|CP011)$/.test(id); })), { pantangan: c.profile.pantangan, anggaran: c.profile.anggaran });
  extra.forEach(function(w) {
    for (let i = 0; i < n && pool.length; i++) {
      const pick = [], g = function(id, kal) { const b = _nutF_(id).por[0][1]; return _mgRound_(Math.max(b / 2, Math.min(b * 3, kal / _nutF_(id).kal * 100))); };
      const a = pool[_nutMix_(c.id + acak + w.k + i) % pool.length], two = w.kal > 180, b = pool[_nutMix_(c.id + acak + w.k + i + 'b') % pool.length];
      pick.push([a, g(a, two ? w.kal / 2 : w.kal)]);
      if (two && b !== a) pick.push([b, g(b, w.kal / 2)]);
      hari[i][w.k] = { it: pick, alt: [], cat: '' };
    }
  });
  hari.forEach(function(d) { _mgNeat_(d, total); });
  return { hari: hari };
}

/** Berat satu takaran: "2 buah" 100 g = 50 g per buah. */
function _mgUnitG_(f) {
  const m = /^(\d+)(?:\/(\d+))? /.exec(f.por[0][0]);
  return f.por[0][1] / (m && !/^\d+ g$/.test(f.por[0][0]) ? Number(m[1]) / Number(m[2] || 1) : 1);
}

/** Porsi yang wajar dimasak: lauk, sayur dan buah per setengah takaran; selisih kalorinya diambil nasi dan sejenisnya per 10 gram. */
function _mgNeat_(day, total) {
  const all = [], pokok = [];
  Object.keys(day).forEach(function(k) { day[k].it.forEach(function(x) { all.push(x); }); });
  all.forEach(function(x) {
    const f = _nutF_(x[0]), w = _mgUnitG_(f);
    if (f.g === 'Karbohidrat') { pokok.push(x); return; }
    if (w < 8) { x[1] = Math.max(5, Math.round(x[1] / 5) * 5); return; }
    x[1] = Math.round(Math.max(0.5, Math.min(w < 60 ? 3 : 2, Math.round(x[1] / w * 2) / 2)) * w);   // paling banyak 2 takaran (3 bila kecil, seperti telur)
  });
  const kal = function(l) { return l.reduce(function(s, x) { return s + _nutF_(x[0]).kal * x[1] / 100; }, 0); }, pk = kal(pokok);
  if (!pk) return;
  const r = Math.max(0.6, Math.min(2.5, (total - kal(all) + pk) / pk));
  pokok.forEach(function(x) { x[1] = Math.max(10, Math.round(x[1] * r / 10) * 10); });
}

function _mgTemplates_() {
  const names = _rgNames_(), me = _rgWho_();
  return _sheetRowsByName_(MG_TPL_SHEET).filter(function(r) { return r[0]; }).map(function(r) {
    let isi = null;
    try { isi = JSON.parse(String(r[2])); } catch (e) { return null; }
    return { id: String(r[0]), nama: String(r[1]), isi: isi, oleh: names[String(r[3])] || '', milik: me === 'pemilik' || String(r[3]) === me };
  }).filter(Boolean).reverse();
}

/** Panel: semua template rencana makan di akun ini (tanpa data klien). */
function getNutMenuTemplates(token) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  return _mgTemplates_();
}

/** Panel: simpan template baru (isi) atau hapus (id dan isi kosong). Menghapus hanya milik sendiri, pemilik boleh semua. */
function saveNutMenuTemplate(token, templateId, nama, isi) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const who = _rgWho_(), id = String(templateId || '').trim();
  _locked_(function() {
    if (id) {
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MG_TPL_SHEET), rows = sheet ? sheet.getDataRange().getValues() : [];
      const at = rows.map(function(r) { return String(r[0]); }).indexOf(id);
      if (at < 1) throw new Error('Template tidak ditemukan.');
      if (who !== 'pemilik' && String(rows[at][3]) !== who) throw new Error('Template ini dibuat orang lain.');
      sheet.deleteRow(at + 1);
      return;
    }
    const nm = _careStr_(nama, 60, 'Nama template'), plan = _mgClean_(isi, true);
    if (!nm) throw new Error('Beri nama template.');
    if (_mgTemplates_().length >= MG.templateMax) throw new Error('Template paling banyak ' + MG.templateMax + '. Hapus yang tidak dipakai dulu.');
    const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MG_TPL_SHEET), sheet = getOrCreateSheet_(MG_TPL_SHEET, MG_TPL_HEADERS);
    if (fresh) sheet.getRange(1, 1, 1000, MG_TPL_HEADERS.length).setNumberFormat('@');
    _appendRow_(sheet, ['TM-' + Date.now() + '-' + Math.floor(Math.random() * 1000), nm, JSON.stringify(plan), who, new Date().toISOString()]);
  });
  return _mgTemplates_();
}

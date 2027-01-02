'use strict';
// XNK HQ: payments that turn a plan on by themselves (T-4207, T-4208, docs/hq/README.md §5).
// A coach opens Bayar and gets the owner's own QRIS with the amount written in. Every open payment has its own amount
// (Rp 1–499 below the price), so the amount alone says whose it is. The reader in the HQ Android app sees DANA's
// "Pembayaran Masuk" notification and reports amount + time with its own key. Exactly one open payment with that amount
// → the plan turns on, the coach gets a receipt, the owner an alert with Batalkan (7 days). Anything else waits in
// Uang → Tunggu and turns nothing on. The QRIS text lives only in hq_settings, never in this repository.

const DAY = 864e5, HOUR = 36e5;
const OPEN_MS = DAY;            // a QR is valid for 24 hours
const KEEP_MS = 8 * DAY;        // its amount is not given out again until 7 days after that
const UNDO_MS = 7 * DAY;
const SILENT_MS = DAY;          // reader silent this long: owner warned, coaches get the proof photo first
const CLOCK_MS = 10 * 60e3;     // the phone's clock may be this far off
const MIN_PRICE = 10000, MAX_OFF = 499;
const QR_MAX = 213;             // the panel's QR drawer (Bagikan.html QR, version 10, level M)

// ── QRIS (EMVCo): tag, two-digit length, value; CRC16-CCITT over everything up to and including "6304" ────────────
function crc16(s) {
  let c = 0xffff;
  for (const b of new TextEncoder().encode(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function tlv(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const t = s.slice(i, i + 2), n = s.slice(i + 2, i + 4);
    if (!/^\d\d$/.test(t) || !/^\d\d$/.test(n) || i + 4 + Number(n) > s.length) return null;
    out.push([t, s.slice(i + 4, i + 4 + Number(n))]);
    i += 4 + Number(n);
  }
  return out;
}
/** The text inside a QRIS picture → {text, merchant, tags} or throws a plain reason. */
function qrisRead(text) {
  text = String(text == null ? '' : text).replace(/[\r\n\t]/g, '').trim();
  const tags = /^000201/.test(text) && text.length <= 600 ? tlv(text) : null;
  if (!tags || text.slice(-8, -4) !== '6304' || crc16(text.slice(0, -4)) !== text.slice(-4).toUpperCase()) throw new Error('Isi QRIS tidak terbaca. Salin lagi seluruh isinya.');
  const get = t => (tags.filter(x => x[0] === t)[0] || [])[1] || '';
  if (get('53') !== '360' || get('58') !== 'ID') throw new Error('Ini bukan QRIS rupiah.');
  if (get('01') === '12' || get('54')) throw new Error('QRIS ini sudah berisi jumlah. Pakai QRIS toko yang tetap.');
  return { text, merchant: get('59').trim(), tags };
}
/** The same QRIS, asking for one exact amount (and no tip). */
function qrisAmount(text, amount) {
  if (!(Number.isInteger(amount) && amount > 0)) throw new Error('Jumlah tidak valid.');
  const out = [];
  let put = false;
  for (const [t, v] of qrisRead(text).tags) {
    if (['54', '55', '56', '57', '63'].indexOf(t) !== -1) continue;
    if (!put && Number(t) > 54) { out.push(['54', String(amount)]); put = true; }
    out.push([t, t === '01' ? '12' : v]);
  }
  const s = out.map(x => x[0] + String(x[1].length).padStart(2, '0') + x[1]).join('') + '6304';
  return s + crc16(s);
}
/** An amount just below the price that no other payment had lately; 0 = none left. rnd() → 0…1. */
function pickAmount(price, taken, rnd) {
  const used = new Set(taken.map(Number)), free = [];
  for (let k = 1; k <= MAX_OFF; k++) if (!used.has(price - k)) free.push(price - k);
  return free.length ? free[Math.min(free.length - 1, Math.floor(rnd() * free.length))] : 0;
}

/**
 * o: sql, legacy (adapters/hq.js: tx), now, mail, ownerEmail, quote(slug, tier, cycle, code), tell(slug, subject, text),
 * log(slug, what, by, told), tierName(tier, custom), requireOwner(token), pure.
 */
function createPay(o) {
  const sql = o.sql, legacy = o.legacy, P = o.pure, now = o.now || (() => Date.now());
  const bad = m => new Error(m);
  const errMsg = e => String(e && e.message ? e.message : e);
  const rp = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  const CYC = { bulanan: 'bulanan', tahunan: 'tahunan', lifetime: 'lifetime' };
  const hex = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, x => x.toString(16).padStart(2, '0')).join(''); };
  const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), x => x.toString(16).padStart(2, '0')).join('');
  const ms = v => (v ? new Date(v).getTime() : 0);

  async function get(k, tx) { const r = await (tx || sql)`select value from hq_settings where key = ${k}`; return r.length && r[0].value && typeof r[0].value === 'object' ? r[0].value : {}; }
  async function put(k, v, tx) { tx = tx || sql; await tx`insert into hq_settings (key, value) values (${k}, ${tx.json(v)}) on conflict (key) do update set value = excluded.value`; }
  /** auto = coaches see the QR with the amount; otherwise the proof photo first, as before. */
  async function state() {
    const a = await get('PAY_AUTO'), r = await get('PAY_READER');
    let q = null;
    try { q = a.qris ? qrisRead(a.qris) : null; } catch (e) { q = null; }
    const live = !!r.hash && now() - (Number(r.ok) || 0) < SILENT_MS;
    return { on: a.on === true, qris: q, reader: r, live, auto: a.on === true && !!q && live };
  }
  const ready = async () => { try { return (await state()).auto; } catch (e) { return false; } };   // tables or settings missing = the old way

  // ── Coach: a payment of one's own ───────────────────────────────────────────────────────────────────────────────

  const nameOf = (r, custom) => o.tierName(r.tier, custom);
  function orderView(r, qris, custom) {
    const gone = r.status === 'open' && ms(r.until) <= now();
    const v = { id: r.id, status: gone ? 'habis' : r.status, tier: r.tier, cycle: r.cycle, name: nameOf(r, custom), price: Number(r.price), amount: Number(r.amount), code: r.code, at: ms(r.created_at), until: ms(r.until) };
    if (r.status === 'paid') { v.paidAt = ms(r.paid_at); v.due = (r.undo && r.undo.after && r.undo.after.due) || ''; }
    if (v.status === 'open' && qris) { v.qr = qrisAmount(qris.text, v.amount); v.merchant = qris.merchant; }
    return v;
  }
  /** A new open payment, or the one this coach already has for the same plan. null = not automatic right now. */
  async function order(slug, req) {
    const st = await state();
    if (!st.auto) return null;
    const tier = String(req.tier || ''), cycle = CYC[req.cycle] || '', code = String(req.code || '').toUpperCase().trim();
    if (!cycle) throw bad('Pilih cara bayar.');
    const q = await o.quote(slug, tier, cycle, code);   // throws for an unknown coach or plan, or a code that does not fit
    if (q.usd) return null;
    if (q.months && cycle === 'lifetime') throw bad('Kode bulan gratis tidak berlaku untuk lifetime.');
    const price = q.months ? q.normal : q.price;
    if (!(price >= MIN_PRICE)) return null;
    return sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${o.lock})`;
      const open = await tx`select * from hq_pay_orders where slug = ${slug} and status = 'open' and until > ${new Date(now() + HOUR)} order by created_at desc`;
      const same = open.filter(r => r.tier === tier && r.cycle === cycle && r.code === code && Number(r.price) === price)[0];
      if (same) return orderView(same, st.qris, q.custom);
      await tx`update hq_pay_orders set status = 'ganti' where slug = ${slug} and status = 'open'`;
      const taken = (await tx`select amount from hq_pay_orders where created_at > ${new Date(now() - KEEP_MS)} and amount between ${price - MAX_OFF} and ${price}`).map(r => r.amount);
      const amount = pickAmount(price, taken, o.random || Math.random);
      if (!amount) return null;
      const r = await tx`insert into hq_pay_orders (id, slug, tier, cycle, code, price, amount, created_at, until)
        values (${hex(9)}, ${slug}, ${tier}, ${cycle}, ${code}, ${price}, ${amount}, ${new Date(now())}, ${new Date(now() + OPEN_MS)}) returning *`;
      return orderView(r[0], st.qris, q.custom);
    });
  }
  async function orderStatus(slug, id) {
    const r = (await sql`select * from hq_pay_orders where id = ${String(id || '')} and slug = ${slug}`)[0];
    return r ? orderView(r) : null;
  }
  /** The amount a proof photo of this payment should show (requestPlanPay), or 0. */
  async function orderAmount(slug, id, tier, cycle) {
    const r = (await sql`select amount from hq_pay_orders where id = ${String(id || '')} and slug = ${slug} and tier = ${tier} and cycle = ${cycle} and status = 'open'`)[0];
    return r ? Number(r.amount) : 0;
  }

  // ── Turning a plan on, and back ─────────────────────────────────────────────────────────────────────────────────

  /** Inside one legacy.tx: pays order row r with incoming money `inn`. Everything or nothing is written. */
  async function settle(S, tx, H, r, inn) {
    const slug = r.slug, subKeep = JSON.parse(JSON.stringify(S.subs[slug] || {})), pl = S.plans[slug] || {};
    delete subKeep.pay; delete subKeep.pushed; delete subKeep.sent;
    const undo = { sub: subKeep, features: pl.features || null, use: 0 };
    const code = r.code ? (await tx`select * from hq_codes where code = ${r.code}`)[0] : null;
    if (code) {
      const u = (await tx`insert into hq_code_uses (code, slug, by) values (${r.code}, ${slug}, 'coach') returning id, slug, at, code`)[0];
      undo.use = Number(u.id);
      H.addUse(S, slug, Object.assign({}, u, { kind: code.kind, value: code.value, bills: code.bills, plans: code.plans }));
    }
    const notice = await H.applyPlanPay(S, slug, { tier: r.tier, cycle: r.cycle, amount: Number(inn.amount), price: Number(r.price), cur: 'IDR', method: 'qris', code: r.code, months: code && code.kind === 'months' ? Number(code.value) : 0, note: 'QRIS otomatis' });
    const s = S.subs[slug];
    undo.payAt = s.pay[s.pay.length - 1].at;
    undo.after = { tier: s.tier, cycle: s.cycle, due: s.due || '', price: s.price };
    await tx`update hq_pay_orders set status = 'paid', paid_at = ${new Date(now())}, undo = ${tx.json(undo)} where id = ${r.id}`;
    await tx`update hq_pay_in set status = 'cocok', order_id = ${r.id}, note = '' where id = ${inn.id}`;
    await H.closeProof(S, slug);
    return { notice: notice || '', due: s.due || '' };
  }
  async function receipt(slug, r, amount, due) {
    const what = nameOf(r, await customOf(slug)) + ' ' + r.cycle;
    const told = await o.tell(slug, 'pembayaran diterima', 'Pembayaran ' + rp(amount) + ' untuk ' + what + ' sudah kami terima. ' + (due ? 'Paket aktif sampai ' + due + '.' : 'Paket sudah aktif.') + ' Terima kasih.').catch(() => false);
    await o.log(slug, 'Bayar ' + rp(amount) + ' lewat QRIS, ' + what + ' menyala otomatis' + (due ? ' sampai ' + due : ''), 'sistem', told);
    return what;
  }
  const customOf = async slug => { const r = await sql`select custom from hq_plans where slug = ${slug}`; return r.length ? r[0].custom : null; };
  const brandOf = async slug => { const r = await sql`select brand from tenants where tenant_id = ${slug}`; return (r.length && r[0].brand) || slug; };

  // ── The reader (HQ Android app): its own key, and the key can do nothing but this ───────────────────────────────

  async function one(item) {
    const fp = String(item && item.fp || ''), amount = Number(item && item.amount), t0 = now();
    if (!/^[a-f0-9]{16,64}$/.test(fp) || !Number.isInteger(amount) || amount < 1 || amount > 1e9) return null;
    let at = Number(item.at) || t0;
    if (at > t0) at = t0;
    let err = '';
    for (const safe of [false, true]) {   // second round: money is never lost when turning the plan on failed
      try {
        return await legacy.tx(async (S, tx, H) => {
          const n = await tx`insert into hq_pay_in (fp, amount, at, got_at) values (${fp}, ${amount}, ${new Date(at)}, ${new Date(t0)}) on conflict (fp) do nothing returning *`;
          if (!n.length) return { again: true };
          const inn = n[0];
          if (safe) { await tx`update hq_pay_in set note = ${err} where id = ${inn.id}`; return { inn }; }
          const c = await tx`select * from hq_pay_orders where amount = ${amount} and created_at <= ${new Date(at + CLOCK_MS)} and until >= ${new Date(at)} and status in ('open', 'bukti')`;
          if (c.length !== 1) return { inn };
          if (c[0].status === 'bukti') { await tx`update hq_pay_in set status = 'bukti', order_id = ${c[0].id} where id = ${inn.id}`; return { inn, r: c[0], proof: true }; }
          if (!S.coaches[c[0].slug] || S.coaches[c[0].slug].out) return { inn };
          const d = await settle(S, tx, H, c[0], inn);
          return { inn, r: c[0], due: d.due, notice: d.notice, paid: true };
        });
      } catch (e) { err = errMsg(e).slice(0, 160); if (safe) throw e; }
    }
    return null;
  }
  async function hqPayIn(key, data) {
    data = data && typeof data === 'object' ? data : {};
    const r = await get('PAY_READER'), h = await sha(String(key || ''));
    if (!r.hash || String(key || '').length < 40 || r.hash !== h) throw bad('Pembaca ini tidak dikenal. Sambungkan lagi di Sistem.');
    const items = (Array.isArray(data.items) ? data.items : []).slice(0, 50), done = [], say = [];
    for (const it of items) {
      const x = await one(it);
      if (it && it.fp) done.push(String(it.fp));   // also a broken item: sending it again would not help
      if (!x || x.again) continue;
      r.last = { amount: Number(x.inn.amount), at: ms(x.inn.at) };
      const money = rp(x.inn.amount);
      if (x.paid) {
        const what = await receipt(x.r.slug, x.r, x.inn.amount, x.due), who = await brandOf(x.r.slug);
        say.push({ title: money + ' dari ' + who, body: what + ' menyala' + (x.due ? ' sampai ' + x.due : '') + '. Salah? Batalkan di Uang.' });
        if (x.notice) await o.log(x.r.slug, x.notice, 'sistem', false);
      } else if (x.proof) say.push({ title: money + ' dari ' + await brandOf(x.r.slug), body: 'Sudah Anda terima lewat bukti. Tidak ada yang berubah.' });
      else say.push({ title: money + ' belum cocok', body: 'Pilih coach yang membayar di Uang.' });
    }
    await put('PAY_READER', Object.assign({}, await get('PAY_READER'), { seen: now(), odd: Math.max(0, Math.min(999, Number(data.odd) || 0)) },
      r.last ? { last: r.last } : {}, data.ok === true ? { ok: now(), warned: 0 } : {}));
    if (say.length) await mailOwner(say.map(s => s.title).join(', '), say.map(s => s.title + '\n' + s.body).join('\n\n'));
    return { done, say };
  }
  async function mailOwner(subject, text) {
    if (!o.mail) return false;
    const r = await sql`select value from hq_settings where key = 'PUSAT_EMAIL'`, to = (r.length && String(r[0].value || '')) || o.ownerEmail || '';
    if (!to) return false;
    try { await o.mail.send({ to, subject: 'XNK HQ: ' + subject.slice(0, 120), text: text + '\n\nhttps://xnkcoach.id/adminxnk/#uang' }); return true; } catch (e) { return false; }
  }

  // ── Owner ───────────────────────────────────────────────────────────────────────────────────────────────────────

  async function hqPayUndo(token, id) {
    await o.requireOwner(token);
    const x = await legacy.tx(async (S, tx, H) => {
      const r = (await tx`select * from hq_pay_orders where id = ${String(id || '')}`)[0];
      if (!r || r.status !== 'paid' || !r.undo) throw bad('Pembayaran ini sudah dibatalkan.');
      if (now() - ms(r.paid_at) > UNDO_MS) throw bad('Sudah lewat 7 hari. Ubah paket lewat halaman coach.');
      const s = S.subs[r.slug], u = r.undo, a = u.after;
      if (!s || s.tier !== a.tier || s.cycle !== a.cycle || (s.due || '') !== a.due || !s.pay.length || s.pay[s.pay.length - 1].at !== u.payAt) throw bad('Paket coach ini sudah berubah lagi sesudahnya. Ubah lewat halaman coach.');
      const pay = s.pay.filter(p => p.at !== u.payAt);
      S.subs[r.slug] = Object.assign({}, s, u.sub, { pay, pushed: s.pushed, sent: s.sent });
      const pl = Object.assign({}, S.plans[r.slug] || {});
      if (u.features) pl.features = u.features; else delete pl.features;
      S.plans[r.slug] = pl;
      if (u.use) { await tx`delete from hq_code_uses where id = ${u.use}`; H.dropUse(S, r.slug, u.use); }
      await tx`update hq_pay_orders set status = 'batal' where id = ${r.id}`;
      await tx`update hq_pay_in set status = 'belum', note = 'Dibatalkan' where order_id = ${r.id} and status = 'cocok'`;
      return { r, notice: await H.resync(S, r.slug) };
    });
    const told = await o.tell(x.r.slug, 'pembayaran dibatalkan', 'Pembayaran ' + rp(x.r.amount) + ' ternyata bukan dari akun Anda, jadi paket kembali seperti sebelumnya. Ada yang tidak sesuai? Balas pesan ini atau chat XNK.').catch(() => false);
    await o.log(x.r.slug, 'Pembayaran QRIS ' + rp(x.r.amount) + ' dibatalkan, paket kembali', 'owner', told);
    return { auto: await money(), notice: x.notice || '' };
  }
  /** Money without a match: the owner says whose it is. pick = {order} (one tap) or {slug, tier, cycle}. */
  async function hqPayAssign(token, inId, pick) {
    await o.requireOwner(token);
    pick = pick && typeof pick === 'object' ? pick : {};
    let price = 0;
    if (!pick.order) { const q = await o.quote(String(pick.slug || ''), String(pick.tier || ''), CYC[pick.cycle] || '', ''); if (q.usd) throw bad('Coach ini membayar dengan dolar.'); price = q.price; }
    const x = await legacy.tx(async (S, tx, H) => {
      const inn = (await tx`select * from hq_pay_in where id = ${Number(inId) || 0} and status = 'belum'`)[0];
      if (!inn) throw bad('Uang ini sudah punya coach. Muat ulang.');
      let r;
      if (pick.order) {
        r = (await tx`select * from hq_pay_orders where id = ${String(pick.order)} and status in ('open', 'ganti')`)[0];
        if (!r) throw bad('Pembayaran coach ini sudah diputus. Muat ulang.');
      } else {
        r = (await tx`insert into hq_pay_orders (id, slug, tier, cycle, price, amount, status, created_at, until)
          values (${hex(9)}, ${String(pick.slug)}, ${String(pick.tier)}, ${String(pick.cycle)}, ${price}, ${inn.amount}, 'ganti', ${new Date(now())}, ${new Date(now())}) returning *`)[0];
      }
      const d = await settle(S, tx, H, r, inn);
      return { r, inn, due: d.due, notice: d.notice };
    });
    await receipt(x.r.slug, x.r, x.inn.amount, x.due);
    return { auto: await money(), notice: x.notice || '' };
  }
  async function hqPayHide(token, inId) {
    await o.requireOwner(token);
    await sql`update hq_pay_in set status = 'lain' where id = ${Number(inId) || 0} and status = 'belum'`;
    return { auto: await money() };
  }
  /** Uang → Tunggu: money without a match, open QRs, and what turned on by itself (7 days). */
  async function money() {
    const from = new Date(now() - KEEP_MS), line = r => ({ id: r.id, slug: r.slug, tier: r.tier, cycle: r.cycle, name: nameOf(r, r.custom), amount: Number(r.amount) });
    const rows = await sql`select p.*, l.custom from hq_pay_orders p left join hq_plans l on l.slug = p.slug where p.created_at > ${from} or p.paid_at > ${from} order by p.created_at desc limit 200`;
    const un = await sql`select * from hq_pay_in where status = 'belum' order by at desc limit 50`;
    return {
      in: un.map((i) => {
        const a = Number(i.amount);
        const near = rows.filter(r => (r.status === 'open' || r.status === 'ganti') && Math.abs(Number(r.price) - a) <= 1000).sort((x, y) => Math.abs(x.amount - a) - Math.abs(y.amount - a)).slice(0, 3);
        return { id: Number(i.id), amount: a, at: ms(i.at), note: i.note, guess: near.map(line) };
      }),
      open: rows.filter(r => r.status === 'open' && ms(r.until) > now()).map(r => Object.assign(line(r), { until: ms(r.until) })),
      done: rows.filter(r => r.status === 'paid' && now() - ms(r.paid_at) < UNDO_MS).sort((a, b) => ms(b.paid_at) - ms(a.paid_at)).map(r => Object.assign(line(r), { at: ms(r.paid_at), due: r.undo.after.due })),
    };
  }
  async function unmatched() { return (await sql`select amount from hq_pay_in where status = 'belum' order by at desc`).map(r => Number(r.amount)); }
  async function sys() {
    const st = await state(), r = st.reader;
    return { on: st.on, merchant: st.qris ? st.qris.merchant : '', auto: st.auto, reader: r.hash ? { at: r.at || 0, seen: r.seen || 0, ok: r.ok || 0, live: st.live, odd: r.odd || 0, last: r.last || null } : null };
  }
  async function hqPaySet(token, data) {
    await o.requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const a = await get('PAY_AUTO');
    if (data.qris) {
      a.qris = qrisRead(data.qris).text;
      if (qrisAmount(a.qris, 99999999).length > QR_MAX) throw bad('QRIS ini terlalu panjang untuk digambar di layar coach.');
      await o.log('', 'QRIS untuk bayar otomatis disimpan', 'owner', false);
    }
    if (data.on === true || data.on === false) {
      if (data.on && !a.qris) throw bad('Isi QRIS dulu.');
      if (data.on && !(await get('PAY_READER')).hash) throw bad('Sambungkan HP dulu.');
      if (a.on !== data.on) await o.log('', 'Bayar otomatis ' + (data.on ? 'nyala' : 'mati'), 'owner', false);
      a.on = data.on;
    }
    await put('PAY_AUTO', a);
    return { pay: await sys() };
  }
  /** A new key for the HQ app on this phone (shown once; the one before stops working), or none. */
  async function hqPayReader(token, on) {
    await o.requireOwner(token);
    const key = on === true ? hex(32) : '';
    await put('PAY_READER', key ? { hash: await sha(key), at: now() } : {});
    await o.log('', key ? 'HP pembaca DANA disambungkan' : 'HP pembaca DANA dilepas', 'owner', false);
    return Object.assign({ pay: await sys() }, key ? { key } : {});
  }
  /** Every 5 minutes: one warning when the phone has been silent for 24 hours. */
  async function tick() {
    const a = await get('PAY_AUTO'), r = await get('PAY_READER');
    if (a.on !== true || !r.hash || r.warned || now() - (Number(r.ok) || Number(r.at) || 0) < SILENT_MS) return {};
    await put('PAY_READER', Object.assign({}, r, { warned: now() }));
    await mailOwner('HP pembaca DANA diam 24 jam', 'HP Anda tidak mengabari XNK HQ selama 24 jam, jadi pembayaran tidak dicek otomatis. Coach sekarang mengirim foto bukti dulu.\n\nBuka aplikasi XNK HQ di HP, lalu Sistem → Bayar otomatis.');
    return { silent: true };
  }

  return { API: { hqPayIn, hqPayUndo, hqPayAssign, hqPayHide, hqPaySet, hqPayReader }, ready, order, orderStatus, orderAmount, money, unmatched, sys, tick };
}

module.exports = { createPay, crc16, qrisRead, qrisAmount, pickAmount };

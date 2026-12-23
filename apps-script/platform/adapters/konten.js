'use strict';
// XNK Konten server (T-3553, docs/apps/T-3553-content-social.md): XNK's own social media plan behind the page
// konten.xnkcoach.id. Engine route …/xnk-engine/konten, same {fn, args} contract as XNK HQ, first argument = token.
//
// Login is its own: the owner uses the XNK HQ PIN, but gets a content token that carries a role and that XNK HQ refuses
// (four parts instead of two, and signed for another purpose); an XNK HQ token is refused here. Roles:
//   owner   everything
//   helper  plan, write, pictures, up to Siap. Never approves, never marks Terbit, never deletes a post, no reminder
//           devices. No helper PIN exists yet (hq_settings CONTENT_HELPER_HASH); every function below checks the role.
// Nothing here reads coaches, clients or money: only the hq_content* tables and two login keys in hq_settings.
// Zan posts by hand (O9): no social account is connected, the page prepares text and pictures and the push reminds.
const WIB = 7 * 3600e3;
const LOCK = 7177;                      // same advisory lock as adapters/hq.js: wrong PINs are counted together
const SESSION_MS = 30 * 864e5;
const FOLDER = 'konten';                // private storage folder; the name is reserved, no coach can have it
const MAX_BODY = 9000000, MAX_FILE = 4 * 1024 * 1024, MAX_TEXT = 40000;
const LATE_MS = 3 * 3600e3;             // a reminder that could not be sent on time still goes out within 3 hours
const OWNER_ONLY = ['kontenApprove', 'kontenDelete', 'kontenPushSave', 'kontenPushRemove', 'kontenPushTest'];
const HOST_OK = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

function createKonten(o) {
  const sql = o.sql, files = o.files, R = o.rules;
  const now = o.now || (() => Date.now());
  const send = o.send || null;          // async ({endpoint, p256dh, auth, payload}) => 'ok' | 'gone' | 'fail'
  const pushKey = o.pushKey || '';      // VAPID public key for the page

  // ── Login ──
  const enc = new TextEncoder();
  const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  async function hmac(key, s) {
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
  }
  function eq(a, b) {
    a = String(a); b = String(b);
    let diff = a.length ^ b.length;
    for (let i = 0; i < a.length && i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }
  const pinOk = async (h, pin) => !!(h && h.salt && h.hash) && eq(await sha(h.salt + ':' + String(pin || '')), h.hash);
  async function keys(tx) {
    const out = {};
    for (const r of await tx`select key, value from hq_settings where key in ('SESSION_SECRET', 'PIN_HASH', 'CONTENT_HELPER_HASH', 'FAIL_pin')`) out[r.key] = r.value;
    if (String(out.SESSION_SECRET || '').length < 32) throw new Error('XNK Konten belum disiapkan.');
    return out;
  }
  const hashOf = (K, role) => (role === 'owner' ? K.PIN_HASH : role === 'helper' ? K.CONTENT_HELPER_HASH : null);
  // The PIN's own hash is part of the signature: a new PIN (or a removed helper) ends every open session of that role.
  const sign = (K, role, exp) => hmac(K.SESSION_SECRET, 'konten|' + role + '|' + exp + '|' + hashOf(K, role).hash);
  async function login(pin) {
    const r = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK})`;
      const K = await keys(tx);
      const f = K.FAIL_pin, n = f && f.until > now() ? f.n : 0;
      if (n >= 5) return { error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' };
      const role = await pinOk(K.PIN_HASH, pin) ? 'owner' : await pinOk(K.CONTENT_HELPER_HASH, pin) ? 'helper' : '';
      if (!role) {   // returned, not thrown: the count must be saved
        const v = { n: n + 1, until: now() + 15 * 60e3 };
        await tx`insert into hq_settings (key, value) values ('FAIL_pin', ${tx.json(v)}) on conflict (key) do update set value = excluded.value`;
        return { error: 'PIN salah.' };
      }
      const exp = String(now() + SESSION_MS);
      return { token: ['k1', role, exp, await sign(K, role, exp)].join('.'), role };
    });
    if (r.error) throw new Error(r.error);
    return r;
  }
  async function roleOf(token) {
    const p = String(token || '').split('.'), bad = new Error('AUTH: Sesi berakhir. Masuk lagi.');
    if (p.length !== 4 || p[0] !== 'k1' || !(Number(p[2]) > now())) throw bad;
    const K = await keys(sql);
    if (!hashOf(K, p[1]) || !eq(p[3], await sign(K, p[1], p[2]))) throw bad;
    return p[1];
  }

  // ── Posts ──
  const wib = t => { const s = new Date(t + WIB).toISOString(); return s.slice(0, 10) + ' ' + s.slice(11, 16); };
  const clip = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);
  const iso = d => (d ? new Date(d).toISOString() : '');
  const need = id => { const n = Number(id); if (!Number.isSafeInteger(n) || n < 1) throw new Error('Post tidak ditemukan.'); return n; };
  const post = r => ({ id: Number(r.id), title: r.title, day: r.day, time: r.time, networks: r.networks ? r.networks.split(',') : [], status: r.status, pillar: r.pillar,
    caption: r.caption, hashtags: r.hashtags, notes: r.notes, approved: !!r.approved_at, postedAt: iso(r.posted_at), by: r.by_role, updatedAt: iso(r.updated_at),
    nMedia: (r.media || []).length, media: (r.media || []).map(m => ({ id: m.id, type: m.type, w: m.w, h: m.h, thumb: m.thumb || '', poster: !!m.poster })) });
  // Lists carry the small picture of the first image only; the editor gets the others with the images themselves.
  const cols = tx => tx`c.*, (select coalesce(json_agg(json_build_object('id', m.id, 'type', m.type, 'w', m.w, 'h', m.h, 'poster', m.design is not null,
    'thumb', case when m.rn = 1 then m.thumb else '' end) order by m.rn), '[]'::json)
    from (select *, row_number() over (order by pos, created_at) as rn from hq_content_media where content_id = c.id) m) as media`;
  async function one(tx, id) {
    const r = (await tx`select ${cols(tx)} from hq_content c where id = ${need(id)}`)[0];
    if (!r) throw new Error('Post tidak ditemukan.');
    return post(r);
  }
  /** Lock one post for a change. A helper can't touch what is already posted. */
  async function lock(tx, role, id) {
    const r = (await tx`select * from hq_content where id = ${need(id)} for update`)[0];
    if (!r) throw new Error('Post tidak ditemukan.');
    if (role !== 'owner' && r.status === 'terbit') throw new Error('Post yang sudah terbit hanya bisa diubah pemilik.');
    return r;
  }
  function clean(p) {
    p = p && typeof p === 'object' ? p : {};
    const c = { title: clip(p.title, 120).replace(/\n+/g, ' '), day: clip(p.day, 10), time: clip(p.time, 5), pillar: clip(p.pillar, 20), status: clip(p.status, 10) || 'ide',
      caption: clip(p.caption, 6000), hashtags: clip(p.hashtags, 600).replace(/\s+/g, ' '), notes: clip(p.notes, 4000),
      networks: R.ORDER.filter(k => Array.isArray(p.networks) && p.networks.indexOf(k) !== -1) };
    if (c.day && (!/^\d{4}-\d\d-\d\d$/.test(c.day) || isNaN(Date.parse(c.day)) || new Date(c.day).toISOString().slice(0, 10) !== c.day)) throw new Error('Tanggal tidak valid.');
    if (c.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) throw new Error('Jam tidak valid.');
    if (!c.day) c.time = '';
    if (c.pillar && !R.PILLARS[c.pillar]) throw new Error('Pilar tidak valid.');
    if (R.STEPS.indexOf(c.status) === -1) throw new Error('Status tidak valid.');
    if (!c.title) c.title = c.caption.split('\n')[0].slice(0, 60);
    if (!c.title) throw new Error('Isi dulu judulnya.');
    return c;
  }
  async function save(role, p) {
    const c = clean(p), cid = clip(p.cid, 40), own = role === 'owner';
    if (!own && c.status === 'terbit') throw new Error('Hanya pemilik yang bisa menandai Terbit.');
    return sql.begin(async (tx) => {
      let old = null;
      if (p.id) old = await lock(tx, role, p.id);
      else if (cid) old = (await tx`select * from hq_content where cid = ${cid} for update`)[0] || null;   // a repeated save
      if (old && !p.id && !own && old.status === 'terbit') throw new Error('Post yang sudah terbit hanya bisa diubah pemilik.');
      if (!old && !cid) throw new Error('Permintaan tidak valid.');
      const nMedia = old ? Number((await tx`select count(*)::int as n from hq_content_media where content_id = ${old.id}`)[0].n) : 0;
      if (c.status === 'siap' || c.status === 'terbit') {
        const why = R.notReady(Object.assign({}, c, { nMedia }));
        if (why && c.status === 'siap') throw new Error(why);
      }
      // The owner's own Siap is the approval; a helper's change always needs the owner again.
      const at = new Date(now()), ready = c.status === 'siap' || c.status === 'terbit';
      const approved = own && ready ? (old && old.approved_at) || at : null;
      const posted = c.status === 'terbit' ? (old && old.posted_at) || at : null;
      const row = { title: c.title, day: c.day, time: c.time, networks: c.networks.join(','), status: c.status, pillar: c.pillar, caption: c.caption, hashtags: c.hashtags, notes: c.notes,
        approved_at: approved, posted_at: posted, by_role: role, updated_at: at };
      const id = old ? (await tx`update hq_content set ${tx(row)} where id = ${old.id} returning id`)[0].id
        : (await tx`insert into hq_content ${tx(Object.assign({ cid }, row))} returning id`)[0].id;
      return one(tx, id);
    });
  }
  async function setStatus(role, id, status) {
    if (R.STEPS.indexOf(status) === -1) throw new Error('Status tidak valid.');
    const p = await one(sql, id);
    return save(role, Object.assign({}, p, { status }));
  }
  async function approve(role, id, on) {
    return sql.begin(async (tx) => {
      const r = await lock(tx, role, id);
      if (r.status !== 'siap') throw new Error('Hanya post Siap yang bisa disetujui.');
      await tx`update hq_content set approved_at = ${on === false ? null : new Date(now())}, updated_at = ${new Date(now())} where id = ${r.id}`;
      return one(tx, r.id);
    });
  }
  async function remove(role, id) {
    const gone = await sql.begin(async (tx) => {
      const r = await lock(tx, role, id);
      const m = await tx`select id, photo from hq_content_media where content_id = ${r.id}`;
      await tx`delete from hq_content where id = ${r.id}`;
      return m;
    });
    await trash(gone);
    return { id: need(id) };
  }
  // The row is gone first; a file that stays behind is private and unreachable, so a storage error never blocks the owner.
  async function trash(rows) {
    for (const m of rows) for (const f of [m.id, m.photo]) if (f) await files.trash(FOLDER, f).catch(() => {});
  }
  /** Everything the page opens with: posts from two months back on, and all without a date. Older months on request. */
  async function boot(role) {
    const from = wib(now() - 62 * 864e5).slice(0, 8) + '01';
    const rows = await sql`select ${cols(sql)} from hq_content c where day = '' or day >= ${from} order by day, time, id`;
    return { role, now: wib(now()), from, posts: rows.map(post), pushKey: role === 'owner' ? pushKey : '' };
  }
  async function month(role, ym) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ''))) throw new Error('Bulan tidak valid.');
    return { posts: (await sql`select ${cols(sql)} from hq_content c where day like ${ym + '-%'} order by day, time, id`).map(post) };
  }

  // ── Pictures (private storage; the page gets them only through this checked route) ──
  function bytesOf(data) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
    if (!m) throw new Error('Gambar harus JPG, PNG atau WebP.');
    if (m[2].length > MAX_FILE * 4 / 3 + 4) throw new Error('Gambar terlalu besar.');
    const b = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
    const kind = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? 'image/png'
      : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : '';
    if (kind !== m[1]) throw new Error('Gambar tidak bisa dibaca.');
    return { bytes: b, type: kind };
  }
  const newId = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return 'k' + Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); };
  const num = v => Math.max(0, Math.min(9999, Math.round(Number(v) || 0)));
  /** m = {data, w, h, thumb, design?, photo?, replace?: media id}. A changed picture needs the owner's approval again. */
  async function mediaAdd(role, id, m) {
    m = m && typeof m === 'object' ? m : {};
    const f = bytesOf(m.data), ph = m.photo ? bytesOf(m.photo) : null, fid = newId(), pid = ph ? newId() : '';
    const thumb = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(m.thumb || '')) && m.thumb.length < 40000 ? m.thumb : '';
    const design = m.design && typeof m.design === 'object' && JSON.stringify(m.design).length < 20000 ? m.design : null;
    await files.put(FOLDER, { id: fid, bytes: f.bytes, type: f.type, name: fid, public: false });
    if (ph) await files.put(FOLDER, { id: pid, bytes: ph.bytes, type: ph.type, name: pid, public: false });
    let old = [];
    try {
      const out = await sql.begin(async (tx) => {
        const r = await lock(tx, role, id);
        const have = await tx`select id, pos, photo from hq_content_media where content_id = ${r.id} order by pos, created_at`;
        const rep = m.replace ? have.filter(x => x.id === m.replace)[0] : null;
        if (!rep && have.length >= R.MAX_MEDIA) throw new Error('Maksimal ' + R.MAX_MEDIA + ' gambar.');
        if (rep) { await tx`delete from hq_content_media where id = ${rep.id}`; old = [rep]; }
        const pos = rep ? rep.pos : have.length ? have[have.length - 1].pos + 1 : 0;
        await tx`insert into hq_content_media (id, content_id, pos, type, w, h, thumb, design, photo) values (${fid}, ${r.id}, ${pos}, ${f.type}, ${num(m.w)}, ${num(m.h)}, ${thumb}, ${design ? tx.json(design) : null}, ${pid})`;
        await touch(tx, role, r);
        return one(tx, r.id);
      });
      await trash(old);
      return Object.assign(out, { added: fid });
    } catch (e) { await trash([{ id: fid, photo: pid }]); throw e; }
  }
  const touch = (tx, role, r) => tx`update hq_content set updated_at = ${new Date(now())}, by_role = ${role}, approved_at = ${role === 'owner' ? r.approved_at : null} where id = ${r.id}`;
  async function mediaRow(mid) {
    const r = (await sql`select * from hq_content_media where id = ${String(mid || '')}`)[0];
    if (!r) throw new Error('Gambar tidak ditemukan.');
    return r;
  }
  const dataUrl = (f) => { let s = ''; for (let i = 0; i < f.bytes.length; i += 32768) s += String.fromCharCode.apply(null, f.bytes.subarray(i, i + 32768)); return 'data:' + f.type.split(';')[0] + ';base64,' + btoa(s); };
  /** One picture; want = 'poster' also gives the poster's settings and its photo. */
  async function mediaGet(role, mid, want) {
    const r = await mediaRow(mid), f = await files.get(FOLDER, r.id);
    if (!f) throw new Error('Gambar tidak ditemukan.');
    const out = { id: r.id, data: dataUrl(Object.assign({}, f, { type: r.type })) };
    if (want === 'poster' && r.design) {
      out.design = r.design;
      const p = r.photo ? await files.get(FOLDER, r.photo) : null;
      out.photo = p ? dataUrl(p) : '';
    }
    return out;
  }
  async function mediaRemove(role, mid) {
    const m = await mediaRow(mid);
    const out = await sql.begin(async (tx) => {
      const r = await lock(tx, role, m.content_id);
      await tx`delete from hq_content_media where id = ${m.id}`;
      await touch(tx, role, r);
      return one(tx, r.id);
    });
    await trash([m]);
    return out;
  }
  async function mediaOrder(role, id, ids) {
    ids = Array.isArray(ids) ? ids.map(String).slice(0, R.MAX_MEDIA) : [];
    return sql.begin(async (tx) => {
      const r = await lock(tx, role, id);
      for (let i = 0; i < ids.length; i++) await tx`update hq_content_media set pos = ${i} where id = ${ids[i]} and content_id = ${r.id}`;
      await touch(tx, role, r);
      return one(tx, r.id);
    });
  }

  // ── Reminder ("Waktunya posting"), owner's devices ──
  function device(s) {
    const bad = new Error('Perangkat ini belum bisa menerima pengingat.');
    s = s && typeof s === 'object' ? s : {};
    if (s.fcm != null) {
      if (!/^[A-Za-z0-9_:-]{100,300}$/.test(String(s.fcm))) throw bad;
      return { endpoint: 'fcm:' + s.fcm, p256dh: '', auth: '' };
    }
    let u; try { u = new URL(String(s.endpoint)); } catch (e) { throw bad; }
    const k = s.keys || {};
    if (u.protocol !== 'https:' || !HOST_OK.test(u.hostname) || String(s.endpoint).length > 600) throw bad;
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(String(k.p256dh || '')) || !/^[A-Za-z0-9_-]{16,32}$/.test(String(k.auth || ''))) throw bad;
    return { endpoint: String(s.endpoint), p256dh: String(k.p256dh), auth: String(k.auth) };
  }
  async function pushSave(role, s, label) {
    const d = device(s), name = clip(label, 60).replace(/\n+/g, ' ');
    await sql`insert into hq_content_subs (endpoint, p256dh, auth, label) values (${d.endpoint}, ${d.p256dh}, ${d.auth}, ${name})
      on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label`;
    return { on: true };
  }
  async function pushRemove(role, s) {
    const e = s && s.fcm ? 'fcm:' + s.fcm : String((s && s.endpoint) || '');
    await sql`delete from hq_content_subs where endpoint = ${e}`;
    return { on: false };
  }
  /** To every device of the owner. Returns {ok, fail, gone}. */
  async function broadcast(payload) {
    const n = { ok: 0, fail: 0, gone: 0 };
    if (!send) return n;
    for (const d of await sql`select endpoint, p256dh, auth from hq_content_subs`) {
      let r = 'fail';
      try { r = await send({ endpoint: d.endpoint, p256dh: d.p256dh, auth: d.auth, payload }); } catch (e) { /* counted as fail */ }
      n[r] = (n[r] || 0) + 1;
      if (r === 'gone') await sql`delete from hq_content_subs where endpoint = ${d.endpoint}`;
      if (r === 'ok') await sql`update hq_content_subs set ok_at = ${new Date(now())} where endpoint = ${d.endpoint}`;
    }
    return n;
  }
  async function pushTest() {
    const n = await broadcast({ title: 'Waktunya posting', body: 'Contoh pengingat dari XNK Konten.', url: '/', tag: 'konten-tes', kind: 'konten' });
    if (!n.ok) throw new Error('Pengingat belum terkirim. Matikan lalu nyalakan lagi.');
    return n;
  }
  /** Every 5 minutes from the engine tick. A post is claimed first, so two ticks at once can never remind twice. */
  async function tick() {
    const t = now();
    const due = await sql`update hq_content set reminded = day || ' ' || time
      where status in ('draf', 'siap') and day <> '' and time <> '' and reminded <> day || ' ' || time
        and day || ' ' || time <= ${wib(t)} and day || ' ' || time > ${wib(t - LATE_MS)}
      returning id, title, networks, status, reminded`;
    const out = { due: due.length, ok: 0 };
    for (const p of due) {
      const nets = p.networks.split(',').filter(Boolean).map(k => R.NETS[k].name).join(', ');
      const n = await broadcast({ title: 'Waktunya posting', body: p.title + (p.status === 'draf' ? ' · masih draf' : nets ? ' · ' + nets : ''), url: '/?buka=' + p.id, tag: 'konten-' + p.id, kind: 'konten' });
      out.ok += n.ok;
      if (!n.ok && n.fail) await sql`update hq_content set reminded = '' where id = ${p.id} and reminded = ${p.reminded}`;   // nothing arrived: next tick
    }
    const w = new Date(t + WIB);
    if (w.getUTCHours() === 3 && w.getUTCMinutes() < 5) out.purged = await files.purgeTrash(FOLDER, 30, t);
    return out;
  }

  const API = {
    kontenBoot: boot, kontenMonth: month, kontenSave: save, kontenStatus: setStatus, kontenApprove: approve, kontenDelete: remove,
    kontenMediaAdd: mediaAdd, kontenMediaGet: mediaGet, kontenMediaRemove: mediaRemove, kontenMediaOrder: mediaOrder,
    kontenPushSave: pushSave, kontenPushRemove: pushRemove, kontenPushTest: pushTest,
  };
  async function handle(body) {
    try {
      const raw = String(body || '');
      if (!raw || raw.length > MAX_BODY) throw new Error(raw ? 'Gambar terlalu besar.' : 'Permintaan tidak valid.');
      const q = JSON.parse(raw), args = Array.isArray(q.args) ? q.args : [];
      if (q.fn !== 'kontenMediaAdd' && raw.length > MAX_TEXT) throw new Error('Teksnya terlalu panjang.');
      if (q.fn === 'kontenLogin') return { ok: true, data: await login(args[0]) };
      if (typeof q.fn !== 'string' || !Object.prototype.hasOwnProperty.call(API, q.fn)) throw new Error('Permintaan tidak valid.');
      const role = await roleOf(args[0]);
      if (role !== 'owner' && OWNER_ONLY.indexOf(q.fn) !== -1) throw new Error('Hanya pemilik yang bisa melakukan ini.');
      return { ok: true, data: await API[q.fn](role, ...args.slice(1)) };
    } catch (e) {
      let msg = String(e && e.message ? e.message : e);
      const auth = msg.indexOf('AUTH: ') === 0;
      if (e && (e.name === 'PostgresError' || e instanceof SyntaxError || e instanceof TypeError || /^files: /.test(msg))) { console.error('xnk-konten', msg); msg = 'Server sedang sibuk. Coba lagi sebentar.'; }
      return { ok: false, error: msg.replace(/^AUTH: /, ''), auth };
    }
  }
  return { handle, tick };
}

module.exports = { createKonten, FOLDER, OWNER_ONLY };

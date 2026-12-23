'use strict';
// XNK Konten, tab Aplikasi (T-3554, docs/apps/T-3554-design.md): content inside the coach and client apps.
//   tip       tips & news, marked "Dari XNK" in the apps
//   gerakan   a fix on one library exercise (name, steps, video, hidden); ref = exercise id, which never changes
//   template  a built-in program template changed or hidden, or a new one; ref = template id
// Draft and published are apart: the apps only ever read hq_content_live (adapters/layer.js), which is rebuilt here from
// the published versions, in the same transaction as every Terbit / Tarik / Kembalikan. A helper writes drafts; what
// reaches coaches and clients is the owner's (OWNER_ONLY). The checks are the coach engine's own (src/LapisanXnk.gs,
// o.run), so an item that passes here is one the apps can show.
// Own tables only (konten-app.sql); the number of coaches comes from the host (o.coaches), never from here.
const LOCK = 7354, KEEP = 20, MAX_LIVE = 400 * 1024, MAX_DRAFT = 30000, MAX_ITEMS = 600;
const MAX_VIDEO = 900 * 1024, MAX_POSTER = 120 * 1024, FOLDER = 'konten';
const KINDS = ['tip', 'gerakan', 'template'];
const CAPS = { tip: 60, gerakan: 300, template: 60 };
const EMPTY = { tip: 'tips', gerakan: 'perbaikan gerakan', template: 'template' };
const BIG = ['kontenAppVideo'];
const OWNER_ONLY = ['kontenAppPublish', 'kontenAppPull', 'kontenAppRevert', 'kontenAppDelete'];

function createKontenApp(o) {
  const sql = o.sql, files = o.files;
  const newId = o.newId || (() => 'k' + Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join(''));
  const iso = d => (d ? new Date(d).toISOString() : '');
  const need = (ok, msg) => { if (!ok) throw new Error(msg); };
  const layerNow = async tx => { const r = (await tx`select v, data from hq_content_live where id = 1`)[0]; return r ? { v: Number(r.v), data: r.data } : null; };
  /** { data, why }: the checked form when the item could be published, else what is missing. */
  async function check(tx, kind, ref, data) {
    try { return { data: JSON.parse(JSON.stringify(o.run('_xlCheck_', [kind, ref, data], await layerNow(tx)))), why: '' }; }
    catch (e) { return { data, why: String(e && e.message || e).slice(0, 200) }; }
  }
  const view = r => ({ id: r.id, kind: r.kind, ref: r.ref, draft: r.draft, why: r.why, live: r.live_n != null, changed: r.live_n != null && r.same !== true, prev: r.prev === true,
    by: r.by_role, at: iso(r.updated_at), liveAt: iso(r.live_at) });
  const rows = (tx, id) => tx`select i.*, v.at as live_at, v.data = i.draft as same,
      exists (select 1 from hq_content_app_versions p where p.item_id = i.id and p.n < i.live_n) as prev
    from hq_content_app i left join hq_content_app_versions v on v.item_id = i.id and v.n = i.live_n
    where ${id == null ? tx`true` : tx`i.id = ${id}`} order by i.updated_at desc limit ${MAX_ITEMS}`;
  const one = async (tx, id) => view((await rows(tx, id))[0]);
  async function lock(tx, id) {
    await tx`select pg_advisory_xact_lock(${LOCK})`;
    const r = (await tx`select * from hq_content_app where id = ${String(id || '')}`)[0];
    need(r, 'Isi ini sudah tidak ada. Muat ulang.');
    return r;
  }

  async function list() { return { items: (await rows(sql, null)).map(view), coaches: await o.coaches() }; }
  /** The library, the built-in templates and their slots, once per visit of the page. */
  async function source() { return JSON.parse(JSON.stringify(o.run('_xlSource_', [], null))); }
  async function preview(role, ref, data, equip) { return JSON.parse(JSON.stringify(o.run('_xlPreview_', [String(ref || ''), data, String(equip || '')], await layerNow(sql)))); }

  /** Save a draft. Never changes what the apps show. */
  async function save(role, it) {
    it = it && typeof it === 'object' ? it : {};
    const id = String(it.id || ''), kind = String(it.kind || ''), ref = kind === 'tip' ? '' : String(it.ref || '');
    need(/^[a-z0-9-]{8,60}$/i.test(id) && KINDS.indexOf(kind) !== -1 && (kind === 'tip' || /^[a-z0-9][a-z0-9-]{1,40}$/i.test(ref)), 'Permintaan tidak valid.');
    need(it.data && typeof it.data === 'object' && !Array.isArray(it.data), 'Permintaan tidak valid.');
    need(JSON.stringify(it.data).length <= MAX_DRAFT, 'Isinya terlalu panjang.');
    return sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK})`;
      const old = (await tx`select id, kind, ref from hq_content_app where id = ${id} or (kind = ${kind} and ref = ${ref} and ref <> '')`);
      need(old.length < 2 && (!old.length || (old[0].kind === kind && old[0].ref === ref)), 'Permintaan tidak valid.');
      if (!old.length) need(Number((await tx`select count(*)::int as n from hq_content_app`)[0].n) < MAX_ITEMS, 'Sudah penuh. Hapus yang tidak dipakai dulu.');
      const c = await check(tx, kind, ref, it.data), key = old.length ? old[0].id : id;
      await tx`insert into hq_content_app (id, kind, ref, draft, why, by_role) values (${key}, ${kind}, ${ref}, ${tx.json(c.data)}, ${c.why}, ${role})
        on conflict (id) do update set draft = excluded.draft, why = excluded.why, by_role = excluded.by_role, updated_at = now()`;
      return one(tx, key);
    });
  }

  /** What every coach and client gets, from the published versions only. */
  async function rebuild(tx) {
    const all = await tx`select i.id, i.kind, i.ref, i.first_at, v.data from hq_content_app i join hq_content_app_versions v on v.item_id = i.id and v.n = i.live_n order by i.first_at, i.id`;
    const data = { tips: [], ex: {}, tpl: [], tplOff: [] }, n = { tip: 0, gerakan: 0, template: 0 };
    for (const r of all) {
      n[r.kind]++;
      if (r.kind === 'tip') data.tips.push(Object.assign({}, r.data, { id: r.id, dibuat: iso(r.first_at) }));
      else if (r.kind === 'gerakan') data.ex[r.ref] = r.data;
      else if (r.data.off) data.tplOff.push(r.ref);
      else data.tpl.push(Object.assign({}, r.data, { id: r.ref }));
    }
    KINDS.forEach(k => need(n[k] <= CAPS[k], 'Maksimal ' + CAPS[k] + ' ' + EMPTY[k] + ' yang tayang. Tarik yang lama dulu.'));
    need(JSON.stringify(data).length <= MAX_LIVE, 'Isi di aplikasi sudah penuh. Tarik yang lama dulu.');
    await tx`insert into hq_content_live (id, v, data) values (1, 1, ${tx.json(data)}) on conflict (id) do update set v = hq_content_live.v + 1, data = excluded.data, at = now()`;
  }
  /** Run a change of what is published, then tell the open apps (after the commit). */
  async function change(id, fn) {
    const out = await sql.begin(async (tx) => { const r = await lock(tx, id); await fn(tx, r); await rebuild(tx); return one(tx, r.id); });
    if (o.changed) await Promise.resolve(o.changed()).catch(e => console.error('xnk-konten-app', String(e && e.message || e)));
    return out;
  }
  const publish = (role, id) => change(id, async (tx, r) => {
    const c = await check(tx, r.kind, r.ref, r.draft);
    need(!c.why, c.why);
    const n = Number((await tx`select coalesce(max(n), 0)::int as n from hq_content_app_versions where item_id = ${r.id}`)[0].n) + 1;
    await tx`insert into hq_content_app_versions (item_id, n, data) values (${r.id}, ${n}, ${tx.json(c.data)})`;
    await tx`delete from hq_content_app_versions where item_id = ${r.id} and n <= ${n - KEEP}`;
    await tx`update hq_content_app set draft = ${tx.json(c.data)}, why = '', live_n = ${n}, first_at = coalesce(first_at, now()), updated_at = now() where id = ${r.id}`;
  });
  const pull = (role, id) => change(id, (tx, r) => tx`update hq_content_app set live_n = null, updated_at = now() where id = ${r.id}`);
  /** One tap back to the version before the one that is live now. The editor follows it. */
  const revert = (role, id) => change(id, async (tx, r) => {
    const p = r.live_n == null ? null : (await tx`select n, data from hq_content_app_versions where item_id = ${r.id} and n < ${r.live_n} order by n desc limit 1`)[0];
    need(p, 'Tidak ada versi sebelumnya.');
    const c = await check(tx, r.kind, r.ref, p.data);
    need(!c.why, 'Versi sebelumnya tidak bisa dipakai lagi: ' + c.why);
    await tx`update hq_content_app set live_n = ${p.n}, draft = ${tx.json(p.data)}, why = '', updated_at = now() where id = ${r.id}`;
  });
  async function remove(role, id) {
    const media = await sql.begin(async (tx) => {
      const r = await lock(tx, id);
      need(r.live_n == null, 'Tarik dulu dari aplikasi.');
      const all = (await tx`select data from hq_content_app_versions where item_id = ${r.id}`).map(x => x.data).concat(r.draft);
      await tx`delete from hq_content_app where id = ${r.id}`;
      return [...new Set(all.flatMap(d => [d.v, d.p]).filter(Boolean).map(u => String(u).split('/').pop()))];
    });
    await Promise.all(media.map(f => files.trash(FOLDER, f).catch(() => {})));
    return { ok: true };
  }

  const b64 = (s, max, msg) => {
    s = String(s || '').replace(/^data:[^,]*,/, '');
    need(s.length && s.length <= max * 4 / 3 + 8, msg);
    try { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); } catch (e) { throw new Error('Filenya rusak. Coba lagi.'); }
  };
  const has = (b, word) => { const w = Array.from(word).map(c => c.charCodeAt(0)); return b.some((x, i) => x === w[0] && w.every((y, k) => b[i + k] === y)); };
  /** One clip, already converted by the page to the library's format (MP4 H.264, no sound) with its still picture. */
  async function video(role, m) {
    m = m && typeof m === 'object' ? m : {};
    const v = b64(m.video, MAX_VIDEO, 'Videonya terlalu besar. Potong lebih pendek.'), p = b64(m.poster, MAX_POSTER, 'Gambarnya terlalu besar.');
    need(String.fromCharCode(...v.slice(4, 8)) === 'ftyp' && has(v, 'avc1') && !has(v, 'mp4a') && !has(v, 'Opus'), 'Videonya harus MP4 tanpa suara.');
    need(p[0] === 0xff && p[1] === 0xd8 && p[2] === 0xff, 'Gambarnya harus JPG.');
    const a = newId(), b = newId();
    await files.put(FOLDER, { id: a, bytes: v, type: 'video/mp4', name: a, public: true });
    await files.put(FOLDER, { id: b, bytes: p, type: 'image/jpeg', name: b, public: true });
    const base = files.publicBase(FOLDER);
    return { v: base + a, p: base + b };
  }

  const API = { kontenAppList: list, kontenAppSource: source, kontenAppPreview: preview, kontenAppSave: save, kontenAppPublish: publish, kontenAppPull: pull, kontenAppRevert: revert,
    kontenAppDelete: remove, kontenAppVideo: video };
  return { API, owner: OWNER_ONLY, big: BIG };
}

module.exports = { createKontenApp, OWNER_ONLY, BIG };

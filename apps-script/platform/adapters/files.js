// Phase V (T-3120): where the engine keeps files (coach and client photos, progress photos, payment proofs).
// Apps Script used Google Drive; the new engine uses Supabase Storage. One API for both stores:
//   get(tenant, id)    → { bytes: Uint8Array, type, name, public } or null when there is no such file
//   put(tenant, rec)   → saves rec = { id, bytes, type, name, public } (public files go to the public bucket)
//   trash(tenant, id)  → moves the file into the tenant's private trash folder (like Drive's trash; never public)
//   share(tenant, id)  → makes a private file public (Drive "anyone with the link")
//   publicBase(tenant) → start of every public file URL; a file's URL is publicBase + id
//   list(tenant)       → ids of the tenant's files (both buckets, not the trash), for the Drive copy (T-3125b)
//   purgeTrash(tenant, days, now) → deletes trash older than `days` for good (T-3187: deleted client files are gone
//                        within 30 days, like Drive's trash); returns how many
//   purgeAll(tenant)   → deletes every file of the tenant, trash included (T-3173 Hapus coach, day 30); returns how many
// Buckets: xnk-private (private: progress photos, payment proofs, trash) and xnk-public (photos the code shares
// on purpose: coach and client profile photos). Paths: <tenant>/d/<id>, trash: <tenant>/trash/<id>.
// The /d/ in the path keeps the server's _shareAvatar_ id pattern working on the new URLs.
// Runs in Node and Deno (fetch only).
'use strict';

const PRIVATE = 'xnk-private', PUBLIC = 'xnk-public';
const okId = id => /^[A-Za-z0-9_-]{6,80}$/.test(String(id));

function createMemoryFiles(opts) {
  const o = opts || {};
  const base = o.base || 'https://files.test/';
  const T = {};   // tenant → { id: rec }, trash → { id: rec }
  const box = t => T[t] || (T[t] = { files: {}, trash: {} });
  const copy = r => ({ id: r.id, bytes: new Uint8Array(r.bytes), type: r.type, name: r.name, public: !!r.public });
  return {
    get: (t, id) => Promise.resolve(box(t).files[id] ? copy(box(t).files[id]) : null),
    put: (t, rec) => { box(t).files[rec.id] = copy(rec); return Promise.resolve(); },
    trash: (t, id) => { const b = box(t); if (b.files[id]) { b.trash[id] = Object.assign(copy(b.files[id]), { public: false, at: o.now ? o.now() : Date.now() }); delete b.files[id]; } return Promise.resolve(); },
    share: (t, id) => { const f = box(t).files[id]; if (f) f.public = true; return Promise.resolve(); },
    publicBase: t => base + t + '/d/',
    list: t => Promise.resolve(Object.keys(box(t).files).sort()),
    purgeTrash: (t, days, now) => {
      const b = box(t), cut = (now == null ? Date.now() : now) - days * 864e5;
      let n = 0;
      Object.keys(b.trash).forEach(id => { if ((b.trash[id].at || 0) < cut) { delete b.trash[id]; n++; } });
      return Promise.resolve(n);
    },
    purgeAll: (t) => { const b = box(t), n = Object.keys(b.files).length + Object.keys(b.trash).length; delete T[t]; return Promise.resolve(n); },
    _box: box,
  };
}

/** Supabase Storage over its REST API with the service role key (server only; the browser never gets it). */
function createStorageFiles(opts) {
  const url = String(opts.url || '').replace(/\/+$/, '');
  const key = opts.key;
  const f = opts.fetch || ((...a) => fetch(...a));
  if (!url || !key) throw new Error('files: url or key missing');
  const H = extra => Object.assign({ authorization: 'Bearer ' + key, apikey: key }, extra || {});
  const path = (t, id, dir) => encodeURIComponent(t) + '/' + (dir || 'd') + '/' + encodeURIComponent(id);
  const check = (t, id) => { if (!/^[a-z0-9-]{2,40}$/.test(t) || !okId(id)) throw new Error('files: bad path'); };

  async function read(bucket, p) {
    const r = await f(url + '/storage/v1/object/' + bucket + '/' + p, { headers: H() });
    if (r.status === 400 || r.status === 404) { await r.arrayBuffer().catch(() => {}); return null; }
    if (!r.ok) throw new Error('files: get ' + r.status);
    return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') || 'application/octet-stream' };
  }
  async function write(bucket, p, bytes, type) {
    const r = await f(url + '/storage/v1/object/' + bucket + '/' + p, { method: 'POST', headers: H({ 'content-type': type || 'application/octet-stream', 'x-upsert': 'true', 'cache-control': '3600' }), body: bytes });
    if (!r.ok) throw new Error('files: put ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
    await r.arrayBuffer().catch(() => {});
  }
  async function remove(bucket, p) {
    const r = await f(url + '/storage/v1/object/' + bucket, { method: 'DELETE', headers: H({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: [decodeURIComponent(p)] }) });
    if (!r.ok) throw new Error('files: delete ' + r.status);
    await r.arrayBuffer().catch(() => {});
  }

  async function get(t, id) {
    check(t, id);
    const p = path(t, id);
    const a = await read(PRIVATE, p);
    if (a) return Object.assign(a, { id, name: id, public: false });
    const b = await read(PUBLIC, p);
    return b ? Object.assign(b, { id, name: id, public: true }) : null;
  }
  async function put(t, rec) {
    check(t, rec.id);
    await write(rec.public ? PUBLIC : PRIVATE, path(t, rec.id), rec.bytes, rec.type);
  }
  async function trash(t, id) {
    const rec = await get(t, id);
    if (!rec) return;
    await write(PRIVATE, path(t, id, 'trash'), rec.bytes, rec.type);
    await remove(rec.public ? PUBLIC : PRIVATE, path(t, id));
  }
  async function share(t, id) {
    check(t, id);
    const p = path(t, id);
    const a = await read(PRIVATE, p);
    if (!a) return;
    await write(PUBLIC, p, a.bytes, a.type);
    await remove(PRIVATE, p);
  }
  const publicBase = t => url + '/storage/v1/object/public/' + PUBLIC + '/' + encodeURIComponent(t) + '/d/';
  // Storage lists one folder per call, 1,000 names a page.
  async function list(t) {
    if (!/^[a-z0-9-]{2,40}$/.test(t)) throw new Error('files: bad path');
    const out = new Set();
    for (const bucket of [PRIVATE, PUBLIC]) {
      for (let offset = 0; ; offset += 1000) {
        const r = await f(url + '/storage/v1/object/list/' + bucket, { method: 'POST', headers: H({ 'content-type': 'application/json' }),
          body: JSON.stringify({ prefix: t + '/d', limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) });
        if (!r.ok) throw new Error('files: list ' + r.status);
        const page = await r.json();
        (Array.isArray(page) ? page : []).forEach(o => { if (o && o.name && okId(o.name)) out.add(o.name); });
        if (!Array.isArray(page) || page.length < 1000) break;
      }
    }
    return Array.from(out).sort();
  }
  // Trash older than `days` (by the object's created_at, which is the moment it was moved to the trash) is deleted.
  async function purgeTrash(t, days, now) {
    if (!/^[a-z0-9-]{2,40}$/.test(t)) throw new Error('files: bad path');
    const cut = (now == null ? Date.now() : now) - days * 864e5, old = [];
    for (let offset = 0; ; offset += 1000) {
      const r = await f(url + '/storage/v1/object/list/' + PRIVATE, { method: 'POST', headers: H({ 'content-type': 'application/json' }),
        body: JSON.stringify({ prefix: t + '/trash', limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) });
      if (!r.ok) throw new Error('files: list ' + r.status);
      const page = await r.json();
      (Array.isArray(page) ? page : []).forEach(x => {
        const at = Date.parse((x && (x.created_at || x.updated_at)) || '');
        if (x && x.name && okId(x.name) && at && at < cut) old.push(t + '/trash/' + x.name);
      });
      if (!Array.isArray(page) || page.length < 1000) break;
    }
    for (let i = 0; i < old.length; i += 100) {
      const r = await f(url + '/storage/v1/object/' + PRIVATE, { method: 'DELETE', headers: H({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: old.slice(i, i + 100) }) });
      if (!r.ok) throw new Error('files: delete ' + r.status);
      await r.arrayBuffer().catch(() => {});
    }
    return old.length;
  }
  async function purgeAll(t) {
    if (!/^[a-z0-9-]{2,40}$/.test(t)) throw new Error('files: bad path');
    let n = 0;
    for (const bucket of [PRIVATE, PUBLIC]) {
      for (const dir of ['d', 'trash']) {
        for (;;) {   // always the first page: what was deleted is gone from the next listing
          const r = await f(url + '/storage/v1/object/list/' + bucket, { method: 'POST', headers: H({ 'content-type': 'application/json' }),
            body: JSON.stringify({ prefix: t + '/' + dir, limit: 100, offset: 0, sortBy: { column: 'name', order: 'asc' } }) });
          if (!r.ok) throw new Error('files: list ' + r.status);
          const page = await r.json();
          const names = (Array.isArray(page) ? page : []).filter(x => x && x.name && okId(x.name)).map(x => t + '/' + dir + '/' + x.name);
          if (!names.length) break;
          const d = await f(url + '/storage/v1/object/' + bucket, { method: 'DELETE', headers: H({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: names }) });
          if (!d.ok) throw new Error('files: delete ' + d.status);
          await d.arrayBuffer().catch(() => {});
          n += names.length;
        }
      }
    }
    return n;
  }
  return { get, put, trash, share, publicBase, list, purgeTrash, purgeAll };
}

module.exports = { createMemoryFiles, createStorageFiles, PRIVATE, PUBLIC };

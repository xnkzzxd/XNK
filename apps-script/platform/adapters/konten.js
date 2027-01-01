'use strict';
// XNK Konten server (T-3553, docs/apps/T-3553-content-social.md): XNK's own social media plan behind the page
// konten.xnkcoach.id. Engine route …/xnk-engine/konten, same {fn, args} contract as XNK HQ, first argument = token.
//
// Login is its own: the owner uses the XNK HQ PIN, but gets a content token that carries a role and that XNK HQ refuses
// (four parts instead of two, and signed for another purpose); an XNK HQ token is refused here. Roles:
//   owner   everything
//   helper  plan, write (with the AI too), pictures, up to Siap. Never approves, never marks Terbit, never deletes a post, no reminder
//           devices, no AI keys or writing style. No helper PIN exists yet (hq_settings CONTENT_HELPER_HASH); every function below checks the role.
// Nothing here reads coaches, clients or money: only the hq_content* tables and two login keys in hq_settings.
// The AI writer (konten-ai.js calls the AIs, konten-write.js holds what they are asked) works in steps, one call each, so
// no request runs longer than the engine allows. The page draws the slides it gets back and stores them as pictures.
// Zan posts by hand (O9): no social account is connected, the page prepares text and pictures and the push reminds.
const WIB = 7 * 3600e3;
const LOCK = 7177;                      // same advisory lock as adapters/hq.js: wrong PINs are counted together
const SESSION_MS = 90 * 864e5;          // 90 days after each visit (Zan, 2026-12-25), same as adapters/hq.js
const RENEW_MS = 864e5;                 // renewed at most once a day
const FOLDER = 'konten';                // private storage folder; the name is reserved, no coach can have it
const MAX_BODY = 9000000, MAX_FILE = 4 * 1024 * 1024, MAX_TEXT = 40000;
const LATE_MS = 3 * 3600e3;             // a reminder that could not be sent on time still goes out within 3 hours
const OWNER_ONLY = ['kontenApprove', 'kontenDelete', 'kontenPushSave', 'kontenPushRemove', 'kontenPushTest', 'kontenScreenRemove',
  'kontenAiInfo', 'kontenAiAdd', 'kontenAiCheck', 'kontenAiRemove', 'kontenAiModel', 'kontenAiStep', 'kontenAiAuto', 'kontenStyleSave', 'kontenPicRemove', 'kontenPicSave', 'kontenPaperRemove',
  'kontenVoice', 'kontenVoiceAdd', 'kontenVoiceSet', 'kontenVoiceRemove', 'kontenUnmark', 'kontenResult', 'kontenResultSave', 'kontenResultSkip', 'kontenFormulaSave', 'kontenFormulaRemove', 'kontenHooks'];
const BIG = ['kontenMediaAdd', 'kontenScreenAdd', 'kontenPicAdd'];   // calls that carry a picture
const MAX_SCREENS = 120, MAX_PICS = 600, MAX_PAPERS = 600, MAX_SOURCES = 6, MAX_VOICE = 400, MAX_LESSONS = 60, AI_PER_HOUR = 150, MAX_WEB = 12 * 1024 * 1024;
const HOST_OK = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

/** A web address the server may open: https, a normal host name (no IP address, no inner name), the usual port. '' = no. */
function publicUrl(s) {
  let u; try { u = new URL(String(s).replace(/^http:/i, 'https:')); } catch { return ''; }
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return '';
  if (!/^([a-z0-9_-]+\.)+[a-z][a-z0-9-]*$/.test(h) || /(^|\.)(local|localhost|internal|intranet|lan|home|corp|arpa|test|invalid|onion|supabase\.co|supabase\.in|supabase\.net)$/.test(h)) return '';
  u.hash = '';
  return u.href;
}

function createKonten(o) {
  const web = o.web || ((u, i) => fetch(u, i));   // opens pictures of other websites (kontenPicUrl)
  const sql = o.sql, files = o.files, R = o.rules;
  const now = o.now || (() => Date.now());
  const send = o.send || null;          // async ({endpoint, p256dh, auth, payload}) => 'ok' | 'gone' | 'fail'
  const Wr = o.write;                    // konten-write.js
  const Rs = o.riset;                    // konten-riset.js: papers (Phase AQ)
  const START = o.papers || { VERSION: '', LIST: [] };   // konten-papers.js: the starter set of the paper database (T-3656)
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
      return { token: await newToken(K, role), role };
    });
    if (r.error) throw new Error(r.error);
    return r;
  }
  async function newToken(K, role) { const exp = String(now() + SESSION_MS); return ['k1', role, exp, await sign(K, role, exp)].join('.'); }
  /** {role, token}: token = the renewed login when this one is older than a day, else ''. */
  async function session(token) {
    const p = String(token || '').split('.'), bad = new Error('AUTH: Sesi berakhir. Masuk lagi.');
    if (p.length !== 4 || p[0] !== 'k1' || !(Number(p[2]) > now())) throw bad;
    const K = await keys(sql);
    if (!hashOf(K, p[1]) || !eq(p[3], await sign(K, p[1], p[2]))) throw bad;
    return { role: p[1], token: Number(p[2]) < now() + SESSION_MS - RENEW_MS ? await newToken(K, p[1]) : '' };
  }

  // ── Posts ──
  const wib = t => { const s = new Date(t + WIB).toISOString(); return s.slice(0, 10) + ' ' + s.slice(11, 16); };
  const clip = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);
  const iso = d => (d ? new Date(d).toISOString() : '');
  const need = id => { const n = Number(id); if (!Number.isSafeInteger(n) || n < 1) throw new Error('Post tidak ditemukan.'); return n; };
  const post = r => ({ id: Number(r.id), title: r.title, day: r.day, time: r.time, networks: r.networks ? r.networks.split(',') : [], status: r.status, pillar: r.pillar,
    caption: r.caption, hashtags: r.hashtags, notes: r.notes, threads: r.threads, idea: r.idea, kind: r.kind, answers: r.answers, sources: r.sources || [], story: r.story, hook: r.hook, hookStyle: r.hook_style, reply: r.reply, formula: r.formula, origin: r.origin, marks: r.marks || [], approved: !!r.approved_at, postedAt: iso(r.posted_at), by: r.by_role, updatedAt: iso(r.updated_at),
    nMedia: (r.media || []).length, media: (r.media || []).map(m => ({ id: m.id, type: m.type, w: m.w, h: m.h, thumb: m.thumb || '', poster: !!m.tpl, tpl: m.tpl || '', mark: m.mark || '', pic: m.pic || '', cek: m.cek || [], span: m.span || null })) });
  // Lists carry the small picture of the first image only; the editor gets the others with the images themselves.
  const cols = tx => tx`c.*, (select coalesce(json_agg(json_build_object('id', m.id, 'type', m.type, 'w', m.w, 'h', m.h, 'tpl', coalesce(m.design->>'tpl', ''), 'mark', coalesce(m.design->>'mark', ''), 'pic', coalesce(m.design->>'pic', ''), 'cek', coalesce(m.design->'cek', '[]'::jsonb), 'span', m.design->'span',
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
      caption: clip(p.caption, 6000), hashtags: clip(p.hashtags, 600).replace(/\s+/g, ' '), notes: clip(p.notes, 4000), threads: clip(p.threads, 2000), idea: clip(p.idea, 600), kind: R.KINDS[p.kind] ? p.kind : 'xnk', answers: clip(p.answers, 1500),
      networks: R.ORDER.filter(k => Array.isArray(p.networks) && p.networks.indexOf(k) !== -1) };
    for (const [k, n] of [['story', 700], ['hook', 120], ['hookStyle', 10], ['reply', 400], ['formula', 40], ['origin', 80]]) if (typeof p[k] === 'string') c[k] = clip(p[k], n);   // an older page does not send them: what is stored stays
    if (c.hookStyle && !Wr.HOOKS[c.hookStyle]) c.hookStyle = 'sendiri';
    if (c.day && (!/^\d{4}-\d\d-\d\d$/.test(c.day) || isNaN(Date.parse(c.day)) || new Date(c.day).toISOString().slice(0, 10) !== c.day)) throw new Error('Tanggal tidak valid.');
    if (c.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) throw new Error('Jam tidak valid.');
    if (!c.day) c.time = '';
    if (c.pillar && !R.PILLARS[c.pillar]) throw new Error('Pilar tidak valid.');
    if (R.STEPS.indexOf(c.status) === -1) throw new Error('Status tidak valid.');
    if (!c.title) c.title = c.caption.split('\n')[0].slice(0, 60);
    if (!c.title) throw new Error('Isi dulu judulnya.');
    return c;
  }
  // ── Earlier versions (T-4076): what a post held before something in it was replaced ──
  const VTEXT = ['caption', 'hashtags', 'threads', 'reply'], VERSIONS = 10, SAME_WORK = 10 * 60e3;
  /** What a slide says and looks like, without its number and its marks: drawn again is still the same slide. */
  const slideKey = d => { if (!d) return ''; const c = Object.assign({}, d); delete c.mark; delete c.cek; return JSON.stringify(c, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((q, x) => { q[x] = v[x]; return q; }, {}) : v)); };
  /** A client's numbers (T-4066) never go into the history: deleted means gone. */
  const hersIn = d => !!d && d.tpl === 's-result';
  /** Before a change, in its transaction. r = the post as it is, gone = {texts: [names]} or {slide: design} that is about to go; null = always. One job of work (a whole carousel) makes one version. */
  async function keepOld(tx, r, gone, why, role) {
    if (gone && hersIn(gone.slide)) return;
    const last = (await tx`select at, data from hq_content_versions where post_id = ${r.id} order by id desc limit 1`)[0];
    if (gone && last && now() - Date.parse(last.at) < SAME_WORK && (gone.slide ? last.data.media.some(m => slideKey(m.design) === slideKey(gone.slide)) : gone.texts.every(k => last.data[k] === r[k]))) return;
    const data = { marks: r.marks || [], media: (await tx`select id, type, w, h, design, photo from hq_content_media where content_id = ${r.id} order by pos, created_at`).filter(m => !hersIn(m.design)) };
    for (const k of VTEXT) data[k] = r[k];
    await tx`insert into hq_content_versions (post_id, at, by_role, why, data) values (${r.id}, ${new Date(now())}, ${role || r.by_role}, ${why}, ${tx.json(data)})`;
    await tx`delete from hq_content_versions where post_id = ${r.id} and id not in (select id from hq_content_versions where post_id = ${r.id} order by id desc limit ${VERSIONS})`;
  }
  async function versions(role, id) {
    const text = f => clip(f && (f.title || f.body || f.points || f.joke), 80).replace(/\s+/g, ' ');
    return (await sql`select id, at, why, data from hq_content_versions where post_id = ${need(id)} order by id desc`).map(v => ({ id: Number(v.id), at: iso(v.at), why: v.why, caption: v.data.caption, threads: v.data.threads,
      slides: v.data.media.map(m => text(m.design && m.design.f)) }));
  }
  /** An earlier version comes back; what is there now becomes a version first. Slides are drawn again by the page, uploaded pictures are never thrown away. */
  async function versionBack(role, id, vid) {
    let out = [], lost = 0, rest = 0;
    const res = await sql.begin(async (tx) => {
      const r = await lock(tx, role, id), v = (await tx`select data from hq_content_versions where id = ${need(vid)} and post_id = ${r.id}`)[0];
      if (!v) throw new Error('Versi ini sudah tidak ada.');
      const d = v.data, left = await tx`select id, design, photo from hq_content_media where content_id = ${r.id} order by pos, created_at`, order = [];
      await keepOld(tx, r, null, 'kembali', role);
      for (const m of d.media) {
        let i = left.findIndex(x => x.id === m.id); if (i === -1 && m.design && !m.photo) i = left.findIndex(x => x.design && !x.photo && slideKey(x.design) === slideKey(m.design));
        if (i > -1) { order.push(left.splice(i, 1)[0].id); continue; }
        if (!m.design || m.photo) { lost++; continue; }   // its file is gone
        const nid = newId();
        await tx`insert into hq_content_media (id, content_id, pos, type, w, h, thumb, design, photo) values (${nid}, ${r.id}, 0, '', ${num(m.w)}, ${num(m.h)}, '', ${tx.json(m.design)}, '')`;
        order.push(nid);
      }
      for (const x of left) { if (x.design && !x.photo && !hersIn(x.design)) out.push(x); else { order.push(x.id); rest++; } }
      if (order.length > R.MAX_MEDIA) throw new Error('Terlalu banyak gambar. Hapus dulu beberapa gambar yang kamu unggah.');
      if (out.length) await tx`delete from hq_content_media where id = any(${out.map(x => x.id)})`;
      for (let i = 0; i < order.length; i++) await tx`update hq_content_media set pos = ${i} where id = ${order[i]}`;
      await touch(tx, role, r);
      const row = { marks: tx.json(d.marks || []) }, same = {}; for (const k of VTEXT) { row[k] = d[k] || ''; same[k] = row[k]; }
      if (r.status === 'siap' && R.notReady(Object.assign({}, r, same, { networks: r.networks ? r.networks.split(',') : [], nMedia: order.length }))) Object.assign(row, { status: 'draf', approved_at: null });
      await tx`update hq_content set ${tx(row)}, ai_text = ai_text - 'caption' - 'threads' - 'slides' where id = ${r.id}`;   // whose words these were is no longer known: they never teach the AI
      return one(tx, r.id);
    });
    await trash(out);
    return { post: res, lost, rest };
  }
  async function save(role, p) {
    const c = clean(p), cid = clip(p.cid, 40), own = role === 'owner';
    if (!own && c.status === 'terbit') throw new Error('Hanya pemilik yang bisa menandai Terbit.');
    const saved = await sql.begin(async (tx) => {
      let old = null;
      if (p.id) old = await lock(tx, role, p.id);
      else if (cid) old = (await tx`select * from hq_content where cid = ${cid} for update`)[0] || null;   // a repeated save
      if (old && !p.id && !own && old.status === 'terbit') throw new Error('Post yang sudah terbit hanya bisa diubah pemilik.');
      if (!old && !cid) throw new Error('Permintaan tidak valid.');
      if (old && c.kind !== 'coach' && (await tx`select 1 from hq_content_media where content_id = ${old.id} and design->>'tpl' = 's-result' limit 1`).length) throw new Error('Post ini berisi hasil klien, jadi tetap post Coach.');
      const nMedia = old ? Number((await tx`select count(*)::int as n from hq_content_media where content_id = ${old.id}`)[0].n) : 0;
      if (c.status === 'siap' || c.status === 'terbit') {
        const why = R.notReady(Object.assign({}, c, { nMedia }));
        if (why && c.status === 'siap') throw new Error(why);
      }
      // The owner's own Siap is the approval; a helper's change always needs the owner again.
      const at = new Date(now()), ready = c.status === 'siap' || c.status === 'terbit';
      const approved = own && ready ? (old && old.approved_at) || at : null;
      const posted = c.status === 'terbit' ? (old && old.posted_at) || at : null;
      const row = { title: c.title, day: c.day, time: c.time, networks: c.networks.join(','), status: c.status, pillar: c.pillar, caption: c.caption, hashtags: c.hashtags, notes: c.notes, threads: c.threads, idea: c.idea, kind: c.kind, answers: c.answers,
        approved_at: approved, posted_at: posted, by_role: role, updated_at: at };
      for (const [k, col] of [['story', 'story'], ['hook', 'hook'], ['hookStyle', 'hook_style'], ['reply', 'reply'], ['formula', 'formula'], ['origin', 'origin']]) if (k in c) row[col] = c[k];
      if (!old) row.ai_text = tx.json(own ? { caption: '', threads: '' } : {});
      else if (!own && old.ai_text) row.ai_text = tx.json(Su.keepKnown(old.ai_text, old, c));   // what a helper typed never teaches the AI
      const over = old ? VTEXT.filter(k => k in row && old[k] && row[k] !== old[k]) : [];
      if (over.length) await keepOld(tx, old, { texts: over }, 'teks');
      const id = old ? (await tx`update hq_content set ${tx(row)} where id = ${old.id} returning id`)[0].id
        : (await tx`insert into hq_content ${tx(Object.assign({ cid }, row))} returning id`)[0].id;
      return one(tx, id);
    });
    if (own && (c.status === 'siap' || c.status === 'terbit')) await learn(saved).catch(e => console.error('xnk-konten', String(e && e.message)));   // never in the way of the save
    return saved;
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
    const [ai, coach, hasil, mine, ide] = await Promise.all([readySteps(), setting('style_coach'), role === 'owner' ? results() : null, setting('formulas'), ideas().catch(() => null)]);   // ideas are an extra: the page opens without them too
    return { role, now: wib(now()), from, posts: rows.map(post), pushKey: role === 'owner' ? pushKey : '', ai, nama: Wr.cleanStyle(coach).nama, hasil, formulas: mine || [], ide: ide && { papers: ide.papers.slice(0, 3), facts: ide.facts.slice(0, 3) } };
  }
  // ── Results (T-3956, T-3957): typed by the owner, compared with the owner's own posts only ──
  const RESULT_COLS = Object.keys(R.COUNTS), DUE_FROM = 30 * 864e5, DUE_AFTER = 7 * 864e5;
  /** {due: posts that wait for their numbers, works: konten/rules.js works()}. A cover title stands in for the hook of an older post. */
  async function results() {
    const [due, rows] = await Promise.all([
      sql`select id from hq_content c where status = 'terbit' and not no_result and networks <> '' and posted_at <= ${new Date(now() - DUE_AFTER)} and posted_at > ${new Date(now() - DUE_FROM)}
        and not exists (select 1 from hq_content_results r where r.post_id = c.id) order by posted_at desc, id desc`,
      sql`select c.id, c.title, c.hook, c.hook_style, c.pillar, c.kind, c.formula, c.time, c.posted_at, (select coalesce(m.design->'f'->>'title', m.design->>'title') from hq_content_media m where m.content_id = c.id order by m.pos, m.created_at limit 1) as cover, json_agg(r.*) as rows
        from hq_content_results r join hq_content c on c.id = r.post_id where c.status = 'terbit' group by c.id order by c.id desc limit 400`]);
    const w = R.works(rows.map(r => ({ id: Number(r.id), title: r.title, hook: clip(r.hook || r.cover, 120).replace(/\s+/g, ' '), hookStyle: r.hook_style, pillar: r.pillar, kind: r.kind, formula: r.formula, hour: R.band(r.time || wib(Date.parse(r.posted_at)).slice(11)), rows: r.rows })));
    return { due: due.map(r => Number(r.id)), works: Object.assign(w, { best: w.best.slice(0, 10) }) };
  }
  /** The numbers of one post: {instagram: {views, …}, …}. */
  async function resultGet(role, id) {
    const out = {};
    for (const r of await sql`select * from hq_content_results where post_id = ${need(id)}`) { out[r.net] = {}; for (const k of R.RESULT[r.net]) out[r.net][k] = r[k]; }
    return { rows: out };
  }
  /** q = {instagram: {views: '12,3 rb', likes: '', …}}. A network left empty is not stored. */
  async function resultSave(role, id, q) {
    q = q && typeof q === 'object' ? q : {};
    await sql.begin(async (tx) => {
      const p = await lock(tx, role, id), rows = [];
      if (p.status !== 'terbit') throw new Error('Hasil diisi setelah post terbit.');
      for (const net of R.ORDER) {
        if (!q[net] || typeof q[net] !== 'object') continue;
        const row = { post_id: p.id, net, at: new Date(now()) }; for (const k of RESULT_COLS) row[k] = R.RESULT[net].indexOf(k) > -1 ? R.count(q[net][k]) : null;
        if (RESULT_COLS.some(k => Number.isNaN(row[k]))) throw new Error(R.NETS[net].name + ': isi dengan angka saja.');
        if (RESULT_COLS.every(k => row[k] === null)) continue;
        if (!row.views) throw new Error(R.NETS[net].name + ': isi juga tayangannya.');
        rows.push(row);
      }
      if (!rows.length) throw new Error('Isi dulu minimal satu jaringan.');
      await tx`delete from hq_content_results where post_id = ${p.id}`;
      await tx`insert into hq_content_results ${tx(rows, 'post_id', 'net', 'at', ...RESULT_COLS)}`;
    });
    return results();
  }
  /** Every hook of the owner's posts (T-4063), with the numbers that were typed in. Posts with results first, then the newest. */
  async function hooks() {
    const rows = await sql`select c.id, c.title, c.hook, c.hook_style, c.kind, c.status, c.posted_at, (select coalesce(m.design->'f'->>'title', m.design->>'title') from hq_content_media m where m.content_id = c.id order by m.pos, m.created_at limit 1) as cover,
      (select json_agg(r.*) from hq_content_results r where r.post_id = c.id) as rows from hq_content c order by c.posted_at desc nulls last, c.id desc limit 600`, seen = {};
    return rows.map(r => ({ id: Number(r.id), title: r.title, hook: clip(r.hook || r.cover, 120).replace(/\s+/g, ' '), style: r.hook_style, kind: r.kind, status: r.status,
      got: r.rows && r.status === 'terbit' ? Object.fromEntries(RESULT_COLS.map(k => [k, r.rows.filter(x => x[k] != null).map(x => Number(x[k]))]).filter(x => x[1].length).map(x => [x[0], x[1].reduce((a, b) => a + b, 0)])) : null }))
      .filter(x => x.hook).sort((a, b) => (b.got ? 1 : 0) - (a.got ? 1 : 0)).filter(x => { const k = x.kind + Wr.Su.flat(x.hook); return seen[k] ? false : (seen[k] = 1); }).slice(0, 200);
  }
  async function resultSkip(role, id) { await sql`update hq_content set no_result = true where id = ${need(id)}`; return results(); }
  /** Hooks that did better than usual, for the AI to look at. Only the same kind of post. */
  const bestHooks = async kind => (await results()).works.best.filter(x => x.kind === kind && x.hook).slice(0, 3).map(x => x.hook);

  /** Steps with a key that works: what the page may offer. */
  async function readySteps() {
    if (!o.ai || !o.ai.encKey) return [];
    return (await sql`select s.id from hq_content_ai_steps s join hq_content_ai_keys k on k.id in (s.main_key, s.backup_key) where k.status = 'ready' group by s.id`).map(x => x.id);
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
    const hers = !!design && design.tpl === 's-result';   // a client's numbers (T-4066): the owner only, with the client's consent, and never on an XNK post
    if (hers && role !== 'owner') throw new Error('Slide hasil klien hanya untuk pemilik.');
    if (hers && design.ok !== true) throw new Error('Nyalakan dulu "Klien setuju".');
    await files.put(FOLDER, { id: fid, bytes: f.bytes, type: f.type, name: fid, public: false });
    if (ph) await files.put(FOLDER, { id: pid, bytes: ph.bytes, type: ph.type, name: pid, public: false });
    let old = [];
    try {
      const out = await sql.begin(async (tx) => {
        const r = await lock(tx, role, id);
        if (hers && r.kind !== 'coach') throw new Error('Hasil klien hanya untuk post Coach.');
        const have = await tx`select id, pos, photo, type, design from hq_content_media where content_id = ${r.id} order by pos, created_at`;
        const rep = m.replace ? have.filter(x => x.id === m.replace)[0] : null;
        if (!rep && have.length >= R.MAX_MEDIA) throw new Error('Maksimal ' + R.MAX_MEDIA + ' gambar.');
        if (rep && rep.design && slideKey(rep.design) !== slideKey(design)) await keepOld(tx, r, { slide: rep.design }, 'slide');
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
  const touch = (tx, role, r) => tx`update hq_content set updated_at = ${new Date(now())}, by_role = ${role}, approved_at = ${role === 'owner' ? r.approved_at : null}, ai_text = ${role === 'owner' ? tx`ai_text` : tx`ai_text - 'slides'`} where id = ${r.id}`;
  async function mediaRow(mid) {
    const r = (await sql`select * from hq_content_media where id = ${String(mid || '')}`)[0];
    if (!r) throw new Error('Gambar tidak ditemukan.');
    return r;
  }
  const dataUrl = (f) => { let s = ''; for (let i = 0; i < f.bytes.length; i += 32768) s += String.fromCharCode.apply(null, f.bytes.subarray(i, i + 32768)); return 'data:' + f.type.split(';')[0] + ';base64,' + btoa(s); };
  /** One picture; want = 'poster' also gives the poster's settings and its photo. */
  async function mediaGet(role, mid, want) {
    const r = await mediaRow(mid);
    if (!r.type || want === 'design') return { id: r.id, data: '', design: r.design, photo: '' };   // not drawn yet, or only its words are asked for (T-4065)
    const f = await files.get(FOLDER, r.id);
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
      if (m.design) await keepOld(tx, r, { slide: m.design }, 'slide');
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

  // ── App screens for the phone slides ──
  const screens = () => sql`select id, name, thumb from hq_content_screens order by created_at desc, name`;
  async function screenGet(role, id) {
    const r = (await sql`select data from hq_content_screens where id = ${String(id || '')}`)[0];
    if (!r) throw new Error('Layar tidak ditemukan.');
    return { data: r.data };
  }
  async function screenAdd(role, m) {
    m = m && typeof m === 'object' ? m : {};
    const jpg = (v, max) => { if (bytesOf(v).type !== 'image/jpeg' || v.length > max) throw new Error('Gambar terlalu besar.'); return v; };
    const data = jpg(m.data, 1400000), thumb = jpg(m.thumb, 40000), name = clip(m.name, 60).replace(/\n+/g, ' ') || 'Layar';
    if (Number((await sql`select count(*)::int as n from hq_content_screens`)[0].n) >= MAX_SCREENS) throw new Error('Galeri penuh (' + MAX_SCREENS + ' layar).');
    await sql`insert into hq_content_screens (id, name, thumb, data, created_at) values (${newId()}, ${name}, ${thumb}, ${data}, ${new Date(now())})`;
    return screens();
  }
  async function screenName(role, id, name) {
    name = clip(name, 60).replace(/\n+/g, ' ');
    if (!name) throw new Error('Isi nama layarnya.');
    await sql`update hq_content_screens set name = ${name} where id = ${String(id || '')}`;
    return screens();
  }
  async function screenRemove(role, id) { await sql`delete from hq_content_screens where id = ${String(id || '')}`; return screens(); }

  // ── The owner's photos and memes (Phase AQ) ──
  const pics = () => sql`select id, type, name, words, ok, thumb, w, h from hq_content_pictures order by created_at desc, name`;
  // The AI may pick from the whole library: names and words only, about 4,000 tokens for 150 pictures.
  const usable = () => sql`select id, type, name, words from hq_content_pictures where ok order by created_at desc, name limit ${MAX_PICS}`;
  /**
   * What the AI may choose from: pictures of the last posts wait a while, so posts do not look alike (Zan, 2027-01-01: one photo opened three
   * drafts). A photo rests for 8 posts, also when it is the only one (then slide 1 takes a cut-out); memes and cut-outs for 4, and at least 12 stay.
   */
  async function freshPics(id) {
    const all = await usable(), rows = await sql`select m.design->>'pic' as pic, (select count(*)::int from hq_content y where y.id > c.id and y.id <> ${Number(id) || 0} and exists (select 1 from hq_content_media z where z.content_id = y.id)) as ago
      from hq_content_media m join hq_content c on c.id = m.content_id where c.id <> ${Number(id) || 0} and coalesce(m.design->>'pic', '') <> ''`, ago = {};
    for (const r of rows) ago[r.pic] = Math.min(r.ago, r.pic in ago ? ago[r.pic] : 1e9);
    const since = x => (x.id in ago ? ago[x.id] : 1e9), left = {};
    for (const t of ['meme', 'lepas']) left[t] = new Set(all.filter(x => x.type === t).map((x, i) => [since(x), i, x.id]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 12).map(x => x[2]));
    return all.filter(x => (x.type === 'foto' ? since(x) >= 8 : since(x) >= 4 || (left[x.type] && left[x.type].has(x.id))));
  }
  async function picGet(role, id) {
    const r = (await sql`select id, type, ok from hq_content_pictures where id = ${String(id || '')}`)[0];
    if (!r) throw new Error('Gambar tidak ditemukan.');
    if (!r.ok) throw new Error('Orang di foto ini belum setuju, jadi belum bisa dipakai.');
    const f = await files.get(FOLDER, r.id);
    if (!f) throw new Error('Gambar tidak ditemukan.');
    return { data: dataUrl(f) };
  }
  /** A picture that was dragged or pasted from another website: browsers don't let a page read it, so it is fetched here.
      Only public https hosts, every redirect checked again, only pictures come back; nothing about the owner is sent along. */
  async function picUrl(role, address) {
    const NO = new Error('Gambar dari situs itu tidak bisa diambil. Simpan dulu, lalu seret file-nya.');
    const signal = AbortSignal.timeout(20000);
    let u = String(address || '').slice(0, 4000), r = null;
    for (let hop = 0; hop < 5; hop++) {
      const at = publicUrl(u);
      if (!at) throw NO;
      r = await web(at, { redirect: 'manual', signal, headers: { accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8', 'user-agent': 'Mozilla/5.0 (compatible; image-fetch)' } }).catch(() => { throw NO; });
      if (r.status < 300 || r.status > 399) break;
      if (r.body) r.body.cancel().catch(() => {});
      try { u = new URL(r.headers.get('location') || '', at).href; } catch { throw NO; }
      r = null;
    }
    if (!r || !r.ok || !r.body) throw NO;
    const type = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (/^text\/html/.test(type)) throw new Error('Itu link halaman, bukan gambar.');
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) throw NO;
    const parts = [], rd = r.body.getReader();
    for (let n = 0; ;) {
      const x = await rd.read().catch(() => { throw NO; });
      if (x.done) break;
      n += x.value.length;
      if (n > MAX_WEB) { rd.cancel().catch(() => {}); throw new Error('Gambar terlalu besar.'); }
      parts.push(x.value);
    }
    return { data: dataUrl({ type, bytes: new Uint8Array(await new Blob(parts).arrayBuffer()) }) };
  }
  const PIC_TYPES = { foto: 'Foto', meme: 'Meme', lepas: 'Potongan' };   // lepas = a cut-out on white, for the slides without a box
  const picName = v => clip(v, 60).replace(/\n+/g, ' '), picWords = v => clip(v, 160).replace(/\n+/g, ' ');
  /** m = {type, name, words, ok, data, thumb, w, h}. A helper's photo waits for the owner's mark. */
  async function picAdd(role, m) {
    m = m && typeof m === 'object' ? m : {};
    const f = bytesOf(m.data), id = newId(), type = PIC_TYPES[m.type] ? m.type : 'foto';
    const thumb = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(m.thumb || '')) && m.thumb.length < 40000 ? m.thumb : '';
    if (Number((await sql`select count(*)::int as n from hq_content_pictures`)[0].n) >= MAX_PICS) throw new Error('Galeri penuh (' + MAX_PICS + ' gambar).');
    await files.put(FOLDER, { id, bytes: f.bytes, type: f.type, name: id, public: false });
    try {
      await sql`insert into hq_content_pictures (id, type, name, words, ok, thumb, w, h, created_at) values (${id}, ${type}, ${picName(m.name) || PIC_TYPES[type]}, ${picWords(m.words)}, ${type !== 'foto' || (role === 'owner' && m.ok === true)}, ${thumb}, ${num(m.w)}, ${num(m.h)}, ${new Date(now())})`;
    } catch (e) { await trash([{ id }]); throw e; }
    if (m.one === true) return { id, pic: (await sql`select id, type, name, words, ok, thumb, w, h from hq_content_pictures where id = ${id}`)[0] };   // the whole list is more than 1 MB
    return { id, pics: await pics() };
  }
  /** Why a picture did not get in, for the server log. Never the picture or its name. */
  async function oops(role, p) { p = p && typeof p === 'object' ? p : {}; console.warn('konten gambar: ' + JSON.stringify({ at: clip(p.at, 10), said: clip(p.said, 120), type: clip(p.type, 40), size: Number(p.size) || 0 })); return true; }
  async function picSave(role, id, m) {
    m = m && typeof m === 'object' ? m : {};
    if (!picName(m.name)) throw new Error('Isi nama gambarnya.');
    const r = await sql`update hq_content_pictures set name = ${picName(m.name)}, words = ${picWords(m.words)}, ok = (type <> 'foto' or ${m.ok === true}) where id = ${String(id || '')} returning id`;
    if (!r.length) throw new Error('Gambar tidak ditemukan.');
    return pics();
  }
  async function picRemove(role, id) {
    const r = await sql`delete from hq_content_pictures where id = ${String(id || '')} returning id`;
    await trash(r);
    return pics();
  }

  // ── AI writer ──
  const setting = async (k) => { const r = (await sql`select value from hq_content_settings where key = ${k}`)[0]; return r ? r.value : null; };
  const setSetting = (k, v) => sql`insert into hq_content_settings (key, value) values (${k}, ${sql.json(v)}) on conflict (key) do update set value = excluded.value`;
  const KEY_COLS = ['id', 'label', 'provider', 'last4', 'key_hash', 'model', 'models', 'model_manual', 'tier', 'status', 'note', 'checked_at', 'created_at'];
  const isId = v => /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(String(v || ''));
  const forDb = p => Object.assign({}, p, p.models ? { models: sql.json(p.models) } : null);
  const store = {
    listKeys: () => sql`select ${sql(KEY_COLS)} from hq_content_ai_keys order by label`,
    getSecret: async (id) => ((await sql`select key_enc from hq_content_ai_keys where id = ${id}`)[0] || {}).key_enc,
    insertKey: async (row, enc) => (await sql`insert into hq_content_ai_keys ${sql(Object.assign(forDb(row), { key_enc: enc, created_at: new Date(now()) }))} returning ${sql(KEY_COLS)}`)[0],
    updateKey: (id, patch) => sql`update hq_content_ai_keys set ${sql(forDb(patch))} where id = ${id}`,
    deleteKey: (id) => sql`delete from hq_content_ai_keys where id = ${id}`,
    listSteps: () => sql`select * from hq_content_ai_steps order by pos`,
    updateStep: (id, patch) => sql`update hq_content_ai_steps set ${sql(patch)} where id = ${id}`,
    getSettings: async () => ({ auto_assign: (await setting('auto')) !== false }),
    logUsage: (r) => sql`insert into hq_content_ai_usage ${sql(Object.assign({ at: new Date(now()) }, r))}`,
  };
  function engine() {
    if (!o.ai || !o.ai.encKey) throw new Error('AI belum disiapkan di server.');
    return o.ai.makeEngine({ fetch: o.ai.fetch, encKey: o.ai.encKey, store, now: () => new Date(now()) });
  }
  /** Keys without their secret or hash, steps and style, for Setelan. */
  async function aiInfo() {
    const [on, ks, steps, use, style, auto, coach] = await Promise.all([readySteps(), store.listKeys(), store.listSteps(),
      sql`select key_id, count(*)::int as n from hq_content_ai_usage where key_id is not null and at >= ${new Date(Date.parse(wib(now()).slice(0, 8) + '01T00:00:00Z') - WIB)} group by key_id`, setting('style'), setting('auto'), setting('style_coach')]);
    const n = {}; use.forEach(u => { n[u.key_id] = u.n; });
    return { ready: !!(o.ai && o.ai.encKey), on, auto: auto !== false, style: Wr.cleanStyle(style),
      keys: ks.map(k => ({ id: k.id, label: k.label, ai: o.ai && o.ai.names ? o.ai.names(k.provider) : k.provider, last4: k.last4, model: k.model, models: k.models, tier: k.tier, status: k.status, note: k.note, calls: n[k.id] || 0 })),
      styleCoach: Wr.cleanStyle(coach || Wr.COACH_STYLE),
      steps: steps.map(s => ({ id: s.id, name: s.name, main: s.main_key || '', backup: s.backup_key || '' })) };
  }
  const thenInfo = fn => async (role, ...a) => { const r = await fn(...a); return Object.assign(await aiInfo(), { done: r && r.label ? r : null }); };
  const keyId = (id) => { if (!isId(id)) throw new Error('Kunci tidak ditemukan.'); return String(id); };
  async function aiStep(id, main, backup) {
    const m = main ? keyId(main) : null, b = backup ? keyId(backup) : null;
    if (m && m === b) throw new Error('Kunci utama dan cadangan harus berbeda.');
    const known = (await store.listKeys()).map(k => k.id);
    if ((m && known.indexOf(m) === -1) || (b && known.indexOf(b) === -1)) throw new Error('Kunci tidak ditemukan.');
    if (!(await sql`update hq_content_ai_steps set main_key = ${m}, backup_key = ${b}, manual = true where id = ${String(id || '')} returning id`).length) throw new Error('Langkah tidak dikenal.');
  }
  async function aiAuto(on) { await setSetting('auto', on !== false); if (on !== false) await engine().resetSteps(); }
  async function styleSave(role, g, kind) { await moveSamples(); const style = Wr.cleanStyle(g); await setSetting(kind === 'coach' ? 'style_coach' : 'style', style); return { style }; }

  /** What the slides of a post say, from their designs. */
  // A client's numbers never reach an AI; an exercise is not the AI's either (the page counts the same way: aiSlides)
  const slidesOf = async id => (await sql`select design from hq_content_media where content_id = ${need(id)} and design->>'tpl' like 's-%' and design->>'tpl' not in ('s-result', 's-move') order by pos, created_at`)
    .map(r => ({ layout: r.design.tpl.slice(2), look: String(r.design.look || ''), headline: String((r.design.f || {}).title || ''), hand: String((r.design.f || {}).hand || ''), body: String((r.design.f || {}).body || ''), joke: String((r.design.f || {}).joke || ''), source: String((r.design.f || {}).source || ''), points: String((r.design.f || {}).points || '').split('\n').map(x => clip(x, 90)).filter(Boolean).slice(0, 6) }));
  /** One AI call through a step's keys, read by `parse`; asked once more when the answer can't be read. t0 = when the request began. */
  async function ask(id, prompt, parse, t0) {
    if (Number((await sql`select count(*)::int as n from hq_content_ai_usage where at > ${new Date(now() - 3600e3)}`)[0].n) >= AI_PER_HOUR) throw new Error('AI sudah dipakai banyak sekali. Coba lagi satu jam lagi.');
    for (let i = 0; i < 2; i++) {
      const out = parse((await engine().run(id, Object.assign({ until: t0 + 130000 }, prompt))).text);
      if (out) return out;
      if (Date.now() - t0 > 40000) break;   // no second try when the first was slow: a request must stay under 150 s
    }
    throw new Error('Jawaban AI tidak rapi. Coba lagi.');
  }
  /**
   * One step of writing. p = {id, kind, title, idea, pillar, caption, threads, answers, count, slides, index, hint}.
   *   ask → {questions} · carousel → {title, slides} · slide → {headline, hand, body, joke, points} · caption → {caption, hashtags} · threads → {threads} · style → {issues}
   */
  async function aiWrite(role, step, p) {
    p = p && typeof p === 'object' ? p : {};
    const t0 = Date.now(), kind = R.KINDS[p.kind] ? p.kind : 'xnk';
    const style = Wr.cleanStyle(await setting(kind === 'coach' ? 'style_coach' : 'style') || (kind === 'coach' ? Wr.COACH_STYLE : null));
    const q = { kind, title: clip(p.title, 120), idea: clip(p.idea, 600), pillar: clip(p.pillar, 20), notes: '', answers: clip(p.answers, 1500), story: clip(p.story, 700), hook: clip(p.hook, 120), pattern: clip(p.pattern, 120), what: clip(p.what, 10), sources: [], caption: clip(p.caption, 6000), threads: clip(p.threads, 2000), voices: [], hint: clip(p.hint, 200), count: p.count, index: Number(p.index) || 0, style: Wr.styleText(Object.assign({}, style, { contoh: '' })) };
    q.slides = Array.isArray(p.slides) ? p.slides.filter(s => s && !/^(result|move)$/.test(String(s.layout).trim())).slice(0, R.MAX_MEDIA).map(s => ({ layout: clip(s && s.layout, 10), look: clip(s && s.look, 2), headline: clip(s && s.headline, 120), hand: clip(s && s.hand, 60), body: clip(s && s.body, 200), joke: clip(s && s.joke, 60), source: clip(s && s.source, 160), points: (s && Array.isArray(s.points) ? s.points : []).map(x => clip(x, 90)).filter(Boolean).slice(0, 6) })) : p.id ? await slidesOf(p.id) : [];
    if (p.id) {   // facts the owner wrote down, and the checked papers: read here, the page's own copy is ignored
      const r = (await sql`select id, kind, title, notes, sources, origin from hq_content where id = ${need(p.id)}`)[0] || {};
      q.notes = clip(r.notes, 1500); q.sources = r.sources || [];
      await background(q, r);
    }
    await moveSamples();
    q.voices = await voices(); q.habit = Su.habitText(Su.habits(q.voices));
    if (step !== 'ask') q.voice = Su.voiceText(q.voices, { kind, use: step === 'caption' || step === 'threads' ? step : 'slide', idea: q.title + ' ' + q.idea });
    if (step === 'style') {   // the owner's rules are checked without AI; the AI only adds what it noticed
      const own = Wr.styleCheck(style, q);
      const said = kind === 'xnk' ? Wr.slideLines(q.slides).map(l => l.text).concat(Wr.sentences(q.caption), Wr.sentences(q.threads)).filter((x, i, l) => !/\?$/.test(x) && l.indexOf(x) === i).slice(0, 40) : [];
      const [r, found] = await Promise.all([ask('style', Wr.stylePrompt(q), Wr.parseStyle, t0).catch(() => null), editor(q, said, t0)]);
      return { issues: own.concat(Wr.unproven(said, found), found.failed ? [UNCHECKED] : [], r ? r.issues : []) };
    }
    if (step === 'slide') {
      if (!q.slides[q.index]) throw new Error('Slide tidak ditemukan.');
      const s = await ask('carousel', Wr.slidePrompt(q), t => Wr.parseSlide(t, q.slides[q.index].layout, Object.assign({ look: q.slides[q.index].look }, q)), t0);
      const l = Wr.slideLines([Object.assign({ layout: q.slides[q.index].layout }, s)]), found = await editor(q, l.map(x => x.text), t0), marks = Wr.editSlides([s], l, found);
      Wr.putMarks([s], marks); await wrote(p.id, { slides: Su.slideTexts([s]).concat(marks.map(x => x.safe).filter(Boolean)) });
      return found.failed ? Object.assign(s, { issues: [UNCHECKED] }) : s;
    }
    if (step === 'mudah') {   // T-4064: nothing is saved here, the page shows before and after
      const s = q.slides[q.index]; if (!s) throw new Error('Slide tidak ditemukan.');
      const e = Object.assign({}, s, await ask('carousel', Wr.easyPrompt(q), x => Wr.parseEasy(x, s), t0)), old = Wr.slideLines([s]).map(x => x.text), l = Wr.slideLines([e]).filter(x => old.indexOf(x.text) < 0), same = e.headline === s.headline && e.body === s.body && e.points.join('\n') === s.points.join('\n');
      if (same) return { same: true };
      const found = await editor(q, l.map(x => x.text), t0);
      found.forEach((x, i) => { if (Wr.sums(x.to) !== Wr.sums(l[i].text)) x.to = ''; });   // the editor may not lose a number either
      Wr.putMarks([e], Wr.editSlides([e], l, found)); await wrote(p.id, { slides: Su.slideTexts([e]) });
      return { headline: e.headline, body: e.body, points: e.points, cek: e.cek || [], issues: found.failed ? [UNCHECKED] : [] };
    }
    if (step === 'kritik') {   // T-4070: only read, never changed
      if (!q.slides.length && !q.caption && !q.threads) throw new Error('Isi dulu slide atau caption-nya.');
      const l = await ask('carousel', Wr.doubtPrompt(q), x => Wr.parseDoubt(x, q), t0), say = l.reduce((m, x) => m.concat([x.answer, x.fix].filter(Boolean)), []), found = await editor(q, say, t0);
      const fine = t => (t && !found[say.indexOf(t)].bad ? t : '');
      return { points: l.map(x => Object.assign(x, { answer: fine(x.answer), fix: fine(x.fix) }, fine(x.answer) ? null : { by: '' })), issues: found.failed ? [UNCHECKED] : [] };
    }
    if (step === 'sudut' || step === 'cerita') q.best = await bestHooks(kind);
    if (step === 'sudut') {
      q.papers = Wr.paperHand(await library(false), q.idea || q.title, Date.now()); q.said = Su.said(q.voices, q);
      const r = await ask('carousel', Wr.anglePrompt(q), x => Wr.parseAngles(x, q), t0);
      return { angles: r.angles.map(x => Object.assign(x, { by: (y => (y ? y.by + ' ' + y.year : ''))(q.papers.filter(y => y.id === x.paper)[0]) })) };
    }
    if (step === 'bukti') return proof(role, q, p, t0);
    if (step === 'alami') {
      const m = Object.assign({}, q, { text: clip(p.text, 400), said: clip(p.said, 500), max: p.f === 'title' || p.f === 'points' ? 7 : 20 }); if (!m.text || !m.said) throw new Error('Tulis dulu apa yang kamu alami.');
      const r = await ask('carousel', Wr.minePrompt(m), x => Wr.parseMine(x, m), t0); await wrote(p.id, p.f === 'caption' || p.f === 'threads' ? { [p.f]: r.text } : { slides: [r.text] });
      return r;
    }
    if (!q.idea && !q.title) throw new Error('Tulis dulu idenya.');
    if (step === 'seri') return ask('carousel', Wr.seriesPrompt(q), Wr.parseSeries, t0);
    if (step === 'cerita') return ask('carousel', Wr.storyPrompt(q), x => Wr.parseStory(x, q), t0);
    if (step === 'ask') return ask('caption', Wr.askPrompt(q), Wr.parseAsk, t0);
    if (step === 'caption') {
      const c = await ask('caption', Wr.captionPrompt(q), Wr.parseCaption, t0), l = Wr.sentences(withRefs(c.caption, [])), k = Wr.sentences(c.short), found = await editor(q, l.concat(k), t0);   // both versions in one reading
      const e = Wr.editText(c.caption, l, found), e2 = Wr.editText(c.short || '', k, found.slice(l.length)), marks = e.marks.concat(e2.marks.filter(x => !e.marks.some(y => y.text === x.text)));
      c.caption = e.text; if (c.short) c.short = e2.text;
      await wrote(p.id, { caption: [c.caption, c.short].concat(marks.map(x => x.safe)).filter(Boolean).join('\n') });
      return Object.assign(c, { caption: withRefs(c.caption, q.sources), marks: await setMarks(p.id, 'caption', marks), issues: left(found, Object.assign({}, q, { slides: [], threads: '', caption: c.caption })) }, c.short ? { short: withRefs(c.short, q.sources) } : null);
    }
    if (step === 'threads') {
      const c = await ask('threads', Wr.threadsPrompt(q), Wr.parseThreads, t0), l = Wr.sentences(c.threads), more = (c.alts || []).concat(c.reply || []), found = await editor(q, l.concat(more), t0), e = Wr.editText(c.threads, l, found); c.threads = e.text;
      const fine = x => !found[l.length + more.indexOf(x)].bad;   // another opening or a reply is only offered when it claims nothing unproven
      if (c.alts) c.alts = c.alts.filter(fine); if (c.reply && !fine(c.reply)) delete c.reply;
      await wrote(p.id, { threads: [c.threads].concat(c.alts || [], e.marks.map(x => x.safe)).filter(Boolean).join('\n') });
      return Object.assign(c, { marks: await setMarks(p.id, 'threads', e.marks), issues: left(found, Object.assign({}, q, { slides: [], caption: '', threads: c.threads })) });
    }
    if (step !== 'carousel') throw new Error('Permintaan tidak valid.');
    const [mineS, pics1, own] = await Promise.all([sql`select id, name from hq_content_screens order by created_at desc, name`, freshPics(p.id), setting('formulas')]);
    q.screens = Wr.La.list(kind, mineS); q.pics = pics1; q.formula = Wr.Fo.get(clip(p.formula, 40), own);
    if (q.formula && q.formula.kind && q.formula.kind !== kind) q.formula = null;
    const other = (Array.isArray(p.hooks) ? p.hooks : []).map(x => clip(x, 90)).filter(x => x && x !== q.hook).slice(0, 2);   // covers to choose from (T-4058)
    const c = await ask('carousel', Wr.carouselPrompt(q), t => Wr.parseCarousel(t, q.screens, q), t0);
    Wr.putHook(c.slides[0], q.hook);
    let lines = Wr.slideLines(c.slides), found = await editor(q, lines.map(l => l.text).concat(other), t0, c.slides);
    const covers = other.map((text, i) => { const f = found[lines.length + i]; return { text, cek: f.bad ? [{ f: 'title', text, safe: f.to, app: !!f.app }] : [] }; });
    found = Object.assign(found.slice(0, lines.length), { jump: found.jump, why: found.why, failed: found.failed });
    const k = (found.jump || 0) - 1, failed = found.failed;
    if (k > 0 && k < c.slides.length - 1) {   // the one slide that does not follow: written again once, and checked like the others
      const s = await ask('carousel', Wr.slidePrompt(Object.assign({}, q, { slides: c.slides, index: k, hint: 'Slide ini tidak nyambung dengan slide sebelumnya' + (found.why ? ' (' + found.why + ')' : '') + '. Tulis ulang supaya menjawab slide ' + k + ' dan mengantar ke slide ' + (k + 2) + '.' })), t => Wr.parseSlide(t, c.slides[k].layout, Object.assign({ look: c.slides[k].look }, q)), t0).catch(() => null);
      if (s && !(c.slides[k].layout === 'number' && !/\d/.test(s.headline))) {
        const now1 = Object.assign({}, c.slides[k], s, s.points ? null : { points: c.slides[k].points }), l = Wr.slideLines([now1]).map(x => Object.assign(x, { i: k })), f = await editor(q, l.map(x => x.text), t0);
        if (!f.failed) { c.slides[k] = now1; found = found.filter((x, n) => lines[n].i !== k).concat(f); lines = lines.filter(x => x.i !== k).concat(l); }
      }
    }
    const marks = Wr.editSlides(c.slides, lines, found, q.hook);
    const long = Wr.longTitles(c.slides).filter(x => !(q.hook && x.i === 0));   // one more try for titles that are too long to be drawn big; what is left is named below
    if (long.length) { const t = await ask('carousel', Wr.shortPrompt(q, long), Wr.parseTitles, t0).catch(() => null); if (t) Wr.shorten(c.slides, long, t); }
    Wr.putMarks(c.slides, marks.sort((a, b) => a.i - b.i));
    await wrote(p.id, { slides: Su.slideTexts(c.slides).concat(marks.map(x => x.safe).filter(Boolean)) });
    return Object.assign(c, { covers, issues: left({ failed }, Object.assign({}, q, { slides: c.slides, caption: '', threads: '' })) });
  }
  /** What the writer has to know about where a post comes from (origin). Changes q. */
  async function background(q, r) {
    const [what, ref, n] = String(r.origin || '').split(':'); q.origin = what;
    if (what === 'fakta') { const f = Wr.Fk.IDEAS.filter(x => x.key === ref)[0]; if (f) q.fact = f.text + (f.screen && Wr.La.get(Wr.La.PRE + f.screen) ? ' Layar yang menunjukkannya: "' + Wr.La.get(Wr.La.PRE + f.screen).name + '".' : ''); }
    if (what === 'remix' && /^\d{1,15}$/.test(ref)) { const x = (await sql`select id, caption, threads from hq_content where id = ${ref}`)[0]; if (x) q.old = clip((await slidesOf(x.id)).map(s => [s.headline, s.body].concat(s.points).filter(Boolean).join('. ')).join('\n') + '\n' + (x.caption || x.threads).replace(/\n*^\s*sumber\s*:[\s\S]*$/im, ''), 1800); }
    if (what === 'seri' && ref) {
      const l = await sql`select id, title, origin from hq_content where origin like ${'seri:' + ref.replace(/[%_\\]/g, '') + ':%'}`, no = x => Number(x.origin.split(':')[2]) || 0, me = Number(n) || 1;
      q.part = { n: me, of: Math.max(3, ...l.map(no)), others: l.filter(x => no(x) !== me).sort((a, b) => no(a) - no(b)).map(x => x.title), next: (l.filter(x => no(x) === me + 1)[0] || {}).title || '' };
    }
  }
  // ── Ideas, remix, own formulas (T-4055…T-4061) ──
  async function ideas() {
    const [papers, posts] = await Promise.all([library(false), sql`select title, idea, caption, origin, formula, sources from hq_content order by coalesce(nullif(day, ''), '9') desc, id desc limit 400`]);
    return Object.assign(Wr.Fo.ideas(papers, Wr.Fk.IDEAS, posts, wib(now()).slice(0, 10), { screens: 9, glass: 1, pairs: 5 }), { at: wib(now()).slice(0, 10) });
  }
  /** A new post from one that did well: same subject and papers, another shape. The same cid twice gives the same post. */
  async function remix(role, id, cid, q) {
    q = q && typeof q === 'object' ? q : {};
    const x = (await sql`select * from hq_content where id = ${need(id)}`)[0]; if (!x) throw new Error('Post tidak ditemukan.');
    if (!clip(cid, 40)) throw new Error('Permintaan tidak valid.');
    const p = await save(role, { cid, title: x.title, idea: x.idea || x.title, kind: x.kind, pillar: x.pillar, answers: x.answers, status: 'ide', networks: q.threads ? ['threads'] : x.networks ? x.networks.split(',') : ['instagram'], origin: 'remix:' + x.id, formula: q.threads ? '' : clip(q.formula, 40) });
    return (x.sources || []).length ? sources(role, p.id, old => (old.length ? old : x.sources)) : p;
  }
  /** The order of slides of a post the owner likes, as an own formula. */
  async function formulaSave(role, id, name) {
    name = clip(name, 40).replace(/\n+/g, ' '); if (!name) throw new Error('Isi namanya.');
    const post1 = await one(sql, id), l = (await slidesOf(id)).filter(s => Wr.ALL.indexOf(s.layout) > -1), list = (await setting('formulas')) || [];
    if (l.length < 2) throw new Error('Butuh minimal 2 slide.');
    if (list.length >= 12) throw new Error('Sudah ada 12. Hapus dulu yang lama.');
    const f = { key: 'my-' + newId().slice(0, 8), name, kind: post1.kind, slides: l.slice(0, 10).map(s => [s.layout, s.look, 'Perannya seperti slide contoh ini, isinya baru: "' + clip([s.headline, s.body].filter(Boolean).join('. ') || s.points.join('; '), 120) + '".']) };
    await setSetting('formulas', list.concat(f)); return list.concat(f);
  }
  async function formulaRemove(role, key) { const l = ((await setting('formulas')) || []).filter(f => f.key !== key); await setSetting('formulas', l); return l; }
  const UNCHECKED = 'Klaim belum sempat dicek ke riset. Coba lagi nanti, atau cek sendiri.';
  const left = (found, p) => (found.failed ? [UNCHECKED] : []).concat(Wr.factCheck(p));
  /** Each line against its proof: the papers' own sentences, or the list of what the app does (XNK posts). Without an answer the text stays as it was written, and .failed says so. */
  async function editor(q, texts, t0, slides) {
    const a = texts.length ? await ask('carousel', Wr.editPrompt(q, texts, slides), Wr.parseEdit, t0).catch(() => null) : [];
    return Object.assign(Wr.judge(q, texts, a), { failed: !a, jump: (a && a.jump) || 0, why: (a && a.why) || '' });
  }
  /** Lines without proof in the caption or the Threads text, kept next to it. → the new ones */
  async function setMarks(id, f, marks) {
    const l = marks.map(x => ({ f, text: clip(x.text, 400), safe: clip(x.safe, 400), app: !!x.app })).slice(0, 20);
    if (id) await sql.begin(async (tx) => { const r = (await tx`select * from hq_content where id = ${need(id)} for update`)[0]; if (r && r[f]) await keepOld(tx, r, { texts: [f] }, 'teks'); if (r) await tx`update hq_content set marks = ${tx.json((r.marks || []).filter(x => x.f !== f).concat(l))} where id = ${need(id)}`; });
    return l;
  }
  /** The owner says a line may stay as it is (proof was found, or it is a true line about the app, now in the notes). */
  async function unmark(role, id, text) {
    return sql.begin(async (tx) => { const r = await lock(tx, role, id); await tx`update hq_content set marks = ${tx.json((r.marks || []).filter(x => x.text !== text))} where id = ${r.id}`; return one(tx, r.id); });
  }
  /** "Cari riset" on one marked line: papers for exactly that line; proven only when the editor can copy the proof from a strong one. */
  async function proof(role, q, p, t0) {
    const text = clip(p.text, 400); if (!text) throw new Error('Kalimatnya kosong.');
    need(p.id);
    const h = await hunt({ title: '', idea: text, kind: 'coach' }, t0), l = h.list.filter(x => x.strength !== 'lemah').map(x => Object.assign({}, x, { pick: true }));
    if (!l.length) return { ok: false };
    const t = Object.assign({}, q, { kind: 'coach', sources: l }), a = await ask('carousel', Wr.editPrompt(t, [text]), Wr.parseEdit, t0), x = Wr.provenBy(t, text, a);
    if (!x) return { ok: false };
    await sources(role, need(p.id), old => addSource(old, x));
    const post = await unmark(role, p.id, text);
    return { ok: true, source: Rs.short(x), refs: Rs.refs(post.sources.filter(y => y.pick)), post };
  }
  /** The full references go in the caption by themselves (never written by the AI). */
  function withRefs(caption, sources) {
    const refs = Rs.refs((sources || []).filter(x => x.pick)), own = caption.replace(/\n*^\s*sumber\s*:[\s\S]*$/im, '').trim();
    return (own || caption) + (refs ? '\n\n' + refs : '');
  }

  // ── The owner's own words (T-3950, konten-suara.js) ──
  const Su = Wr.Su, VOICE = ['id', 'kind', 'use', 'origin', 'text', 'before', 'ask', 'active'];
  const voices = () => sql`select ${sql(VOICE)} from hq_content_voice where not gone order by created_at desc, id`;
  async function voice() { await moveSamples(); const list = await voices(); return { list, habits: Su.habits(list), need: Su.MIN_SAMPLES }; }
  /** list = [{kind, use, origin, text, ask}] → what came in (the same text again adds nothing). */
  async function addVoices(list) {
    const rows = [], seen = {};
    for (const x of list) {
      const origin = Su.ORIGINS.indexOf(x && x.origin) > -1 && x.origin !== 'edit' ? x.origin : 'tempel', text = Su.clean(x && x.text, origin); if (Su.flat(text).split(' ').length < 3) continue;
      const id = await sha(Su.flat(text)); if (seen[id]) continue; seen[id] = 1;
      rows.push({ id, kind: x.kind === 'both' || R.KINDS[x.kind] ? x.kind : 'both', use: Su.USES.indexOf(x.use) > -1 ? x.use : 'chat', origin, text, ask: clip(x.ask, 200), created_at: new Date(now() + rows.length) });
    }
    if (!rows.length) return 0;
    if (Number((await sql`select count(*)::int as n from hq_content_voice where before = ''`)[0].n) + rows.length > MAX_VOICE) throw new Error('Kata-kataku sudah penuh (' + MAX_VOICE + '). Hapus dulu yang lama.');
    return (await sql`insert into hq_content_voice ${sql(rows)} on conflict (id) do nothing returning id`).length;
  }
  async function voiceAdd(role, list) {
    if (!Array.isArray(list) || !list.length) throw new Error('Tulis atau tempel dulu teksnya.');
    const added = await addVoices(list.slice(0, 100));
    return Object.assign(await voice(), { added });
  }
  async function voiceSet(role, id, p) {
    p = p && typeof p === 'object' ? p : {};
    const c = {}; if (typeof p.active === 'boolean') c.active = p.active; if (p.kind === 'both' || R.KINDS[p.kind]) c.kind = p.kind; if (Su.USES.indexOf(p.use) > -1) c.use = p.use;
    if (!Object.keys(c).length || !(await sql`update hq_content_voice set ${sql(c)} where id = ${String(id || '')} and not gone returning id`).length) throw new Error('Tulisan tidak ditemukan.');
    return voice();
  }
  async function voiceRemove(role, id) {   // a lesson stays as an empty mark, else its post would teach it again
    await sql`delete from hq_content_voice where id = ${String(id || '')} and origin <> 'edit'`;
    await sql`update hq_content_voice set gone = true, text = '', before = '' where id = ${String(id || '')}`;
    return voice();
  }
  /** "Contoh tulisan" of the old style screen → samples. Runs again only when an old page filled it again. */
  async function moveSamples() {
    for (const [k, kind] of [['style', 'xnk'], ['style_coach', 'coach']]) {
      const g = await setting(k); if (!g || !String(g.contoh || '').trim()) continue;
      await addVoices(String(g.contoh).split(/\n\s*-{3,}\s*\n/).map(text => ({ kind, use: 'caption', origin: 'tempel', text })));
      await setSetting(k, Object.assign({}, g, { contoh: '' }));
    }
  }
  /** What the AI wrote for a post, to compare with what the owner makes of it. Every version stays: going back to an earlier one is not the owner's writing. */
  async function wrote(id, part) {
    if (!id) return;
    await sql.begin(async (tx) => { const r = (await tx`select ai_text from hq_content where id = ${need(id)} for update`)[0]; if (r) await tx`update hq_content set ai_text = ${tx.json(Su.addVersion(r.ai_text, part))} where id = ${need(id)}`; });
  }
  /** A post the owner calls ready: keep what was changed in the AI's text. The same save twice changes nothing. */
  async function learn(p) {
    const ai = ((await sql`select ai_text from hq_content where id = ${p.id}`)[0] || {}).ai_text; if (!ai) return;
    const rows = [];
    for (const x of Su.lessons(ai, { caption: p.caption, threads: p.threads, slides: ai.slides ? await slidesOf(p.id) : [] })) { const id = await sha(x.before ? p.id + '|' + Su.flat(x.before) + '|' + Su.flat(x.text) : Su.flat(x.text)); if (!rows.some(y => y.id === id)) rows.push({ id, kind: p.kind, use: x.use, origin: 'edit', text: x.text, before: x.before, post_id: p.id, created_at: new Date(now()) }); }
    await sql.begin(async (tx) => {
      await tx`delete from hq_content_voice where post_id = ${p.id} and origin = 'edit' and not gone and not (id = any(${rows.map(x => x.id)}))`;
      if (rows.length) await tx`insert into hq_content_voice ${tx(rows)} on conflict (id) do nothing`;
      for (const pair of [true, false]) await tx`delete from hq_content_voice where id in (select id from hq_content_voice where origin = 'edit' and not gone and (before <> '') = ${pair} order by created_at desc, id offset ${MAX_LESSONS})`;
    });
  }

  // ── Research (Phase AQ): the AI proposes, konten-riset.js checks. Saved on the post. ──
  async function riset(role, p) {
    p = p && typeof p === 'object' ? p : {};
    const id = need(p.id), h = await hunt({ title: clip(p.title, 120), idea: clip(p.idea, 600), kind: R.KINDS[p.kind] ? p.kind : '' }, Date.now());
    return Object.assign(await sources(role, id, () => h.list), { found: h.found, proposed: h.proposed, topic: h.topic });
  }
  /** A question → checked papers: our own database first, then Europe PMC. Strong ones stay in the database. */
  async function hunt(q, t0) {
    if (!q.idea && !q.title) throw new Error('Tulis dulu idenya.');
    const words = await ask('carousel', Wr.searchPrompt(q), Wr.parseSearch, t0);
    if (!words.length) return { list: [], found: 0, proposed: 0, topic: false };
    const own = Rs.match(await library(true), words).slice(0, 6), plus = (a, b) => a.concat(b.filter(x => !a.some(y => key(y) === key(x))));
    let found = await Rs.search(o.ai.fetch, words).catch(e => { if (own.length) return []; throw e; });
    if (found.length < 3 && own.length < 3) {   // everyday words instead of the researchers' words: one more try with others
      const more = await ask('carousel', Wr.searchPrompt(q, words), Wr.parseSearch, t0).then(w => (w.length ? Rs.search(o.ai.fetch, w) : [])).catch(() => []);
      found = plus(found, more);
    }
    found = plus(own.map(x => { const f = !x.abs && found.filter(y => key(y) === x.id)[0]; return f ? Object.assign({}, x, { abs: f.abs }) : x; }), found).slice(0, 12);
    const picks = found.length ? await ask('carousel', Wr.pickPrompt(q, found), Wr.parsePick, t0) : [], list = Rs.check(found, picks);
    await keep(list.filter(x => x.strength !== 'lemah').map(x => Object.assign({}, x, { abs: found.filter(y => y.id === x.id)[0].abs })), 'ai');
    return { list, found: found.length, proposed: picks.length, topic: true };
  }

  // ── The paper database (T-3656) ──
  const key = x => String(x.id).toLowerCase(), PAPER = ['id', 'topic', 'title', 'by', 'year', 'journal', 'type', 'url', 'open', 'answer', 'quotes', 'studies', 'strength'];
  const paperRow = (x, origin) => ({ id: key(x), topic: R.TOPICS[x.topic] ? x.topic : 'lain', title: x.title, by: x.by, year: x.year, journal: x.journal, type: x.type, url: x.url, open: !!x.open, answer: x.answer, quotes: sql.json(x.quotes), studies: x.studies || 0, strength: x.strength, abs: x.abs || '', origin });
  /** Every paper, strongest and newest first; the starter set is put in once per version. abs = with the abstracts, for the AI. */
  async function library(abs) {
    if (START.VERSION && await setting('papers') !== START.VERSION) {
      for (let i = 0; i < START.LIST.length; i += 50) {
        await sql`insert into hq_content_papers ${sql(START.LIST.slice(i, i + 50).map(x => paperRow(x, 'awal')))}
          on conflict (id) do update set (topic, answer, quotes, studies, strength) = (excluded.topic, excluded.answer, excluded.quotes, excluded.studies, excluded.strength) where hq_content_papers.origin = 'awal'`;
      }
      await setSetting('papers', START.VERSION);
    }
    return sql`select ${sql(PAPER.concat('origin', abs ? 'abs' : []))} from hq_content_papers where not gone order by array_position(array['kuat', 'sedang', 'lemah'], strength), type <> 'panduan', year desc, id`;
  }
  /** Save checked papers. What is there stays as it is; the owner's own choice also brings back a removed one. */
  async function keep(list, origin) {
    if (!list.length) return;
    const n = Number((await sql`select count(*)::int as n from hq_content_papers where not gone`)[0].n);
    if (n + list.length > MAX_PAPERS) { if (origin === 'sendiri') throw new Error('Database riset sudah penuh. Hapus dulu yang tidak dipakai.'); return; }
    await sql`insert into hq_content_papers ${sql(list.map(x => paperRow(x, origin)))}
      on conflict (id) do update set gone = hq_content_papers.gone and ${origin !== 'sendiri'}, abs = case when hq_content_papers.abs = '' then excluded.abs else hq_content_papers.abs end`;
  }
  const papers = async () => ({ papers: await library(false) });
  /** What the owner typed: a DOI or PubMed link adds that paper, anything else is a question for the search. → {papers, ids, found} */
  async function paperNew(role, text) {
    const t0 = Date.now(), s = clip(text, 400), id = Rs.idIn(s);
    if (!s) throw new Error('Tempel link atau tulis pertanyaan.');
    let list;
    if (id) {
      const have = (await library(true)).filter(x => x.id === (/^\d+$/.test(id) ? 'pmid' + id : id.toLowerCase()))[0];
      if (have) return Object.assign(await papers(), { ids: [have.id], had: true });
      const p = (await Rs.byId(o.ai.fetch, [id]))[0];
      if (!p) throw new Error('Riset ini tidak ditemukan, tidak punya ringkasan, atau sudah ditarik.');
      list = Rs.check([p], await ask('carousel', Wr.readPrompt(p), Wr.parsePick, t0)).filter(x => x.answer);
      if (!list.length) throw new Error('AI belum bisa meringkas riset ini. Coba lagi.');
      await keep([Object.assign({}, list[0], { abs: p.abs })], 'sendiri');
    } else if (/^https?:|^www\./i.test(s)) throw new Error('Link ini tidak berisi DOI. Tempel link doi.org atau PubMed.');
    else list = (await hunt({ title: '', idea: s }, t0)).list.filter(x => x.strength !== 'lemah');
    const all = await papers();
    return Object.assign(all, { ids: list.map(key).filter(i => all.papers.some(x => x.id === i)), had: false });
  }
  async function paperRemove(role, id) {
    await sql`update hq_content_papers set gone = true where id = ${String(id || '')}`;
    return papers();
  }
  /** Papers from the database for one post, switched on for the AI. */
  async function paperUse(role, postId, id) {
    const r = (await sql`select ${sql(PAPER)} from hq_content_papers where id = ${String(id || '')} and not gone`)[0];
    if (!r) throw new Error('Riset tidak ditemukan.');
    return sources(role, need(postId), l => addSource(l, r));
  }
  function addSource(l, r) {
    const same = l.filter(x => key(x) === key(r))[0];
    if (same) return l.map(x => (x === same ? Object.assign({}, x, { pick: true }) : x));
    if (l.length >= MAX_SOURCES) l = l.filter(x => x.pick);
    if (l.length >= MAX_SOURCES) throw new Error('Maksimal ' + MAX_SOURCES + ' riset per post.');
    return l.concat(Object.assign({}, r, { pick: true }));
  }
  async function sources(role, id, change) {
    return sql.begin(async (tx) => {
      const r = await lock(tx, role, id);
      await tx`update hq_content set sources = ${tx.json(change(r.sources || []))} where id = ${r.id}`;
      await touch(tx, role, r);
      return one(tx, r.id);
    });
  }
  /** Which of the found papers the AI may use; ids = [] means none. */
  const sourcePick = (role, id, ids) => sources(role, id, l => l.map(x => Object.assign({}, x, { pick: Array.isArray(ids) && ids.indexOf(x.id) !== -1 })));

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
    if (o.ai && o.ai.encKey) await engine().recheckAll({ limit: 1 }).catch(e => console.error('xnk-konten-ai', String(e && e.message)));   // each AI key about once a day
    const w = new Date(t + WIB);
    if (w.getUTCHours() === 3 && w.getUTCMinutes() < 5) out.purged = await files.purgeTrash(FOLDER, 30, t);
    return out;
  }

  const API = {
    kontenBoot: boot, kontenMonth: month, kontenSave: save, kontenStatus: setStatus, kontenApprove: approve, kontenDelete: remove,
    kontenMediaAdd: mediaAdd, kontenMediaGet: mediaGet, kontenMediaRemove: mediaRemove, kontenMediaOrder: mediaOrder,
    kontenVersions: versions, kontenVersionBack: versionBack,
    kontenIdeas: ideas, kontenRemix: remix, kontenFormulaSave: formulaSave, kontenFormulaRemove: formulaRemove,
    kontenScreens: screens, kontenScreenGet: screenGet, kontenScreenAdd: screenAdd, kontenScreenName: screenName, kontenScreenRemove: screenRemove,
    kontenPics: pics, kontenPicGet: picGet, kontenPicAdd: picAdd, kontenOops: oops, kontenPicUrl: picUrl, kontenPicSave: picSave, kontenPicRemove: picRemove, kontenRiset: riset, kontenSource: sourcePick,
    kontenPapers: papers, kontenPaperNew: paperNew, kontenPaperRemove: paperRemove, kontenPaperUse: paperUse,
    kontenVoice: voice, kontenVoiceAdd: voiceAdd, kontenVoiceSet: voiceSet, kontenVoiceRemove: voiceRemove,
    kontenResult: resultGet, kontenResultSave: resultSave, kontenResultSkip: resultSkip, kontenHooks: hooks,
    kontenAiWrite: aiWrite, kontenUnmark: unmark, kontenAiInfo: aiInfo, kontenAiAdd: thenInfo(k => engine().add(k)), kontenAiCheck: thenInfo(id => engine().recheck(keyId(id))), kontenAiRemove: thenInfo(id => engine().remove(keyId(id))),
    kontenAiModel: thenInfo((id, m) => engine().setModel(keyId(id), String(m || ''))), kontenAiStep: thenInfo(aiStep), kontenAiAuto: thenInfo(aiAuto), kontenStyleSave: styleSave,
    kontenPushSave: pushSave, kontenPushRemove: pushRemove, kontenPushTest: pushTest,
  };
  if (o.app) Object.assign(API, o.app.API);   // tab Aplikasi (T-3554, konten-app.js): same login and role check
  async function handle(body) {
    try {
      const raw = String(body || '');
      if (!raw || raw.length > MAX_BODY) throw new Error(raw ? 'Gambar terlalu besar.' : 'Permintaan tidak valid.');
      const q = JSON.parse(raw), args = Array.isArray(q.args) ? q.args : [];
      if (BIG.concat(o.app ? o.app.big : []).indexOf(q.fn) === -1 && raw.length > MAX_TEXT) throw new Error('Teksnya terlalu panjang.');
      if (q.fn === 'kontenLogin') return { ok: true, data: await login(args[0]) };
      if (typeof q.fn !== 'string' || !Object.prototype.hasOwnProperty.call(API, q.fn)) throw new Error('Permintaan tidak valid.');
      const { role, token } = await session(args[0]);
      if (role !== 'owner' && OWNER_ONLY.concat(o.app ? o.app.owner : []).indexOf(q.fn) !== -1) throw new Error('Hanya pemilik yang bisa melakukan ini.');
      const data = await API[q.fn](role, ...args.slice(1));
      return token ? { ok: true, data, token } : { ok: true, data };
    } catch (e) {
      let msg = String(e && e.message ? e.message : e);
      const auth = msg.indexOf('AUTH: ') === 0;
      if (e && (e.name === 'PostgresError' || e instanceof SyntaxError || e instanceof TypeError || /^files: /.test(msg))) { console.error('xnk-konten', msg); msg = 'Server sedang sibuk. Coba lagi sebentar.'; }
      return { ok: false, error: msg.replace(/^AUTH: /, ''), auth };
    }
  }
  return { handle, tick };
}

module.exports = { createKonten, FOLDER, OWNER_ONLY, publicUrl };

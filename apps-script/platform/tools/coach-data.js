'use strict';
// Public data of every coach page on xnkcoach.id, read from the engine before the build (workflow xnkcoach.yml), so the
// pages carry bio, packages, prices and ratings in their HTML (AI answer engines do not run JavaScript) and the share
// image can show the coach's photo. Only what the public page already shows; phone numbers are left out.
//   node apps-script/platform/tools/coach-data.js <out.json> --hub hub [--signups signups.json] [--engine <base>]
// Out: { <slug>: { coaches: [...], prices: {...}, photo: 'data:image/…' } }. A coach that cannot be read is left out: that
// page is built as before and fills itself in the browser.
const fs = require('fs');
const path = require('path');

const PHOTO_MAX = 3e6;
const PHOTO_RE = /^https:\/\/(drive\.google\.com|[a-z0-9-]+\.googleusercontent\.com|[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public)\/[^\s"'<>]*$/;

async function call(exec, fn, get) {
  const r = await get(exec, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn, args: [] }), signal: AbortSignal.timeout(20000) });
  const j = await r.json();
  if (!j || !j.ok) throw new Error(fn + ': ' + ((j && j.error) || r.status));
  return j.data;
}

/** The photo as a data URL, or '' (wrong host, not a picture, too large). Drive thumbnails are asked for in a larger size. */
async function photo(url, get) {
  if (!PHOTO_RE.test(String(url || ''))) return '';
  const big = url.replace(/([?&]sz=)w\d+/, '$1w1000');
  const r = await get(big, { signal: AbortSignal.timeout(20000) });
  const type = String(r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return '';
  const b = Buffer.from(await r.arrayBuffer());
  return b.length && b.length <= PHOTO_MAX ? `data:${type};base64,${b.toString('base64')}` : '';
}

/** list: [{ slug, exec }]. get = fetch (tests pass their own). */
async function coachData(list, get) {
  const out = {}, todo = list.slice();
  const one = async (c, again) => {
    try {
      const [coaches, prices] = await Promise.all([call(c.exec, 'getCoaches', get), call(c.exec, 'getPriceListPublic', get)]);
      const cs = (Array.isArray(coaches) ? coaches : []).map(x => { const y = Object.assign({}, x); delete y.phone; delete y.id; return y; });
      const d = { coaches: cs, prices: prices || {}, photo: '' };
      if (cs.length === 1) d.photo = await photo(cs[0].photo, get).catch(() => '');
      out[c.slug] = d;
    } catch (e) {
      if (again) return one(c, false);   // a cold engine can time out once
      console.log(`coach-data: ${c.slug} dilewati (${e.message})`);
    }
  };
  // Four coaches at a time, so the engine is not hit by every page at once.
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await one(todo.shift(), true); }));
  return out;
}

module.exports = { coachData, photo };

if (require.main === module) {
  const a = process.argv.slice(2);
  const flag = k => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : undefined; };
  const hubDir = flag('--hub'), signups = flag('--signups'), engine = flag('--engine');
  const X = require(path.join(__dirname, '..', '..', 'pt-scheduler', 'tools', 'build-xnkcoach.js'));
  const H = require(path.join(__dirname, '..', '..', 'xnk-library', 'tools', 'build-hub.js'));
  const hub = H.readHub(JSON.parse(fs.readFileSync(path.join(hubDir, 'hub.json'), 'utf8')), { baseDir: hubDir });
  const seen = new Set();
  const list = hub.coaches.concat(X.signupCoaches(signups, engine)).filter(c => !c.inactive && !c.infoUrl && c.moved && !seen.has(c.slug) && seen.add(c.slug)).map(c => ({ slug: c.slug, exec: c.moved.exec }));
  // The owner's public page is xnkbooking.my.id, but the city page shows his prices too (his account is "xnk" on the engine).
  for (const c of hub.coaches) if (!c.inactive && c.infoUrl && c.slug === 'jizdan' && !seen.has(c.slug)) list.push({ slug: c.slug, exec: String(engine || X.ENGINE).replace(/\/?$/, '/') + 'xnk' });
  coachData(list, fetch).then(out => {
    fs.writeFileSync(a[0], JSON.stringify(out));
    console.log(`coach-data: ${Object.keys(out).length} dari ${list.length} coach`);
  }).catch(e => { console.error(e); process.exit(1); });
}

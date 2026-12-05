// Phase V spike (T-3110): Supabase Edge Function "xnk-api".
// Same contract as Apps Script doPost: POST text/plain {fn, args, cid?, re?} -> {ok, data, v} / {ok:false, error, auth, v, code?}.
// The server code is apps-script/platform/spike/dist/bundle.js (real pt-scheduler/src/*.gs + demo fake services),
// fetched once per cold start from GitHub at a pinned commit. Sheets and Script Properties live in Postgres
// (table public.spike_state, one jsonb row); CacheService stays in the isolate's memory for the spike.
// Only demo data: the first boot seeds the same sample clients as xnk.my.id/demo/.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUNDLE_URL = Deno.env.get('XNK_BUNDLE_URL') ??
  'https://raw.githubusercontent.com/xnkzzxd/XNK/__SHA__/apps-script/platform/spike/dist/bundle.js';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

type App = { seeded: boolean; post(body: string): string; dirty(): boolean; dump(): unknown };
let app: App | null = null;
let booting: Promise<App> | null = null;
let lastSaved = '';
const cold = { fetchMs: 0, loadMs: 0, evalMs: 0, bootMs: 0, seeded: false, at: '' };
const stats: Record<string, number[]> = {};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Expose-Headers': 'server-timing',
};

async function boot(): Promise<App> {
  const t0 = performance.now();
  const [js, row] = await Promise.all([
    fetch(BUNDLE_URL).then((r) => { if (!r.ok) throw new Error('bundle ' + r.status); return r.text(); }),
    db.from('spike_state').select('v').eq('k', 'main').maybeSingle(),
  ]);
  const t1 = performance.now();
  if (row.error) throw new Error('db ' + row.error.message);
  (0, eval)(js);
  const t2 = performance.now();
  // deno-lint-ignore no-explicit-any
  const a = (globalThis as any).XNK_SPIKE(row.data ? row.data.v : null) as App;
  const t3 = performance.now();
  Object.assign(cold, { fetchMs: Math.round(t1 - t0), loadMs: 0, evalMs: Math.round(t2 - t1), bootMs: Math.round(t3 - t2), seeded: a.seeded, at: new Date().toISOString() });
  if (a.seeded) await save(a, true);
  else lastSaved = JSON.stringify(a.dump());
  return a;
}

async function save(a: App, force = false) {
  if (!force && !a.dirty()) return 0;
  const t = performance.now();
  const v = a.dump();
  const s = JSON.stringify(v);
  if (s === lastSaved) return 0;
  const { error } = await db.from('spike_state').upsert({ k: 'main', v, updated_at: new Date().toISOString() });
  if (error) throw new Error('save ' + error.message);
  lastSaved = s;
  return Math.round(performance.now() - t);
}

function note(fn: string, ms: number) {
  (stats[fn] ||= []).push(Math.round(ms * 10) / 10);
  if (stats[fn].length > 50) stats[fn].shift();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const wasCold = !app;
  const tw = performance.now();
  try {
    if (!app) app = await (booting ||= boot());
  } catch (e) {
    booting = null;
    return new Response(JSON.stringify({ ok: false, error: 'Server belum siap: ' + String(e), auth: false, v: 0 }), { status: 200, headers: { ...CORS, 'content-type': 'application/json' } });
  }
  const bootWait = performance.now() - tw;
  if (req.method === 'GET') {
    return new Response(JSON.stringify({ cold, stats }, null, 1), { headers: { ...CORS, 'content-type': 'application/json' } });
  }
  const body = await req.text();
  let fn = '?';
  try { fn = String(JSON.parse(body).fn); } catch { /* bad body: doPost answers */ }
  // The server code is synchronous (data already in memory), so this wall time is its CPU time.
  const t0 = performance.now();
  const text = app.post(body);
  const runMs = performance.now() - t0;
  let saveMs = 0;
  try { saveMs = await save(app); } catch (e) { console.error(String(e)); }
  note(fn, runMs);
  console.log(JSON.stringify({ fn, runMs: Math.round(runMs * 10) / 10, saveMs, cold: wasCold, bootWaitMs: Math.round(bootWait) }));
  return new Response(text, {
    headers: {
      ...CORS,
      'content-type': 'application/json',
      'server-timing': `run;dur=${runMs.toFixed(1)}, save;dur=${saveMs}, boot;dur=${bootWait.toFixed(0)}`,
    },
  });
});

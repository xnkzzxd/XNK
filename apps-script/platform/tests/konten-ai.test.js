'use strict';
// The AI engine of XNK Konten (adapters/konten-ai.js) with fake AIs and an in-memory store that keeps the database rules
// (one ready free key per AI, main ≠ backup, a deleted key leaves its steps).
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { generate, makeEngine, assign, settleStatus, nextLabel, encrypt, decrypt, detectProvider, chatModels, candidates, classify, modelClass, spareModel } = require('../adapters/konten-ai.js');
const { fakeAi, GEM, GROQ } = require('./fake-ai.js');

const ENC = randomBytes(32).toString('base64');

// ── in-memory store with the database rules ─────────────────────────────────
function memStore() {
  const keys = [], secrets = new Map(), usage = [];
  const steps = ['carousel', 'caption', 'threads', 'style'].map((id, i) => ({ id, name: id[0].toUpperCase() + id.slice(1), pos: i + 1, main_key: null, backup_key: null, manual: false }));
  const settings = { auto_assign: true };
  let t = 0;
  const freeRule = () => {
    const seen = new Set();
    for (const k of keys) if (k.tier === 'free' && k.status === 'ready') {
      if (seen.has(k.provider)) throw new Error('duplicate key value violates unique constraint "ai_keys_one_free_per_provider"');
      seen.add(k.provider);
    }
  };
  return {
    keys, steps, usage, settings, secrets,
    listKeys: async () => keys.map((k) => ({ ...k })).sort((a, b) => a.label.localeCompare(b.label)),
    getSecret: async (id) => secrets.get(id),
    insertKey: async (row, enc) => {
      const k = { id: randomUUID(), model: '', tier: 'unknown', status: 'checking', note: '', models: [], model_manual: false, checked_at: null, created_at: new Date(Date.UTC(2026, 0, 1, 0, t++)).toISOString(), ...row };
      keys.push(k); secrets.set(k.id, enc); return { ...k };
    },
    updateKey: async (id, patch) => {
      const k = keys.find((x) => x.id === id); const before = { ...k };
      Object.assign(k, patch);
      try { freeRule(); } catch (e) { Object.assign(k, before); throw e; }
    },
    deleteKey: async (id) => {
      const i = keys.findIndex((x) => x.id === id); if (i >= 0) keys.splice(i, 1);
      secrets.delete(id);
      for (const s of steps) { if (s.main_key === id) s.main_key = null; if (s.backup_key === id) s.backup_key = null; }
    },
    listSteps: async () => steps.map((s) => ({ ...s })),
    updateStep: async (id, patch) => {
      const s = steps.find((x) => x.id === id); const next = { ...s, ...patch };
      if (next.main_key && next.main_key === next.backup_key) throw new Error('violates check constraint');
      Object.assign(s, patch);
    },
    getSettings: async () => settings,
    logUsage: async (row) => { usage.push(row); },
  };
}

const setup = (world) => {
  const store = memStore();
  const fetch = fakeAi(world);
  let now = new Date('2026-12-16T10:00:00Z');
  const engine = makeEngine({ fetch, store, encKey: ENC, now: () => now });
  return { store, fetch, engine, later: (h) => { now = new Date(now.getTime() + h * 3600e3); } };
};
const byLabel = (store, l) => store.keys.find((k) => k.label === l);

// ── pure parts ──────────────────────────────────────────────────────────────
test('detects the AI from the key shape', () => {
  assert.equal(detectProvider(GEM(1)), 'gemini');
  assert.equal(detectProvider(GROQ(1)), 'groq');
  assert.equal(detectProvider('sk-ant-api03-' + 'a'.repeat(30)), 'anthropic');
  assert.equal(detectProvider('sk-or-v1-' + 'a'.repeat(30)), 'openrouter');
  assert.equal(detectProvider('sk-proj-' + 'a'.repeat(30)), 'openai');
  assert.equal(detectProvider('hello'), null);
  assert.equal(detectProvider(' "AIza' + 'x'.repeat(10) + '\u200B\n"'), 'gemini');
});

test('chat models only; newest pro first for strong, flash for fast; free skips pro', () => {
  const m = chatModels('gemini', ['gemini-2.5-pro', 'gemini-3.1-pro-preview', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-image']);
  assert.deepEqual(m, ['gemini-2.5-pro', 'gemini-3.1-pro-preview', 'gemini-3.5-flash', 'gemini-2.5-flash']);
  assert.equal(candidates('gemini', m, 'strong', false)[0], 'gemini-3.1-pro-preview');
  assert.equal(candidates('gemini', m, 'fast', false)[0], 'gemini-3.5-flash');
  assert.equal(candidates('gemini', m, 'strong', true)[0], 'gemini-3.5-flash');
  assert.ok(!candidates('gemini', m, 'strong', true).some((x) => x.includes('pro')));
  assert.equal(modelClass('groq', 'llama-3.3-70b-versatile'), 'fast');
  assert.equal(modelClass('groq', 'openai/gpt-oss-120b'), 'strong');
});

test('errors: free-tier signal = billing, 401 = invalid, plain 429 = quota', () => {
  assert.equal(classify('gemini', 429, '{"error":{"message":"generate_content_free_tier_requests, limit: 0"}}').kind, 'billing');
  assert.equal(classify('groq', 401, '{}').kind, 'invalid');
  assert.equal(classify('gemini', 401, '{"error":{"status":"UNAUTHENTICATED","details":[{"reason":"ACCESS_TOKEN_TYPE_UNSUPPORTED"}]}}').message, 'Kunci ditolak (ACCESS_TOKEN_TYPE_UNSUPPORTED).');
  assert.equal(classify('groq', 429, '{"error":{"message":"Rate limit reached"}}').kind, 'quota');
  assert.equal(classify('openai', 429, '{"error":{"code":"insufficient_quota"}}').kind, 'billing');
});

test('labels reuse gaps; one ready free key per AI', () => {
  assert.equal(nextLabel('gemini', [{ label: 'G1' }, { label: 'G3' }]), 'G2');
  const keys = [{ id: 'a', provider: 'groq', tier: 'free', status: 'ready' }];
  assert.equal(settleStatus({ id: 'b', provider: 'groq' }, 'free', keys), 'paused');
  assert.equal(settleStatus({ id: 'a', provider: 'groq' }, 'free', keys), 'ready');
  assert.equal(settleStatus({ id: 'c', provider: 'gemini' }, 'free', keys), 'ready');
  assert.equal(settleStatus({ id: 'b', provider: 'groq' }, 'paid', keys), 'ready');
});

test('assign: strong steps to strong key, backup on the other AI, manual kept', () => {
  const keys = [
    { id: 'g1', label: 'G1', provider: 'gemini', model: 'gemini-3.1-pro-preview', tier: 'paid', status: 'ready' },
    { id: 'g2', label: 'G2', provider: 'gemini', model: 'gemini-3.5-flash', tier: 'paid', status: 'ready' },
    { id: 'q1', label: 'Q1', provider: 'groq', model: 'llama-3.3-70b-versatile', tier: 'paid', status: 'ready' },
    { id: 'q2', label: 'Q2', provider: 'groq', model: 'llama-3.1-8b-instant', tier: 'free', status: 'paused' },
  ];
  const steps = ['carousel', 'caption', 'threads', 'style'].map((id, i) => ({ id, pos: i, manual: id === 'style', main_key: id === 'style' ? 'q1' : null }));
  const a = Object.fromEntries(assign(steps, keys).map((x) => [x.id, x]));
  assert.equal(a.carousel.main_key, 'g1');
  assert.equal(a.carousel.backup_key, 'q1');
  assert.equal(a.caption.main_key, 'g2');
  assert.equal(a.style, undefined);
  for (const x of Object.values(a)) {
    assert.notEqual(x.main_key, x.backup_key);
    assert.notEqual(x.main_key, 'q2'); assert.notEqual(x.backup_key, 'q2');
  }
});

test('key encryption round trip; wrong secret fails', async () => {
  const e = await encrypt('gsk_abc', ENC);
  assert.ok(!e.includes('gsk_abc'));
  assert.equal(await decrypt(e, ENC), 'gsk_abc');
  await assert.rejects(decrypt(e, randomBytes(32).toString('base64')));
});

// ── engine ──────────────────────────────────────────────────────────────────
test('paste a paid Gemini key: detect, test, paid, strong model, all steps', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' } });
  const r = await engine.add(GEM(1));
  assert.deepEqual(r.log.slice(0, 4), ['Kenali: Gemini', 'Tes koneksi: OK', 'Cek paket: berbayar', 'Pilih model: gemini-3.1-pro-preview']);
  assert.match(r.log[4], /^Pasang ke langkah: /);
  const k = byLabel(store, 'G1');
  assert.equal(k.tier, 'paid');
  assert.equal(k.status, 'ready');
  assert.equal(k.last4, GEM(1).slice(-4));
  assert.ok(!JSON.stringify(store.keys).includes(GEM(1)), 'raw key never in the key list');
  assert.ok(![...store.secrets.values()][0].includes('AIza'), 'stored encrypted');
  assert.ok(store.steps.every((s) => s.main_key === k.id && s.backup_key === null));
});

test('second key fills the fast class and becomes backups / caption main', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' }, [GROQ(1)]: { tier: 'paid' } });
  await engine.add(GEM(1));
  await engine.add(GROQ(1));
  const g = byLabel(store, 'G1'), q = byLabel(store, 'Q1');
  assert.equal(q.tier, 'paid');
  assert.equal(q.model, 'llama-3.3-70b-versatile');
  const s = Object.fromEntries(store.steps.map((x) => [x.id, x]));
  assert.equal(s.carousel.main_key, g.id);
  assert.equal(s.carousel.backup_key, q.id);
  assert.equal(s.caption.main_key, q.id);
});

test('same key twice and unknown keys are refused; a dead key is not saved', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' } });
  await engine.add(GEM(1));
  await assert.rejects(engine.add(GEM(1)), /sudah ada \(G1\)/);
  await assert.rejects(engine.add('hello'), /terlalu pendek/);
  await assert.rejects(engine.add('zz' + 'q'.repeat(30)), /tidak dikenali/);
  await assert.rejects(engine.add(GEM(9)), /Kunci ditolak/);
  assert.equal(store.keys.length, 1);
  assert.equal(store.secrets.size, 1);
});

test('odd paste and unknown shape still work (spaces, quotes; AI asked directly)', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' } });
  const r = await engine.add('  "' + GEM(1).slice(0, 20) + '\n' + GEM(1).slice(20) + '\u200B" ');
  assert.equal(r.label, 'G1');
  assert.equal(store.keys[0].last4, GEM(1).slice(-4));
  const NEW = 'AQ.' + 'z'.repeat(40);
  const t = setup({ [NEW]: { tier: 'paid' } });
  const r2 = await t.engine.add(NEW);
  assert.equal(r2.log[0], 'Kenali: Gemini', 'new key shape found by asking each AI');
});

test('Gemini AQ. keys: header refused → ?key=; native refused → OpenAI-compatible route', async () => {
  const A = 'AQ.Ab' + 'q'.repeat(48), B = 'AQ.Ab' + 'r'.repeat(48);
  const { store, engine, fetch } = setup({ [A]: { tier: 'paid', refuse: ['header'] }, [B]: { tier: 'paid', refuse: ['header', 'query'] } });
  const ra = await engine.add(A);
  assert.equal(ra.log[1], 'Tes koneksi: OK');
  assert.ok(fetch.calls.some((c) => c.key === A && c.url.includes('key=')));
  const rb = await engine.add(B);
  assert.equal(rb.log[2], 'Cek paket: berbayar');
  assert.ok(fetch.calls.some((c) => c.key === B && c.route === 'openai'));
  const out = await engine.run('carousel', { prompt: 'x' });
  assert.match(out.text, /Halo dari gemini/);
  assert.equal(store.keys.length, 2);
});

test('free keys: first is ready, the next of the same AI is paused', async () => {
  const { store, engine } = setup({ [GROQ(1)]: { tier: 'free' }, [GROQ(2)]: { tier: 'free' }, [GEM(1)]: { tier: 'free' } });
  await engine.add(GROQ(1));
  const r = await engine.add(GROQ(2));
  await engine.add(GEM(1));
  assert.equal(byLabel(store, 'Q1').status, 'ready');
  assert.equal(byLabel(store, 'Q2').status, 'paused');
  assert.match(r.log.at(-1), /Jeda/);
  assert.equal(byLabel(store, 'G1').status, 'ready', 'one free key per AI, not overall');
  assert.equal(byLabel(store, 'G1').model, 'gemini-3.5-flash', 'free Gemini never gets a pro model');
  assert.ok(!store.steps.some((s) => s.main_key === byLabel(store, 'Q2').id || s.backup_key === byLabel(store, 'Q2').id));
});

test('paid ends: key moves to a free model; a second lapsed key of that AI is paused', async () => {
  const world = { [GEM(1)]: { tier: 'paid' }, [GEM(2)]: { tier: 'paid' } };
  const { store, engine, later } = setup(world);
  await engine.add(GEM(1));
  await engine.add(GEM(2));
  assert.equal(byLabel(store, 'G1').model, 'gemini-3.1-pro-preview');
  assert.equal(byLabel(store, 'G2').model, 'gemini-3.5-flash');
  world[GEM(1)].tier = 'free';
  world[GEM(2)].tier = 'free';
  later(1);
  assert.deepEqual(await engine.recheckAll(), [], 'not due yet');
  later(24);
  await engine.recheckAll();
  const g1 = byLabel(store, 'G1'), g2 = byLabel(store, 'G2');
  assert.equal(g1.tier, 'free'); assert.equal(g2.tier, 'free');
  assert.ok(!g1.model.includes('pro'));
  assert.deepEqual([g1.status, g2.status].sort(), ['paused', 'ready']);
  // paid again → back to ready
  world[GEM(1)].tier = 'paid'; world[GEM(2)].tier = 'paid';
  later(25);
  await engine.recheckAll();
  assert.equal(byLabel(store, 'G1').status, 'ready');
  assert.equal(byLabel(store, 'G2').status, 'ready');
});

test('run: main key answers; usage logged', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' }, [GROQ(1)]: { tier: 'paid' } });
  await engine.add(GEM(1)); await engine.add(GROQ(1));
  const r = await engine.run('carousel', { prompt: 'Tulis', system: 'Gaya' });
  assert.equal(r.key, 'G1'); assert.equal(r.backup, false);
  assert.match(r.text, /Halo dari gemini-3.1-pro-preview/);
  assert.equal(store.usage.at(-1).ok, true);
  assert.equal(store.usage.at(-1).tokens_in, 5);
});

test('run: main fails → only its backup; both fail → error, never a third key', async () => {
  const world = { [GEM(1)]: { tier: 'paid' }, [GROQ(1)]: { tier: 'paid' }, [GEM(2)]: { tier: 'paid' } };
  const { store, engine, fetch } = setup(world);
  await engine.add(GEM(1)); await engine.add(GROQ(1)); await engine.add(GEM(2));
  const s = store.steps.find((x) => x.id === 'carousel');
  const main = store.keys.find((k) => k.id === s.main_key), backup = store.keys.find((k) => k.id === s.backup_key);
  const third = store.keys.find((k) => k.id !== main.id && k.id !== backup.id);
  world[[GEM(1), GROQ(1), GEM(2)].find((k) => k.endsWith(main.last4))].fail = [main.model];
  const r = await engine.run('carousel', { prompt: 'x' });
  assert.equal(r.key, backup.label); assert.equal(r.backup, true);
  world[[GEM(1), GROQ(1), GEM(2)].find((k) => k.endsWith(backup.last4))].fail = [backup.model];
  const before = fetch.calls.length;
  await assert.rejects(engine.run('carousel', { prompt: 'x' }), new RegExp(main.label + '.*' + backup.label));
  const raw3 = [GEM(1), GROQ(1), GEM(2)].find((k) => k.endsWith(third.last4));
  assert.ok(!fetch.calls.slice(before).some((c) => c.key === raw3), 'third key never used');
});

test('run: a paused main key skips straight to the backup', async () => {
  const { store, engine } = setup({ [GEM(1)]: { tier: 'paid' }, [GROQ(1)]: { tier: 'paid' } });
  await engine.add(GEM(1)); await engine.add(GROQ(1));
  const s = store.steps.find((x) => x.id === 'carousel');
  store.keys.find((k) => k.id === s.main_key).status = 'paused';
  const r = await engine.run('carousel', { prompt: 'x' });
  assert.equal(r.backup, true);
  assert.equal(store.usage.filter((u) => !u.ok).at(-1).error, 'kunci jeda');
});

test('manual step stays; model pick is tested and kept on checks', async () => {
  const world = { [GEM(1)]: { tier: 'paid' } };
  const { store, engine, later } = setup(world);
  await engine.add(GEM(1));
  const g = byLabel(store, 'G1');
  await engine.setModel(g.id, 'gemini-2.5-flash');
  later(30);
  await engine.recheckAll();
  assert.equal(byLabel(store, 'G1').model, 'gemini-2.5-flash');
  assert.equal(byLabel(store, 'G1').model_manual, true);
  await assert.rejects(engine.setModel(g.id, 'gpt-9'), /tidak ada/);
});

test('removing the ready free key wakes the paused one; steps follow', async () => {
  const { store, engine } = setup({ [GROQ(1)]: { tier: 'free' }, [GROQ(2)]: { tier: 'free' } });
  await engine.add(GROQ(1)); await engine.add(GROQ(2));
  await engine.remove(byLabel(store, 'Q1').id);
  assert.equal(byLabel(store, 'Q2').status, 'ready');
  assert.ok(store.steps.every((s) => s.main_key === byLabel(store, 'Q2').id));
});

test('invalid key during a run is marked error', async () => {
  const world = { [GROQ(1)]: { tier: 'paid' } };
  const { store, engine } = setup(world);
  await engine.add(GROQ(1));
  world[GROQ(1)].invalid = true;
  await assert.rejects(engine.run('caption', { prompt: 'x' }));
  assert.equal(byLabel(store, 'Q1').status, 'error');
});

test('Gemini per-minute 429 is a rate limit, not an empty balance', async () => {
  const body = JSON.stringify({ error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 10', details: [{ retryDelay: '12s' }] } });
  const e = classify('gemini', 429, body);
  assert.equal(e.kind, 'quota');
  assert.equal(e.wait, 12);
  assert.equal(classify('gemini', 429, body.replace('limit: 10', 'limit: 0')).kind, 'billing');
});

test('an overloaded AI gets one second try; a second refusal is passed on', async () => {
  let n = 0;
  const busy = (times) => async () => (++n <= times ? new Response('{"error":{"message":"overloaded"}}', { status: 503 }) : new Response(JSON.stringify({ choices: [{ message: { content: 'Siap' } }] }), { status: 200 }));
  assert.equal((await generate(busy(1), { provider: 'groq', key: GROQ(1), model: 'llama-3.3-70b-versatile', prompt: 'x' })).text, 'Siap'); assert.equal(n, 2);
  n = 0; await assert.rejects(generate(busy(9), { provider: 'groq', key: GROQ(1), model: 'llama-3.3-70b-versatile', prompt: 'x' }), /gangguan/); assert.equal(n, 2);
});

test('run: a free Gemini key answers with its spare model when the first is down; nothing is retried on a refused key', async () => {
  const world = { [GEM(1)]: { tier: 'free' } };
  const { store, engine } = setup(world);
  await engine.add(GEM(1));
  const k = byLabel(store, 'G1'), spare = spareModel(k);
  assert.ok(spare && spare !== k.model, spare);
  assert.equal(spareModel(Object.assign({}, k, { tier: 'paid' })), '', 'a paid key keeps its model');
  assert.equal(spareModel({ tier: 'free', provider: 'gemini', model: 'gemini-3.5-flash', models: ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'] }), 'gemini-3.5-flash-lite');
  world[GEM(1)].fail = [k.model];
  const r = await engine.run('carousel', { prompt: 'x' });
  assert.deepEqual([r.key, r.model, r.backup], ['G1', spare, false]);
  await assert.rejects(engine.run('carousel', { prompt: 'x', until: Date.now() + 1000 }), /terlalu lama/);
  world[GEM(1)].invalid = true; const n = store.usage.length;
  await assert.rejects(engine.run('carousel', { prompt: 'x' })); assert.equal(store.usage.length, n + 1);
});

'use strict';
// XNK Konten, the AI engine (T-3553): keys (add, check, remove, model), which key does which step, and running a step.
// Came from the owner's first XNK Konten (repo xnk-konten, function konten-ai) with the same rules (Zan, 16 Dec):
//   · any number of keys; each key is bound to ONE model, kept until Zan changes it or its paid plan ends;
//   · a step uses its main key, and only its own backup key if that fails, never another key;
//   · a paid plan ends → a free model, but only ONE free key per AI is ready, the others are paused.
// A key goes in, never out: it is stored encrypted (AES-GCM, function secret KONTEN_ENC_KEY) and only decrypted here to call its AI.
// Network and storage are passed in, so the tests run the same code. What the AI is asked: konten-write.js.

// ── The AIs: detect from the key, list models, paid or free, pick a model, call it ──

const PROVIDERS = {
  gemini: { name: 'Gemini', prefix: 'G' },
  groq: { name: 'Groq', prefix: 'Q' },
  openai: { name: 'OpenAI', prefix: 'O' },
  anthropic: { name: 'Anthropic', prefix: 'A' },
  openrouter: { name: 'OpenRouter', prefix: 'R' },
};

/** Clean a pasted key: no spaces, line breaks, quotes or invisible characters. */
function cleanKey(key) {
  return String(key || '').replace(/[\s"'`\u200B-\u200D\u2060\uFEFF]/g, '');
}

/** Which AI a pasted key belongs to, from its shape. null = unknown (then the engine asks each AI). */
function detectProvider(key) {
  const k = cleanKey(key);
  if (/^AIza/.test(k) || /^AQ\./.test(k)) return 'gemini'; // AQ. = newer Google key shape
  if (/^gsk_/.test(k)) return 'groq';
  if (/^sk-ant-/.test(k)) return 'anthropic';
  if (/^sk-or-/.test(k)) return 'openrouter';
  if (/^sk-/.test(k)) return 'openai';
  return null;
}

/** Unknown shape: ask each AI which one accepts the key (model list only, costs nothing). */
async function probeProvider(fetchFn, key) {
  for (const p of ['gemini', 'groq', 'openai', 'anthropic', 'openrouter']) {
    try { if ((await listModels(fetchFn, p, key)).length) return p; } catch { /* not this one */ }
  }
  return null;
}

class AiError extends Error {
  /** kind: invalid (key refused) · quota (rate / quota) · billing (paid ended) · model · net · other */
  constructor(msg, { status = 0, kind = 'other', body = '', wait = 0 } = {}) {
    super(msg);
    this.wait = wait;
    this.status = status;
    this.kind = kind;
    this.body = body;
  }
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const OPENAI_BASE = { groq: 'https://api.groq.com/openai/v1', openai: 'https://api.openai.com/v1', openrouter: 'https://openrouter.ai/api/v1', 'gemini-openai': 'https://generativelanguage.googleapis.com/v1beta/openai' };

function authHeaders(provider, key) {
  if (provider === 'gemini') return { 'x-goog-api-key': key };
  if (provider === 'anthropic') return { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  return { authorization: 'Bearer ' + key };
}

/** One HTTP call; throws AiError with a kind the engine can act on. */
async function call(fetchFn, provider, key, url, body, { timeoutMs = 90000, auth = '' } = {}) {
  let res;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    res = await fetchFn(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(auth === 'query' ? {} : auth === 'bearer' ? { authorization: 'Bearer ' + key } : authHeaders(provider, key)), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl?.signal,
    });
  } catch (e) {
    throw new AiError(e?.name === 'AbortError' ? 'Terlalu lama.' : 'Tidak tersambung ke AI.', { kind: 'net' });
  } finally {
    if (t) clearTimeout(t);
  }
  const text = await res.text();
  if (!res.ok) throw classify(provider, res.status, text);
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { throw new AiError('Jawaban AI rusak.', { status: res.status }); }
  return { data, headers: res.headers };
}

/** Turn an error answer into a kind. Free-tier signals count as billing: the key is not paid (any more). */
function classify(provider, status, text) {
  const t = String(text || '');
  const lo = t.toLowerCase();
  const msg = (() => { try { const j = JSON.parse(t); return j.error?.message || j.message || ''; } catch { return ''; } })();
  const short = (msg || t).replace(/\s+/g, ' ').slice(0, 160);
  // Google's reason code (API_KEY_INVALID, ACCESS_TOKEN_TYPE_UNSUPPORTED …) helps find why.
  const code = (/"reason":\s*"([A-Z_]+)"/.exec(t) || /\b(API_KEY_[A-Z_]+|ACCESS_TOKEN_[A-Z_]+|UNAUTHENTICATED|invalid_api_key)\b/.exec(t) || [])[1];
  const refused = 'Kunci ditolak' + (code ? ' (' + code + ')' : '') + '.';
  if (provider === 'gemini' && status === 400 && /api_key_invalid|api key not valid/.test(lo)) return new AiError(refused, { status, kind: 'invalid', body: t });
  if (status === 401) return new AiError(refused, { status, kind: 'invalid', body: t });
  // Gemini's normal per-minute 429 also says "free_tier" and "plan and billing details":
  // only "limit: 0" means the model is not in the plan; anything else is a rate limit.
  if (status === 429 && !/limit: 0\b|insufficient_quota|credit balance/.test(lo)) {
    const wait = Number((/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(t) || [])[1]) || 0;
    return new AiError('Batas pemakaian tercapai. Coba lagi nanti.', { status, kind: 'quota', body: t, wait });
  }
  if ((status === 429 || status === 403) && /limit: 0\b/.test(lo)) return new AiError('Paket gratis: model ini tidak bisa.', { status, kind: 'billing', body: t });
  if (status === 402 || /insufficient_quota|credit balance|spend limit|spending limit|prepay|billing_hard_limit/.test(lo)) return new AiError('Saldo atau paket habis.', { status, kind: 'billing', body: t });
  if (status === 403 && /permission|denied|forbidden|suspended|disabled/.test(lo)) return new AiError('Kunci tidak punya akses.', { status, kind: 'invalid', body: t });
  if (status === 429) return new AiError('Batas pemakaian tercapai. Coba lagi nanti.', { status, kind: 'quota', body: t });
  if (status === 404 || (status === 400 && /model/.test(lo))) return new AiError('Model tidak tersedia: ' + short, { status, kind: 'model', body: t });
  if (status >= 500) return new AiError('Server AI sedang gangguan.', { status, kind: 'net', body: t });
  return new AiError('AI menolak: ' + short, { status, kind: 'other', body: t });
}

// ── Gemini auth ─────────────────────────────────────────────────────────────
// Newer AI Studio keys ("AQ.") are refused on some routes (ACCESS_TOKEN_TYPE_UNSUPPORTED).
// Try the key header, then ?key=, then the OpenAI-compatible route with Bearer.
// The way that works is remembered per key for this run.
const geminiMode = new Map();
const withKey = (url, key) => url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key);

async function geminiNative(fetchFn, key, url, body, opts = {}) {
  const known = geminiMode.get(key);
  const modes = known ? [known] : ['header', 'query'];
  let last;
  for (const m of modes) {
    if (m === 'openai') break;
    try {
      const r = await call(fetchFn, 'gemini', key, m === 'query' ? withKey(url, key) : url, body, { ...opts, auth: m === 'query' ? 'query' : '' });
      geminiMode.set(key, m);
      return r;
    } catch (e) {
      last = e;
      if (e.kind !== 'invalid') throw e;
    }
  }
  if (known && known !== 'openai') throw last;
  return null; // native refused the key: caller uses the OpenAI-compatible route
}

// ── models ──────────────────────────────────────────────────────────────────

/** All model ids this key can use for chat (raw list from the provider). */
async function listModels(fetchFn, provider, key) {
  if (provider === 'gemini') {
    const r = geminiMode.get(key) === 'openai' ? null : await geminiNative(fetchFn, key, GEMINI + '/models?pageSize=1000');
    if (r) {
      return (r.data?.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''));
    }
    const { data } = await call(fetchFn, provider, key, GEMINI + '/openai/models', undefined, { auth: 'bearer' });
    geminiMode.set(key, 'openai');
    return (data?.data || []).map((m) => String(m.id || '').replace(/^models\//, ''));
  }
  if (provider === 'anthropic') {
    const { data } = await call(fetchFn, provider, key, 'https://api.anthropic.com/v1/models?limit=1000');
    return (data?.data || []).map((m) => m.id);
  }
  const { data } = await call(fetchFn, provider, key, OPENAI_BASE[provider] + '/models');
  return (data?.data || []).map((m) => m.id);
}

const SKIP = /embed|tts|audio|speech|whisper|transcri|image|imagen|veo|lyria|vision-preview|guard|safeguard|moderation|computer|robotics|live|realtime|search|customtools|aqa|orpheus|dall-e|sora|codex|babbage|davinci|-o1|^o1|^o3|^o4|deep-research|compound/i;

/** Keep only chat models that are useful for writing. */
function chatModels(provider, ids) {
  const out = [...new Set(ids)].filter((id) => id && !SKIP.test(id));
  if (provider === 'gemini') return out.filter((id) => /^gemini-/.test(id));
  if (provider === 'openai') return out.filter((id) => /^gpt-/.test(id) && !/-(\d{4}-\d{2}-\d{2})$/.test(id));
  if (provider === 'anthropic') return out.filter((id) => /^claude-/.test(id));
  return out;
}

/** Numbers in a model id as a sortable version (gemini-3.1-pro → [3, 1]). */
function version(id) {
  const m = /(\d+(?:\.\d+)*)/.exec(String(id).replace(/^.*\//, '').replace(/-\d{8}$/, ''));
  return m ? m[1].split('.').map(Number) : [0];
}
function newer(a, b) {
  const x = version(a), y = version(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] || 0) - (x[i] || 0);
    if (d) return d;
  }
  return (/preview|exp|beta/i.test(a) ? 1 : 0) - (/preview|exp|beta/i.test(b) ? 1 : 0);
}

// Per provider and class: ordered patterns. The first pattern that matches any model wins,
// newest version first. "strong" writes carousels; "fast" writes captions and checks.
const PREF = {
  gemini: {
    strong: [/^gemini-[\d.]+-pro(-preview)?$/],
    fast: [/^gemini-[\d.]+-flash(-preview)?$/, /^gemini-[\d.]+-flash-lite(-preview)?$/],
  },
  groq: {
    strong: [/kimi-k2/, /gpt-oss-120b/, /llama-3\.3-70b/],
    fast: [/llama-3\.3-70b/, /qwen/, /gpt-oss-20b/, /llama-3\.1-8b/],
  },
  openai: {
    strong: [/^gpt-[\d.]+$/, /^gpt-4o$/],
    fast: [/^gpt-[\d.]+-mini$/, /^gpt-4o-mini$/],
  },
  anthropic: {
    strong: [/sonnet/, /opus/],
    fast: [/haiku/, /sonnet/],
  },
  openrouter: {
    strong: [/^google\/gemini-[\d.]+-pro/, /^deepseek\//, /^meta-llama\/llama-3\.3-70b/],
    fast: [/^google\/gemini-[\d.]+-flash/, /^meta-llama\/llama-3\.3-70b/, /^qwen\//],
  },
};

/** Which class a model is, for step routing. */
function modelClass(provider, id) {
  const p = PREF[provider];
  if (!p) return 'fast';
  if (p.strong.some((r) => r.test(id)) && !p.fast.slice(0, 1).some((r) => r.test(id))) return 'strong';
  return 'fast';
}

/** Can this model read a screenshot? */
function hasVision(provider, id) {
  if (provider === 'gemini' || provider === 'anthropic') return true;
  if (provider === 'openai') return /^gpt-(4o|4\.1|[5-9])/.test(id);
  if (provider === 'groq') return /llama-4|vision|-vl/.test(id);
  if (provider === 'openrouter') return /gemini|gpt-4o|claude|llama-4|-vl/.test(id);
  return false;
}

/** Models usable on a free key (Gemini: no pro after 2.5; OpenRouter: ":free" only). */
function freeOk(provider, id) {
  if (provider === 'gemini') return !/-pro/.test(id);
  if (provider === 'openrouter') return /:free$/.test(id);
  return true;
}

/**
 * Candidate models for one class, best first.
 * free = only models a free key can use. Fallbacks from the other class follow.
 */
function candidates(provider, models, cls, free) {
  const p = PREF[provider];
  const pool = models.filter((id) => !free || freeOk(provider, id));
  if (!p) return [...pool].sort(newer);
  const order = cls === 'strong' ? [...p.strong, ...p.fast] : [...p.fast, ...p.strong];
  const out = [];
  for (const r of order) for (const id of pool.filter((x) => r.test(x)).sort(newer)) if (!out.includes(id)) out.push(id);
  // Nothing known matched (e.g. OpenRouter free models): any chat model, newest first.
  if (!out.length) out.push(...[...pool].sort(newer));
  return out;
}

/** A free key's other model for when the first is slow, full or down: free models have their own limits. '' = none. */
function spareModel(k) {
  if (k.tier !== 'free' || (k.provider !== 'gemini' && k.provider !== 'groq')) return '';
  const l = candidates(k.provider, k.models || [], 'fast', true).filter((id) => id !== k.model);
  return l.find((id) => /-lite$/.test(id)) || l[0] || '';
}

// ── paid or free ────────────────────────────────────────────────────────────

// Groq free plan allows at most 14,400 requests a day per model; paid plans go far above.
const GROQ_FREE_RPD = 14400;

/**
 * Is this key on a paid plan? → 'paid' | 'free'.
 * Gemini: a tiny call to the newest pro model past 2.5 (no free tier): answers = paid.
 * Groq: the daily request limit in the answer headers.
 * OpenRouter: its key endpoint. OpenAI and Anthropic have no free API plan.
 */
async function detectTier(fetchFn, provider, key, models) {
  if (provider === 'openai' || provider === 'anthropic') return 'paid';
  if (provider === 'openrouter') {
    const { data } = await call(fetchFn, provider, key, OPENAI_BASE.openrouter + '/key');
    return data?.data?.is_free_tier === false ? 'paid' : 'free';
  }
  if (provider === 'groq') {
    const m = candidates('groq', models, 'fast', false)[0] || models[0];
    const { headers } = await call(fetchFn, provider, key, OPENAI_BASE.groq + '/chat/completions', {
      model: m, messages: [{ role: 'user', content: 'OK' }], max_tokens: 1,
    });
    const rpd = Number(headers.get('x-ratelimit-limit-requests') || 0);
    return rpd > GROQ_FREE_RPD ? 'paid' : 'free';
  }
  if (provider === 'gemini') {
    const probe = models.filter((id) => /^gemini-[\d.]+-pro(-preview)?$/.test(id) && newer(id, 'gemini-2.5-pro') < 0).sort(newer)[0];
    if (!probe) return 'free';
    try {
      await generate(fetchFn, { provider, key, model: probe, prompt: 'OK', maxTokens: 16 });
      return 'paid';
    } catch (e) {
      if (e.kind === 'billing' || e.kind === 'model') return 'free';
      throw e; // busy or down: the caller keeps what it knew
    }
  }
  return 'free';
}

// Gemini thinking models spend output tokens on thoughts first: keep thinking low and add room.
const THINK_ROOM = 2048;
function geminiThink(model = '') {
  const m = String(model).toLowerCase();
  if (/gemini-[3-9]/.test(m)) return { thinkingConfig: { thinkingLevel: 'low' } };
  if (/gemini-2\.5-flash/.test(m)) return { thinkingConfig: { thinkingBudget: 0 } };
  return {};
}

// ── generate ────────────────────────────────────────────────────────────────

/**
 * One answer. input: { provider, key, model, system, prompt, images: [{ mime, data(base64) }], json, maxTokens }
 * → { text, tokensIn, tokensOut }
 */
async function generate(fetchFn, input) {
  let r;
  const t0 = Date.now();
  try { r = await generateOnce(fetchFn, input); }
  catch (e) {
    // a short per-minute limit, or an AI that said at once it is overloaded (5xx): wait once, then try again
    const wait = e.kind === 'quota' ? e.wait : e.status >= 500 && Date.now() - t0 < 15000 ? 2 : 0;
    if (!wait || wait > 15) throw e;
    await new Promise((ok) => setTimeout(ok, wait * 1000 + 300));
    r = await generateOnce(fetchFn, input);
  }
  if (!String(r.text || '').trim()) throw new AiError('Jawaban kosong dari AI.', { kind: 'other' });
  return r;
}

async function generateOnce(fetchFn, { provider, key, model, system = '', prompt = '', images = [], json = false, maxTokens = 4096, timeoutMs = 60000 }) {
  const o = { timeoutMs };
  if (provider === 'gemini') {
    const parts = [{ text: prompt }, ...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } }))];
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { maxOutputTokens: maxTokens + THINK_ROOM, ...geminiThink(model), ...(json ? { responseMimeType: 'application/json' } : {}) },
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    };
    const r = geminiMode.get(key) === 'openai' ? null : await geminiNative(fetchFn, key, `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, body, o);
    if (!r) return generateOnce(fetchFn, { provider: 'gemini-openai', key, model, system, prompt, images, json, maxTokens, timeoutMs });
    const { data } = r;
    const text = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
    return { text, tokensIn: data?.usageMetadata?.promptTokenCount || 0, tokensOut: data?.usageMetadata?.candidatesTokenCount || 0 };
  }
  if (provider === 'anthropic') {
    const content = [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } })), { type: 'text', text: prompt }];
    const { data } = await call(fetchFn, provider, key, 'https://api.anthropic.com/v1/messages', {
      model, max_tokens: maxTokens, ...(system ? { system } : {}), messages: [{ role: 'user', content }],
    }, o);
    const text = (data?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    return { text, tokensIn: data?.usage?.input_tokens || 0, tokensOut: data?.usage?.output_tokens || 0 };
  }
  const content = images.length
    ? [{ type: 'text', text: prompt }, ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } }))]
    : prompt;
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content }],
    ...(provider === 'openai' ? { max_completion_tokens: maxTokens + THINK_ROOM } : { max_tokens: maxTokens + THINK_ROOM }),
    // free OpenRouter models often reason first: keep it short and out of the answer
    ...(provider === 'openrouter' ? { reasoning: { effort: 'low', exclude: true } } : {}),
    ...(json ? { response_format: { type: 'json_object' } } : {}),
  };
  const { data } = await call(fetchFn, provider, key, OPENAI_BASE[provider] + '/chat/completions', body, o);
  return { text: data?.choices?.[0]?.message?.content || '', tokensIn: data?.usage?.prompt_tokens || 0, tokensOut: data?.usage?.completion_tokens || 0 };
}

// ── Engine ──────────────────────────────────────────────────────────────────
const STEP_NEED = {
  carousel: { cls: 'strong' },
  caption: { cls: 'fast' },
  threads: { cls: 'fast' },
  style: { cls: 'fast' },
};

const STALE_MS = 20 * 3600 * 1000; // re-check keys about once a day
const aiName = (p) => PROVIDERS[p]?.name || p;

// ── crypto: AES-GCM with the function secret KONTEN_ENC_KEY (base64, 32 bytes) ──
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(secretB64) {
  const raw = unb64(secretB64 || '');
  if (raw.length !== 32) throw new AiError('AI belum disiapkan di server.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(text, secretB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secretB64), new TextEncoder().encode(text)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return b64(out);
}
async function decrypt(enc, secretB64) {
  const all = unb64(enc);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(secretB64), all.slice(12));
  return new TextDecoder().decode(pt);
}
async function sha256(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ── pure rules ──────────────────────────────────────────────────────────────

/** Next free label for a provider: G1, G2 … (gaps are reused). */
function nextLabel(provider, keys) {
  const p = PROVIDERS[provider]?.prefix || 'K';
  const used = new Set(keys.map((k) => k.label));
  for (let i = 1; ; i++) if (!used.has(p + i)) return p + i;
}

/** Status for a checked key: paid → ready; free → ready only if no other free key of this AI is ready. */
function settleStatus(key, tier, keys) {
  if (tier !== 'free') return 'ready';
  const other = keys.find((k) => k.id !== key.id && k.provider === key.provider && k.tier === 'free' && k.status === 'ready');
  return other ? 'paused' : 'ready';
}

/** The class a new key should fill: strong while no ready key is strong, else fast. */
function classNeeded(keys, exceptId) {
  const ready = keys.filter((k) => k.id !== exceptId && k.status === 'ready' && k.model);
  return ready.some((k) => modelClass(k.provider, k.model) === 'strong') ? 'fast' : 'strong';
}

/**
 * Main and backup key per step. Steps marked manual are left alone.
 * Returns [{ id, main_key, backup_key }] for every step that is not manual.
 */
function assign(steps, keys) {
  const ready = keys.filter((k) => k.status === 'ready' && k.model);
  const load = new Map(ready.map((k) => [k.id, 0]));
  for (const s of steps) if (s.manual && s.main_key && load.has(s.main_key)) load.set(s.main_key, load.get(s.main_key) + 1);
  const info = (k) => ({ cls: modelClass(k.provider, k.model), vision: hasVision(k.provider, k.model) });
  const out = [];
  for (const s of [...steps].sort((a, b) => a.pos - b.pos)) {
    if (s.manual) continue;
    const need = STEP_NEED[s.id] || { cls: 'fast' };
    const fit = ready.filter((k) => !need.vision || info(k).vision);
    const score = (k, main) => (info(k).cls === need.cls ? 50 : 0) + (k.tier === 'paid' ? 30 : 0)
      - (main ? 12 * load.get(k.id) : 0) + (main && main.provider !== k.provider ? 40 : 0);
    const pick = (list, main) => list.map((k) => [score(k, main), k]).sort((a, b) => b[0] - a[0] || a[1].label.localeCompare(b[1].label))[0]?.[1] || null;
    const main = pick(fit, null);
    const backup = main ? pick(fit.filter((k) => k.id !== main.id), main) : null;
    if (main) load.set(main.id, load.get(main.id) + 1);
    out.push({ id: s.id, main_key: main?.id || null, backup_key: backup?.id || null });
  }
  return out;
}

// ── engine ──────────────────────────────────────────────────────────────────

/**
 * deps: { fetch, store, encKey, now() }
 * store: listKeys, getSecret(id), insertKey(row, enc), updateKey(id, patch), deleteKey(id),
 *        listSteps, updateStep(id, patch), getSettings, logUsage(row)
 */
function makeEngine({ fetch: fetchFn, store, encKey, now = () => new Date() }) {
  const secretOf = async (id) => decrypt(await store.getSecret(id), encKey);

  /**
   * Test candidates one by one (20 s each; free plans queue parallel calls) and bind the first
   * that answers. quota = the model exists but is busy: it counts. A model that is too slow
   * (some free models take over a minute) is skipped. If every try only timed out (AI slow,
   * not a refusal), bind the first candidate.
   */
  async function pickModel(provider, key, models, cls, free) {
    const list = candidates(provider, models, cls, free).slice(0, 4);
    const errs = [];
    for (const model of list) {
      try {
        await generate(fetchFn, { provider, key, model, prompt: 'Balas OK.', maxTokens: 16, timeoutMs: 20000 });
        return model;
      } catch (e) {
        if (e.kind === 'invalid') throw e;
        if (e.kind === 'quota') return model;
        errs.push(e);
      }
    }
    if (list.length && errs.every((e) => e.kind === 'net')) return list[0];
    throw errs.find((e) => e.kind !== 'net') || new AiError('Tidak ada model yang cocok.', { kind: 'model' });
  }

  /** Free keys of one AI: if none is ready, the oldest paused free key becomes ready. */
  async function wakeFree(provider) {
    const keys = await store.listKeys();
    const same = keys.filter((k) => k.provider === provider && k.tier === 'free');
    if (same.some((k) => k.status === 'ready')) return;
    const next = same.filter((k) => k.status === 'paused' && k.model).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0];
    if (next) await store.updateKey(next.id, { status: 'ready', note: '' });
  }

  async function autoAssign({ force = false } = {}) {
    const settings = await store.getSettings();
    if (!settings?.auto_assign && !force) return [];
    const [steps, keys] = await Promise.all([store.listSteps(), store.listKeys()]);
    const plan = assign(steps, keys);
    const changed = [];
    for (const p of plan) {
      const s = steps.find((x) => x.id === p.id);
      if (s.main_key !== p.main_key || s.backup_key !== p.backup_key) {
        // clear backup first so the main ≠ backup check never trips mid-way
        if (s.backup_key) await store.updateStep(p.id, { backup_key: null });
        await store.updateStep(p.id, { main_key: p.main_key, backup_key: p.backup_key });
        changed.push(p.id);
      }
    }
    return changed;
  }

  /**
   * Check one key: still valid, paid or free, model. Changes the model only when it is new,
   * gone, or the plan changed so it no longer fits (paid ended → free model).
   */
  async function check(keyRow, raw, log = () => {}) {
    const keys = await store.listKeys();
    const k = keys.find((x) => x.id === keyRow.id) || keyRow;
    let models;
    try {
      models = chatModels(k.provider, await listModels(fetchFn, k.provider, raw));
      log('Tes koneksi: OK');
    } catch (e) {
      if (e.kind === 'invalid') {
        await store.updateKey(k.id, { status: 'error', note: e.message, checked_at: now().toISOString() });
        if (k.tier === 'free' && k.status === 'ready') await wakeFree(k.provider);
        throw e;
      }
      throw e;
    }
    if (!models.length) throw new AiError('Kunci ini tidak punya model teks.', { kind: 'model' });
    let tier;
    try { tier = await detectTier(fetchFn, k.provider, raw, models); } catch (e) {
      if (e.kind === 'invalid') { await store.updateKey(k.id, { status: 'error', note: e.message, checked_at: now().toISOString() }); throw e; }
      tier = k.tier === 'unknown' ? 'free' : k.tier; // busy right now: keep what we knew
    }
    log('Cek paket: ' + (tier === 'paid' ? 'berbayar' : 'gratis'));

    let model = k.model;
    let manual = k.model_manual;
    const fits = model && models.includes(model) && (tier === 'paid' || freeOk(k.provider, model));
    const tierChanged = k.tier !== 'unknown' && k.tier !== tier;
    if (!fits || (tierChanged && !manual)) {
      model = await pickModel(k.provider, raw, models, classNeeded(keys, k.id), tier === 'free');
      manual = false;
    }
    log('Pilih model: ' + model);
    const status = settleStatus(k, tier, keys);
    const note = status === 'paused' ? 'Jeda: sudah ada 1 kunci gratis ' + aiName(k.provider) + ' yang aktif.' : '';
    await store.updateKey(k.id, { tier, model, model_manual: manual, models, status, note, checked_at: now().toISOString() });
    if (status !== 'ready' || tier !== 'free') await wakeFree(k.provider);
    return { tier, model, status };
  }

  async function usedFor(keyId) {
    const steps = await store.listSteps();
    return [
      ...steps.filter((s) => s.main_key === keyId).map((s) => s.name),
      ...steps.filter((s) => s.backup_key === keyId).map((s) => 'cadangan ' + s.name.toLowerCase()),
    ];
  }

  return {
    /** Paste a key → detect, test, paid/free, pick model, assign steps. Returns a log for the screen. */
    async add(raw) {
      const key = cleanKey(raw);
      const log = [];
      if (key.length < 20) throw new AiError('Kunci terlalu pendek. Tempel lagi utuh.', { kind: 'other' });
      const provider = detectProvider(key) || await probeProvider(fetchFn, key);
      if (!provider) throw new AiError('AI tidak dikenali atau kunci ditolak. Bisa: Gemini, Groq, OpenAI, Anthropic, OpenRouter.', { kind: 'other' });
      log.push('Kenali: ' + aiName(provider));
      const hash = await sha256(key);
      const keys = await store.listKeys();
      const dup = keys.find((k) => k.key_hash === hash);
      if (dup) throw new AiError('Kunci ini sudah ada (' + dup.label + ').', { kind: 'other' });
      const row = await store.insertKey({
        label: nextLabel(provider, keys), provider, last4: key.slice(-4), key_hash: hash, status: 'checking', tier: 'unknown',
      }, await encrypt(key, encKey));
      try {
        const r = await check(row, key, (t) => log.push(t));
        const changed = await autoAssign();
        const used = await usedFor(row.id);
        log.push(used.length ? 'Pasang ke langkah: ' + used.join(', ') : changed.length ? 'Langkah diatur ulang' : r.status === 'paused' ? 'Jeda (1 kunci gratis per AI)' : 'Belum dipakai langkah');
        return { id: row.id, label: row.label, log };
      } catch (e) {
        // keep nothing half-made: a key that fails on first paste is not saved
        await store.deleteKey(row.id);
        e.log = log;
        throw e;
      }
    },

    /** Re-check one key now. */
    async recheck(id) {
      const k = (await store.listKeys()).find((x) => x.id === id);
      if (!k) throw new AiError('Kunci tidak ada.', { kind: 'other' });
      const r = await check(k, await secretOf(id));
      await autoAssign();
      return r;
    },

    /** Re-check keys not checked for a day (or all with force), at most `limit` in one go. One failing key does not stop the rest. */
    async recheckAll({ force = false, limit = 99 } = {}) {
      const keys = await store.listKeys();
      const t = now().getTime();
      const due = keys.filter((k) => force || !k.checked_at || t - new Date(k.checked_at).getTime() > STALE_MS).slice(0, limit);
      const out = [];
      for (const k of due) {
        try { out.push({ id: k.id, ...(await check(k, await secretOf(k.id))) }); } catch (e) { out.push({ id: k.id, error: e.message }); }
      }
      if (due.length) await autoAssign();
      return out;
    },

    async remove(id) {
      const k = (await store.listKeys()).find((x) => x.id === id);
      if (!k) return { ok: true };
      await store.deleteKey(id); // steps lose it through "on delete set null"
      if (k.tier === 'free') await wakeFree(k.provider);
      await autoAssign();
      return { ok: true };
    },

    /** Zan picks the model for a key. It is tested first and kept on daily checks. */
    async setModel(id, model) {
      const k = (await store.listKeys()).find((x) => x.id === id);
      if (!k) throw new AiError('Kunci tidak ada.', { kind: 'other' });
      if (!(k.models || []).includes(model)) throw new AiError('Model tidak ada di kunci ini.', { kind: 'model' });
      if (k.tier === 'free' && !freeOk(k.provider, model)) throw new AiError('Model ini tidak bisa di paket gratis.', { kind: 'model' });
      const raw = await secretOf(id);
      try { await generate(fetchFn, { provider: k.provider, key: raw, model, prompt: 'Balas OK.', maxTokens: 16 }); } catch (e) {
        if (e.kind !== 'quota') throw e;
      }
      await store.updateKey(id, { model, model_manual: true });
      await autoAssign();
      return { model };
    },

    /** Switch "Atur otomatis" on again: forget manual picks and assign everything. */
    async resetSteps() {
      for (const s of await store.listSteps()) if (s.manual) await store.updateStep(s.id, { manual: false });
      return autoAssign({ force: true });
    },

    autoAssign,

    /**
     * Run a step: main key (a free one also with its spare model), then only that step's backup key.
     * input: { system, prompt, images, json, maxTokens, until } (until = ms; every try ends before it) → { text, key, model, backup }
     */
    async run(stepId, { until = Infinity, ...input }) {
      const [steps, keys] = await Promise.all([store.listSteps(), store.listKeys()]);
      const step = steps.find((s) => s.id === stepId);
      if (!step) throw new AiError('Langkah tidak dikenal.', { kind: 'other' });
      const tries = [[step.main_key, false], [step.backup_key, true]].filter(([id]) => id);
      if (!tries.length) throw new AiError('Langkah "' + step.name + '" belum punya kunci.', { kind: 'other' });
      const errors = [];
      for (const [id, backup] of tries) {
        const k = keys.find((x) => x.id === id);
        const t0 = Date.now();
        if (!k || k.status !== 'ready' || !k.model) {
          const why = !k ? 'kunci hilang' : k.status === 'paused' ? 'kunci jeda' : 'kunci belum siap';
          errors.push((k?.label || '?') + ': ' + why);
          await store.logUsage({ key_id: k?.id || null, step_id: stepId, ok: false, backup, error: why });
          continue;
        }
        const spare = spareModel(k);
        for (const model of [k.model, spare].filter(Boolean)) {
          const t1 = Date.now(), left = until - t1;
          if (left < 5000) break;
          try {
            const r = await generate(fetchFn, { provider: k.provider, key: await secretOf(k.id), model, timeoutMs: Math.min(left, spare && model !== spare ? 30000 : 60000), ...input });
            await store.logUsage({ key_id: k.id, step_id: stepId, ok: true, backup, tokens_in: r.tokensIn, tokens_out: r.tokensOut, ms: Date.now() - t1 });
            return { text: r.text, key: k.label, model, backup };
          } catch (e) {
            const again = model !== spare && spare && (e.kind === 'net' || e.kind === 'quota' || e.status >= 500);
            if (!again) errors.push(k.label + ': ' + e.message);
            await store.logUsage({ key_id: k.id, step_id: stepId, ok: false, backup, ms: Date.now() - t1, error: (model === k.model ? '' : model + ': ') + e.message.slice(0, 260) });
            if (e.kind === 'invalid') await store.updateKey(k.id, { status: 'error', note: e.message });
            if (e.kind === 'billing') { try { await check(k, await secretOf(k.id)); await autoAssign(); } catch { /* next daily check */ } }
            if (!again) break;
          }
        }
      }
      throw new AiError(errors.join(' · ') || 'AI terlalu lama. Coba lagi.', { kind: 'other' });
    },
  };
}

module.exports = { makeEngine, aiName, PROVIDERS, AiError, detectProvider, cleanKey, listModels, chatModels, candidates, spareModel, detectTier, modelClass, hasVision, freeOk, classify, generate, geminiThink, encrypt, decrypt, sha256, nextLabel, settleStatus, classNeeded, assign };

'use strict';
// Fake AIs for the XNK Konten writer: Gemini and Groq with paid, free, refused and failing keys. No network.
const GEM = (n) => 'AIza' + 'x'.repeat(34) + n;
const GROQ = (n) => 'gsk_' + 'y'.repeat(39) + n;

// ── fake AIs ────────────────────────────────────────────────────────────────
// world[key] = { tier: 'paid'|'free', invalid?, down? } ; calls are recorded.
function fakeAi(world, answer) {
  const calls = [];
  const say = (body, model) => (answer && answer(JSON.stringify(body), model)) || 'Halo dari ' + model;
  const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  const fn = async (url, init = {}) => {
    const h = init.headers || {};
    const qk = new URL(url).searchParams.get('key');
    const key = h['x-goog-api-key'] || qk || (h.authorization || '').replace('Bearer ', '');
    const how = h['x-goog-api-key'] ? 'header' : qk ? 'query' : 'bearer';
    const w = world[key] || { invalid: true };
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, key, body: init.body || '', model: body?.model || (/models\/([^:]+):/.exec(url) || [])[1] });
    if (w.down) throw new TypeError('fetch failed');
    if (url.includes('generativelanguage/v1beta/openai') || url.includes('googleapis.com/v1beta/openai')) {
      if (w.invalid || w.openai === false) return json(401, { error: { message: 'bad' } });
      calls.at(-1).route = 'openai';
      if (url.endsWith('/models')) return json(200, { data: ['models/gemini-3.5-flash', 'models/gemini-3.1-pro-preview'].map((id) => ({ id })) });
      if (w.tier === 'free' && /pro/.test(body.model)) return json(429, { error: { message: 'free_tier limit: 0' } });
      return json(200, { choices: [{ message: { content: say(body, body.model) } }], usage: { prompt_tokens: 4, completion_tokens: 2 } });
    }
    if (url.includes('generativelanguage')) {
      if (w.refuse?.includes(how)) return json(401, { error: { code: 401, status: 'UNAUTHENTICATED', details: [{ reason: 'ACCESS_TOKEN_TYPE_UNSUPPORTED' }] } });
      if (w.invalid) return json(400, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
      if (new URL(url).pathname.endsWith('/models')) {
        return json(200, { models: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3.1-pro-preview', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-preview-tts', 'text-embedding-004']
          .map((m) => ({ name: 'models/' + m, supportedGenerationMethods: m.includes('embedding') ? ['embedContent'] : ['generateContent'] })) });
      }
      const model = /models\/([^:]+):/.exec(url)[1];
      if (w.tier === 'free' && /3\.\d+-pro/.test(model)) return json(429, { error: { message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0' } });
      if (w.fail?.includes(model)) return json(503, { error: { message: 'overloaded' } });
      return json(200, { candidates: [{ content: { parts: [{ text: say(body, model) }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } });
    }
    if (url.includes('api.groq.com')) {
      if (w.invalid) return json(401, { error: { message: 'Invalid API Key' } });
      if (url.endsWith('/models')) return json(200, { data: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'whisper-large-v3', 'meta-llama/llama-4-scout-17b-16e-instruct'].map((id) => ({ id })) });
      if (w.fail?.includes(body.model)) return json(429, { error: { message: 'Rate limit reached' } });
      return json(200, { choices: [{ message: { content: say(body, body.model) } }], usage: { prompt_tokens: 4, completion_tokens: 2 } },
        { 'x-ratelimit-limit-requests': w.tier === 'paid' ? '500000' : '1000' });
    }
    return json(404, {});
  };
  fn.calls = calls;
  return fn;
}

module.exports = { fakeAi, GEM, GROQ };

// Phase V (T-3177): UrlFetchApp requests made for real by the engine (XNK HQ only, engine option fetchBuilds).
// google.js hands over { method, payload, contentType, headers, followRedirects } (fetchKey's opts); this turns them
// into one fetch() and answers { code, text, headers } the way UrlFetchApp reports them.
// Runs in Node and Deno (fetch is passed in, so tests use a fake).
'use strict';

const TIMEOUT_MS = 60000;   // Apps Script's UrlFetchApp gives up after about 60 s too
const MAX_TEXT = 5 * 1024 * 1024;

function init(opts) {
  const o = opts || {};
  const method = String(o.method || 'get').toUpperCase();
  const headers = {};
  Object.keys(o.headers || {}).forEach(k => { headers[k] = String(o.headers[k]); });
  const out = { method, headers, redirect: o.followRedirects === false ? 'manual' : 'follow' };
  if (method !== 'GET' && method !== 'HEAD' && o.payload != null && o.payload !== '') {
    out.body = String(o.payload);
    if (!Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) headers['content-type'] = o.contentType || 'application/x-www-form-urlencoded';
  }
  return out;
}

function createFetch(fetchImpl, opts) {
  const f = fetchImpl || globalThis.fetch;
  const timeout = (opts && opts.timeoutMs) || TIMEOUT_MS;
  return async function (url, o) {
    if (!/^https:\/\//.test(String(url))) throw new Error('Hanya alamat https.');
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeout) : null;
    try {
      const res = await f(String(url), Object.assign(init(o), ctl ? { signal: ctl.signal } : {}));
      const headers = {};
      if (res.headers && typeof res.headers.forEach === 'function') res.headers.forEach((v, k) => { headers[k] = v; });
      // UrlFetchApp names the redirect header Location; keep both spellings for the code that reads either.
      if (headers.location && !headers.Location) headers.Location = headers.location;
      let text = await res.text();
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
      return { code: res.status, text, headers };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

module.exports = { init, createFetch, TIMEOUT_MS };

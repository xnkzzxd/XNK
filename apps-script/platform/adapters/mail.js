// Phase V (T-3123): email for the new engine through Resend (owner's choice, D40). Apps Script used MailApp.
// The API key comes from the function's environment (RESEND_API_KEY, set by the owner in Supabase), never from code.
// From address: XNK_MAIL_FROM (e.g. "XNK <notif@xnkcoach.id>" once that domain is verified in Resend).
// Runs in Node and Deno (fetch only).
'use strict';

const API = 'https://api.resend.com/emails';
const okAddr = s => /^[^\s@<>,;"]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(String(s).trim());

/** The code writes "a@x.id, b@y.id" like MailApp; Resend wants a list. Bad addresses are dropped. */
function recipients(to) {
  return String(to || '').split(',').map(x => x.trim()).filter(okAddr).slice(0, 50);
}

function createResendMail(opts) {
  const key = opts && opts.key;
  const from = (opts && opts.from) || 'XNK <onboarding@resend.dev>';
  const f = (opts && opts.fetch) || ((...a) => fetch(...a));
  if (!key) throw new Error('mail: key missing');
  /** msg = { to, subject, html, text, name, replyTo } from google.js. Returns 'ok' or throws. */
  async function send(msg) {
    const to = recipients(msg.to);
    if (!to.length) throw new Error('mail: no valid recipient');
    const body = { from: msg.name ? from.replace(/^[^<]*</, msg.name.replace(/[<>"]/g, '') + ' <') : from, to, subject: String(msg.subject).slice(0, 250) };
    if (msg.html) body.html = msg.html;
    if (msg.text || !msg.html) body.text = msg.text || '';
    if (msg.replyTo && okAddr(msg.replyTo)) body.reply_to = msg.replyTo;
    const r = await f(API, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const t = await r.text().catch(() => '');
    if (!r.ok) throw new Error('mail: ' + r.status + ' ' + t.slice(0, 200));
    return 'ok';
  }
  return { send, recipients };
}

module.exports = { createResendMail, recipients };

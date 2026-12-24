// Talking to Claude. One question, two ways to get there: inside claude.ai it uses the capability the page is given;
// in the live app it goes through your own private Supabase function, so the Claude key never touches a phone.
import { api, apiKey, hasDatabase, token, online, net, renew } from './sync.js';

let sampler;
async function inside() { if (sampler !== undefined) return sampler; try { sampler = globalThis.claude?.use ? await Promise.race([globalThis.claude.use('sample'), new Promise((ok) => setTimeout(() => ok(null), 20000))]) : null; } catch { sampler = null; } return sampler; }
const fail = (code, m) => Object.assign(new Error(m || code), { code });
/** msgs: [{ me: true, text }], pics: data URLs that belong to message number picAt. Returns { text, sources, cut }. */
export async function ask(system, msgs, o = {}) {
  const ctrl = o.ctrl || new AbortController(), s = await inside();
  if (s) {
    let lim = {}; try { lim = await s.limits(); } catch { /* use the basics */ }
    const opt = { signal: ctrl.signal, cache: false, modelTier: 'complex', onText: ({ text }) => o.onText?.(text) }; if (o.pics?.length && lim.images) opt.images = await Promise.all(o.pics.map(async (u) => (await fetch(u)).blob())); if (o.search && lim.webSearch) opt.webSearch = true;
    const r = await s(msgs.map((m, i) => ({ role: m.me ? 'user' : 'assistant', content: (i === 0 ? `${system}\n\n---\n\n` : '') + m.text })), opt); return { text: r.text, sources: r.sources || [], cut: !!r.truncated };
  }
  if (!hasDatabase) throw fail('setup'); if (!online() || !token()) throw fail('offline'); if (net.state !== 'on') throw fail('offline');
  const at = o.picAt ?? msgs.length - 1, body = JSON.stringify({ system, search: !!o.search, messages: msgs.map((m, i) => ({ role: m.me ? 'user' : 'assistant', content: i === at && o.pics?.length ? [...o.pics.map((u) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: u.split(',')[1] } })), { type: 'text', text: m.text }] : m.text })) });
  const call = () => fetch(api('/functions/v1/expert'), { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', apikey: apiKey, authorization: `Bearer ${token()}` }, body });
  let r = await call(); if (r.status === 401 && (await renew())) r = await call(); if (r.status === 404) throw fail('setup');
  if (!r.ok || !r.body) { const e = await r.json().catch(() => ({})); throw fail(e.code || 'failed', e.error || `The Expert didn't answer (${r.status}).`); }
  const read = r.body.getReader(), dec = new TextDecoder(), sources = []; let buf = '', text = '', done = false, cut = false;
  const line = (l) => { if (!l.trim()) return; let e; try { e = JSON.parse(l); } catch { return; } if (e.t === 'text') { text += e.v; o.onText?.(text); } else if (e.t === 'search') o.onStatus?.(`Looking up ${e.v}`); else if (e.t === 'src') { if (/^https?:/.test(e.url) && !sources.some((x) => x.url === e.url)) sources.push({ url: e.url, title: e.title }); } else if (e.t === 'done') { done = true; cut = e.stop === 'max_tokens'; } else if (e.t === 'err') throw fail(e.code || 'failed', e.m); };
  for (;;) { const { value, done: end } = await read.read(); if (end) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } } line(buf);
  if (!done && !text) throw fail('failed', 'The connection dropped before an answer came back. Try again.'); return { text, sources, cut: cut || !done };
}
export const explain = (e) => ({ offline: 'You need signal to ask the Expert. Your field notes still work without it.', not_granted: 'Claude needs your OK to answer here. Ask again and tap Allow.', rate_limited: 'Too many questions at once. Give it a minute and try again.', no_key: 'The Claude key isn\'t set up yet.', setup: 'The Expert isn\'t set up yet.' }[e.code] || (/fetch|network|load failed/i.test(e.message || '') ? 'You need signal to ask the Expert. Your field notes still work without it.' : e.message || 'Something went wrong. Try again.'));
/** Pulls the first JSON object out of a reply. */
export function readJson(t) { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } }

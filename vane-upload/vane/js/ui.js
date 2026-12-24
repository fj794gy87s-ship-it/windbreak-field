// Pieces used on more than one screen.
import { html, raw, esc, ico, calm, on, does, openSheet, closeSheet, toast, options } from './view.js';
import { get, all, edit, practicing, of } from './store.js';
import { cfg, person, customer, stateOf, money, days, isOpen, crew, openPunch, isMember, linesTotal, creditMode } from './rules.js';
import { plural, initials, fmtDay, fmtTime, SHORT, usdx, today, clock, hours, setPath, digits, isIOS, num, addDays } from './util.js';
import { me, setMe, locked } from './me.js';

export const go = (h) => { if (location.hash === h) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h; };
does({ go: (el) => { closeSheet(); go(el.dataset.to); } });
/** Per-screen choices like the picked day or filter. They last while the app is open. */
export const ui = { day: today(), jobTab: {}, filter: 'open', q: '', cat: '', eta: 20 };

// ---- small marks ----
export const face = (id, cls = '') => { const p = person(id), c = [...String(id || 'x')].reduce((a, x) => (a * 31 + x.charCodeAt(0)) >>> 0, 7) % 6; return html`<span class="face f${c} ${cls}" aria-hidden="true">${id ? initials(p.name) : '–'}</span>`; };
export const state = (j) => { const s = stateOf(j); return html`<span class="state ${s.tone}">${s.label}</span>`; };
export const empty = (title, text, btn) => html`<div class="empty"><b>${title}</b><p>${text}</p>${btn}</div>`;
export const link = (to, label, cls = '') => html`<a class="btn ${cls}" href="${to}">${label}</a>`;
export const seg = (name, val, list, label) => html`<div class="seg" role="group" aria-label="${label || name}">${list.map(([v, l]) => html`<button type="button" class="${val === v ? 'on' : ''}" aria-pressed="${val === v ? 'true' : 'false'}" data-do="${name}" data-v="${v}">${l}</button>`)}</div>`;
export const row = (to, title, sub, right, lead) => html`<a class="row" href="${to}">${lead}<span class="grow"><b>${title}</b>${sub && html`<small>${sub}</small>`}</span>${right && html`<span class="right">${right}</span>`}${ico('fwd')}</a>`;
/** Numbers lit from behind, like the display on a mini split. */
export const lit = (text, cls = '') => html`<span class="lit ${cls}">${text}</span>`;
export const season = () => { const m = new Date().getMonth(); return m >= 4 && m <= 8 ? 'cool' : 'heat'; };

// ---- places, calls and maps ----
export const place = (c) => [c.address, c.city].filter(Boolean).join(', ');
export const mapUrl = (c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place(c))}`;
export const routeUrl = (cs) => { const s = cs.map(place).filter(Boolean).slice(0, 10); return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s[s.length - 1] || '')}${s.length > 1 ? `&waypoints=${encodeURIComponent(s.slice(0, -1).join('|'))}` : ''}`; };
export const tel = (p) => `tel:${String(p || '').replace(/[^\d+]/g, '')}`;
export const windowOf = (j) => { if (!j.time) return ''; const w = num(j.win); if (!w) return fmtTime(j.time); const [h, m] = j.time.split(':').map(Number), e = `${String((h + w) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`, a = fmtTime(j.time), b = fmtTime(e); return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`; };
export const whatOn = (j) => j.summary || j.type;

/** One job in a list. */
export function jobRow(j, o = {}) {
  const c = customer(j.customer), m = money(j), t = windowOf(j);
  return html`<a class="jobrow" href="#/job/${j.id}" data-key="jr-${o.key || ''}${j.id}">
    <span class="when">${o.date && j.date ? html`<b>${fmtDay(j.date, SHORT)}</b>` : t ? html`<b>${fmtTime(j.time).replace(/:00/, '')}</b>` : html`<b class="any">Any</b>`}${o.tech && j.tech ? face(j.tech, 'xs') : ''}</span>
    <span class="grow"><b>${c.name}</b><small>${whatOn(j)}</small><span class="meta">${state(j)}<span>${j.type} #${j.num}</span>${days(j) > 1 && html`<span>${days(j)} days</span>`}</span></span>
    ${m.total > 0 && html`<span class="right num">${usdx(isOpen(j) || m.bal <= 0.004 ? m.total : m.bal)}</span>`}</a>`;
}

// ---- the head unit: the time clock, drawn as a mini split. The louver opens and moves air while you're on the clock. ----
export function unit(big = true) {
  const m = me(), p = m && openPunch(m.id), j = p?.job && get('jobs', p.job), mode = season();
  return html`<section class="unit ${p ? 'run' : 'idle'} ${mode} ${big ? '' : 'small'}" aria-label="Time clock">
    <div class="shell"><div class="say"><b>${p ? (j ? customer(j.customer).name : 'On the clock') : m ? 'Clocked out' : 'Who\'s working?'}</b><small>${p ? `Since ${new Date(p.in).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : m ? 'Worked today' : 'Pick your name to start'}</small></div>
      <span class="lit clock" ${raw(p ? `data-since="${Date.parse(p.in)}" data-keep data-key="run-${String(p.id).replace(/[^\w-]/g, '')}"` : 'data-key="off"')}>${p ? clock(Date.now() - Date.parse(p.in)) : clock(m ? hoursToday(m.id) * 36e5 : 0)}</span>
      <i class="slot"><i class="vane"></i></i></div>
    <svg class="air" viewBox="0 0 360 60" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => html`<path d="M${36 + i * 48} 0c${-6 + i * 2} 18 ${6 + i * 1.5} 30 ${-16 + i * 5.4} 60"/>`)}</svg>
    <div class="unitbtns">${!m ? html`<button type="button" class="btn main" data-do="pickMe">Pick your name</button>` : p ? html`<button type="button" class="btn" data-do="switchJob">Switch job</button><button type="button" class="btn main" data-do="clockOut">Clock out</button>` : html`<button type="button" class="btn main" data-do="clockIn">Clock in</button>`}</div></section>`;
}
const hoursToday = (id) => of('punches', 'tech', id).filter((p) => new Date(p.in).toDateString() === new Date().toDateString()).reduce((a, p) => a + hours(p), 0);
export function tick() { for (const el of document.querySelectorAll('[data-since]')) { const t = clock(Date.now() - +el.dataset.since); if (el.textContent !== t) el.textContent = t; } }

/** The line at the top of a screen. While you're on the clock, the running time shows here on every page. */
export function topLine(title, o = {}) {
  const p = !o.plain && me() && openPunch(me().id);
  return html`<header class="top ${o.back ? 'sub' : ''}">${o.back && html`<a class="round" href="${o.back}" aria-label="Back">${ico('back')}</a>`}<h1>${title}</h1>${o.right}${p ? html`<a class="livechip unit run ${season()}" href="#/hours" aria-label="Your hours. You're on the clock." data-key="chip-${p.id}"><span class="lit" data-since="${Date.parse(p.in)}" data-keep>${clock(Date.now() - Date.parse(p.in))}</span></a>` : ''}</header>`;
}
export const paintBar = () => { document.querySelector('meta[name=theme-color]').content = document.documentElement.dataset.theme === 'dark' ? '#050708' : '#e6ebee'; };

// ---- picking a person ----
does({
  pickMe: () => { const c = crew(); if (locked()) return toast(`You're signed in as ${me().name}`); openSheet(() => ({ title: 'Who\'s using the app?', body: c.length ? html`<div class="plate list">${c.map((t) => html`<button type="button" class="row" data-do="iAm" data-id="${t.id}">${face(t.id)}<span class="grow"><b>${t.name}</b><small>${t.role}</small></span>${me()?.id === t.id ? ico('ok') : ''}</button>`)}</div>` : empty('No team yet', 'Add yourself first, then everyone else.', link('#/setup/team', 'Add your team', 'main')) })); },
  iAm: (el) => { setMe(el.dataset.id); closeSheet(); },
});

// ---- fields tied straight to a record: <input data-bind="jobs|id|lines.#rowid.qty"> ----
export const bind = (kind, id, path) => raw(`data-bind="${esc(`${kind}|${id}|${path}`)}"`);
export const after = {}; // extra work once a certain field changes, by kind
on['change:bind'] = (el) => {
  const [kind, id, path] = el.dataset.bind.split('|'); let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type === 'number') { v = el.value === '' ? '' : +el.value; if (v !== '' && !Number.isFinite(v)) v = ''; if (v !== '') v = Math.max(-1e7, Math.min(1e7, v)); if (v !== '' && el.min !== '') v = Math.max(+el.min, v); if (v !== '' && el.max !== '') v = Math.min(+el.max, v); } else if (typeof v === 'string' && el.type !== 'password') v = v.trim();
  el._v = undefined; el._dirty = false; let lost = false;
  const o = edit(kind, id, (r) => { const parts = []; let t = r; for (const k of path.split('.')) { let key = k; if (k[0] === '#') { key = Array.isArray(t) ? t.findIndex((x) => x?.id === k.slice(1)) : -1; if (key < 0) { lost = true; return; } } parts.push(key); t = t?.[key]; } setPath(r, parts.join('.'), v); after[kind]?.(r, path, v); });
  if (!o || lost) toast('That was removed on another phone', { bad: true });
};
/** Asks before throwing away what someone typed is overkill; every delete gets an Undo instead. */
export const undoable = (text, undo) => toast(text, { act: 'Undo', run: undo });

// ---- files out ----
export async function saveFile(name, data) {
  const type = /\.json$/.test(name) ? 'application/json' : /\.csv$/.test(name) ? 'text/csv' : 'text/html', blob = new Blob([data], { type });
  try { const d = globalThis.claude?.use ? await globalThis.claude.use('downloads') : null; if (d) { await d.save({ filename: name, data }); return true; } } catch { /* fall through to the phone's own way */ }
  try { const f = new File([blob], name, { type }); if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; } } catch (e) { if (e?.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); return true;
}
export async function copy(text, ok = 'Copied') { try { await navigator.clipboard.writeText(text); toast(ok); return true; } catch { const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let y = false; try { y = document.execCommand('copy'); } catch { /* no */ } a.remove(); toast(y ? ok : 'Copying isn\'t allowed here', { bad: !y }); return y; } }
export const csv = (rows) => rows.map((r) => r.map((v) => { let s = String(v ?? ''); if (/^[=+@\t\r]/.test(s) || /^-[^\d.]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n');
export const inFrame = () => { try { return window.self !== window.top || /claude/.test(location.hostname); } catch { return true; } };
export { html, plural, isMember, linesTotal, creditMode, digits, isIOS, practicing, options, cfg, all, addDays, calm };

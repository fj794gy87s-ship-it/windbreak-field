// The drawing layer. Two rules make most page bugs impossible:
// 1. html`` escapes every value that goes in, so a customer's name can never become code.
// 2. morph() updates the page in place instead of replacing it, so typing, focus, scroll and taps survive a redraw.

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const raw = (s) => new Safe(String(s ?? ''));
const out = (v) => (v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v));
export const html = (parts, ...vals) => { let s = parts[0]; for (let i = 0; i < vals.length; i++) s += out(vals[i]) + parts[i + 1]; return new Safe(s); };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Options for a <select>. list: ['A', ['value', 'Label'], ...] */
export const options = (list, val, blank) => html`${blank != null && html`<option value="">${blank}</option>`}${list.map((x) => { const [v, l] = Array.isArray(x) ? x : [x, x]; return String(v) === String(val ?? '') ? html`<option value="${v}" selected>${l}</option>` : html`<option value="${v}">${l}</option>`; })}`;

// ---- morph ----
const keyOf = (n) => (n.nodeType === 1 ? n.dataset.key || n.id || null : null);
function field(el, from) {
  // Only touch a field when the app's own value for it changed. What someone is typing is theirs.
  const t = el.tagName;
  if (t === 'INPUT') {
    if (el.type === 'file') return;
    if (el.type === 'checkbox' || el.type === 'radio') { const c = from.hasAttribute('checked'); if (el._v !== c) { el._v = c; el.checked = c; } return; }
    const v = from.getAttribute('value') ?? ''; if (el._v !== v) { el._v = v; if (el.value !== v && !(el === document.activeElement && el._dirty)) el.value = v; }
  } else if (t === 'TEXTAREA') { const v = from.textContent; if (el._v !== v) { el._v = v; if (el.value !== v && !(el === document.activeElement && el._dirty)) el.value = v; } }
  else if (t === 'SELECT') { const o = [...from.options].find((x) => x.hasAttribute('selected')) || from.options[0]; const v = o ? o.value : ''; if (el._v !== v) { el._v = v; el.value = v; } }
}
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.hasAttribute('data-keep')) return; // drawn by script (canvas, live text)
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === 'src' && a.dataset.img) && !(name === 'open' && a.tagName === 'DETAILS') && !(name === 'style' && a.dataset.style)) a.removeAttribute(name);
  if (a.tagName !== 'TEXTAREA') kids(a, b);
  field(a, b);
}
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/, sig = (el) => [el.tagName, el.id, el.name, ...Object.keys(el.dataset).filter((k) => !k.startsWith('v')).sort().map((k) => k + el.dataset[k])].join('|');
/** The part of the page being typed in is matched first and never moved, or a phone's keyboard would drop when something above it comes or goes. */
function typing(a, b) {
  const act = document.activeElement; if (!act || act === a || !FIELD.test(act.tagName) || !a.contains(act)) return null;
  let here = act; while (here.parentNode !== a) here = here.parentNode; const s = sig(act), k = keyOf(here), fits = (n) => n.nodeName === here.nodeName && keyOf(n) === k && (sig(n) === s || [...n.querySelectorAll(act.tagName)].some((x) => sig(x) === s));
  const want = [...b.children].find(fits); return want ? { here, want } : null;
}
function kids(a, b) {
  const keyed = new Map(); for (const n of a.childNodes) { const k = keyOf(n); if (k) keyed.set(k, n); }
  const held = typing(a, b), mine = held?.here; if (held) keyed.delete(keyOf(mine));
  let cur = a.firstChild;
  for (const want of [...b.childNodes]) {
    const k = keyOf(want); let hit = null;
    if (want === held?.want) { const after = mine.nextSibling; while (cur && cur !== mine) { const n = cur.nextSibling; a.insertBefore(cur, after); cur = n; } hit = cur = mine; }
    else if (k) { const m = keyed.get(k); if (m && m.nodeName === want.nodeName) { hit = m; keyed.delete(k); } }
    else { let c = cur; while (c && (keyOf(c) || c === mine)) c = c.nextSibling; if (c && c.nodeName === want.nodeName) hit = c; }
    if (hit) { if (hit !== cur) a.insertBefore(hit, cur); else cur = cur.nextSibling; patch(hit, want); }
    else { a.insertBefore(want, cur); init(want); }
  }
  while (cur) { const n = cur.nextSibling; cur.remove(); cur = n; }
}
function init(n) { if (n.nodeType !== 1) return; for (const el of [n, ...n.querySelectorAll('input,textarea,select')]) if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { if (el.type === 'checkbox' || el.type === 'radio') el._v = el.hasAttribute('checked'); else if (el.type !== 'file') el._v = el.value; } }
export function morph(el, content) { const t = document.createElement('template'); t.innerHTML = String(content); kids(el, t.content); }
/** After the app cleans up what was typed (a negative quantity, say), show the cleaned value. */
export const refreshField = (el) => { el._dirty = false; el._v = undefined; };

// ---- actions: <button data-do="name" data-id="..."> runs on.name(element, event) ----
export const on = {};
export const does = (o) => Object.assign(on, o);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]'); if (!el || el.disabled) return;
  const f = on[el.dataset.do]; if (!f) return;
  if (el.tagName === 'A') e.preventDefault();
  f(el, e);
});
document.addEventListener('input', (e) => { e.target._dirty = true; const f = on['input:' + e.target.dataset.live]; f?.(e.target, e); }, true);
document.addEventListener('change', (e) => { const el = e.target, f = on['change:' + (el.dataset.change || (el.dataset.bind ? 'bind' : ''))]; f?.(el, e); el._dirty = false; });
document.addEventListener('focusout', (e) => { e.target._dirty = false; });

// ---- messages ----
let toastT = 0;
export function toast(text, o = {}) {
  const box = $('#toast'), d = document.createElement('div'); d.className = o.bad ? 'bad' : ''; d.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (o.act) d.append(Object.assign(document.createElement('button'), { type: 'button', textContent: o.act, onclick: () => { box.replaceChildren(); o.run(); } }));
  box.replaceChildren(d); clearTimeout(toastT); toastT = setTimeout(() => box.replaceChildren(), o.bad || o.act ? 6500 : 2800);
}
export const oops = (text) => toast(text, { bad: true });

// ---- sheets: a panel that slides up. The draw function runs again whenever data changes, so sheets are never stale. ----
let sheet = null, opener = null;
export const sheetData = () => sheet?.data;
export const sheetEl = () => $('#sheet .panel');
export function openSheet(draw, o = {}) {
  const root = $('#sheet'); if (!sheet) opener = document.activeElement;
  sheet = { draw, data: o.data || {}, kind: o.kind || '', onClose: o.onClose, page: location.hash };
  root.hidden = false; root.className = sheet.kind; root.replaceChildren(); document.documentElement.classList.add('locked');
  drawSheet(); const p = sheetEl(); const f = $('[autofocus]', root); if (f && matchMedia('(hover:hover)').matches) f.focus(); else p?.focus({ preventScroll: true });
  o.ready?.(p);
}
export function drawSheet() {
  if (!sheet) return; const s = sheet.draw(sheet.data);
  morph($('#sheet'), html`<div class="panel" role="dialog" aria-modal="true" aria-label="${s.title}" tabindex="-1" data-key="panel">
    <header><h2>${s.title}</h2><button type="button" class="round" data-do="closeSheet" aria-label="Close">${ico('x')}</button></header>
    <div class="inside">${s.body}</div>${s.foot && html`<footer>${s.foot}</footer>`}</div>`);
}
export function closeSheet() {
  if (!sheet) return; const s = sheet; sheet = null; const root = $('#sheet'); root.hidden = true; root.replaceChildren(); document.documentElement.classList.remove('locked');
  s.onClose?.(); try { if (opener?.isConnected && !/^(INPUT|TEXTAREA|SELECT)$/.test(opener.tagName)) opener.focus({ preventScroll: true }); } catch { /* gone */ } opener = null;
}
does({ closeSheet });
/** Moving to another page closes a panel, unless the panel was opened for that page. */
export const leaveSheet = () => { if (sheet && sheet.page !== location.hash) closeSheet(); };
document.addEventListener('pointerdown', (e) => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Tab' && sheet) {
    const f = $$('button,a[href],input:not([type=hidden]),select,textarea', $('#sheet')).filter((x) => !x.disabled && x.offsetParent); if (!f.length) return;
    const a = document.activeElement, inside = $('#sheet').contains(a);
    if (e.shiftKey ? a === f[0] || !inside || a === sheetEl() : a === f[f.length - 1] || !inside) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
  }
});
/** Reads every named field in the open sheet. */
export function formData(root = $('#sheet')) { const o = {}; for (const e of $$('[name]', root)) o[e.name] = e.type === 'checkbox' ? e.checked : e.type === 'number' ? (e.value === '' ? '' : +e.value) : e.value.trim(); return o; }
export const ask = (title, text, yes, run, o = {}) => openSheet(() => ({ title, body: html`<p class="lead">${text}</p>`, foot: html`<button type="button" class="btn" data-do="closeSheet">${o.no || 'Cancel'}</button><button type="button" class="btn ${o.hot ? 'hot' : 'main'}" data-do="askYes">${yes}</button>` }), { data: { run } });
does({ askYes: () => { const r = sheet?.data.run; closeSheet(); r?.(); } });

// ---- icons: one 24px line set ----
const P = {
  x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', ok: 'M5 12.5l4.5 4.5L19 7', bang: 'M12 5v9M12 18.6v.1', more: 'M5 12h.01M12 12h.01M19 12h.01',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', jobs: 'M4 6.5h16M4 12h16M4 17.5h10', tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01', shop: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6', spark: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9zM19 16.5v4M17 18.5h4',
  pin: 'M12 21.5s7-6.2 7-11.8a7 7 0 10-14 0c0 5.6 7 11.8 7 11.8zM12 12.2a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2z', call: 'M21 16.6v3a1.9 1.9 0 01-2.1 1.9A18.5 18.5 0 012.6 5.1 1.9 1.9 0 014.5 3h3a1.9 1.9 0 011.9 1.6l.6 2.7a1.9 1.9 0 01-.5 1.9L8.3 10.4a15 15 0 005.4 5.4l1.2-1.2a1.9 1.9 0 011.9-.5l2.7.6a1.9 1.9 0 011.5 1.9z', msg: 'M21 11.5a8.5 8.5 0 01-12.3 7.6L3.5 20.5l1.4-5.1A8.5 8.5 0 1121 11.5z', mail: 'M3 6h18v12H3zM3.5 6.5L12 13l8.5-6.5',
  cam: 'M4 8h3l1.8-2.5h6.4L17 8h3v11H4zM12 16.7a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z', doc: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h4', card: 'M3 6h18v12H3zM3 10h18M7 14.5h3', search: 'M10.8 17.6a6.8 6.8 0 100-13.6 6.8 6.8 0 000 13.6zM20 20l-4.3-4.3', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z', play: 'M8 5l11 7-11 7z', stop: 'M7 7h10v10H7z',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', people: 'M9 11.5a3.7 3.7 0 100-7.4 3.7 3.7 0 000 7.4zM2.5 20c0-3.8 2.7-6 6.5-6s6.5 2.2 6.5 6M16 4.5a3.5 3.5 0 010 6.7M18.5 14.3c1.9.8 3 2.6 3 5.2', cal: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', gauge: 'M4.5 17a8.5 8.5 0 1115 0M12 14l4-5M12 14.1v.1', home: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5', gear: 'M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM19 12c0-.6-.1-1.2-.2-1.7l2-1.5-2-3.4-2.3.9a7 7 0 00-2.9-1.7L13.2 2h-3.9', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 100-6 3 3 0 000 6z', out: 'M14 4h6v16h-6M10 8l-4 4 4 4M6 12h9', book: 'M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12', clip: 'M9 4h6v3H9zM15 5.5h3V21H6V5.5h3M9 13l2 2 4-4',
};
Object.assign(P, { pen: 'M4 20l1-4.5L16.5 4a2 2 0 012.8 0l.7.7a2 2 0 010 2.8L8.5 19zM14.5 6l3.5 3.5', time: 'M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 7.5V12l3 2', chart: 'M5 20v-7M12 20V5M19 20v-11' });
P.gear = 'M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM12 2.8v2.7M12 18.5v2.7M21.2 12h-2.7M5.5 12H2.8M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9M18.5 18.5l-1.9-1.9M7.4 7.4L5.5 5.5';
export const ico = (n) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n] || P.more}"/></svg>`);

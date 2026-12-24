// Signing in, and the first time the app is opened.
import { html, does, $, toast, oops } from '../view.js';
import { practicing, put, Real } from '../store.js';
import { crew } from '../rules.js';
import { net, signIn, hasDatabase, oldRecords } from '../sync.js';
import { setMe } from '../me.js';
import { convert, fromRows, bringIn, readBackup } from '../bring.js';
import { uid, plural } from '../util.js';
import { mark } from '../mark.js';
import { go } from '../ui.js';

export const screens = {};
let step = '', note = '', busy = false;
const brand = html`<div class="brand">${mark()}<b>Vane</b></div>`;

/** The page to show instead of the app, or nothing when the app is ready to use. */
export function gate() {
  if (practicing) return null;
  if (net.state === 'starting') return html`<div class="gate">${brand}<p class="mute">Opening…</p></div>`;
  if (net.state === 'signedout') return html`<div class="gate"><h1 hidden>Sign in</h1>${brand}<form class="plate" data-form="signin"><label class="f">Email<input name="email" type="email" autocomplete="username" autocapitalize="none" value="${net.email}"></label><label class="f">Password<input name="password" type="password" autocomplete="current-password"></label>
    ${(note || net.problem) && html`<p class="note hot" role="alert">${note || net.problem}</p>`}<button class="btn main wide" ${busy && 'disabled'}>${busy ? 'Signing in…' : 'Sign in'}</button><p class="small mute">No sign-in yet? Ask the owner to add you.</p></form><button type="button" class="btn bare" data-do="enterPractice">Look around the practice shop</button></div>`;
  if (crew().length || /^#\/setup\/database/.test(location.hash)) return null;
  if (!net.loaded && hasDatabase) return html`<div class="gate">${brand}<p class="mute">Getting your records…</p></div>`;
  return firstRun();
}
const oldHere = () => { try { const o = JSON.parse(localStorage.getItem('wb-field-v1') || 'null'); return o?.jobs?.length || o?.customers?.length ? o : null; } catch { return null; } };
function firstRun() {
  if (step === 'new') return html`<div class="gate"><h1>Your shop</h1><form class="plate" data-form="newshop"><label class="f">Company name<input name="company" autocomplete="organization"></label><label class="f">Company phone<input name="phone" type="tel" autocomplete="tel"></label><label class="f">Your name<input name="name" autocomplete="name"></label><button class="btn main wide">Start</button></form><button type="button" class="btn bare" data-do="firstStep" data-v="">Back</button></div>`;
  return html`<div class="gate">${brand}<p class="lead">Jobs, prices, payments, hours and an HVAC expert, all in one place.</p>${note && html`<p class="note hot" role="alert">${note}</p>`}
    <div class="stack">${(hasDatabase || oldHere()) && html`<button type="button" class="btn main" data-do="bringOver" ${busy && 'disabled'}>${busy ? 'Bringing everything over…' : 'Bring over my Windbreak records'}</button>`}<button type="button" class="btn ${hasDatabase || oldHere() ? '' : 'main'}" data-do="firstStep" data-v="new">Start a new shop</button><label class="btn">Open a backup file<input type="file" accept=".json,application/json" class="file" data-change="backupFile"></label><button type="button" class="btn bare" data-do="enterPractice">Look around the practice shop</button></div>
    ${hasDatabase && html`<p class="small mute">Bringing records over only copies them. Your Windbreak app keeps working the way it does now.</p>`}</div>`;
}
export const total = (n) => Object.values(n).reduce((a, x) => a + x, 0);
export const told = (n) => { const w = { customers: 'customer', jobs: 'job', punches: 'time punch', expenses: 'receipt', notes: 'field note' }, p = Object.entries(w).filter(([k]) => n[k]).map(([k, l]) => plural(n[k], l, l === 'time punch' ? 'time punches' : undefined)); return p.length ? `Brought over ${p.join(', ')}` : 'Nothing new to bring over'; };
let samplesOnly = false;
export async function bringFromOld() { const got = {}; if (hasDatabase && net.state === 'on') { const rows = await oldRecords(); Object.assign(got, fromRows(rows)); } const local = oldHere(); if (local && !got.jobs?.length && !got.customers?.length) Object.assign(got, local); const list = convert(got); samplesOnly = !list.some(([k]) => ['team', 'customers', 'jobs'].includes(k)) && !!(got.jobs?.length || got.customers?.length); const T = list.filter(([k]) => k === 'team').map(([, t]) => t).filter((t) => t.active !== false), mail = (t) => String(t.email || '').trim().toLowerCase();
  if (hasDatabase && net.email && T.some((t) => t.role === 'Owner' && mail(t)) && !T.some((t) => ['Owner', 'Office'].includes(t.role) && mail(t) === net.email)) throw new Error(`Sign in as the owner (${mail(T.find((t) => t.role === 'Owner' && mail(t)))}) to bring these over.`);
  return bringIn(list); }

does({
  firstStep: (el) => { step = el.dataset.v; note = ''; redraw(); },
  bringOver: async () => { if (busy) return; busy = true; note = ''; redraw(); try { const n = await bringFromOld(); if (!crew().length) note = samplesOnly ? 'Everything in your Windbreak app is sample data, so there\'s nothing to bring over. Tap Start a new shop.' : 'There weren\'t any records to bring over. You can start a new shop instead.'; else { toast(told(n)); go('#/today'); } } catch (e) { note = /PGRST205|42P01/.test(e.code || '') ? 'This database doesn\'t have any Windbreak records.' : `Couldn't read your Windbreak records. ${navigator.onLine === false ? 'You need signal for this.' : e.message}`; } busy = false; redraw(); },
});
const redraw = () => dispatchEvent(new Event('vane-draw'));
document.addEventListener('submit', async (e) => {
  const f = e.target, kind = f.dataset.form; if (!kind) return; e.preventDefault(); const v = Object.fromEntries(new FormData(f));
  if (kind === 'signin') {
    if (busy) return; if (!v.email || !v.password) { note = 'Enter your email and password.'; return redraw(); } busy = true; note = ''; redraw(); const bad = await signIn(String(v.email), String(v.password)); busy = false; note = bad; redraw(); const p = $('input[name=password]'); if (bad && p) { p.value = ''; p.focus(); }
  }
  if (kind === 'newshop') {
    if (!v.name.trim()) return oops('Add your name'); const id = uid(); put('settings', { id: 'main', company: v.company.trim(), phone: v.phone.trim() }); put('team', { id, name: v.name.trim(), role: 'Owner', active: true, order: 0, ...(net.email ? { email: net.email } : {}) }); setMe(id); step = ''; go('#/today');
  }
});
does({ 'change:backupFile': async (el) => { const f = el.files[0]; el.value = ''; if (!f) return; try { const n = bringIn(readBackup(await f.text())); toast(total(n) ? told(n) : 'Everything in that file is already here'); if (Real.rec.size) go('#/today'); } catch (e) { oops(e.message); } } });

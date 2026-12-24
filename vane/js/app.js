// Starts the app, decides which screen to show, and redraws it when anything changes.
import { html, morph, ico, $, does, drawSheet, leaveSheet, toast, raw } from './view.js';
import { onChange, practicing, usePractice, Real } from './store.js';
import { followups } from './rules.js';
import { today, ls } from './util.js';
import { me, boss, myId } from './me.js';
import { realDisk, fillPhotos } from './photos.js';
import { onFull } from './disk.js';
import { startSync, syncLine, hasDatabase } from './sync.js';
import { ui, empty, tick, go, inFrame, topLine, paintBar } from './ui.js';
import { loadBook } from './book.js';
import { startPractice } from './practice.js';
import { gate } from './screens/start.js';
import * as todayS from './screens/today.js';
import * as jobsS from './screens/jobs.js';
import * as jobS from './screens/job.js';
import * as pricesS from './screens/prices.js';
import * as peopleS from './screens/people.js';
import * as shopS from './screens/shop.js';
import * as timeS from './screens/time.js';
import * as moneyS from './screens/money.js';
import * as toolsS from './screens/tools.js';
import * as loadS from './screens/load.js';
import * as expertS from './screens/expert.js';
import * as setupS from './screens/setup.js';
import * as paperS from './screens/paper.js';
import * as showS from './screens/show.js';
import './command.js';

const screens = Object.assign({}, ...[todayS, jobsS, jobS, pricesS, peopleS, shopS, timeS, moneyS, toolsS, loadS, expertS, setupS, paperS, showS].map((m) => m.screens));
const route = () => { const p = location.hash.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } }); return screens[p[0]] ? [p[0], p.slice(1)] : ['today', []]; };

const DOCK = [['today', 'Today', 'sun'], ['jobs', 'Jobs', 'jobs'], null, ['prices', 'Prices', 'tag'], ['shop', 'Shop', 'shop']];
const HOME = { job: 'jobs', show: 'jobs', paper: 'jobs', customer: 'shop', customers: 'shop' };
function dock(name) {
  const cur = HOME[name] || (DOCK.some((d) => d?.[0] === name) ? name : 'shop'), n = me() ? followups().filter((x) => boss() || (!['owed', 'refund'].includes(x.k) && (!x.job || x.job.tech === myId()))).length : 0;
  morph($('#dock'), html`${DOCK.map((d) => (d ? html`<a href="#/${d[0]}" ${raw(cur === d[0] ? 'aria-current="page"' : '')}>${ico(d[2])}<span>${d[1]}</span>${d[0] === 'shop' && n > 0 ? html`<span class="pip" aria-label="${n} to follow up">${n > 99 ? '99+' : n}</span>` : ''}</a>` : html`<button type="button" class="cmd" data-do="command" aria-label="Find or ask anything">${ico('spark')}</button>`))}`);
}
function bar() {
  const s = syncLine();
  morph($('#bar'), practicing ? html`<button type="button" class="cool" data-do="leavePractice">Practice shop. Nothing here is real. Tap to leave.</button>` : s ? (s.go || s.act ? html`<button type="button" class="${s.hot ? 'hot' : ''}" data-do="${s.act || 'go'}" data-to="${s.go || ''}">${s.t}</button>` : html`<div>${s.t}</div>`) : '');
}

let where = null, clicked = false, ready = false; const spots = new Map();
/** Lets one-line text boxes grow with what's in them on phones that can't do it on their own. */
const grows = CSS.supports('field-sizing', 'content');
const fit = (el) => { if (!grows) for (const t of el ? [el] : document.querySelectorAll('textarea')) if (t.scrollHeight > t.clientHeight + 2 || el) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 3}px`; t.dataset.style = '1'; } };
addEventListener('input', (e) => { if (e.target.tagName === 'TEXTAREA') fit(e.target); });
export function draw() {
  if (!ready) return; const g = gate(), [name, args] = g ? ['start', []] : route(), s = g ? { draw: () => g, bare: true } : screens[name], key = name + '/' + args.join('/');
  if (where !== null && where !== key) { spots.set(where, scrollY); ui.lastKey = where; }
  let body; try { body = s.boss && !boss() ? html`<div class="stack">${topLine('Owner and office only', { back: '#/shop' })}<div class="plate">${empty('This page is private', 'Pay, profit and settings are only for the owner and office.', html`<button type="button" class="btn" data-do="pickMe">Switch person</button>`)}</div></div>` : s.draw(...args); }
  catch (e) { console.error(e); body = html`<div class="stack">${topLine('Something went wrong', { back: '#/today' })}<div class="plate">${empty('This screen couldn\'t open', 'Your records are safe. Go back to Today, or close the app and open it again.', html`<a class="btn main" href="#/today">Today</a>`)}<p class="small mute">${e.message}</p></div></div>`; }
  document.body.classList.toggle('bare', !!s.bare); morph($('#app'), body); dock(name); bar(); drawSheet(); fillPhotos(); fit();
  const t = $('#app h1')?.textContent; document.title = t && t !== 'Vane' ? `${t} | Vane` : 'Vane';
  if (where !== key) { const back = where !== null && !clicked; where = key; s.enter?.(...args); scrollTo(0, back ? spots.get(key) || 0 : 0); if (!back && t) $('#app').focus({ preventScroll: true }); } clicked = false; s.drawn?.(...args);
}
let queued = false; const soon = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; draw(); setupS.firstNotes(); }); };
onChange(soon);
addEventListener('click', (e) => { if (e.target.closest('a,button')) clicked = true; }, true);
addEventListener('vane-draw', soon);
addEventListener('hashchange', () => { leaveSheet(); draw(); });
addEventListener('popstate', () => { clicked = false; });
does({
  leavePractice: () => { usePractice(false); toast('Back in your real shop'); go('#/today'); },
  enterPractice: async () => { await startPractice(); go('#/today'); toast('This is the practice shop. Try anything.'); },
});

// An app left open overnight wakes up on the right day.
let day = today(); setInterval(() => { tick(); if (today() !== day) { if (ui.day === day) ui.day = today(); day = today(); soon(); } }, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tick(); soon(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (!ls.get('theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; paintBar(); } });
let told = 0; onFull(() => { if (Date.now() - told > 60000) { told = Date.now(); toast('This phone is out of space for the app. Free some up so your changes can be saved.', { bad: true }); } });
addEventListener('unhandledrejection', (e) => console.error(e.reason));

// In a claude.ai preview, a new version reloads the page. Come back to the same screen with the same half-typed question.
const hot = globalThis.claude?.hot; try { hot?.snapshot?.(() => ({ hash: location.hash, ask: ui.ask || '' })); hot?.ready?.((d) => { if (d?.hash && d.hash !== location.hash) location.hash = d.hash; if (d?.ask) ui.ask = d.ask; }); } catch { /* not in a preview */ }
(async () => {
  paintBar();
  try { loadBook(await (await fetch('data/pricebook.json')).json()); } catch { morph($('#app'), html`<div class="gate"><div class="plate">${empty('Couldn\'t load the price book', 'Check your connection, then try again.', html`<button type="button" class="btn main" data-do="reload">Try again</button>`)}</div></div>`); return; }
  realDisk.onTab = soon; await realDisk.open(); if (practicing) await startPractice(true); else if (inFrame() && !hasDatabase && !Real.rec.size && !ls.get('toured')) { ls.set('toured', '1'); await startPractice(); } // a preview opens on the practice shop
  ready = true; draw(); await startSync(realDisk); setupS.firstNotes(); draw();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame()) { navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'new') toast('A newer version is ready', { act: 'Reload', run: () => location.reload() }); }); }
  navigator.storage?.persist?.().catch(() => {});
})();
does({ reload: () => location.reload() });

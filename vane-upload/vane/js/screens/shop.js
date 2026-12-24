// Shop: the way to everything that isn't today's work.
import { html, does, ico, ask, toast, openSheet, closeSheet } from '../view.js';
import { practicing, Real } from '../store.js';
import { followups, costs, cfg, crew } from '../rules.js';
import { me, boss, myId, locked } from '../me.js';
import { net, hasDatabase, signOut, waiting, refresh, retryRefused, dropRefused, refused } from '../sync.js';
import { topLine, face, seg, paintBar } from '../ui.js';

import { ls, plural } from '../util.js';

const go = (to, icon, title, sub) => html`<a class="row" href="${to}"><span class="face">${ico(icon)}</span><span class="grow"><b>${title}</b>${sub && html`<small>${sub}</small>`}</span>${ico('fwd')}</a>`;
function draw() {
  const m = me(), b = boss(), n = followups().filter((x) => b || (!['owed', 'refund'].includes(x.k) && (!x.job || x.job.tech === myId()))).length, theme = ls.get('theme') || 'auto';
  return html`<div class="stack">${topLine('Shop')}<div class="cols"><div class="stack">
    <div class="plate list">${go('#/follow', 'bolt', 'Follow up', n ? `${plural(n, 'person', 'people')} to get back to` : 'All caught up')}${go('#/customers', 'people', 'Customers')}${go('#/expert', 'spark', 'HVAC Expert', plural(Real.live.notes.size, 'field note'))}${go('#/tools', 'gauge', 'Field math', 'Charge check, pressures, airflow')}${go('#/load', 'home', 'Load calc', 'Size a system room by room')}</div>
    <div class="plate list">${go('#/hours', 'time', 'Your hours')}${b && html`${go('#/crew', 'cal', 'Timesheets')}${go('#/payroll', 'card', 'Payroll', costs().payPeriod === 'biweekly' ? 'Every two weeks' : 'Every week')}`}</div></div>
  <div class="stack"><div class="plate list">${b && go('#/money', 'chart', 'Money', 'What came in, what went out')}${go('#/receipts', 'doc', 'Receipts')}${go('#/orders', 'box', 'Purchase orders')}</div>
    <div class="plate list">${b && html`${go('#/setup/company', 'shop', 'Company', cfg().company || 'Add your name and phone')}${go('#/setup/team', 'people', 'Team', plural(crew().length, 'person', 'people'))}${go('#/setup/rates', 'tag', 'Rates and payroll rules')}`}${go('#/setup/data', 'down', 'Your data', 'Backup, bring in, recently deleted')}</div>
    <div class="plate"><h2>Look</h2>${seg('theme', theme, [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']], 'Light or dark')}</div>
    <div class="plate"><div class="line">${face(m?.id)}<span class="grow"><b>${m?.name || 'Nobody picked'}</b><br><small>${practicing ? 'Practice shop' : net.email || (hasDatabase ? '' : 'This device only')}</small></span>${!locked() && html`<button type="button" class="btn sm" data-do="pickMe">Switch</button>`}</div><div class="btns">${practicing ? html`<button type="button" class="btn main" data-do="leavePractice">Leave the practice shop</button><button type="button" class="btn" data-do="practiceReset">Start it over</button>` : html`<button type="button" class="btn" data-do="enterPractice">Practice shop</button>${hasDatabase && html`<button type="button" class="btn" data-do="signOut">Sign out</button>`}`}</div></div></div></div></div>`;
}
const leave = () => { location.hash = '#/today'; };
export const screens = { shop: { draw } };
does({
  theme: (el) => { const v = el.dataset.v; ls.set('theme', v === 'auto' ? '' : v); document.documentElement.dataset.theme = v === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : v; paintBar(); dispatchEvent(new Event('vane-draw')); },
  practiceReset: async () => { const { resetPractice } = await import('../practice.js'); await resetPractice(); dispatchEvent(new Event('vane-draw')); toast('Fresh start'); },
  signOut: () => ask('Sign out?', 'This clears the shop\'s records off this phone. They stay in the database.', 'Sign out', async () => { if (await signOut()) return leave(); ask(`${plural(waiting(), 'change')} still waiting to send`, 'Signing out now throws them away. Wait for signal if you can.', 'Throw them away', async () => { await signOut(true); leave(); }, { hot: true, no: 'Stay signed in' }); }),
  syncHelp: () => openSheet(() => { const r = refused(); return { title: 'Syncing', body: r.length ? html`<p>${plural(r.length, 'change')} didn't go through. ${r.length > 1 ? 'They\'re' : 'It\'s'} still safe on this phone.</p><div class="list">${r.slice(0, 10).map((x) => html`<div style="padding:10px 0"><b>${x.cur.name || x.cur.title || x.cur.vendor || x.cur.job || (x.cur.num ? `#${x.cur.num}` : x.kind)}</b><p class="mute small">${x.err}</p></div>`)}</div>` : html`<p>${net.problem || 'Everything is in step.'}</p>`, foot: r.length ? html`<button type="button" class="btn" data-do="syncDrop">Undo ${r.length > 1 ? 'them' : 'it'}</button><button type="button" class="btn main" data-do="syncRetry">Try again</button>` : html`<button type="button" class="btn main" data-do="syncRetry">Try again</button>` }; }),
  syncRetry: () => { closeSheet(); retryRefused(); refresh(); toast('Trying again'); }, syncDrop: () => { dropRefused(); closeSheet(); toast('Put back the way it was'); },
});


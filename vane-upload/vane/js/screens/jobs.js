// The schedule, by day or by week, and every job there is.
import { html, does, ico, drawSheet } from '../view.js';
import { all } from '../store.js';
import { crew, stateOf, isOpen, jobsNewest, customer, person } from '../rules.js';
import { today, addDays, monday, fmtDay, day, LONG, plural, fold } from '../util.js';
import { boss, me } from '../me.js';
import { ui, topLine, jobRow, empty, seg, face, routeUrl } from '../ui.js';
import { dayJobs } from './today.js';

const FILTERS = [['open', 'Open'], ['nodate', 'Needs a date'], ['bill', 'Ready to bill'], ['owed', 'Owed'], ['paid', 'Paid'], ['canceled', 'Canceled'], ['all', 'All']];
const test = { open: isOpen, nodate: (j) => isOpen(j) && !j.date, bill: (j) => ['bill', 'refund'].includes(stateOf(j).k), owed: (j) => stateOf(j).k === 'owed', paid: (j) => ['paid', 'closed'].includes(stateOf(j).k), canceled: (j) => j.status === 'Canceled', all: () => true };
let view = 'day', mine = false, more = 40;
const newBtn = (date) => html`<button type="button" class="round" data-do="newJob" data-date="${date}" aria-label="New job">${ico('plus')}</button>`;

function dayView() {
  const d = ui.day, wk = monday(d), td = today(), m = me(), only = mine && m, list = dayJobs(d).filter((j) => !only || j.tech === m.id), people = crew().filter((t) => t.role !== 'Office' || list.some((j) => j.tech === t.id)), groups = [...people.map((t) => [t, list.filter((j) => j.tech === t.id)]), [null, list.filter((j) => !people.some((t) => t.id === j.tech))]].filter(([t, x]) => x.length || (t && boss() && !only && people.length > 1)), loose = boss() ? all('jobs').filter((j) => isOpen(j) && !j.date) : [];
  return html`<div class="plate tight"><div class="line"><button type="button" class="round bare" data-do="weekMove" data-n="-7" aria-label="Week before">${ico('back')}</button><b class="grow" style="text-align:center">${fmtDay(d, LONG)}</b><button type="button" class="round bare" data-do="weekMove" data-n="7" aria-label="Week after">${ico('fwd')}</button></div>
    <div class="week" style="margin-top:4px">${[0, 1, 2, 3, 4, 5, 6].map((i) => { const x = addDays(wk, i), n = dayJobs(x).filter((j) => !only || j.tech === m.id).length; return html`<button type="button" class="${x === d ? 'on' : ''} ${x === td ? 'today' : ''}" data-do="dayPick" data-v="${x}" aria-label="${fmtDay(x, LONG)}, ${plural(n, 'job')}" aria-pressed="${x === d ? 'true' : 'false'}">${fmtDay(x, { weekday: 'short' })}<b>${day(x).getDate()}</b><i class="${n ? '' : 'none'}" style="width:${Math.min(28, 5 + n * 5)}px"></i></button>`; })}</div></div>
  ${(d !== td || (m && crew().length > 1)) && html`<div class="btns fit">${d !== td && html`<button type="button" class="btn sm" data-do="dayPick" data-v="${td}">Back to today</button>`}${m && crew().length > 1 && html`<button type="button" class="btn sm" data-do="mineOnly" aria-pressed="${mine ? 'true' : 'false'}">${mine ? 'Show everyone' : 'Just mine'}</button>`}${list.filter(isOpen).length > 1 && only && html`<a class="btn sm" href="${routeUrl(list.filter(isOpen).map((j) => customer(j.customer)))}" target="_blank" rel="noopener">Route</a>`}</div>`}
  ${list.length ? html`<div class="stack ${groups.length > 1 ? 'board' : ''}">${groups.map(([t, x]) => html`<section data-key="g-${t?.id || 'none'}">${groups.length > 1 && html`<div class="sect" style="margin-top:4px">${face(t?.id, 'xs')}<h2>${t ? t.name : 'Nobody yet'}</h2><span class="mute">${x.length || ''}</span></div>`}<div class="plate list">${x.length ? x.map((j) => jobRow(j)) : html`<p class="mute" style="padding:14px 0">Open all day</p>`}</div></section>`)}</div>` : html`<div class="plate">${empty(d === td ? 'Nothing booked today' : 'Nothing booked', only ? 'Nothing on your list for this day.' : 'Book a job and it lands right here.', html`<button type="button" class="btn main" data-do="newJob" data-date="${d}">${ico('plus')}New job</button>`)}</div>`}
  ${loose.length > 0 && html`<div><div class="sect"><h2>Needs a date</h2><span class="mute">${loose.length}</span></div><div class="plate list">${loose.slice(0, 12).map((j) => jobRow(j, { tech: true, key: 'loose-' }))}</div></div>`}`;
}
function listView() {
  const q = fold(ui.jobq || '').trim(), count = (k) => jobsNewest().filter(test[k]).length, list = jobsNewest().filter((j) => test[ui.filter](j) && (!q || fold(`${customer(j.customer).name} ${customer(j.customer).address || ''} ${j.num} ${j.summary || ''} ${j.type} ${j.custPo || ''} ${person(j.tech).name}`).includes(q))), sorted = ['open', 'nodate'].includes(ui.filter) ? [...list].reverse() : list;
  return html`<div class="finder">${ico('search')}<input type="search" id="jobq" data-live="jobq" placeholder="Name, street, job or PO number" aria-label="Search jobs" value="${ui.jobq || ''}"></div>
  <div class="chips">${FILTERS.map(([k, l]) => html`<button type="button" class="chip ${ui.filter === k ? 'on' : ''}" data-do="jobFilter" data-v="${k}" aria-pressed="${ui.filter === k ? 'true' : 'false'}">${l} <span class="num">${count(k)}</span></button>`)}</div>
  ${sorted.length ? html`<div class="plate list">${sorted.slice(0, more).map((j) => jobRow(j, { date: true, tech: true }))}</div>${sorted.length > more && html`<button type="button" class="btn" data-do="jobMoreRows">Show more</button>`}` : html`<div class="plate">${empty(q ? 'No match' : 'None right now', q ? 'Try part of a name, a street or the job number.' : 'Jobs move here on their own as they change.')}</div>`}`;
}
function draw() { return html`<div class="stack">${topLine('Jobs', { right: newBtn(view === 'day' ? ui.day : today()) })}${seg('jobView', view, [['day', 'Schedule'], ['list', 'All jobs']], 'View')}${view === 'day' ? dayView() : listView()}</div>`; }
export const screens = { jobs: { draw } };
const again = () => { dispatchEvent(new Event('vane-draw')); drawSheet(); };
does({
  jobView: (el) => { view = el.dataset.v; more = 40; again(); }, jobFilter: (el) => { ui.filter = el.dataset.v; more = 40; again(); }, jobMoreRows: () => { more += 80; again(); }, mineOnly: () => { mine = !mine; again(); },
  dayPick: (el) => { ui.day = el.dataset.v; again(); }, weekMove: (el) => { ui.day = addDays(ui.day, +el.dataset.n); again(); }, 'input:jobq': (el) => { ui.jobq = el.value; more = 40; again(); },
});
export const showList = (f) => { view = 'list'; ui.filter = f; };


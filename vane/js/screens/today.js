// Today: the clock, the next stop, the rest of the day, and what needs attention.
import { html, does, on, ico, toast, openSheet, closeSheet, oops } from '../view.js';
import { all, get, put, edit, practicing } from '../store.js';
import { hasDatabase, net } from '../sync.js';
import { onDay, isOpen, followups, FOLLOW, openPunch, customer, crew, setStatus, stateOf } from '../rules.js';
import { today, fmtDay, LONG, nowISO, uid, hours, hm, usd0, plural, tOf } from '../util.js';
import { me, boss, myId } from '../me.js';
import { unit, jobRow, topLine, face, windowOf, mapUrl, tel, place, routeUrl, empty, whatOn } from '../ui.js';
import { nextStep } from './job.js';

const byTime = (a, b) => String(a.time || '99').localeCompare(String(b.time || '99')) || String(a.num).localeCompare(String(b.num));
const rank = (j) => (j.status === 'Working' ? 0 : j.status === 'On the way' ? 1 : 2);
export const dayJobs = (d) => all('jobs').filter((j) => j.status !== 'Canceled' && (onDay(j, d) || (d === today() && (j.status === 'Working' || j.status === 'On the way')))).sort(byTime);

function stop(j) {
  const c = customer(j.customer), n = nextStep(j), t = windowOf(j);
  return html`<section class="plate" data-key="stop-${j.id}"><div class="line"><h2 class="grow">${j.status === 'Working' ? 'You\'re here' : j.status === 'On the way' ? 'On the way to' : t || 'Next stop'}</h2><span class="mute small">${j.type} #${j.num}</span></div>
    <a href="#/job/${j.id}" style="text-decoration:none;display:block"><p class="quote"><b>${c.name}</b></p>${place(c) && html`<p class="mute">${place(c)}</p>`}<p style="margin-top:8px">${whatOn(j)}</p></a>
    <div class="btns">${n && html`<button type="button" class="btn main" style="flex-basis:100%" data-do="${n.act}" data-id="${j.id}">${n.label}</button>`}${place(c) && html`<a class="btn" href="${mapUrl(c)}" target="_blank" rel="noopener">${ico('pin')}Map</a>`}${c.phone && html`<a class="btn" href="${tel(c.phone)}">${ico('call')}Call</a>`}</div></section>`;
}
function draw() {
  const m = me(), td = today(), list = dayJobs(td), mine = m ? list.filter((j) => j.tech === m.id || (openPunch(m.id)?.job === j.id)) : list, open = mine.filter(isOpen).sort((a, b) => rank(a) - rank(b) || byTime(a, b)), next = open[0], rest = mine.filter((j) => j !== next), others = boss() ? list.filter((j) => !mine.includes(j)) : [], unset = boss() ? all('jobs').filter((j) => isOpen(j) && !j.date) : [];
  const f = followups().filter((x) => boss() || (!['owed', 'refund'].includes(x.k) && (!x.job || x.job.tech === myId()))), kinds = Object.keys(FOLLOW).map((k) => [k, f.filter((x) => x.k === k)]).filter((x) => x[1].length), team = boss() ? crew().filter((t) => t.id !== m?.id && openPunch(t.id)) : [], long = m && openPunch(m.id) && hours(openPunch(m.id)) > 14;
  const open0 = boss() && hasDatabase && !practicing && net.state === 'on' && net.loaded && !net.needsSetup && !crew().some((t) => t.role === 'Owner' && t.email);
  return html`<div class="stack">${topLine('Today', { plain: true, right: html`<button type="button" class="round bare" data-do="pickMe" aria-label="Switch person">${m ? face(m.id) : ico('people')}</button>` })}<p class="mute" style="margin-top:-20px">${fmtDay(td, LONG)}</p>
  ${open0 && html`<div class="note hot"><b>One step left.</b> Add your sign-in email to your name so only your team can open these records.<div class="btns fit"><a class="btn sm" href="#/setup/team">Open Team</a></div></div>`}<div class="cols"><div class="stack">${unit()}${long && html`<div class="note hot"><b>Still on the clock from ${fmtDay(new Date(openPunch(m.id).in).toLocaleDateString('en-CA'))}.</b> Set the time you really stopped.<div class="btns fit"><button type="button" class="btn sm" data-do="punchEdit" data-id="${openPunch(m.id).id}">Fix the time</button></div></div>`}
    ${next ? stop(next) : html`<div class="plate">${mine.length ? empty('Day\'s done', 'Every stop on your list is finished.') : empty('Nothing on your list today', 'New jobs show up here as soon as they\'re scheduled.', html`<button type="button" class="btn main" data-do="newJob">${ico('plus')}New job</button>`)}</div>`}
    ${rest.length > 0 && html`<div><div class="sect"><h2>${next ? 'Rest of your day' : 'Finished today'}</h2>${open.length > 2 && html`<a class="btn sm" href="${routeUrl(open.map((j) => customer(j.customer)))}" target="_blank" rel="noopener">${ico('pin')}Route</a>`}</div><div class="plate list">${rest.map((j) => jobRow(j))}</div></div>`}</div>
  <div class="stack">${team.length > 0 && html`<div><div class="sect"><h2>On the clock</h2></div><div class="plate list">${team.map((t) => { const p = openPunch(t.id), j = p.job && get('jobs', p.job); return html`<a class="row" href="${j ? `#/job/${j.id}` : '#/crew'}">${face(t.id)}<span class="grow"><b>${t.name}</b><small>${j ? customer(j.customer).name : 'No job picked'}</small></span><span class="right num">${hm(hours(p))}</span></a>`; })}</div></div>`}
    ${others.length > 0 && html`<div><div class="sect"><h2>Everyone else today</h2><a class="btn sm" href="#/jobs">Schedule</a></div><div class="plate list">${others.map((j) => jobRow(j, { tech: true }))}</div></div>`}
    ${unset.length > 0 && html`<div><div class="sect"><h2>Needs a date</h2></div><div class="plate list">${unset.slice(0, 5).map((j) => jobRow(j, { tech: true }))}</div></div>`}
    ${kinds.length > 0 && html`<div><div class="sect"><h2>Follow up</h2><a class="btn sm" href="#/follow">See all ${f.length}</a></div><div class="plate list">${kinds.map(([k, xs]) => { const sum = xs.reduce((a, x) => a + x.amt, 0); return html`<a class="row" href="#/follow/${k}"><span class="grow"><b>${FOLLOW[k]}</b><small>${xs.length === 1 ? `${xs[0].c.name}, ${xs[0].why.toLowerCase()}` : `${plural(xs.length, 'person', 'people')} to get back to`}</small></span>${sum > 0 && html`<span class="right num ${k === 'owed' ? 'hottext' : ''}">${usd0(sum)}</span>`}${ico('fwd')}</a>`; })}</div></div>`}
  </div></div></div>`;
}
export const screens = { today: { draw } };

// ---- the clock ----
export function clockIn(job = '') {
  const m = me(); if (!m) return on.pickMe(); if (openPunch(m.id)) return toast('You\'re already on the clock');
  put('punches', { id: uid(), tech: m.id, in: nowISO(), out: null, job }); const j = job && get('jobs', job);
  if (j && isOpen(j) && j.status !== 'Working') edit('jobs', job, (x) => { setStatus(x, 'Working'); if (!x.tech) x.tech = m.id; }); toast(`On the clock at ${tOf(nowISO())}`);
}
/** A punch left open since yesterday isn't worked time, so it gets fixed before anything else happens to it. */
function forgot(p) { if (!p || hours(p) <= 14) return false; on.punchEdit({ dataset: { id: p.id } }); oops(`You've been on the clock ${hm(hours(p))}. Set the time you really stopped.`); return true; }
/** Ends the open punch, if there is one, and starts a new one on this job. */
export function moveClock(job) { const m = me(), p = m && openPunch(m.id); if (p && (p.job || '') === job) return; if (forgot(p)) return; if (p) edit('punches', p.id, (x) => { x.out = nowISO(); }); clockIn(job); }
const pickJob = (title, act, none) => { const L = all('jobs').filter((j) => isOpen(j) && (onDay(j, today()) || j.status === 'Working' || j.status === 'On the way')).sort((a, b) => (a.tech === myId() ? 0 : 1) - (b.tech === myId() ? 0 : 1) || byTime(a, b)); openSheet(() => ({ title, body: html`<div class="plate list">${L.map((j) => html`<button type="button" class="row" data-do="${act}" data-id="${j.id}">${face(j.tech)}<span class="grow"><b>${customer(j.customer).name}</b><small>${whatOn(j)}</small></span><span class="small mute">${stateOf(j).label}</span></button>`)}<button type="button" class="row" data-do="${act}" data-id=""><span class="face">${ico('home')}</span><span class="grow"><b>${none}</b><small>Counts for hours, not for a job's cost</small></span></button></div>` })); };
does({
  clockIn: () => { if (!me()) return clockIn(); if (openPunch(myId())) return; pickJob('Clock in on', 'clockInOn', 'Shop or drive time'); },
  clockInOn: (el) => { closeSheet(); clockIn(el.dataset.id); },
  switchJob: () => pickJob('Switch to', 'switchTo', 'Shop or drive time'),
  switchTo: (el) => { closeSheet(); const p = openPunch(myId()); if (p && (p.job || '') === el.dataset.id) return toast('You\'re already on that one'); moveClock(el.dataset.id); },
  clockOut: () => { const p = me() && openPunch(myId()); if (!p) return; if (forgot(p)) return; const h = hours(p); edit('punches', p.id, (x) => { x.out = nowISO(); }); toast(`Off the clock. ${hm(h)} on this one.`); },
});

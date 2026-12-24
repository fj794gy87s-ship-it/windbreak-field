// Booking a job. Start typing a name or phone number; it finds the customer or makes a new one.
import { html, does, openSheet, closeSheet, formData, sheetData, drawSheet, oops, toast, ico, $ } from './view.js';
import { get, put, all, practicing } from './store.js';
import { TYPES, crew, customer, findCustomers, alreadyHave, nextJob, onDay, isOpen, person } from './rules.js';
import { today, uid, nowISO, day, digits, plural, initials } from './util.js';
import { item, lineFrom } from './book.js';
import { me, myId } from './me.js';
import { go, options, place, windowOf } from './ui.js';
import { net, hasDatabase, online } from './sync.js';
import { textSheet } from './texts.js';

// Two phones with no signal could pick the same number, so numbers made offline carry the person's initials.
export const offTag = () => (!practicing && hasDatabase && (!online() || net.state !== 'on' || !net.loaded) ? `-${initials(me()?.name || 'X')}` : '');

export function newJob(o = {}) {
  const x = { c: o.c || '', q: '', type: o.type || 'Service call', date: o.date ?? today(), tech: o.tech ?? myId(), time: '', then: o.then || null, line: o.line || null };
  openSheet((d) => {
    const c = d.c && get('customers', d.c), hits = !c && d.q.length > 1 ? findCustomers(d.q, 5) : [], phone = digits(d.q).length >= 7 && !/[a-z]/i.test(d.q), busy = d.tech && d.date ? all('jobs').filter((j) => j.tech === d.tech && isOpen(j) && onDay(j, d.date)) : [];
    return { title: 'New job', body: html`${c ? html`<div class="pickline on"><span class="grow"><b>${c.name}</b><small>${place(c) || c.phone}</small></span><button type="button" class="btn sm" data-do="njChange">Change</button></div>`
      : html`<label class="f">Customer<input id="njq" name="q" data-live="njq" autocomplete="off" autocapitalize="words" placeholder="Name or phone number" value="${d.q}" autofocus></label>${hits.length > 0 && html`<div class="stack" data-key="hits">${hits.map((h) => html`<button type="button" class="pickline" data-do="njPick" data-id="${h.id}"><span class="grow"><b>${h.name}</b><small>${[place(h), h.phone].filter(Boolean).join(', ')}</small></span>${ico('fwd')}</button>`)}</div>`}
        ${d.q.length > 1 && html`<div class="note stack" data-key="fresh"><b>${hits.length ? 'Or add someone new' : 'New customer'}</b>${phone && html`<label class="f" data-key="nm">Name<input name="name" autocomplete="off" autocapitalize="words"></label>`}${!phone && html`<label class="f" data-key="ph">Phone<input name="phone" type="tel" autocomplete="off"></label>`}<label class="f">Street address<input name="address" autocomplete="off"></label><label class="f">City<input name="city" value="${d.city}" autocomplete="off"></label></div>`}`}
      <label class="f">What's going on?<textarea name="summary" rows="2" placeholder="Mini split blowing warm">${o.sum}</textarea></label>
      <div class="chips" role="group" aria-label="Kind of job">${TYPES.map((t) => html`<button type="button" class="chip ${t === d.type ? 'on' : ''}" aria-pressed="${t === d.type ? 'true' : 'false'}" data-do="njType" data-v="${t}">${t}</button>`)}</div>
      <div class="two"><label class="f">Date<input type="date" name="date" value="${d.date}" data-change="njWhen"></label><label class="f">Tech<select name="tech" data-change="njWhen">${options(crew().map((t) => [t.id, t.name]), d.tech, 'Nobody yet')}</select></label><label class="f">Arrive<input type="time" name="time"></label><label class="f">Window<select name="win">${options([['', 'Exact time'], ['1', '1 hour'], ['2', '2 hours'], ['4', '4 hours']], '2')}</select></label></div>
      ${busy.length > 0 && html`<p class="small mute">${person(d.tech).name} already has ${plural(busy.length, 'job')} that day${busy.some((j) => j.time) ? `: ${busy.filter((j) => j.time).map(windowOf).join(', ')}` : ''}.</p>`}`,
    foot: html`<button type="button" class="btn main" data-do="njSave">Book it</button>` };
  }, { data: Object.assign(x, { city: get('settings', 'main')?.city || 'Amarillo, TX' }) });
}
/** New Year's Day, Memorial Day, July 4, Labor Day, Thanksgiving and Christmas. */
export function holiday(s) { const d = day(s), m = d.getMonth() + 1, n = d.getDate(), w = d.getDay(); return (m === 1 && n === 1) || (m === 7 && n === 4) || (m === 12 && n === 25) || (m === 5 && w === 1 && n > 24) || (m === 9 && w === 1 && n < 8) || (m === 11 && w === 4 && n > 21 && n < 29); }
/** Service calls start with the diagnostic: the weekday one, nights and weekends (6 PM to 7 AM), or holidays. Warranty and callback visits aren't charged for it. */
export function firstLines(type, date, time) { if (type !== 'Service call') return []; const d = date ? day(date).getDay() : 1, late = d === 0 || d === 6 || (time && (time >= '18:00' || time < '07:00')), p = (date && holiday(date) && item('SVC-DIAG-HOL')) || (late && item('SVC-DIAG-AH')) || item('SVC-DIAG'); return p ? [{ id: uid(), ...lineFrom(p) }] : []; }
does({
  newJob: (el) => newJob({ c: el.dataset?.c, type: el.dataset?.type, date: el.dataset?.date, sum: el.dataset?.sum }),
  'input:njq': (el) => { sheetData().q = el.value.trim(); drawSheet(); },
  njPick: (el) => { sheetData().c = el.dataset.id; drawSheet(); }, njChange: () => { const d = sheetData(); d.c = ''; d.q = ''; drawSheet(); $('#njq')?.focus(); },
  njType: (el) => { sheetData().type = el.dataset.v; drawSheet(); }, 'change:njWhen': () => { const f = formData(); Object.assign(sheetData(), { date: f.date, tech: f.tech }); drawSheet(); },
  njSave: () => {
    const d = sheetData(), f = formData(); let cid = d.c;
    if (!cid) {
      const q = (f.q || '').trim(), phone = digits(q).length >= 7 && !/[a-z]/i.test(q), name = phone ? f.name || '' : q, ph = phone ? q : f.phone || ''; if (!name) return oops('Add the customer\'s name');
      const twin = alreadyHave(name, ph); if (twin && !d.twinOk) { d.twinOk = twin.id; return openTwin(twin, d, f, { name, phone: ph }); } cid = uid(); put('customers', { id: cid, name, phone: ph, address: f.address || '', city: f.city || '', units: [], made: nowISO() });
    }
    save(d, f, cid);
  },
});
function openTwin(t, d, f, n) { openSheet(() => ({ title: 'Same person?', body: html`<p class="lead">You already have ${t.name}${place(t) ? ` at ${place(t)}` : ''}.</p>`, foot: html`<button type="button" class="btn" data-do="njTwinNo">Add as new</button><button type="button" class="btn main" data-do="njTwinYes">Use ${t.name}</button>` }), { data: { d, f, n, t } }); }
does({ njTwinYes: () => { const { d, f, t } = sheetData(); save(d, f, t.id); }, njTwinNo: () => { const { d, f, n } = sheetData(), id = uid(); put('customers', { id, ...n, address: f.address || '', city: f.city || '', units: [], made: nowISO() }); save(d, f, id); } });
function save(d, f, cid) {
  const c = customer(cid), time = f.date ? f.time || '' : '', j = { id: uid(), num: nextJob(offTag()), customer: cid, type: d.type, status: 'Open', date: f.date || '', time, win: time ? f.win : '', tech: f.tech || '', summary: f.summary || '', lines: firstLines(d.type, f.date, time), parts: [], payments: [], made: nowISO(), by: myId() }, units = c.units || [];
  if (units.length === 1) j.unit = units[0].id; if (d.type === 'Maintenance') j.checks = { list: units.some((u) => /mini/i.test(u.type || '')) ? 'mini' : units.some((u) => /heat pump/i.test(u.type || '')) ? 'hp' : [8, 9, 10, 11, 0, 1].includes(day(f.date || today()).getMonth()) ? 'furnace' : 'ac', r: {}, n: {} }; if (d.type === 'Install') j.checks = { list: 'start', r: {}, n: {} };
  if (d.line) j.lines.push({ id: uid(), ...d.line(j) }); put('jobs', j); closeSheet(); go(`#/job/${j.id}/${d.line ? 'price' : 'go'}`); toast(`Job #${j.num} booked`, c.phone && j.date ? { act: 'Text them', run: () => textSheet('confirm', cid, j.id) } : {});
}


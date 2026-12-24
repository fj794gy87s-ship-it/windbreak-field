// The shop's rules: what a job costs, what it earns, who is a member, what payroll owes, and what needs a follow-up.
// No page code in here, so every rule can be tested by itself.
import { all, get, of, by, once, put, edit } from './store.js';
import { num, r2, fold, today, addDays, gap, day, ymd, monday, dOf, hours, slug, clone, nowISO, ago, fmtDay, digits, SHORT } from './util.js';
import { item, known, kindOf, isDiag, isPlan, startsPlan, REPAIRS, EQUIPMENT, priceOf } from './book.js';

// ---- settings ----
export const COMPANY = { company: '', tagline: '', phone: '', email: '', license: '', address: '', city: 'Amarillo, TX', planName: 'Comfort Club', reviewUrl: '', taxRate: 8.25, estimateDays: 30, terms: 'Payment is due when the work is done unless we agreed to something else in writing. We take cash, check and major credit and debit cards. Deposits and earlier payments are credited to your balance. All work is priced up front and approved before we start.' };
export const COSTS = { burden: 30, techWage: 28, helperWage: 18, cardFee: 3, otAfter: 40, payPeriod: 'weekly', payAnchor: '2026-12-14' };
const filled = (defs, o) => { const out = { ...defs, ...o }; for (const k in defs) if (typeof defs[k] === 'number' && (out[k] === '' || out[k] == null || !Number.isFinite(+out[k]))) out[k] = defs[k]; return out; };
export const cfg = () => once('cfg', () => filled(COMPANY, get('settings', 'main')));
export const costs = () => once('costs', () => filled(COSTS, get('pay', 'costs')));

// ---- people ----
export const ROLES = ['Owner', 'Office', 'Lead tech', 'Tech', 'Helper'];
export const BOSS = new Set(['Owner', 'Office']);
export const crew = () => once('crew', () => all('team').filter((t) => t.active !== false).sort((a, b) => num(a.order) - num(b.order) || String(a.name).localeCompare(b.name)));
export const person = (id) => get('team', id) || { name: 'Unassigned', role: '' };
export const wage = (id) => num(get('pay', 'w-' + id)?.rate);
const costWage = (id) => { const t = person(id); return t.role === 'Owner' ? num(costs().techWage) : wage(id) || num(t.role === 'Helper' ? costs().helperWage : costs().techWage); };
export const customer = (id) => get('customers', id) || { name: 'No customer' };

// ---- job status: only what a person decides is stored. Owed, paid and billed are worked out from the money. ----
export const TYPES = ['Service call', 'Maintenance', 'Install', 'Estimate', 'Warranty', 'Callback'];
export const isOpen = (j) => j.status !== 'Done' && j.status !== 'Canceled';
export const isDone = (j) => j.status === 'Done';
export const days = (j) => Math.max(1, Math.min(30, Math.round(num(j.days)) || 1));
export const onDay = (j, d) => !!j.date && d >= j.date && d < addDays(j.date, days(j));
export function stateOf(j) {
  if (j.status === 'Canceled') return { k: 'canceled', label: 'Canceled', tone: 'off' };
  if (j.status === 'Done') {
    const m = money(j);
    if (m.bal < -0.004) return { k: 'refund', label: 'Refund due', tone: 'hot' };
    if (m.bal > 0.004) return j.invoicedAt ? { k: 'owed', label: 'Owed', tone: 'hot' } : { k: 'bill', label: 'Ready to bill', tone: 'hot' };
    return m.total > 0 ? { k: 'paid', label: 'Paid', tone: 'cool' } : { k: 'closed', label: 'Closed', tone: 'cool' };
  }
  if (j.status === 'Working') return { k: 'working', label: 'Working', tone: 'live' };
  if (j.status === 'On the way') return { k: 'way', label: 'On the way', tone: 'live' };
  if (j.status === 'Waiting') return { k: 'waiting', label: 'Waiting on parts', tone: 'off' };
  return j.date ? { k: 'set', label: 'Scheduled', tone: 'off' } : { k: 'new', label: 'Needs a date', tone: 'hot' };
}
/** The one place a job's status changes. Finishing locks the tax rate and the diagnostic credit, so later settings changes can't rewrite old invoices. */
export function setStatus(j, s) {
  if (s === 'Done' && j.status !== 'Done') { j.frozen = { credit: creditMode(j), taxRate: num(cfg().taxRate), day: j.date && j.date <= today() ? j.date : today() }; j.doneAt = nowISO(); j.firstDone ||= j.doneAt; if (!j.date) j.date = today(); }
  if (s !== 'Done') { delete j.frozen; delete j.doneAt; delete j.invoicedAt; }
  if ((s === 'Working' || s === 'On the way') && !j.date) j.date = today();
  if (s === 'Working' && !j.arrivedAt) j.arrivedAt = nowISO();
  j.status = s; return j;
}

// ---- memberships: worked out from the plans that were sold, so a retry or a second phone can never add a year twice ----
function planEnd(from, line) { const d = day(from), was = d.getDate(); if (/MONTH/.test(line.code)) d.setMonth(d.getMonth() + Math.max(1, Math.round(num(line.qty)))); else d.setFullYear(d.getFullYear() + Math.max(1, Math.round(num(line.qty)))); if (d.getDate() !== was) d.setDate(0); return ymd(d); }
export const planOf = (id) => once('plan:' + id, () => {
  const c = get('customers', id), p = c?.plan; let since = p?.since || '', until = p ? p.until || '9999-12-31' : '';
  const sold = of('jobs', 'customer', id).filter((j) => j.status === 'Done' && (!p?.asOf || String(j.firstDone || j.doneAt || '') > p.asOf) && (j.lines || []).some((l) => startsPlan(l.code) && num(l.qty) > 0)).sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)));
  for (const j of sold) { const d = j.frozen?.day || j.date || today(); if (!until || until < d) { since = d; until = planEnd(d, j.lines.find((l) => startsPlan(l.code))); } else if (until !== '9999-12-31') until = planEnd(until, j.lines.find((l) => startsPlan(l.code))); }
  return until ? { since, until: until === '9999-12-31' ? '' : until } : null;
});
export const isMember = (id, d = today()) => { const p = planOf(id); return !!p && (!p.until || p.until >= d) && (!p.since || p.since <= d || d >= today()); };
export const planOnJob = (j) => (j.lines || []).some((l) => startsPlan(l.code) && num(l.qty) > 0);
export const memberJob = (j) => planOnJob(j) || isMember(j.customer, j.date || today());

// ---- the diagnostic: members don't pay it, and everyone else gets it credited to a repair on the same visit ----
export function creditMode(j) { if (j.credit === 'off') return 'none'; if (j.frozen) return j.frozen.credit || 'none'; return memberJob(j) ? 'member' : 'repair'; }
const amount = (l) => r2(num(l.qty) * num(l.price));
export const lineTotal = amount;
export const linesTotal = (ls) => r2((ls || []).reduce((a, l) => a + amount(l), 0));

// ---- parts: the same part can be typed in and also be on a receipt. Per supplier, count whichever is larger, never both. ----
export const JOB_COST = new Set(['Parts', 'Equipment', 'Refrigerant']);
export const sameVendor = (a, b) => { a = slug(a); b = slug(b); return !!a && !!b && (a === b || a.startsWith(b + '-') || b.startsWith(a + '-')); };
export const fromTruck = (p) => !p.from || /truck/i.test(p.from);
const partsSum = (a) => a.reduce((s, p) => s + num(p.qty) * num(p.cost), 0);
export function partsSpent(j) {
  const slips = of('expenses', 'job', j.id).filter((x) => JOB_COST.has(x.category)), typed = j.parts || [], used = new Set();
  let sum = partsSum(typed.filter(fromTruck)); const groups = [];
  for (const p of typed.filter((x) => !fromTruck(x))) { const g = groups.find((y) => sameVendor(y.v, p.from)); if (g) g.p.push(p); else groups.push({ v: p.from, p: [p] }); }
  for (const g of groups) { const r = slips.filter((x) => !used.has(x) && sameVendor(x.vendor, g.v)); r.forEach((x) => used.add(x)); sum += Math.max(partsSum(g.p), r.reduce((a, x) => a + num(x.amount), 0)); }
  return r2(sum + slips.filter((x) => !used.has(x)).reduce((a, x) => a + num(x.amount), 0));
}

// ---- one job's money ----
export const money = (j) => once('money:' + j.id + ':' + (get('jobs', j.id) === j ? '' : JSON.stringify(j)), () => {
  const c = costs(); let sub = 0, diag = 0, rep = 0, plan = 0, estParts = 0, estLabor = 0;
  for (const l of j.lines || []) {
    const q = num(l.qty), a = amount(l), p = known(l.code); sub += a;
    if (isPlan(l.code)) plan += a; else if (isDiag(l.code)) diag += a; else if (REPAIRS.has(kindOf(l))) rep += a;
    if (p) { if (l.tier !== 'mfr') estParts += (num(p.parts_cost) + num(p.equipment_cost)) * q; estLabor += (num(p.tech_hours) * num(c.techWage) + num(p.helper_hours) * num(c.helperWage)) * q; }
  }
  sub = r2(sub); const mode = creditMode(j), credit = r2(mode === 'none' ? 0 : mode === 'member' ? diag : Math.min(diag, rep));
  const disc = r2(Math.min(Math.max(0, num(j.discount)), Math.max(0, sub - credit))), pre = r2(Math.max(0, sub - credit - disc));
  const rate = j.taxed ? (j.frozen ? num(j.frozen.taxRate) : num(cfg().taxRate)) : 0, tax = r2(pre * rate / 100), total = r2(pre + tax);
  const paid = r2((j.payments || []).reduce((a, p) => a + num(p.amount), 0)), burden = 1 + num(c.burden) / 100;
  const spent = partsSpent(j), est = r2(estParts), parts = j.partsDone ? spent : Math.max(spent, est);
  const time = of('punches', 'job', j.id), hrs = time.reduce((a, p) => a + hours(p), 0);
  const labor = r2((time.length ? time.reduce((a, p) => a + hours(p) * costWage(p.tech), 0) : estLabor) * burden);
  const fee = r2(Math.max(0, (j.payments || []).filter((p) => p.method === 'Card').reduce((a, p) => a + num(p.amount), 0)) * num(c.cardFee) / 100);
  const rev = r2(Math.max(0, pre - plan)), profit = r2(rev - parts - labor - fee);
  return { sub, mode, diag: r2(diag), credit, disc, pre, rate, tax, total, paid, bal: r2(total - paid), plan: r2(plan), rev, est, spent, parts, partsHow: j.partsDone ? 'actual' : spent > 0 ? 'so far' : 'estimated', hrs, labor, laborHow: time.length ? 'actual' : 'estimated', fee, profit, margin: rev ? profit / rev : 0 };
});
/** The margin to aim for depends on the kind of work. [goal, floor, name] */
export function goalFor(j) {
  const cats = (j.lines || []).map(kindOf);
  if (cats.includes('System replacement')) return [45, 35, 'system replacement']; if (cats.includes('Mini split installs') || cats.includes('Ductwork')) return [50, 40, 'mini split and duct work'];
  return [65, 50, 'service work'];
}
/** What a membership would take off this visit today. */
export function planSaves(j) {
  if (memberJob(j) || !item('PLAN-1') || j.frozen) return 0; let s = 0, diag = 0, rep = 0;
  for (const l of j.lines || []) { const p = known(l.code), a = amount(l); if (!p) continue; if (isDiag(l.code)) diag += a; else { if (REPAIRS.has(kindOf(l))) rep += a; if ((l.tier || 'std') === 'std' && p.price_member != null) s += Math.max(0, a - r2(num(l.qty) * num(p.price_member))); } }
  return r2(s + (j.credit === 'off' ? 0 : diag - Math.min(diag, rep)));
}
/** Moves standard-price lines to member prices, or back when a plan is taken off. Prices typed by hand are left alone. */
export function reprice(j, member) {
  for (const l of j.lines || []) { const p = known(l.code); if (!p || p.price_member == null) continue; const from = member ? 'std' : 'member', to = member ? 'member' : 'std';
    if ((l.tier || 'std') === from) { if (Math.abs(num(l.price) - num(priceOf(p, from))) < 0.005) l.price = num(priceOf(p, to)); l.tier = to; } }
  return j;
}

// ---- options ----
/** The next visit on the schedule for a customer. */
export const nextVisit = (id) => of('jobs', 'customer', id).filter((j) => isOpen(j) && !isQuote(j) && j.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];
export const goodOptions = (j) => (j.options || []).filter((o) => (o.lines || []).length);
export const isQuote = (j) => isOpen(j) && !j.chosen && (goodOptions(j).length > 0 || (j.type === 'Estimate' && (j.lines || []).length > 0 && !j.sig));
export const quoteFrom = (j) => { const o = goodOptions(j).map((x) => linesTotal(x.lines)); return o.length ? Math.min(...o) : money(j).total; };
/** Moves the chosen option onto the job, replacing an earlier choice but keeping any other work already priced. */
export function choose(j, id) {
  const o = (j.options || []).find((x) => x.id === id); if (!o) return j; if (j.chosen && j.chosen !== id) delete j.sig; // the old signature was for different work
  j.lines = (j.lines || []).filter((l) => !l.opt && !/^SYS-QUOTE/.test(l.code || '')); j.lines.push(...clone(o.lines).map((l, i) => ({ ...l, id: `${id}-${i}`, opt: id }))); j.chosen = id;
  if (j.type === 'Estimate' && o.lines.some((l) => EQUIPMENT.has(kindOf(l)))) j.type = 'Install'; return j;
}
/** A signature covers a price. If the price goes up later, it needs a new one. */
export const needsNewSign = (j) => !!j.sig && money(j).total > num(j.sig.total) + 0.004;

// ---- numbering ----
const top = (kind, f) => all(kind).reduce((n, x) => Math.max(n, parseInt(String(x[f] ?? '').replace(/^\D+/, ''), 10) || 0), 1000);
export const nextJob = (tag = '') => `${top('jobs', 'num') + 1}${tag}`;
export const nextOrder = (tag = '') => `PO-${top('orders', 'num') + 1}${tag}`;
export const jobsNewest = () => once('jobsNewest', () => all('jobs').sort((a, b) => String(b.date || '9').localeCompare(String(a.date || '9')) || (parseInt(b.num, 10) || 0) - (parseInt(a.num, 10) || 0)));

// ---- time ----
export const openPunch = (tid) => of('punches', 'tech', tid).find((p) => !p.out);
/** Hours that fall between two dates. A shift that runs past midnight is split, so Sunday night into Monday lands in the right weeks. */
export function hoursIn(tid, a, b) {
  const part = between(a, b); return of('punches', 'tech', tid).reduce((h, p) => h + part(p), 0);
}
/** The part of a shift that falls between two dates. b is the day after the last one. */
export const between = (a, b) => { const A = day(a).toISOString(), B = day(b).toISOString(), now = nowISO(); return (p) => { const out = p.out || now; return p.in < B && out > A ? hours({ in: p.in > A ? p.in : A, out: out < B ? out : B }) : 0; }; };
export const hoursOn = (tid, d) => hoursIn(tid, d, addDays(d, 1));
export const weekHours = (tid, wk) => hoursIn(tid, wk, addDays(wk, 7));

// ---- payroll ----
export function periodOf(d) { const c = costs(); if (c.payPeriod !== 'biweekly') return [monday(d), 7]; const a = monday(c.payAnchor || d); return [addDays(a, Math.floor(gap(a, d) / 14) * 14), 14]; }
export const payId = (start, len) => `${start}_${len}`;
export const paidRun = (d) => all('payroll').find((p) => p.paid && d >= p.start && d <= p.end); // whichever schedule it was paid under
export function payRun(start, len) {
  const c = costs(), rec = get('payroll', payId(start, len)) || {}; if (rec.paid) return { rows: rec.rows || [], rec, skipped: [], gross: num(rec.gross) };
  const weeks = []; for (let i = 0; i < len; i += 7) weeks.push(addDays(start, i)); const skipped = weeks.filter((w) => paidRun(w)), due = weeks.filter((w) => !skipped.includes(w));
  const rows = all('team').filter((t) => t.role !== 'Owner').map((t) => {
    const rate = wage(t.id), bonus = Math.max(0, num(rec.bonus?.[t.id])), h = due.map((w) => weekHours(t.id, w)), tot = h.reduce((a, b) => a + b, 0); let reg = 0, ot = 0, prem = 0;
    // A bonus raises that week's overtime rate, the way federal overtime rules work it out.
    for (const x of h) { const o = Math.max(0, x - num(c.otAfter)); reg += x - o; ot += o; if (o > 0) prem += o * ((x * rate + (tot ? bonus * x / tot : 0)) / x) * 0.5; }
    return { id: t.id, name: t.name, role: t.role, rate, reg: r2(reg), ot: r2(ot), bonus, gross: r2(tot * rate + bonus + prem) };
  }).filter((x) => x.reg + x.ot > 0.004 || x.bonus > 0);
  return { rows, rec, skipped, gross: r2(rows.reduce((a, x) => a + x.gross, 0)) };
}
export function markPaid(start, len) { const { rows, rec, gross } = payRun(start, len); if (rec.paid || !rows.length) return null; return put('payroll', { ...clone(rec), id: payId(start, len), start, end: addDays(start, len - 1), paid: true, paidAt: nowISO(), day: today(), rows: clone(rows), gross }); }
export const undoPaid = (id) => edit('payroll', id, (r) => { r.paid = false; delete r.rows; delete r.paidAt; delete r.gross; delete r.day; });

// ---- where the money went, by date ----
export function books(a, b) {
  const inR = (d) => !!d && d >= a && d <= b, cats = {}; let took = 0, gave = 0, tax = 0, out = 0; const jobs = [];
  for (const j of all('jobs')) {
    const m = money(j); for (const p of j.payments || []) if (inR(p.date)) { const x = num(p.amount); if (x >= 0) took += x; else gave -= x; if (m.total > 0) tax += x * m.tax / m.total; }
    if (j.status === 'Done' && inR(j.frozen?.day || j.date) && m.rev > 0) jobs.push([j, m]);
  }
  for (const x of all('expenses')) if (inR(x.date)) { const v = num(x.amount); out += v; cats[x.category || 'Other'] = (cats[x.category || 'Other'] || 0) + v; }
  for (const p of all('payroll')) if (p.paid && inR(p.day)) { out += num(p.gross); cats.Payroll = (cats.Payroll || 0) + num(p.gross); }
  const rev = jobs.reduce((s, x) => s + x[1].rev, 0), profit = jobs.reduce((s, x) => s + x[1].profit, 0);
  return { took: r2(took), gave: r2(gave), net: r2(took - gave), tax: r2(tax), out: r2(out), left: r2(took - gave - out), cats: Object.entries(cats).map(([k, v]) => [k, r2(v)]).sort((x, y) => y[1] - x[1]), jobs, rev: r2(rev), profit: r2(profit), margin: rev ? profit / rev : 0, ticket: jobs.length ? r2(rev / jobs.length) : 0 };
}

// ---- follow-ups: everything that slips through the cracks, worked out from the records ----
export const FOLLOW = { owed: 'Money owed', quote: 'Open estimates', late: 'Unfinished jobs', refund: 'Refunds due', renew: 'Plan renewals', tune: 'Tune-ups due', review: 'Ask for a review' };
export const followups = () => once('followups', () => {
  const td = today(), out = [], last = {}, coming = new Set();
  for (const j of all('jobs')) { if (!j.date) continue; if (isOpen(j) && addDays(j.date, days(j)) > td) coming.add(j.customer); if (isDone(j) && (j.type === 'Maintenance' || j.type === 'Install') && j.date > (last[j.customer] || '')) last[j.customer] = j.date; }
  for (const j of all('jobs')) {
    if (j.snooze > td) continue; const m = money(j), b = { job: j, c: customer(j.customer), id: j.id, kind: 'jobs', amt: 0 };
    if (j.status === 'Canceled') { if (m.paid > 0.004) out.push({ ...b, k: 'refund', amt: m.paid, why: 'Canceled after they paid', age: 0 }); continue; }
    if (isDone(j)) {
      if (m.bal > 0.004) { const d = j.invoicedAt ? dOf(j.invoicedAt) : j.date; out.push({ ...b, k: 'owed', amt: m.bal, why: j.invoicedAt ? `Invoiced ${ago(d)}` : 'Finished, no invoice sent', age: gap(d, td), text: j.invoicedAt ? 'pay' : '' }); }
      else if (m.bal < -0.004) out.push({ ...b, k: 'refund', amt: -m.bal, why: 'Paid more than the total', age: 0 });
      else if (m.paid > 0 && !j.reviewAsked && j.doneAt && gap(dOf(j.doneAt), td) <= 14 && j.type !== 'Callback' && j.type !== 'Warranty') out.push({ ...b, k: 'review', why: `Finished ${ago(dOf(j.doneAt))}`, age: 0, text: 'review' });
      continue;
    }
    if (isQuote(j) && (j.sentAt || (j.date && j.date < td))) { const d = j.sentAt ? dOf(j.sentAt) : j.date; out.push({ ...b, k: 'quote', amt: quoteFrom(j), from: goodOptions(j).length > 1, why: `${j.sentAt ? 'Sent' : 'Visited'} ${ago(d)}`, age: gap(d, td), text: 'quote' }); }
    else if (j.date && addDays(j.date, days(j)) <= td) out.push({ ...b, k: 'late', why: `${stateOf(j).label} since ${fmtDay(j.date, SHORT)}`, age: gap(j.date, td) });
  }
  for (const c of all('customers')) {
    const p = planOf(c.id); if (!p || c.snooze > td) continue; const b = { c, id: c.id, kind: 'customers', amt: 0 };
    if (p.until && p.until <= addDays(td, 30) && gap(p.until, td) < 120) out.push({ ...b, k: 'renew', why: p.until < td ? `Ran out ${ago(p.until)}` : `Renews ${ago(p.until)}`, age: gap(p.until, td), text: 'renew' });
    if (p.until && p.until < td) continue; const l = last[c.id] || '', since = l || p.since || '';
    if (!coming.has(c.id) && (!since || gap(since, td) > 165)) out.push({ ...b, k: 'tune', why: l ? `Last visit ${fmtDay(l, { ...SHORT, year: 'numeric' })}` : 'No tune-up on file', age: since ? gap(since, td) : 999, text: 'tune' });
  }
  const order = Object.keys(FOLLOW); return out.sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k) || b.amt - a.amt || b.age - a.age);
});

/** Every dollar owed on finished work, whether or not its reminder is resting. */
export const owedNow = () => once('owedNow', () => { const L = all('jobs').filter((j) => isDone(j) && money(j).bal > 0.004); return { n: L.length, sum: r2(L.reduce((a, j) => a + money(j).bal, 0)) }; });

// ---- finding people ----
export function findCustomers(q, max = 8) {
  const t = fold(q).trim(), d = /^[\d\s().+-]+$/.test(t) && !/^\d\d \d(\.\d)?$/.test(t) ? digits(t) : ''; if (!t) return []; // "45/5 cap" isn't a phone number
  return all('customers').map((c) => { const n = fold(c.name), a = fold(`${c.address || ''} ${c.city || ''}`); return [c, n.startsWith(t) ? 4 : n.split(/\s+/).some((w) => w.startsWith(t)) ? 3 : n.includes(t) ? 2 : d.length >= 3 && digits(c.phone).includes(d) ? 2 : t.length > 2 && a.includes(t) ? 1 : 0]; }).filter((x) => x[1]).sort((x, y) => y[1] - x[1] || String(x[0].name).localeCompare(y[0].name)).slice(0, max).map((x) => x[0]);
}
export const alreadyHave = (name, phone, except) => { const n = fold(name).trim(), p = digits(phone).slice(-10); return all('customers').find((c) => c.id !== except && ((p.length === 10 && digits(c.phone).slice(-10) === p) || (n.length > 3 && fold(c.name).trim() === n))); };
export { by };

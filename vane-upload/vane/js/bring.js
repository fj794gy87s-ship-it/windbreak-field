// Bringing records over from the older Windbreak app, from a backup file, or back in from a Vane backup.
// The old records are only read. Anything already in Vane is left alone, so this can be run again safely.
import { get, put, KINDS, spaceFor } from './store.js';
import { COMPANY, COSTS, money } from './rules.js';
import { clone, isDay, dOf, gap, num, nowISO, r2 } from './util.js';

const STATUS = { Unscheduled: 'Open', Scheduled: 'Open', Dispatched: 'On the way', 'On site': 'Working', 'Parts pending': 'Waiting', Done: 'Done', Invoiced: 'Done', Paid: 'Done', Canceled: 'Canceled' };
const LIST = { ac: 'ac', furn: 'furnace', hp: 'hp', mini: 'mini', start: 'start', dual: 'both' };
const keep = (o, keys) => { const out = {}; for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') out[k] = o[k]; return out; };
const noon = (d) => new Date(`${isDay(d) ? d : '2026-01-01'}T12:00:00`).toISOString();
const rows = (a, name) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object').map((x, i) => ({ ...x, id: x.id || `${name}${i}` })) : []);
const lines = (a) => rows(a, 'l').map((l) => ({ ...keep(l, ['id', 'code', 'desc', 'tier', 'opt']), qty: num(l.qty ?? 1), price: num(l.price) }));

/** old: { settings:[...], team:[...], customers:[...], jobs:[...], punches, expenses, pos, payroll, lessons, chats } */
export function convert(old, { samples = false } = {}) {
  const out = [], add = (kind, o) => out.push([kind, o]), list = (k) => (Array.isArray(old[k]) ? old[k] : []).filter((x) => x && x.id && (samples || !x.sample)), s = list('settings').find((x) => x.id === 'main') || {}, now = nowISO();
  if (s.id) { add('settings', { id: 'main', ...keep(s, ['company', 'tagline', 'phone', 'email', 'license', 'address', 'terms', 'reviewUrl']), taxRate: num(s.retailRate ?? COMPANY.taxRate) }); add('pay', { id: 'costs', ...keep(s, Object.keys(COSTS)) }); }
  for (const t of list('team')) { add('team', { id: t.id, ...keep(t, ['name', 'role', 'phone', 'email', 'order']), active: t.active !== false }); if (num(t.rate)) add('pay', { id: `w-${t.id}`, rate: num(t.rate) }); }
  const units = new Map();
  for (const c of list('customers')) {
    const u = rows(c.equipment, 'u').map((x) => keep(x, ['id', 'type', 'brand', 'model', 'serial', 'refrigerant', 'size', 'installed', 'location', 'notes'])); units.set(c.id, u);
    add('customers', { id: c.id, ...keep(c, ['name', 'phone', 'email', 'address', 'city', 'notes', 'access', 'lang', 'snooze']), units: u, ...(c.member ? { plan: { ...keep({ since: c.memberSince, until: c.memberRenew }, ['since', 'until']), asOf: now } } : {}) });
  }
  const wages = new Set(list('payroll').map((p) => p.expenseId).filter(Boolean));
  for (const j of list('jobs')) {
    const done = STATUS[j.status] === 'Done', doneAt = j.doneAt || j.paidAt || j.invoicedAt || noon(j.date), options = rows(j.options, 'o').map((o) => ({ id: o.id, name: o.name || 'Option', lines: lines(o.lines) })), chosen = Number.isInteger(j.chosen) ? options[j.chosen]?.id : options.find((o) => o.id === j.chosen)?.id;
    const x = { id: j.id, num: String(j.num ?? ''), customer: j.customerId || '', ...keep(j, ['type', 'date', 'time', 'win', 'days', 'tech', 'summary', 'discount', 'credit', 'custPo', 'snooze', 'reviewAsked', 'lost', 'arrivedAt', 'by']), status: STATUS[j.status] || 'Open', lines: lines(j.lines).map((l) => (l.opt ? { ...l, opt: chosen || 'chosen' } : l)), parts: rows(j.parts, 'p').map((p) => ({ ...keep(p, ['id', 'partNo', 'desc', 'from']), qty: num(p.qty ?? 1), cost: num(p.cost) })), payments: rows(j.payments, 'pay').map((p) => ({ ...keep(p, ['id', 'method', 'ref', 'date', 'by']), amount: num(p.amount) })) };
    if (j.techNotes) x.found = j.techNotes; if (j.taxMode === 'retail') x.taxed = true; if (j.costsFinal) x.partsDone = true; if (options.length) x.options = options; if (chosen) x.chosen = chosen; if (j.estSentAt) x.sentAt = j.estSentAt;
    if (done) { x.doneAt = doneAt; x.firstDone = doneAt; x.frozen = { credit: j.frozen?.credit || 'none', taxRate: num(j.frozen?.taxRate ?? s.retailRate ?? COMPANY.taxRate), day: isDay(j.date) ? j.date : dOf(doneAt) }; if (j.status !== 'Done') x.invoicedAt = j.invoicedAt || doneAt; }
    if (!x.date && x.status === 'Open') delete x.time;
    if (j.photos?.length) x.photos = rows(j.photos, 'ph').filter((p) => p.id && !p.img).map((p) => ({ id: p.id, tag: p.tag || p.t || 'Other', at: p.at || doneAt, old: true })); if (j.sig?.img) x.sig = { ...keep(j.sig, ['img', 'name', 'at']), total: num(j.sig.total) };
    if (j.readings) x.readings = clone(j.readings); if (j.checks?.tpl && LIST[j.checks.tpl]) x.checks = { list: LIST[j.checks.tpl], r: clone(j.checks.r || {}), n: clone(j.checks.n || {}) };
    const e = units.get(j.customerId)?.[j.equip]; if (j.equip !== '' && j.equip != null && e) x.unit = e.id; if (j.loadcalc) x.load = clone(j.loadcalc); if (Array.isArray(j.log)) x.log = rows(j.log, 'g').map((g) => keep(g, ['id', 'at', 't', 'by']));
    x.wasPaid = j.status === 'Paid'; add('jobs', x);
  }
  for (const p of list('punches')) if (p.in) add('punches', { id: p.id, tech: p.tech, in: p.in, out: p.out || null, job: p.jobId || '', ...keep(p, ['note']) });
  for (const x of list('expenses')) if (!wages.has(x.id) && !/^pay-/.test(x.id)) add('expenses', { id: x.id, ...keep(x, ['date', 'vendor', 'category', 'po', 'inv', 'method', 'note', 'by']), amount: num(x.amount), job: x.jobId || '' });
  for (const p of list('pos')) add('orders', { id: p.id, num: p.number || '', ...keep(p, ['date', 'vendor', 'status', 'inv', 'by']), job: p.jobId || '', items: rows(p.items, 'i').map((i) => ({ ...keep(i, ['id', 'partNo', 'desc']), qty: num(i.qty ?? 1), cost: num(i.cost) })), tax: num(p.tax), ship: num(p.ship), ...(p.expenseId ? { expense: p.expenseId } : {}) });
  for (const p of list('payroll')) { const start = p.start || String(p.id).slice(0, 10); if (!isDay(start) || !p.paid) continue; const end = p.end || start, len = gap(start, end) + 1; add('payroll', { id: `${start}_${len}`, start, end, paid: true, paidAt: p.paidAt || noon(end), day: p.paidAt ? dOf(p.paidAt) : end, gross: num(p.gross), rows: rows(p.lines, 'r').map((l) => ({ id: l.tech || l.id, ...keep(l, ['name', 'role']), reg: num(l.reg), ot: num(l.ot), rate: num(l.rate), bonus: num(l.bonus), gross: num(l.gross) })) }); }
  for (const n of list('lessons')) add('notes', { id: n.id, ...keep(n, ['title', 'unit', 'symptom', 'cause', 'fix', 'at', 'by', 'proven']), tags: Array.isArray(n.tags) ? n.tags.map(String) : [] });
  for (const c of list('chats')) add('chats', { id: c.id, ...keep(c, ['title', 'by', 'at']), job: c.job || '', msgs: rows(c.msgs, 'm').map((m) => ({ id: m.id, me: m.r === 'u', t: m.t || '', at: m.at || c.at, ...(m.src?.length ? { src: m.src } : {}), ...(m.ph?.length ? { ph: m.ph } : {}) })) });
  return out;
}
/** Saves converted records. Returns how many of each kind were added. */
export function bringIn(list) {
  const n = {}, fresh = new Set();
  for (const [kind, o] of list) {
    if (kind === 'settings' || kind === 'pay') { const cur = get(kind, o.id); if (cur) { const mix = { ...o, ...Object.fromEntries(Object.entries(cur).filter(([, v]) => v !== '' && v != null)) }; put(kind, mix); continue; } }
    if (spaceFor(kind).rec.has(`${kind}|${o.id}`)) continue; const { wasPaid, ...x } = o; put(kind, x); n[kind] = (n[kind] || 0) + 1; if (kind === 'jobs' && wasPaid) fresh.add(o.id);
  }
  // The old app let a job be marked paid with nothing recorded. Keep those closed instead of chasing the customer for money.
  for (const id of fresh) { const j = get('jobs', id), m = money(j); if (j.status === 'Done' && m.bal > 0.004) put('jobs', { ...j, payments: [...(j.payments || []), { id: 'closed-before', amount: r2(m.bal), method: 'Other', date: j.frozen?.day || j.date, ref: 'Marked paid in the old app' }] }); }
  return n;
}
export const fromRows = (list) => { const o = {}; for (const r of list) (o[r.collection] ||= []).push({ ...r.data, id: r.id }); return o; };

// ---- Vane's own backup ----
export const backup = () => JSON.stringify({ app: 'Vane', version: 1, at: nowISO(), records: Object.fromEntries(KINDS.map((k) => [k, [...spaceFor(k).live[k].values()]])) }, null, 1);
/** Reads either kind of backup file. */
export function readBackup(text) {
  let o; try { o = JSON.parse(text); } catch { throw new Error('That file isn\'t a backup from this app.'); }
  if (o?.app === 'Vane' && o.records) return KINDS.flatMap((k) => (Array.isArray(o.records[k]) ? o.records[k] : []).filter((x) => x?.id).map((x) => [k, x]));
  if (o && typeof o === 'object' && (Array.isArray(o.jobs) || Array.isArray(o.customers))) return convert(o); throw new Error('That file isn\'t a backup from this app.');
}

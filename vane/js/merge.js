// Two people can change the same record at the same time, on different phones, with or without signal.
// Every record is compared with the copy it started from, so only what was really changed here lands on top of the newest copy.
import { same, clone, uid } from './util.js';

// Rows inside a record carry ids, so a row can be recognized no matter where it sits in the list.
const ROWS = { jobs: ['lines', 'parts', 'options', 'payments', 'photos', 'log'], orders: ['items'], customers: ['units'], chats: ['msgs'], payroll: ['rows'] };
const LONG = new Set(['notes', 'found', 'access']); // free text: if two people both wrote something, keep both

export function withIds(kind, o) {
  const fix = (rows) => { const seen = new Set(); for (const x of rows) if (x && typeof x === 'object') { x.id = x.id ? String(x.id).replace(/[^\w-]/g, '-') : uid(); if (seen.has(x.id)) x.id = uid(); seen.add(x.id); } };
  for (const k of ROWS[kind] || []) if (Array.isArray(o[k])) { fix(o[k]); if (k === 'options') for (const p of o[k]) if (Array.isArray(p?.lines)) fix(p.lines); }
  return o;
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const rowList = (a) => Array.isArray(a) && a.every((x) => isObj(x) && x.id);

/** base: the copy this phone started from. mine: what it is here now. theirs: the newest copy from the database. */
export function merge3(base, mine, theirs, key = '') {
  if (same(mine, base) || same(mine, theirs)) return theirs;
  if (same(theirs, base)) return mine;
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    if (!rowList(mine) || !rowList(theirs) || !rowList(b)) return mine;
    const was = new Map(b.map((x) => [x.id, x])), here = new Map(mine.map((x) => [x.id, x])), there = new Set(theirs.map((x) => x.id)), out = [];
    for (const t of theirs) { const m = here.get(t.id); if (m) out.push(merge3(was.get(t.id), m, t)); else if (!was.has(t.id)) out.push(t); }
    for (const m of mine) if (!was.has(m.id) && !there.has(m.id)) out.push(m);
    return key === 'log' || key === 'msgs' ? out.sort((x, y) => String(x.at).localeCompare(String(y.at))) : out;
  }
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = { ...theirs };
    for (const k of new Set([...Object.keys(mine), ...Object.keys(b)])) { const v = merge3(b[k], mine[k], theirs[k], k); if (v === undefined) delete out[k]; else out[k] = v; }
    return out;
  }
  if (LONG.has(key) && typeof mine === 'string' && typeof theirs === 'string' && mine && theirs) {
    if (theirs.includes(mine)) return theirs; if (mine.includes(theirs)) return mine;
    const b = typeof base === 'string' ? base : '';
    return b && mine.startsWith(b) && theirs.startsWith(b) ? `${theirs}\n${mine.slice(b.length).trim()}` : `${theirs}\n${mine}`;
  }
  return mine;
}
const CLOSED = new Set(['Done', 'Canceled']);
const take = (o, from, keys) => { for (const k of keys) if (from[k] === undefined) delete o[k]; else o[k] = clone(from[k]); };
const SOLD = ['chosen', 'lines', 'sig'], PRICE = [...SOLD, 'credit', 'discount', 'taxed'], DONE = ['status', 'frozen', 'doneAt', 'firstDone', 'invoicedAt'];
const ids = (a) => new Set((a || []).map((x) => x.id));
/** Did this copy finish the job, or take money, since the last copy both sides knew? */
const mattered = (base, x) => (x.status === 'Done' && base?.status !== 'Done') || (x.payments || []).some((p) => !ids(base?.payments).has(p.id));
/** Some fields of a job only make sense together, so they're settled as a group after a merge. The answer is the same whichever phone gets through first. */
function settleJob(o, base, mine, theirs) {
  const was = base || {}, done = (x) => x.status === 'Done' && was.status !== 'Done', shut = (x) => CLOSED.has(x.status) && !CLOSED.has(was.status);
  const fresh = (x) => (x.sig && !same(x.sig, was.sig) ? String(x.sig.at || '1') : ''); // when the customer signed on that phone, if they did
  // Finishing locks the price that was agreed to, so the whole price comes from the phone that finished. A finish beats a cancel.
  // If both finished, the first one in stands, unless only the other one has the customer's signature and no invoice went out.
  const f = done(theirs) && !(done(mine) && fresh(mine) && !fresh(theirs) && !theirs.invoicedAt) ? theirs : done(mine) ? mine : null;
  if (f) {
    take(o, f, [...DONE, ...PRICE]); const late = ((f === theirs ? mine : theirs).lines || []).filter((l) => !l.opt && !ids(was.lines).has(l.id) && !ids(f.lines).has(l.id));
    if (late.length && !ids(o.log).has(`late-${late[0].id}`)) (o.log ||= []).push({ id: `late-${late[0].id}`, at: f.doneAt || '', t: `Not billed, the job was already finished: ${late.map((l) => `${l.desc}, $${(+l.qty * +l.price || 0).toFixed(2)}`).join('; ')}` });
  }
  // A job somebody canceled can't be opened again by a phone that hadn't heard.
  else if (shut(theirs) && o.status !== theirs.status) take(o, theirs, DONE);
  // Two people picked different options: keep one system, not both, and only the signature that goes with it. The one the customer signed wins.
  else if (mine.chosen && theirs.chosen && mine.chosen !== theirs.chosen && mine.chosen !== was.chosen && theirs.chosen !== was.chosen) {
    const w = fresh(mine) >= fresh(theirs) ? mine : theirs, other = w === mine ? theirs : mine;
    take(o, w, ['chosen']); if (fresh(w)) take(o, w, ['sig']); else delete o.sig;
    o.lines = [...clone(w.lines || []), ...clone(other.lines || []).filter((l) => !l.opt && !ids(w.lines).has(l.id) && !ids(was.lines).has(l.id))];
  } else if (mine.chosen === theirs.chosen) { if (fresh(mine) || fresh(theirs)) take(o, fresh(mine) >= fresh(theirs) ? mine : theirs, ['sig']); }
  else if (o.chosen) take(o, theirs.chosen !== was.chosen ? theirs : mine, ['sig']); // only one of them changed the option, and a signature belongs to the option it was for
  if (o.status !== 'Done') { delete o.frozen; delete o.doneAt; delete o.invoicedAt; }
  if (o.chosen && Array.isArray(o.lines)) o.lines = o.lines.filter((l) => !l.opt || l.opt === o.chosen);
  // A job that was deleted on one phone while another took money or finished it comes back, so the money isn't lost.
  if (o.deleted && !was.deleted && ((!mine.deleted && mattered(was, mine)) || (!theirs.deleted && mattered(was, theirs)))) { delete o.deleted; delete o.deletedAt; }
  return o;
}
export function merged(kind, base, mine, theirs) { const o = withIds(kind, clone(merge3(base ?? undefined, mine, theirs))); return kind === 'jobs' ? settleJob(o, base, mine, theirs) : o; }

/** A change went out but the answer never came back. Looking at the database's newest copy, did it get there? */
export function landed(base, out, theirs) {
  if (!out) return false; if (same(out, theirs)) return true; const b = base || {}, changedKeys = Object.keys({ ...b, ...out }).filter((k) => k !== 'id' && !same(b[k], out[k]));
  let rows = 0; for (const k of changedKeys) if (rowList(out[k])) { const old = ids(b[k]), there = ids(rowList(theirs[k]) ? theirs[k] : []); for (const x of out[k]) if (!old.has(x.id) && !x.opt && !String(x.id).startsWith('late-')) { if (there.has(x.id)) return true; rows++; } } // only this phone could have made that row (lines from a chosen option get the same id on every phone, so they prove nothing)
  return !rows && changedKeys.length > 0 && changedKeys.every((k) => same(out[k], theirs[k]));
}

// Everything the app knows, in memory, with each change saved on the phone the moment it happens.
// There are two separate spaces: the real shop, and a practice shop that can never touch it.
import { clone, same, uid, ls, today } from './util.js';
import { merged, withIds, landed } from './merge.js';

export const KINDS = ['settings', 'pay', 'team', 'items', 'customers', 'jobs', 'punches', 'expenses', 'orders', 'payroll', 'notes', 'chats'];
const SHARED = new Set(['notes', 'chats']); // what the shop has learned is real, even while practicing

export class Space {
  constructor(name) { this.name = name; this.clear(); this.keep = () => {}; this.touched = () => {}; }
  clear() { this.rec = new Map(); this.live = Object.fromEntries(KINDS.map((k) => [k, new Map()])); this.waiting = new Set(); this.ver = (this.ver || 0) + 1; }
  key(kind, id) { return kind + '|' + id; }
  index(r) { const m = this.live[r.kind]; if (!m) return; if (r.cur.deleted) m.delete(r.id); else m.set(r.id, r.cur); r.dirty ? this.waiting.add(this.key(r.kind, r.id)) : this.waiting.delete(this.key(r.kind, r.id)); this.ver++; }
  /** A change made on this phone. */
  set(kind, id, data) {
    const k = this.key(kind, id), r = this.rec.get(k) || { kind, id, cur: null, base: null, rev: 0, n: 0, dirty: false };
    if (!r.dirty) { r.base = r.rev ? r.cur : null; r.dirty = true; }
    r.cur = data; r.n++; delete r.err; this.rec.set(k, r); this.index(r); this.keep([r]); this.touched();
  }
  /** The newest copy from the database. Unsent changes here are laid on top of it. Returns true if anything changed. */
  remote({ kind, id, data, rev }, full = false) {
    if (!this.live[kind]) return false;
    const k = this.key(kind, id), r = this.rec.get(k); data = { ...data, id };
    if (r && rev <= r.rev && !(full && (rev < r.rev || (!r.dirty && !same(r.cur, data))))) return false; // a full download may reset a copy that no longer matches
    if (!r || !r.dirty) { const x = { kind, id, cur: data, base: null, rev, n: r?.n || 0, dirty: false }; this.rec.set(k, x); this.index(x); this.keep([x]); return true; }
    const base = landed(r.base, r.out, data) ? r.out : r.base; delete r.out; // what this phone sent did arrive, even though the answer got lost
    r.cur = merged(kind, base, r.cur, data); r.base = data; r.rev = rev; if (same(r.cur, data)) { r.dirty = false; r.base = null; }
    this.index(r); this.keep([r]); return true;
  }
  /** About to send this copy. Kept until the database answers, in case the answer gets lost. */
  sending(k, data) { const r = this.rec.get(k); if (r) { r.out = data; this.keep([r]); } }
  /** The database confirmed what was sent. Anything typed since then is still waiting. */
  sent(k, n, data, rev) {
    const r = this.rec.get(k); if (!r) return; delete r.out;
    if (rev >= r.rev) { r.rev = rev; if (r.n === n) { r.dirty = false; r.base = null; r.cur = { ...data, id: r.id }; } else r.base = data; delete r.err; }
    this.index(r); this.keep([r]);
  }
  /** Another tab on this phone saved something. */
  adopt(rows, gone = []) { for (const r of rows) if (this.live[r.kind]) { this.rec.set(this.key(r.kind, r.id), r); this.index(r); } for (const k of gone) { const r = this.rec.get(k); if (r) { this.rec.delete(k); this.live[r.kind]?.delete(r.id); this.waiting.delete(k); this.ver++; } } }
  /** Give up on a change the database won't take, and go back to the copy it has. */
  discard(k) { const r = this.rec.get(k); if (!r) return; if (!r.base) return this.gone(k); r.cur = r.base; r.base = null; r.dirty = false; r.n++; delete r.err; delete r.out; this.index(r); this.keep([r]); }
  refused(k, err) { const r = this.rec.get(k); if (r) { r.err = err; delete r.out; this.keep([r]); this.ver++; } }
  load(rows) { for (const r of rows) if (r?.kind && r.cur && this.live[r.kind]) { this.rec.set(this.key(r.kind, r.id), r); this.index(r); } }
  /** Records kept in the backup storage while the main storage wouldn't open. Unsent ones are laid on top of what's here. */
  absorb(rows) {
    const out = []; for (const r of rows) {
      if (!r?.cur || !this.live[r.kind]) continue; const k = this.key(r.kind, r.id), old = this.rec.get(k); if (old && !r.dirty) continue;
      const x = !old ? r : { ...old, cur: merged(r.kind, r.base, r.cur, old.cur), base: old.dirty ? old.base : old.rev ? old.cur : null, dirty: true, n: Math.max(old.n, r.n) + 1 }; this.rec.set(k, x); this.index(x); out.push(x);
    } if (out.length) this.keep(out); return out.length;
  }
  gone(k) { const r = this.rec.get(k); if (r) { this.rec.delete(k); this.live[r.kind]?.delete(r.id); this.waiting.delete(k); this.ver++; this.keep([], [k]); } }
}

export const Real = new Space('real'), Practice = new Space('practice');
export let practicing = ls.get('practice') === '1';
let S = practicing ? Practice : Real;
export const space = () => S;
export const spaceFor = (kind) => (SHARED.has(kind) ? Real : S);
export function usePractice(on) { practicing = on; S = on ? Practice : Real; ls.set('practice', on ? '1' : ''); changed(); }

// ---- telling the screen that something changed ----
let watch = () => {};
export const onChange = (f) => { watch = f; };
export const changed = () => watch();
export const version = () => S.ver + '.' + Real.ver + '.' + S.name;

// ---- reading. Records are never changed directly, only through edit(). ----
export const get = (kind, id) => spaceFor(kind).live[kind].get(id);
export const all = (kind) => [...spaceFor(kind).live[kind].values()];

// ---- writing ----
export function put(kind, o) { const x = withIds(kind, clone(o)); if (!x.id) x.id = uid(); const old = get(kind, x.id); if (same(old, x)) return old; spaceFor(kind).set(kind, x.id, x); changed(); return x; }
export function edit(kind, id, fn) { const old = get(kind, id); if (!old) return null; const x = clone(old); fn(x); return put(kind, x); }
/** Deleted records are only marked, so nothing is lost and another phone's change can't bring back half a record. */
export function remove(kind, id) { const o = get(kind, id); if (!o) return; const sp = spaceFor(kind); sp.set(kind, id, { ...o, deleted: true, deletedAt: new Date().toISOString() }); changed(); return () => restore(kind, id, sp); }
export function restore(kind, id, sp = spaceFor(kind)) { const r = sp.rec.get(sp.key(kind, id)); if (!r) return; const o = { ...r.cur }; delete o.deleted; delete o.deletedAt; sp.set(kind, id, o); changed(); }
export const trash = () => [...S.rec.values()].filter((r) => r.cur.deleted && r.cur.deletedAt).sort((a, b) => b.cur.deletedAt.localeCompare(a.cur.deletedAt));
export const refusedCount = () => { let n = 0; for (const k of Real.waiting) if (Real.rec.get(k)?.err) n++; return n; };

// ---- lookups that would be slow to repeat: built once, thrown away when anything changes ----
let memo = {}, memoVer = '';
export function once(name, build) { const v = version() + today(); if (v !== memoVer) { memo = {}; memoVer = v; } return name in memo ? memo[name] : (memo[name] = build()); }
export const by = (kind, field) => once(`by:${kind}:${field}`, () => { const m = new Map(); for (const x of all(kind)) { const k = x[field]; if (k) (m.get(k) || m.set(k, []).get(k)).push(x); } return m; });
export const of = (kind, field, id) => by(kind, field).get(id) || [];

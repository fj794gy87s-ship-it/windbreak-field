// Saving on the phone. Each change is written by itself, together with whether it still needs to be sent,
// so closing the app or losing power can't separate a change from its place in line.
import { ls } from './util.js';

let full = () => {};
export const onFull = (f) => { full = f; };
const idb = (name) => new Promise((ok, no) => {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => { for (const s of ['rec', 'photos', 'misc']) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); setTimeout(() => no(new Error('slow')), 5000);
});

export class Disk {
  constructor(space) { this.space = space; this.db = null; this.queue = new Map(); this.busy = null; this.fallback = new Map(); space.keep = (rows, gone) => this.save(rows, gone); }
  async open() {
    try { this.db = await idb('vane-' + this.space.name); this.db.onversionchange = () => { this.db.close(); this.db = null; }; } catch { this.db = null; }
    try { this.tabs = new BroadcastChannel('vane-' + this.space.name); this.tabs.onmessage = (e) => { if (e.data.wiped) { this.queue.clear(); this.space.clear(); this.onWiped?.(); return; } this.space.adopt(e.data.rows, e.data.gone); this.onTab?.(); }; } catch { /* one tab only */ }
    const spare = ls.json('db-' + this.space.name, []); if (!this.db) return this.space.load(spare);
    this.space.load(await this.read('rec')); if (spare.length) { this.space.absorb(spare); await this.busy; if (!this.stuck) ls.set('db-' + this.space.name, ''); }
  }
  tx(store, mode, f) { return new Promise((ok, no) => { if (!this.db) return no(new Error('no storage')); let r; const t = this.db.transaction(store, mode); try { r = f(t.objectStore(store)); } catch (e) { return no(e); } t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('not saved')); }); }
  read(store) { return this.tx(store, 'readonly', (o) => o.getAll()); }
  save(rows, gone = []) {
    for (const r of rows) this.queue.set(this.space.key(r.kind, r.id), r); for (const k of gone) this.queue.set(k, null);
    try { this.tabs?.postMessage({ rows, gone }); } catch { /* not cloneable or closed */ }
    this.busy ||= Promise.resolve().then(() => this.flush()).finally(() => { this.busy = null; if (this.queue.size && !this.stuck) this.save([]); });
    return this.busy;
  }
  async flush() {
    const batch = this.queue; this.queue = new Map(); if (!batch.size) return;
    if (!this.db) { if (!ls.set('db-' + this.space.name, JSON.stringify([...this.space.rec.values()]))) full(); return; }
    try { await this.tx('rec', 'readwrite', (o) => { for (const [k, r] of batch) r ? o.put(r, k) : o.delete(k); }); this.stuck = false; }
    catch { for (const [k, r] of batch) if (!this.queue.has(k)) this.queue.set(k, r); this.stuck = true; full(); setTimeout(() => { if (this.stuck) { this.stuck = false; this.save([]); } }, 15000); }
  }
  async wipe() { await this.busy; this.queue.clear(); this.space.clear(); this.fallback.clear(); ls.set('db-' + this.space.name, ''); if (this.db) for (const s of ['rec', 'photos', 'misc']) await this.tx(s, 'readwrite', (o) => o.clear()).catch(() => {}); try { this.tabs?.postMessage({ wiped: true }); } catch { /* closed */ } }
  async get(store, k) { if (this.fallback.has(store + k)) return this.fallback.get(store + k); try { return await this.tx(store, 'readonly', (o) => o.get(k)); } catch { return undefined; } }
  async set(store, k, v) { try { await this.tx(store, 'readwrite', (o) => o.put(v, k)); this.fallback.delete(store + k); return true; } catch { this.fallback.set(store + k, v); return false; } }
  /** Reads, changes and writes one value in a single step, so two tabs can't overwrite each other's change. */
  async update(store, k, fn) {
    try { if (this.fallback.has(store + k)) throw new Error('kept in memory'); let next; await this.tx(store, 'readwrite', (o) => { const r = o.get(k); r.onsuccess = () => { next = fn(r.result); o.put(next, k); }; }); return next; } catch { const next = fn(await this.get(store, k)); await this.set(store, k, next); return next; }
  }
  async del(store, k) { this.fallback.delete(store + k); try { await this.tx(store, 'readwrite', (o) => o.delete(k)); } catch { /* nothing there */ } }
}

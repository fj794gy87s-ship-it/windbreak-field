// The practice shop: a made-up company with a full day of jobs. It starts fresh each day and never touches real records.
import { Practice, usePractice } from './store.js';
import { practiceDisk } from './photos.js';
import { addDays, gap, isDay, today, ls, uid } from './util.js';
import { withIds } from './merge.js';

/** Moves every date in the sample so its "today" is really today. */
export function shift(o, n) {
  if (Array.isArray(o)) return o.map((x) => shift(x, n)); if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'payAnchor' ? v : shift(v, n)]));
  if (typeof o !== 'string') return o; if (isDay(o)) return addDays(o, n); if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(o)) { const d = new Date(o); d.setDate(d.getDate() + n); return d.toISOString(); } return o;
}
let open = false;
export async function startPractice(resume = false) {
  if (!open) { await practiceDisk.open(); open = true; }
  if (!resume || ls.get('practice-day') !== today() || !Practice.rec.size) await resetPractice();
  usePractice(true);
}
export async function resetPractice() {
  const s = await (await fetch('data/practice.json')).json(), n = gap(s.day, today()); await practiceDisk.wipe();
  for (const [kind, o] of s.records) { const x = withIds(kind, shift(o, n)); Practice.set(kind, x.id || uid(), x); }
  // Yesterday's sample punches can't run past the present moment.
  for (const p of [...Practice.live.punches.values()]) if (Date.parse(p.in) > Date.now()) Practice.gone(`punches|${p.id}`); else if (p.out && Date.parse(p.out) > Date.now()) Practice.set('punches', p.id, { ...p, out: new Date().toISOString() });
  ls.set('practice-day', today()); ls.set('me-practice', '');
}

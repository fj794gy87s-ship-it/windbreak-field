// The price book: the built-in list plus any prices the owner has changed or added.
import { all, get, once } from './store.js';
import { num } from './util.js';

export const GROUPS = [
  ['Repairs', ['Capacitors', 'Electrical & controls', 'Motors & blowers', 'Refrigerant & sealed system', 'Heating repairs', 'Drains & condensate', 'Mini split service & parts']],
  ['Service and cleaning', ['Service, diagnostics & plans', 'Coil & equipment cleaning']],
  ['Comfort upgrades', ['Indoor air quality', 'Thermostats & controls', 'Ductwork', 'Insulation']],
  ['New equipment', ['Mini split installs', 'System replacement']],
  ['Fees', ['Permits, fees & surcharges']],
];
export const REPAIRS = new Set(GROUPS[0][1]);
export const EQUIPMENT = new Set(GROUPS[3][1]);
export const isDiag = (code) => /^SVC-DIAG/.test(code || '');
export const isPlan = (code) => /^PLAN-/.test(code || '');
export const startsPlan = (code) => /^PLAN-(1|MONTH)$/.test(code || '');

// The ways one job can be priced. key, name, price field, what the customer's paperwork says, short note
export const TIERS = [
  ['std', 'Standard', 'price', 'Work at the standard price includes a 1-year parts and labor warranty covering defects in the parts we installed and the work we performed.', '1-year parts and labor'],
  ['member', 'Member', 'price_member', 'Work at the member price includes our 1-year parts and labor warranty, plus any extra coverage in your membership agreement.', 'Member price, 1-year parts and labor'],
  ['mfr', 'Maker\'s warranty part', 'price_mfr_warranty', 'Parts marked as maker\'s warranty are covered by the manufacturer. Labor and other items are listed separately.', 'The factory covers the part'],
  ['pl', 'Under our warranty', 'price_pl_covered', 'Work marked under our warranty is done at no charge for the rest of the original warranty period.', 'No charge, covered by our warranty'],
  ['y3', '3-year parts and labor', 'price_3yr_pl', 'Work at the 3-year price includes a 3-year parts and labor warranty covering defects in the parts we installed and the work we performed.', 'Three full years of parts and labor'],
];
export const TIER = Object.fromEntries(TIERS.map((t) => [t[0], t]));
export const FINE_PRINT = 'Our warranties apply to the specific parts and workmanship on this invoice. They do not cover unrelated equipment failures, damage from misuse, unauthorized changes, or conditions outside the work we did. Manufacturer warranties follow the manufacturer\'s terms. These terms do not limit any rights the law gives you.';

const NUM = ['price', 'price_member', 'price_mfr_warranty', 'price_pl_covered', 'price_3yr_pl', 'tech_hours', 'helper_hours', 'parts_cost', 'equipment_cost'];
let base = [];
export function loadBook(rows) { base = rows.map((r) => { const o = { ...r }; for (const k of NUM) o[k] = o[k] === '' || o[k] == null ? null : +o[k]; return Object.freeze(o); }); bookVer++; }
let bookVer = 0;
/** Every item, with the owner's changes applied. Prices the owner took out stay known, because old jobs still use them. */
const every = () => once('every:' + bookVer, () => {
  const plan = get('settings', 'main')?.planName || 'Comfort Club', mine = new Map(all('items').map((x) => [x.id, x])), out = [];
  const tidy = (o) => (plan === 'Comfort Club' || !/Comfort Club/.test(o.job + o.includes) ? o : { ...o, job: o.job.replaceAll('Comfort Club', plan), includes: o.includes.replaceAll('Comfort Club', plan) });
  for (const o of base) { const m = mine.get(o.code); mine.delete(o.code); out.push(tidy(m ? { ...o, ...pick(m), changed: true, hidden: !!m.hidden } : o)); }
  for (const m of mine.values()) if (m.custom) out.push({ code: m.id, category: m.category || 'Permits, fees & surcharges', subcategory: 'Added by you', unit: 'each', part_option: '', tier: '', includes: '', job: 'Custom item', parts_cost: 0, equipment_cost: 0, tech_hours: 0, helper_hours: 0, price_member: null, price_mfr_warranty: null, price_pl_covered: null, price_3yr_pl: null, price: 0, ...pick(m), custom: true, hidden: !!m.hidden });
  return out;
});
export const book = () => once('book:' + bookVer, () => every().filter((p) => !p.hidden));
export const hiddenPrices = () => every().filter((p) => p.hidden);
// A blank means the owner cleared it: no member price, say, or nothing written under what's included.
const pick = (m) => { const o = {}; for (const k of [...NUM, 'job', 'includes', 'category']) if (m[k] !== undefined) { if (m[k] !== '' && m[k] !== null) o[k] = m[k]; else if (k === 'includes') o[k] = ''; else if (!['price', 'job', 'category'].includes(k)) o[k] = null; } return o; };
export const items = () => once('bookmap:' + bookVer, () => new Map(book().map((p) => [p.code, p])));
export const item = (code) => items().get(code);
const knownMap = () => once('known:' + bookVer, () => new Map(every().map((p) => [p.code, p])));
/** For work already on a job: finds the price even if it was taken out of the book since. */
export const known = (code) => knownMap().get(code);
/** What kind of work a line is. Saved with the line, so moving a price to another group later can't change an old job. */
export const kindOf = (l) => l.cat || known(l.code)?.category;
export const original = (code) => base.find((p) => p.code === code);
export const inCategory = (c) => once(`bookcat:${bookVer}:${c}`, () => book().filter((p) => p.category === c));

// The same job with a universal part or the factory part are two codes that end in -U and -O.
export const twin = (code) => { const m = String(code).match(/^(.*)-(U|O)$/); return m ? item(`${m[1]}-${m[2] === 'U' ? 'O' : 'U'}`) : null; };
export const tiersOf = (p) => TIERS.filter((t) => p[t[2]] != null);
export const priceOf = (p, tier) => p[TIER[tier]?.[2]] ?? p.price;
export const lineFrom = (p, tier = 'std', qty = 1) => ({ code: p.code, cat: p.category, desc: p.job, qty, tier: p[TIER[tier]?.[2]] != null ? tier : 'std', price: num(priceOf(p, tier)) });

// Good, Better, Best sets the owner can build in two taps
const TONS = [['15', '1.5 ton'], ['2', '2 ton'], ['25', '2.5 ton'], ['3', '3 ton'], ['35', '3.5 ton'], ['4', '4 ton'], ['5', '5 ton']];
export const SETS = {
  mini: { name: 'Mini split', pre: 'MSI-', sizes: [['1Z-9k', '1 room, 9k'], ['1Z-12k', '1 room, 12k'], ['1Z-18k', '1 room, 18k'], ['1Z-24k', '1 room, 24k'], ['1Z-30k', '1 room, 30k'], ['1Z-36k', '1 room, 36k'], ['2Z', '2 rooms'], ['3Z', '3 rooms'], ['4Z', '4 rooms'], ['5Z', '5 rooms']] },
  acf: { name: 'AC and furnace', pre: 'SYS-ACF-', sizes: TONS },
  hp: { name: 'Heat pump', pre: 'SYS-HP-', sizes: TONS },
  df: { name: 'Dual fuel', pre: 'SYS-DF-', sizes: TONS },
};
export const tonCode = (tons) => String(tons).replace('.', '');
export const buildSet = (set, size) => [['G', 'Good'], ['BT', 'Better'], ['BS', 'Best']].map(([k, name]) => [name, item(`${SETS[set].pre}${size}-${k}`)]).filter((x) => x[1]).map(([name, p]) => ({ name, lines: [lineFrom(p)] }));
export const plainDesc = (d) => String(d || '').replace(/^(Good|Better|Best): /, '').replace(/^./, (c) => c.toUpperCase());

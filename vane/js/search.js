// Price book search that understands how techs type: "45/5 cap", "3 ton heat pump", "furnace won't light", "thremostat".
import { book } from './book.js';

const clean = (s) => String(s || '').toLowerCase().replace(/['’]s\b/g, '').replace(/[µμ]f/g, ' uf ').replace(/(\d)\s*(uf|mfd|mf)\b/g, '$1 uf ').replace(/[°'"’]/g, ' ').replace(/&/g, ' and ');
export function words(s) {
  const out = [];
  for (let w of clean(s).split(/[^a-z0-9/.+-]+/)) {
    w = w.replace(/^[-.+/]+|[-.+/]+$/g, ''); if (!w) continue; out.push(w);
    for (const c of ['/', '-']) if (w.includes(c)) { const p = w.split(c).filter(Boolean); out.push(...p, p.join('')); if (c === '/') out.push(p.join('-')); }
  }
  return out;
}
export const STOP = new Set('a an the for and of to with on in my is it new replace replacement install installed price cost how much i we was at from be are this that need needs want wants have has get got do does can you your our they their its please change changeout changeouts swap swapout out'.split(' '));
const EXTRA = new Set('ac hvac unit system house home customer'.split(' ')); // nice to match, but not needed

// What people say, and what the price book calls it
const SAME = [
  [/\bcaps?\b/g, 'capacitor'], [/\bmini ?-?splits?\b|\bductless\b/g, 'mini split'], [/\bt-?stats?\b|\bstat\b/g, 'thermostat'], [/\bign[ia]t[eo]r?s?\b|\bignitors?\b/g, 'igniter'], [/\bhsi\b/g, 'hot surface igniter'], [/\bflame ?rods?\b/g, 'flame sensor'],
  [/\bleak(ing|s|y)\b/g, 'leak'], [/\bcondensing unit\b/g, 'condenser only'], [/\bfreon\b|\bgas charge\b|\brecharge\b/g, 'refrigerant'], [/\bpuron\b|\br-?410a?\b|\b410a\b/g, 'r-410a'], [/\br-?22\b/g, 'r-22'], [/\br-?454b?\b|\b454b\b/g, 'r-454b'], [/\br-?32\b/g, 'r-32'], [/\bcondenser fan\b/g, 'condenser fan motor'], [/\bpcb\b|\bcircuit board\b|\bcontrol board\b/g, 'board'],
  [/\bmanual ?j\b|\bheat load\b|\bload calcs?\b/g, 'load calculation'], [/\bpm\b|\bmaintenance\b|\btune ?-?ups?\b/g, 'tune-up'], [/\bmemberships?\b|\bagreements?\b|\bclub\b/g, 'plan'], [/\bdiag\b|\bdiagnostic\b|\bservice call\b|\btrip charge\b/g, 'diagnostic'], [/\bblown ?in\b|\binsul\w*/g, 'insulation'], [/\baeroseal\b/g, 'duct sealing'], [/\b(kick|soft|hard) ?-?start(er)?\b/g, 'hard start'],
  [/\b(clean\w*|wash) (the |my |an? )?(ac|a c|units?|condenser|outside unit|outdoor unit)\b/g, 'condenser coil cleaning'], [/\bdirty\b/g, 'cleaning'], [/\bevap\b/g, 'evaporator'], [/\bcondensate\b/g, 'condensate drain'], [/\btxv\b|\bexpansion valve\b/g, 'txv'], [/\bdryer\b/g, 'drier'], [/\b(heat ?strips?|aux heat)\b/g, 'heat strip'], [/\bair ?handler\b|\bahu\b/g, 'air handler'], [/\bcomp\b/g, 'compressor'], [/\bcontacter\b/g, 'contactor'], [/\bhp\b(?! *\d)/g, 'heat pump'],
];
// What the customer says is wrong, and where to look first. The first line that fits wins.
const NEXT = '(?=\\s*$|\\s+(?:install\\w*|price|cost|quote|estimate|system|unit|and|for|with|put)\\b)';
const TROUBLE = [
  [/^(?!.*(refrigerant|freon|puron|\br-?(410|22|32|454))).*((smell|odou?r|stink)\w*( of| like)?( natural| propane)? gas|\bgas (smell|odou?r|leak\w*)|rotten eggs?|sulfur)/, ['HT-GASLEAK', 'HT-GASFLEX', 'HT-GV'], 'If you smell gas, get everyone out and call the gas company first'],
  [/\b(lev|eev)s?\b|(electronic|linear) expansion( valve)?/, ['MS-EEV-COIL', 'MS-EEV-BODY'], 'Mini split expansion valve'],
  [/(mini ?-?split|ductless|\bhead)\b.*\b(boards?|pcb)\b|^\s*(circuit board|pcb)s?\s*$/, ['MS-PCB-IN', 'MS-PCB-OUT', 'HT-BOARD'], 'Mini split boards'],
  [/\b(blower|indoor fan)( motor)? cap(acitor)?s?\b/, ['CAP-S5-', 'CAP-S75-', 'CAP-S10-', 'CAP-S15-'], 'Blower capacitors'],
  [/holidays?|christmas|thanksgiving|new year.?s( day| eve)?\b/, ['SVC-DIAG-HOL', 'SVC-DIAG-AH'], 'Holiday visits'],
  [/after ?-?hours?|emergency(?! heat)|over ?night|night ?time|\bat night\b|\bnights\b|weekends?|saturday|sunday/, ['SVC-DIAG-AH', 'SVC-DIAG-HOL', 'SVC-DIAG'], 'After-hours visits'],
  [new RegExp(`^\\s*(mini ?-?splits?|ductless)\\s*$|(new|install\\w*|add|put in) (a |an |some )?(new )?(mini ?-?splits?|ductless)${NEXT}|(mini ?-?splits?|ductless) (system |unit )?(install\\w*|system|quote|estimate|price|cost)`), ['MSI-1Z', 'MSI-2Z', 'MSI-3Z', 'MSI-4Z', 'MSI-5Z', 'MSI-'], 'New mini splits'],
  [new RegExp(`(new|install\\w*|replace|replacement) (a |an |my |the )?(new )?heat ?pump${NEXT}|heat ?pump (system )?(install\\w*|replacement|quote|estimate|change ?-?out)`), ['SYS-QUOTE', 'SYS-HP', 'SYS-DF'], 'New heat pump systems'],
  [new RegExp(`(new|install\\w*|replace|replacement) (a |an |my |the |whole )*(new )?(central )?(ac|a c|air|air condition\\w*|furnace|system|unit|hvac|equipment|condenser)( units?| systems?)?${NEXT}|^\\s*(whole )?(systems?|hvac)\\s*$|(ac|a c|air condition\\w*|furnace|system|unit|hvac|equipment) (install\\w*|replacement|change ?-?out)|^\\s*change ?-?outs?\\s*$`), ['SYS-QUOTE', 'SYS-ACF', 'SYS-COND', 'SYS-HP', 'SYS-DF', 'SYS-PKG'], 'New systems'],
  [/^(?!.*(dr[iy]er|liquid|suction|media|merv|grill|cabinet)).*\bfilters?\b/, ['IAQ-FILTER-1', 'IAQ-MEDIA-FIL', 'IAQ-MEDIA-CAB', 'IAQ-RETURN-FG'], 'Air filters'],
  [/(won.?t|will not|not|doesn.?t|never|can.?t) (turn|shut|cut)\w* off|won.?t stop|keeps? running|runs? (constantly|non ?-?stop|all (the )?(time|day|night))|stuck on/, ['EL-CONT', 'EL-RELAY-FAN', 'EL-SHORT', 'TS-BASIC', 'HT-BOARD', 'SVC-DIAG'], 'Won\'t shut off'],
  [/short ?-?cycl\w*|(keeps?|kept) (shutting|turning|cutting|kicking) off|(shuts|turns|cuts) (itself )?off/, ['IAQ-FILTER', 'HT-FS', 'HT-LIMIT', 'DR-FLOAT', 'CAP-D', 'TS-BASIC', 'SVC-DIAG'], 'Shuts off on its own'],
  [/\bfan( motor)? (won.?t|will not|not|isn.?t|quit|stopped|doesn.?t)( \w+)?( on)?/, ['CAP-D', 'CAP-TURBOX', 'MOT-CFM', 'MOT-BLW', 'MOT-ECM', 'EL-RELAY-FAN', 'EL-CONT', 'SVC-DIAG'], 'Fan not running'],
  [/\bcomp(ressor)? (won.?t|will not|not|isn.?t|quit|stopped|doesn.?t)( \w+)?( on)?/, ['CAP-HSK', 'CAP-D', 'CAP-START', 'EL-CONT', 'REF-COMP', 'SVC-DIAG'], 'Compressor not starting'],
  [/\bzon(e|ing) (board|damper|control|panel|system)s?\b|\bzoning\b/, ['DU-ZONE2', 'DU-ZONE3', 'DU-DAMPER'], 'Zoning'],
  [/no heat|not heating|(won.?t|not|doesn.?t|isn.?t|no longer) (heat|warm|light|ignit)\w*|(won.?t|not|doesn.?t|isn.?t) blow\w* (hot|warm)|heat(ing)? (won.?t|not)|no flame|won.?t light|furnace (won.?t|not|isn.?t)|cold air from (the )?vents/, ['HT-IGN', 'HT-FS', 'HT-GV', 'HT-PS', 'HT-LIMIT', 'HT-ROLLOUT', 'HT-BOARD', 'MOT-IND', 'EL-XFMR', 'HP-DEF', 'SVC-DIAG'], 'Common no-heat fixes'],
  [/no (ac|cool|cooling|air(?! ?flow))\b|not cooling|warm air|blowing (hot|warm)|won.?t cool|ac (not|won.?t)/, ['CAP-D', 'CAP-TURBOX', 'EL-CONT', 'MOT-CFM', 'REF-LEAK', 'REF-410A', 'CL-COND', 'CL-EVAP', 'DR-FLOAT', 'SVC-DIAG'], 'Common no-cooling fixes'],
  [/(won.?t|will not|not|isn.?t|doesn.?t|didn.?t) (turn|com|start|kick|power|run)\w*( on| up)?|\bdead\b|no power|nothing (happens|works|comes on)|blank/, ['EL-FUSE3', 'EL-XFMR', 'DR-FLOAT', 'EL-CONT', 'CAP-D', 'EL-BREAKER', 'EL-FUSE', 'HT-DOORSW', 'TS-BASIC', 'SVC-DIAG'], 'When nothing turns on'],
  [/frozen|froze|icing|\bice\b|iced/, ['IAQ-FILTER', 'CL-EVAP', 'MOT-BLW', 'MOT-ECM', 'REF-LEAK', 'REF-TXV'], 'Frozen coil fixes'],
  [/water leak|leaking water|dripping|flood|water (on|in) (the )?(floor|ceiling)|wet ceiling/, ['DR-CLEAR', 'DR-TRAP', 'DR-PUMP', 'DR-PAN', 'DR-LINE', 'DR-FLOAT', 'DR-', 'MS-DRAIN'], 'Water leak fixes'],
  [/noise|noisy|loud|rattl|squeal|buzz|humming|grind/, ['MOT-', 'EL-CONT', 'CAP-'], 'Noise fixes'],
  [/hot (room|upstairs|bedroom)|upstairs|uneven|weak air|low air|no air ?flow|poor airflow/, ['DU-BALANCE', 'DU-SEAL', 'DU-', 'IAQ-FILTER', 'LOAD-CALC'], 'Airflow fixes'],
  [/high (electric |energy |gas )?bills?|save energy|efficien/, ['INS-', 'DU-SEAL', 'TS-', 'SYS-'], 'Lower-bill upgrades'],
  [/smell|odou?r|allerg|dust|mold|musty|sick/, ['IAQ-', 'CL-', 'DR-CLEAR'], 'Air quality fixes'],
  [/de-?humid\w*|(too|so) humid|muggy|^\s*sticky\s*$|sticky (house|inside|air|in here)/, ['IAQ-DEHUM', 'IAQ-ERV'], 'Humidity fixes'],
  [/dry air|static shock|nose ?bleed|humid\w*/, ['IAQ-HUM', 'IAQ-DEHUM'], 'Humidity fixes'],
  [/breaker (keeps )?trip|tripp/, ['EL-BREAKER', 'EL-SHORT', 'CAP-D', 'CAP-HSK', 'EL-CONT', 'REF-COMP', 'MOT-CFM', 'MOT-BLW'], 'Breaker tripping fixes'],
];

const BROKEN = /\b(not|isn t|stopped|quit) working\b|\bbroken?\b|\bbad\b|\bfailed\b|\bburn(ed|t)( up| out)?\b|\bwent out\b/g;
let made = null, index = [], vocab = new Set();
function build() {
  const b = book(); if (b === made) return; made = b; vocab = new Set();
  index = b.map((p) => { const f = { job: words(p.job), code: words(p.code), sub: words(p.subcategory), opt: words(`${p.part_option} ${p.tier} ${p.part_option === 'Universal' ? 'universal turbo aftermarket' : p.part_option === 'OEM' ? 'factory original oem' : ''} ${/^PLAN-/.test(p.code) ? 'plan club membership' : ''}`), cat: words(p.category), inc: words(p.includes) }; for (const k in f) { f[k] = new Set(f[k]); for (const t of f[k]) vocab.add(t); } return { p, f, text: ` ${words(p.job).join(' ')} ` }; });
}
/** How many typos apart two words are, counting swapped letters as one. */
export function typos(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9; const m = [];
  for (let i = 0; i <= a.length; i++) { m[i] = [i]; for (let j = 1; j <= b.length; j++) m[i][j] = !i ? j : Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? m[i - 2][j - 2] + 1 : 99); }
  return m[a.length][b.length];
}
const WEIGHT = { job: 10, code: 8, sub: 6, opt: 5, cat: 3, inc: 1.2 };

export function search(text) { build(); const r = find(text, true); return r.items.length || !r.sized ? r : find(text, false); }
function find(text, bySize) {
  let q = ` ${clean(text).trim()} `; if (!q.trim()) return { items: [], note: '' };
  const must = [], notes = [], sizes = [], size = (re, name, test) => { q = q.replace(re, (m, n) => { sizes.push(name(n)); if (bySize) must.push(test(n)); return ' '; }); };
  q = q.replace(/\b\d+(\.\d+)?\s*(lbs?|pounds?|oz|ounces?)\b|\b(lbs?|pounds?)\b/g, ' ');
  size(/\b([\d,]{3,6})\s*(?:sq\.?\s*f(?:ee)?t|sqft|sf|square\s*f(?:ee)?t|sq)\b/g, (n) => `${(+n.replace(/,/g, '')).toLocaleString()} sq ft`, (n) => (p) => { const m = `${p.tier} ${p.job}`.match(/(\d[\d,]*)-(\d[\d,]*)\s*sq ft/); if (!m) return false; const v = +n.replace(/,/g, ''), lo = +m[1].replace(/,/g, ''), hi = +m[2].replace(/,/g, ''); return v >= lo && (v < hi || hi === 4000 && v === hi); });
  size(/\b(\d(?:\.5)?)\s*-?\s*tons?\b/g, (n) => `${n} ton`, (n) => (p) => { const m = p.job.match(/(\d(?:\.5)?)(?:-(\d(?:\.5)?))?\s*ton/); return !!m && +n >= +m[1] && +n <= +(m[2] || m[1]); });
  size(/\b(\d{1,2})\s*k(?:\s*btu)?\b/g, (n) => `${n}k BTU`, (n) => (p) => new RegExp(`(^|[^0-9])${n}k`, 'i').test(`${p.job} ${p.code}`));
  size(/\b(\d\/\d)\s*(?:hp|horse\w*)\b/g, (n) => `${n} HP`, (n) => (p) => p.job.includes(`${n} HP`));
  size(/\b(\d{1,2})\s*kw\b/g, (n) => `${n} kW`, (n) => (p) => p.job.includes(`${n} kW`));
  size(/\b(\d{1,2})\s*(?:inch|in)\b/g, (n) => `${n} in`, (n) => (p) => new RegExp(`(^|[^0-9])${n} in`).test(p.job));
  let trouble = null; for (const [re, codes, label] of TROUBLE) if (re.test(q)) { trouble = { codes, label }; q = q.replace(re, ' '); break; }
  const rest = q.replace(BROKEN, ' '); if (words(rest).some((w) => !STOP.has(w))) q = rest; else if (rest !== q) { trouble ||= { codes: ['SVC-DIAG'], label: 'Start with a diagnostic' }; q = ' '; }
  for (const [re, to] of SAME) q = q.replace(re, ` ${to} `);
  const list = words(q).filter((w) => !STOP.has(w) && (!trouble || vocab.has(w))), want = [], guessed = [];
  for (let i = 0; i < list.length; i++) {
    const w = list[i], nx = list[i + 1];
    if (/^\d+(\.\d)?$/.test(w) && /^\d+(\.\d)?$/.test(nx || '') && +w >= +nx && +nx <= 10) { want.push([`${w}/${nx}`]); i++; continue; } // "45 5" means 45/5
    if (/^(30|35|40|45|50|55|60|70|80)(5|75)$/.test(w)) { want.push([w, w.replace(/^(\d\d)(5|75)$/, (m, a, b) => `${a}/${b === '75' ? '7.5' : '5'}`)]); continue; }
    if (vocab.has(w) || (w.length > 1 && [...vocab].some((v) => v.startsWith(w)))) { want.push([w]); continue; }
    let best = null, d = 9; if (w.length > 3) for (const v of vocab) if (v.length > 2) { const x = typos(w, v); if (x < d) { d = x; best = v; } }
    if (best && d <= (w.length > 6 ? 2 : 1)) { want.push([best]); guessed.push(best); } else want.push([w]);
  }
  const n = want.filter((g) => !EXTRA.has(g[0])).length, scored = [];
  for (const [at, { p, f, text }] of index.entries()) {
    if (must.some((t) => !t(p))) continue; let score = 0, hit = 0;
    for (const g of want) { let best = 0, also = 0; for (const a of g) for (const k in WEIGHT) { let s = 0; if (f[k].has(a)) s = WEIGHT[k]; else if (a.length > 1) for (const t of f[k]) if (t.startsWith(a)) { s = WEIGHT[k] * 0.65; break; } best = Math.max(best, s); if (k === 'sub' || k === 'cat') also += s; } if (EXTRA.has(g[0])) score += (best + also * 0.05) * (n ? 0.3 : 1); else { if (best) hit++; score += best + also * 0.05; } }
    for (let i = 0; i < list.length; i++) if (text.includes(` ${list[i]} ${list[i + 1]} `)) score += 1; if (/^\d/.test(list[0] || '') && text.startsWith(` ${list[0]} `)) score += 1; // "5 uf" is the 5, not the 30/5
    if (trouble) { const i = trouble.codes.findIndex((c) => p.code.startsWith(c)); if (i >= 0) { score += 30 - i; hit = Math.max(hit, want.length); } }
    if (!want.length && !trouble && must.length) score = 1;
    if (score > 0) scored.push({ p, score, hit, at });
  }
  const most = Math.min(n, scored.reduce((m, s) => Math.max(m, s.hit), 0)); // every word if possible, otherwise as many as anything matches
  const found = scored.filter((s) => s.hit >= most && (most === n || (most > 0 && s.score >= 6)));
  found.sort((a, b) => b.score - a.score || a.at - b.at);
  if (sizes.length) notes.push(bySize ? sizes.join(', ') : `Prices for this don't go by ${sizes.join(', ')}`); if (guessed.length) notes.push(`showing “${guessed.join(' ')}”`); if (trouble) notes.unshift(trouble.label);
  return { items: found.map((s) => s.p), note: notes.join(', '), guessed: guessed.length > 0, sized: sizes.length > 0 };
}

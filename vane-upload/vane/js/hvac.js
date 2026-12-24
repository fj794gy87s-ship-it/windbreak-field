// Refrigerant math, field checks, checklists and the messages customers get. No page code in here.
import { has } from './util.js';

// Pressures are psig at sea level, -20 to 150°F in 5°F steps. b is the bubble (liquid) line, d is the dew (vapor) line.
// R-410A, R-32 and R-22 were worked out with CoolProp and match published charts. R-454B uses the maker's published chart.
// At 3,600 ft a sea-level chart can read up to about 1°F off on suction. The unit's own charging chart always wins.
const FROM = -20, STEP = 5;
export const PT = {
  'R-410A': { b: [26.3, 31.2, 36.5, 42.2, 48.4, 55.2, 62.4, 70.3, 78.7, 87.7, 97.4, 107.7, 118.8, 130.6, 143.1, 156.5, 170.7, 185.8, 201.7, 218.6, 236.5, 255.4, 275.3, 296.4, 318.5, 341.9, 366.5, 392.3, 419.5, 448.0, 478.0, 509.5, 542.6, 577.4, 613.9], d: [26.2, 31.0, 36.3, 42.0, 48.2, 54.9, 62.2, 70.0, 78.4, 87.4, 97.0, 107.3, 118.4, 130.1, 142.6, 156.0, 170.1, 185.1, 201.1, 217.9, 235.7, 254.6, 274.5, 295.4, 317.6, 340.8, 365.4, 391.2, 418.3, 446.8, 476.8, 508.4, 541.5, 576.3, 613.0] },
  'R-32': { b: [26.8, 31.7, 37.1, 42.9, 49.3, 56.1, 63.5, 71.4, 80.0, 89.2, 99.1, 109.7, 121.0, 133.0, 145.8, 159.5, 174.0, 189.5, 205.8, 223.2, 241.5, 260.9, 281.3, 302.9, 325.7, 349.6, 374.9, 401.4, 429.3, 458.7, 489.5, 521.8, 555.8, 591.4, 628.8] },
  'R-454B': { b: [24.3, 28.9, 33.9, 39.4, 45.3, 51.7, 58.5, 66.0, 73.9, 82.5, 91.7, 101.5, 112.0, 123.1, 135.0, 147.7, 161.1, 175.4, 190.5, 206.5, 223.4, 241.2, 260.0, 279.9, 300.8, 322.8, 345.9, 370.2, 395.7, 422.4, 450.5, 479.9, 510.7, 543.0, 576.8], d: [22.6, 27.0, 31.8, 37.0, 42.7, 48.8, 55.4, 62.6, 70.3, 78.5, 87.4, 96.9, 107.0, 117.8, 129.3, 141.6, 154.6, 168.5, 183.1, 198.7, 215.2, 232.6, 251.0, 270.4, 290.9, 312.5, 335.2, 359.1, 384.3, 410.8, 438.7, 468.0, 498.8, 531.3, 565.4] },
  'R-22': { b: [10.2, 13.2, 16.5, 20.1, 24.0, 28.3, 32.8, 37.8, 43.1, 48.8, 55.0, 61.5, 68.6, 76.1, 84.1, 92.6, 101.6, 111.2, 121.4, 132.2, 143.6, 155.7, 168.4, 181.8, 195.9, 210.8, 226.4, 242.8, 260.0, 278.0, 296.9, 316.7, 337.4, 359.0, 381.7] },
};
export const REFS = Object.keys(PT);
const curve = (ref, side) => PT[ref] && (PT[ref][side] || PT[ref].b);
/** Saturation temperature for a gauge pressure. side 'd' for superheat (vapor), 'b' for subcooling (liquid). */
export function satTemp(ref, psi, side = 'd') { const t = curve(ref, side); if (!t || !has(psi)) return null; const p = +psi; if (p < t[0] || p > t[t.length - 1]) return null; let i = 1; while (t[i] < p) i++; return FROM + STEP * (i - 1 + (p - t[i - 1]) / (t[i] - t[i - 1])); }
export function satPress(ref, temp, side = 'd') { const t = curve(ref, side); if (!t || !has(temp)) return null; const x = (+temp - FROM) / STEP; if (x < 0 || x > t.length - 1) return null; const i = Math.min(Math.floor(x), t.length - 2); return t[i] + (x - i) * (t[i + 1] - t[i]); }

const n = (v) => (has(v) ? +v : null), r1 = (x) => Math.round(x * 10) / 10, sign = (x) => (x > 0 ? '+' : '') + Math.round(x);
/** Turns raw field readings into results, and a plain reading of what they point to. */
export function analyze(r = {}) {
  const ref = PT[r.ref] ? r.ref : 'R-410A', rows = [], hints = [], add = (k, label, val, unit, state = '', note = '', lo = null, hi = null) => rows.push({ k, label, val, unit, state, note, lo, hi });
  const [sp, sl, lp, ll, od, wb, ret, sup] = ['sucP', 'sucT', 'liqP', 'liqT', 'od', 'wb', 'ret', 'sup'].map((k) => n(r[k]));
  const coil = sp == null ? null : satTemp(ref, sp, 'd'), cond = lp == null ? null : satTemp(ref, lp, 'b'), heat = r.mode === 'heat', piston = r.meter === 'piston', scT = n(r.scT) ?? 10;
  if (sp != null && coil == null) hints.push(`Suction pressure is outside the ${ref} chart. Check the reading and the refrigerant.`);
  if (lp != null && cond == null) hints.push(`Liquid pressure is outside the ${ref} chart. Check the reading and the refrigerant.`);
  const sh = coil != null && sl != null ? sl - coil : null, sc = cond != null && ll != null ? cond - ll : null;
  let shT = null; if (piston && !heat && wb != null && od != null) { const t = (3 * wb - 80 - od) / 2; if (t >= 5) shT = t; else hints.push('Too hot outside or too dry inside to charge by superheat. Weigh the charge in instead.'); }
  const shLo = piston ? (shT != null ? shT - 5 : 5) : 5, shHi = piston ? (shT != null ? shT + 5 : 25) : 20;
  if (sh != null) add('sh', 'Superheat', r1(sh), '°F', heat ? '' : sh < shLo ? 'low' : sh > shHi ? 'high' : 'ok', `coil at ${Math.round(coil)}°F${shT != null ? `, target ${Math.round(shT)}°F` : ''}`, heat ? null : shLo, heat ? null : shHi);
  if (sc != null) add('sc', 'Subcooling', r1(sc), '°F', heat || piston ? '' : sc < scT - 3 ? 'low' : sc > scT + 3 ? 'high' : 'ok', `condensing at ${Math.round(cond)}°F${piston || heat ? '' : `, target ${scT}°F`}`, heat || piston ? null : scT - 3, heat || piston ? null : scT + 3);
  if (ret != null && sup != null) {
    if (heat) { const x = sup - ret, a = n(r.riseLo), b = n(r.riseHi), ok = a != null && b != null; add('rise', 'Temperature rise', r1(x), '°F', ok ? (x < a ? 'low' : x > b ? 'high' : 'ok') : '', ok ? `nameplate ${a} to ${b}°F` : 'compare to the nameplate', ok ? a : null, ok ? b : null); if (ok && x > b) hints.push('Temperature rise is over the nameplate. Look for low airflow first: filter, coil, blower speed, closed registers.'); }
    else { const x = ret - sup; add('dt', 'Temperature split', r1(x), '°F', x < 16 ? 'low' : x > 22 ? 'high' : 'ok', 'usually 16 to 22°F', 16, 22); if (x > 22) hints.push('A wide split usually means low airflow. Check the filter, coil and blower.'); }
  }
  if (od != null && cond != null && !heat) add('coa', 'Condensing over outdoor', r1(cond - od), '°F', '', 'compare to the maker\'s data');
  const rs = n(r.rsp), ss = n(r.ssp); if (rs != null && ss != null) { const t = Math.abs(rs) + Math.abs(ss), mx = n(r.tespMax) ?? 0.5; add('tesp', 'Total static', Math.round(t * 100) / 100, 'in WC', t > mx + 0.005 ? 'high' : 'ok', `rated for ${mx}`, 0, mx); if (t > mx + 0.005) hints.push('Static is over the rating. Look for a dirty filter or coil, or a return that\'s too small.'); }
  for (const [k, l] of [['H', 'Capacitor, compressor side'], ['F', 'Capacitor, fan side']]) { const rt = n(r[`cap${k}r`]), m = n(r[`cap${k}m`]); if (rt && m != null) { const off = (m - rt) / rt * 100; add(`cap${k}`, l, m, 'µF', off < -6 ? 'low' : off > 6 ? 'high' : 'ok', `rated ${rt} µF, ${sign(off)}%`, r1(rt * 0.94), r1(rt * 1.06)); if (off < -6) hints.push(`The ${k === 'H' ? 'compressor' : 'fan'} side of the capacitor is more than 6% under its rating.`); } }
  const amps = n(r.cAmps), rla = n(r.rla); if (amps != null && rla) add('amps', 'Compressor amps', amps, 'A', amps > rla ? 'high' : 'ok', `RLA ${rla}`, 0, rla);
  const fs = n(r.flame); if (fs != null) add('flame', 'Flame signal', fs, 'µA', fs < 1 ? 'low' : 'ok', fs < 1 ? 'clean or replace the sensor' : 'steady signal', 1, null);
  if (!heat && sh != null) {
    const high = sh > shHi, low = sh < shLo, scHi = sc != null && sc > scT + 5, scLo = sc != null && sc < scT - 5;
    if (sh <= 0) hints.unshift('No superheat, so liquid may be reaching the compressor. Don\'t leave it running like this.');
    if (high && scLo) hints.push('High superheat with low subcooling points to a low charge. Find the leak before adding refrigerant.');
    else if (high && scHi) hints.push('High superheat with high subcooling points to a restriction: metering device, drier or a kinked line.');
    else if (low && scHi) hints.push('Low superheat with high subcooling points to an overcharge.');
    else if (low && sh > 0) hints.push('Low superheat points to low airflow or an overfeeding metering device. Check the filter, coil and blower first.');
  }
  return { rows, hints: [...new Set(hints)], ref };
}

// ---- quick field math ----
/** Airflow from temperature rise. alt is the air density factor (about 0.88 at 3,600 ft). */
export const cfmFromRise = (btuOut, rise, alt = 0.88) => (has(btuOut) && has(rise) && +rise > 0 ? Math.round(+btuOut / (1.08 * alt * +rise)) : null);
/** Extra charge for a line set longer than what the maker filled it for. */
export const lineCharge = (feet, included, ozPerFt) => (has(feet) && has(included) && has(ozPerFt) ? r1(Math.max(0, +feet - +included) * +ozPerFt) : null);

// ---- checklists: [what to check, what to look up in the price book if it needs work] ----
const AC = [['Thermostat reads right and calls for cooling', 'thermostat'], ['Filter clean and the right size', 'filter'], ['Indoor coil clean', 'evaporator coil cleaning'], ['Drain line flushed, pan dry', 'drain clear'], ['Float switch shuts the system off', 'float switch'], ['Blower wheel clean, motor quiet', 'blower wheel'], ['Outdoor coil washed, good clearance', 'condenser coil cleaning'], ['Contactor points clean', 'contactor'], ['Capacitor within 6% of rating', 'dual capacitor'], ['Fan motor and blade solid', 'condenser fan motor'], ['Wire connections tight, no burns', 'wire'], ['Disconnect and whip in good shape', 'disconnect'], ['Line set insulated, no oil spots', 'leak'], ['Superheat and subcooling on target', 'refrigerant'], ['Temperature split measured', ''], ['Static pressure measured', '']];
const FURN = [['Thermostat reads right and calls for heat', 'thermostat'], ['Filter clean and the right size', 'filter'], ['Heat exchanger checked for cracks or rust', 'gas furnace'], ['Burners clean, flame steady and blue', 'burner'], ['Igniter condition and resistance', 'igniter'], ['Flame sensor cleaned, signal checked', 'flame sensor'], ['Inducer and pressure switch working', 'pressure switch'], ['Limit and rollout switches working', 'limit switch'], ['Vent pipe sloped, sealed and clear', 'vent'], ['Gas leak check at the valve and unions', 'gas leak'], ['Manifold gas pressure set to nameplate', 'gas valve'], ['Temperature rise inside the nameplate range', ''], ['Blower wheel clean, motor quiet', 'blower wheel'], ['Condensate trap and drain clear', 'condensate trap'], ['CO checked at the registers and flue', 'co detector'], ['CO alarms in the home', 'co detector']];
export const LISTS = {
  ac: { name: 'AC tune-up', items: AC }, furnace: { name: 'Furnace tune-up', items: FURN }, both: { name: 'AC and furnace tune-up', items: [...AC, ...FURN.slice(2)] },
  hp: { name: 'Heat pump tune-up', items: [['Thermostat set up for a heat pump', 'thermostat'], ['Filter clean and the right size', 'filter'], ['Indoor coil clean', 'evaporator coil cleaning'], ['Drain line flushed, pan dry', 'drain clear'], ['Outdoor coil washed, good clearance', 'condenser coil cleaning'], ['Reversing valve shifts both ways', 'reversing valve'], ['Defrost starts and ends correctly', 'defrost'], ['Backup heat stages on', 'heat strip'], ['Contactor points clean', 'contactor'], ['Capacitor within 6% of rating', 'dual capacitor'], ['Fan motor and blade solid', 'condenser fan motor'], ['Wire connections tight, no burns', 'wire'], ['Superheat and subcooling on target', 'refrigerant'], ['Temperature split measured', ''], ['Static pressure measured', '']] },
  mini: { name: 'Mini split tune-up', items: [['Filters washed', 'mini split cleaning'], ['Blower wheel and coil clean', 'mini split cleaning'], ['Drain flows, no leaks at the wall', 'mini split drain'], ['Outdoor coil rinsed, good clearance', 'condenser coil cleaning'], ['Outdoor unit level, stand or bracket solid', 'mini split stand'], ['Flare connections dry, no oil', 'flare'], ['Line set insulation and cover intact', 'line hide'], ['Wire terminals tight, comm wire good', 'communication wire'], ['No stored fault codes', 'mini split board'], ['Louvers and remote working', 'mini split remote'], ['Temperature split measured in cooling', ''], ['Heating checked', '']] },
  start: { name: 'Install startup', items: ['Model and serial numbers recorded', 'Unit level, clearances meet the manual', 'Flares or brazed joints made to spec', 'Pressure tested with nitrogen and held', 'Pulled below 500 microns and held', 'Line length checked, charge adjusted', 'Breaker and wire match the nameplate', 'Disconnect within sight of the unit', 'Condensate drain tested with water', 'Line set insulated, wall hole sealed', 'Cooling and heating both tested', 'Static pressure or airflow checked', 'Customer shown the controls and filters', 'Warranty registered', 'Site clean, old equipment hauled off'].map((t) => [t, '']) },
};
/** The checklist that fits what was just priced. */
export function pickList(codes) { const f = (re) => codes.some((c) => re.test(c || '')); return f(/^TU-(DUAL|PKG)/) || (f(/^TU-AC/) && f(/^TU-FURN/)) ? 'both' : f(/^TU-FURN/) ? 'furnace' : f(/^TU-HP/) ? 'hp' : f(/^(TU|CL)-MINI/) ? 'mini' : f(/^TU-AC/) ? 'ac' : f(/^(MSI-\dZ|SYS-(ACF|HP|DF|PKG|COND|FURN|AH))/) ? 'start' : ''; }

// ---- messages, in English and Spanish. x: first, tech, co, phone, when, eta, amt, num, link, what, plan ----
export const TEXTS = {
  confirm: ['Confirm visit', (x) => `Hi ${x.first}, this is ${x.co}. You're set for ${x.when}. Reply here if you need to change it. ${x.phone}`, (x) => `Hola ${x.first}, le escribe ${x.co}. Su cita es el ${x.when}. Responda aquí si necesita cambiarla. ${x.phone}`],
  onway: ['On my way', (x) => `Hi ${x.first}, this is ${x.tech} with ${x.co}. I'm on my way and should be there in about ${x.eta} minutes.`, (x) => `Hola ${x.first}, soy ${x.tech} de ${x.co}. Voy en camino y llego en unos ${x.eta} minutos.`],
  late: ['Running late', (x) => `Hi ${x.first}, this is ${x.tech} with ${x.co}. My last job is running long. I should be there in about ${x.eta} minutes. Sorry for the wait. Let me know if that doesn't work.`, (x) => `Hola ${x.first}, soy ${x.tech} de ${x.co}. El trabajo anterior se alargó. Llego en unos ${x.eta} minutos. Disculpe la espera. Avíseme si no le funciona.`],
  quote: ['Ask about the estimate', (x) => `Hi ${x.first}, this is ${x.tech} with ${x.co}. Any questions about the estimate for ${x.what}? Happy to go over the options or change something. ${x.phone}`, (x) => `Hola ${x.first}, soy ${x.tech} de ${x.co}. ¿Tiene alguna pregunta sobre el presupuesto de ${x.what}? Con gusto revisamos las opciones o cambiamos algo. ${x.phone}`],
  pay: ['Balance reminder', (x) => `Hi ${x.first}, a quick reminder from ${x.co}: ${x.amt} is still open on invoice #${x.num}. Call or text with any questions. ${x.phone}`, (x) => `Hola ${x.first}, un recordatorio de ${x.co}: queda un saldo de ${x.amt} en la factura #${x.num}. Llame o escriba con cualquier pregunta. ${x.phone}`],
  tune: ['Tune-up due', (x) => `Hi ${x.first}, this is ${x.co}. Your system is due for its tune-up. Want me to get you on the schedule? ${x.phone}`, (x) => `Hola ${x.first}, le escribe ${x.co}. Ya le toca el mantenimiento a su equipo. ¿Le agendo una cita? ${x.phone}`],
  renew: ['Plan renewal', (x) => `Hi ${x.first}, this is ${x.co}. ${x.over ? `Your ${x.plan} plan ran out on ${x.when}. Want to start it back up?` : `Your ${x.plan} plan renews ${x.when}. Want to keep it going?`} ${x.phone}`, (x) => `Hola ${x.first}, le escribe ${x.co}. ${x.over ? `Su plan ${x.plan} venció el ${x.when}. ¿Desea activarlo de nuevo?` : `Su plan ${x.plan} se renueva el ${x.when}. ¿Desea continuarlo?`} ${x.phone}`],
  review: ['Ask for a review', (x) => `Hi ${x.first}, thanks for having ${x.co} out. If you have a minute, an honest review helps us a lot${x.link ? `: ${x.link}` : '.'} And if anything isn't right, tell me and I'll fix it.`, (x) => `Hola ${x.first}, gracias por confiar en ${x.co}. Si tiene un minuto, una reseña honesta nos ayuda mucho${x.link ? `: ${x.link}` : '.'} Y si algo no quedó bien, dígame y lo arreglo.`],
};
export const writeText = (kind, lang, x) => TEXTS[kind][lang === 'es' ? 2 : 1](x).replace(/ {2,}/g, ' ').trim();
export const smsLink = (phone, body, ios) => `sms:${String(phone || '').replace(/[^\d+]/g, '')}${ios ? '&' : '?'}body=${encodeURIComponent(body)}`;

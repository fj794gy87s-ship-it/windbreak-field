// Field math without a job: charge check, pressure and temperature, airflow and line set charge.
import { html, does } from '../view.js';
import { analyze, REFS, satTemp, satPress, cfmFromRise, lineCharge } from '../hvac.js';
import { num, has, ls } from '../util.js';
import { topLine, empty, seg, options } from '../ui.js';

const say = { ok: 'Good', low: 'Low', high: 'High' };
/** Results as lit gauges, with the good range marked wherever there is one. */
export function gauges(res) {
  return html`${res.rows.length > 0 && html`<div class="list">${res.rows.map((x) => { const range = x.lo != null && x.hi != null && x.hi > x.lo, pad = range ? (x.hi - x.lo) * 0.9 || 1 : 0, a = range ? (x.lo === 0 ? 0 : x.lo - pad) : 0, b = range ? x.hi + pad : 1, at = (v) => Math.max(1, Math.min(99, (v - a) / (b - a) * 100)); return html`<div class="gauge" data-key="g-${x.k}"><span><b>${x.label}</b> ${x.state && html`<span class="state ${x.state === 'ok' ? 'cool' : 'hot'}">${say[x.state]}</span>`}<br><small>${x.note}</small></span><span class="lit ${x.state && x.state !== 'ok' ? 'hot' : x.state ? '' : 'plain'}">${x.val}<small> ${x.unit}</small></span>${range && html`<span class="scale" aria-hidden="true"><i style="left:${at(x.lo)}%;right:${100 - at(x.hi)}%"></i><u style="left:${at(x.val)}%"></u></span>`}</div>`; })}</div>`}
    ${res.hints.length > 0 && html`<div class="note ${res.rows.some((x) => x.state && x.state !== 'ok') ? 'hot' : ''}">${res.hints.map((h, i) => html`<p ${i > 0 && html`style="margin-top:6px"`}>${h}</p>`)}</div>`}
    <p class="small mute">Typical ranges. The nameplate and the unit's charging chart always win. Most inverter mini splits are charged by weight.</p>`;
}
// The one form for typing in readings, used on jobs and here.
export const readingForm = (r, b, open) => {
  const f = (k, l, u, ph) => html`<label class="f">${l}<span class="unitin"><input type="number" inputmode="decimal" step="any" ${b(k)} value="${r[k] ?? ''}" placeholder="${ph}"><i>${u}</i></span></label>`, heat = r.mode === 'heat', piston = r.meter === 'piston';
  return html`<div class="three snug"><label class="f">Refrigerant<select ${b('ref')}>${options(REFS, r.ref)}</select></label><label class="f">Metering<select ${b('meter')}>${options([['txv', 'TXV/EEV'], ['piston', 'Piston']], r.meter || 'txv')}</select></label><label class="f">Running in<select ${b('mode')}>${options([['cool', 'Cooling'], ['heat', 'Heating']], r.mode || 'cool')}</select></label></div>
  <div class="two">${f('sucP', 'Suction pressure', 'psi', '118')}${f('sucT', 'Suction line', '°F', '52')}${f('liqP', 'Liquid pressure', 'psi', '340')}${f('liqT', 'Liquid line', '°F', '95')}${f('ret', 'Return air', '°F', '75')}${f('sup', 'Supply air', '°F', heat ? '120' : '56')}${f('od', 'Outdoor', '°F', '95')}${piston && !heat ? f('wb', 'Indoor wet bulb', '°F', '63') : heat ? '' : f('scT', 'Target subcooling', '°F', '10')}</div>
  <details ${open && 'open'}><summary class="btn sm" style="list-style:none">Static, capacitor, amps and flame</summary><div class="two" style="margin-top:12px">${f('rsp', 'Return static', 'in', '0.25')}${f('ssp', 'Supply static', 'in', '0.25')}${f('tespMax', 'Rated max static', 'in', '0.5')}${f('flame', 'Flame signal', 'µA', '3.2')}${f('capHr', 'Cap rated, comp', 'µF', '45')}${f('capHm', 'Cap measured, comp', 'µF', '44.1')}${f('capFr', 'Cap rated, fan', 'µF', '5')}${f('capFm', 'Cap measured, fan', 'µF', '4.9')}${f('cAmps', 'Compressor amps', 'A', '9.8')}${f('rla', 'Compressor RLA', 'A', '14.1')}${heat ? html`${f('riseLo', 'Rise low, nameplate', '°F', '35')}${f('riseHi', 'Rise high, nameplate', '°F', '65')}` : ''}</div></details>`;
};
let r = ls.json('bench', { ref: 'R-410A' }); let side = 'charge';
const save = () => ls.set('bench', JSON.stringify(r));
export const benchRef = () => (REFS.includes(r.ref) ? r.ref : 'R-410A');
const live = (k) => html`data-live="bench" data-change="bench" data-k="${k}"`;
const box = (k, l, u, ph) => html`<label class="f">${l}<span class="unitin"><input type="number" inputmode="decimal" step="any" ${live(k)} value="${r[k] ?? ''}" placeholder="${ph}"><i>${u}</i></span></label>`;
/** Both sides of the curve, since blends boil and condense at different temperatures. */
export const satLine = (ref, psi) => { const v = satTemp(ref, psi, 'd'), l = satTemp(ref, psi, 'b'); return v == null || l == null ? null : { v, l, split: Math.abs(v - l) > 0.6 }; };

function draw() {
  const res = analyze(r), pt = satLine(benchRef(), r.ptP), back = satPress(benchRef(), r.ptT), cfm = cfmFromRise(r.btu, r.rise, num(r.alt) || 0.88), oz = lineCharge(r.feet, r.incl, r.perft);
  return html`<div class="stack">${topLine('Field math', { back: '#/shop', right: html`<button type="button" class="btn sm" data-do="benchClear">Clear</button>` })}${seg('benchSide', side, [['charge', 'Charge check'], ['pt', 'Pressures'], ['more', 'Airflow']], 'Tool')}
  ${side === 'charge' ? html`<div class="cols"><div class="plate">${readingForm({ ...r, ref: benchRef() }, live, true)}</div><div class="plate">${res.rows.length || res.hints.length ? gauges(res) : empty('Type what you measured', 'Superheat, subcooling, split and static work themselves out as you go.')}</div></div>`
    : side === 'pt' ? html`<div class="cols"><div class="plate"><label class="f">Refrigerant<select ${live('ref')}>${options(REFS, benchRef())}</select></label>${box('ptP', 'Gauge pressure', 'psi', '118')}${pt ? (pt.split ? html`<div class="gauge"><span><b>Vapor</b><br><small>use for superheat</small></span><span class="lit">${pt.v.toFixed(1)}<small> °F</small></span></div><div class="gauge"><span><b>Liquid</b><br><small>use for subcooling</small></span><span class="lit">${pt.l.toFixed(1)}<small> °F</small></span></div>` : html`<div class="gauge"><span><b>Saturation</b><br><small>${benchRef()}</small></span><span class="lit">${pt.v.toFixed(1)}<small> °F</small></span></div>`) : has(r.ptP) && html`<p class="note hot">That's off the ${benchRef()} chart.</p>`}</div>
      <div class="plate">${box('ptT', 'Or start from a temperature', '°F', '40')}${back != null && html`<div class="gauge"><span><b>Pressure</b><br><small>${benchRef()} vapor</small></span><span class="lit">${back.toFixed(0)}<small> psi</small></span></div>`}<p class="small mute">Sea-level gauge pressure. Around 3,600 ft it can read up to about 1°F off on the suction side.</p></div></div>`
    : html`<div class="cols"><div class="plate"><h2>Airflow from temperature rise</h2><p class="mute">For a furnace that's been running at least ten minutes.</p>${box('btu', 'Heat output', 'Btu/h', '64000')}${box('rise', 'Temperature rise', '°F', '50')}${box('alt', 'Air factor', '', '0.88')}${cfm != null && html`<div class="gauge"><span><b>Airflow</b><br><small>0.88 is about 3,600 ft, 1.00 is sea level</small></span><span class="lit">${cfm.toLocaleString()}<small> CFM</small></span></div>`}</div>
      <div class="plate"><h2>Extra charge for a long line set</h2><p class="mute">Use the numbers off the unit's own label.</p>${box('feet', 'Line set length', 'ft', '40')}${box('incl', 'Length it ships charged for', 'ft', '25')}${box('perft', 'Add per foot', 'oz', '0.22')}${oz != null && html`<div class="gauge"><span><b>Add</b><br><small>weigh it in</small></span><span class="lit">${oz}<small> oz</small></span></div>`}</div></div>`}</div>`;
}
export const screens = { tools: { draw } };
const set = (el) => { const v = el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value; if (v === '' || (typeof v === 'number' && !Number.isFinite(v))) delete r[el.dataset.k]; else r[el.dataset.k] = v; save(); dispatchEvent(new Event('vane-draw')); };
does({ 'input:bench': set, 'change:bench': set, benchSide: (el) => { side = el.dataset.v; dispatchEvent(new Event('vane-draw')); }, benchClear: () => { r = { ref: benchRef() }; for (const e of document.querySelectorAll('[data-live=bench]')) { e._v = undefined; e._dirty = false; } save(); dispatchEvent(new Event('vane-draw')); } });
export const setBench = (o, tab) => { r = { ...r, ...o }; side = tab; save(); };

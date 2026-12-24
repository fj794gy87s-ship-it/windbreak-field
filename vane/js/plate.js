// Nameplate photo to equipment record.
import { $, html, oops } from './view.js';
import { shrink } from './photos.js';
import { ask, explain, readJson } from './ask.js';

export async function scanPlate(el) {
  const f = el.files[0]; el.value = ''; const label = $('#platelabel'); if (!f || !label || label.dataset.busy) return; const was = label.textContent; label.dataset.busy = '1'; label.textContent = 'Reading the nameplate…';
  try {
    const img = await shrink(f), r = await ask('You read HVAC nameplates for a technician. Report only what is printed, or what the maker\'s model and serial format clearly shows. Never guess a character.', [{ me: true, text: 'Read this nameplate. Reply with JSON only: {"type":"one of: Condenser / AC, Heat pump, Furnace, Air handler, Coil, Mini split outdoor, Mini split head, Package unit, Thermostat, Other","brand":"","model":"","serial":"","refrigerant":"R-410A, R-454B, R-32, R-22, N/A or empty","size":"like 3 ton or 80k BTU","installed":"year built, 4 digits, or empty","unsure":"anything hard to read or worked out rather than printed, one short sentence, or empty"}' }], { pics: [img] }), o = readJson(r.text);
    if (!o) throw new Error('Couldn\'t read that one. Try closer, straight on, with no glare.'); if (!$('#platelabel')) return; let n = 0;
    for (const k of ['type', 'brand', 'model', 'serial', 'refrigerant', 'size', 'installed']) { const x = $(`#sheet [name=${k}]`), v = String(o[k] ?? '').trim(); if (!x || !v || (x.tagName === 'SELECT' && ![...x.options].some((y) => y.value === v))) continue; x.value = v; n++; }
    $('#platenote').innerHTML = String(html`<div class="note ${n ? '' : 'hot'}"><b>${n ? 'Check this against the plate before you save.' : 'Nothing readable in that photo.'}</b> ${o.unsure}${o.installed ? ' The year is when it was built, so change it if you know when it went in.' : ''}</div>`);
  } catch (e) { oops(e.code === 'setup' || e.code === 'no_key' ? 'Set up the HVAC Expert first' : explain(e)); }
  const l = $('#platelabel'); if (l) { delete l.dataset.busy; l.textContent = was; }
}

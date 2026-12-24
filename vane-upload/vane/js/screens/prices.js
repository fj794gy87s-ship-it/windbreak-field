// The price book: search it, browse it, and put work on a job.
import { html, does, ico, openSheet, closeSheet, sheetData, drawSheet, formData, oops, toast, $ } from '../view.js';
import { get, edit, put, remove } from '../store.js';
import { GROUPS, item, hiddenPrices, inCategory, tiersOf, priceOf, lineFrom, twin, original, isDiag, startsPlan } from '../book.js';
import { search } from '../search.js';
import { customer, isOpen, memberJob, jobsNewest, reprice, costs } from '../rules.js';
import { ls, slug, usd0, usdx, uid, num, cap, clone } from '../util.js';
import { boss } from '../me.js';
import { ui, topLine, empty, go, seg, state, whatOn, undoable, options } from '../ui.js';
import { pic } from '../pics.js';
import { pickList } from '../hvac.js';
import { newJob } from '../newjob.js';

const cats = GROUPS.flatMap((g) => g[1]), favs = () => ls.json('favs', []), recent = () => ls.json('recent', []);
const picking = () => { const p = ui.pick, j = p && get('jobs', p.job); if (!j || (p.opt && !j.options?.some((o) => o.id === p.opt))) { ui.pick = null; return null; } return { j, opt: p.opt, name: p.opt ? j.options?.find((o) => o.id === p.opt)?.name : '' }; };
const range = (p) => { const t = twin(p.code); return t ? `${usd0(Math.min(p.price, t.price))} to ${usd0(Math.max(p.price, t.price))}` : usdx(p.price); };
const name = (p) => p.job.replace(/ \((Universal|OEM)[^)]*\)$/, '');
const row = (p) => html`<button type="button" class="priceitem" data-do="item" data-code="${p.code}" data-key="p-${p.code}"><span class="grow"><b>${name(p)}</b>${p.subcategory && html`<small>${[p.subcategory, p.unit !== 'each' && p.unit !== 'visit' && `per ${p.unit}`].filter(Boolean).join(', ')}</small>`}</span><span class="right num">${twin(p.code) ? range(p) : usdx(p.price)}</span></button>`;
/** A universal and a factory part for the same job show as one row. */
const once = (list) => { const seen = new Set(); return list.filter((p) => { const k = p.code.replace(/-(U|O)$/, ''); if (twin(p.code)) { if (seen.has(k)) return false; seen.add(k); } return true; }); };

function draw(catSlug) {
  const pk = picking(), cat = cats.find((c) => slug(c) === catSlug), q = ui.q || '', r = q.trim() ? search(q) : null, list = r ? once(r.items) : [];
  const head = html`${topLine(cat && !r ? cat : 'Prices', { back: cat && !r ? '#/prices' : '' })}${pk && html`<div class="note cool" data-key="pk"><div class="line"><span class="grow"><b>Adding to ${customer(pk.j.customer).name}</b>${pk.name && html`<br><small>${pk.name}</small>`}</span><button type="button" class="btn sm" style="margin:0" data-do="pickDone">Done</button></div></div>`}
    <div class="finder">${ico('search')}<input type="search" id="pq" data-live="pq" value="${q}" placeholder="45/5 cap, 3 ton heat pump, no heat" aria-label="Search prices" autocomplete="off" autocapitalize="none">${q && html`<button type="button" class="round bare" data-do="pqClear" aria-label="Clear search">${ico('x')}</button>`}</div>`;
  let body;
  if (r) body = html`${r.note && html`<p class="mute">${r.note}</p>`}${list.length ? html`<div class="plate list">${list.slice(0, 60).map(row)}</div>${list.length > 60 && html`<p class="mute" style="text-align:center">Showing the best 60. Add a size or a word to narrow it down.</p>`}` : html`<div class="plate">${empty('Nothing by that name', 'Try the part, the size, or what the customer said is wrong.', boss() && html`<button type="button" class="btn" data-do="itemNew" data-name="${q}">Add it to your prices</button>`)}</div>`}`;
  else if (cat) { const subs = new Map(); for (const p of once(inCategory(cat))) (subs.get(p.subcategory) || subs.set(p.subcategory, []).get(p.subcategory)).push(p); body = html`${subs.size > 2 && html`<div class="chips">${[...subs.keys()].map((s) => html`<button type="button" class="chip" data-do="jump" data-v="${slug(s)}">${s}</button>`)}</div>`}${[...subs].map(([s, ps]) => html`<section id="s-${slug(s)}"><div class="sect" style="margin-top:8px"><h2>${s}</h2></div><div class="plate list">${ps.map(row)}</div></section>`)}`; }
  else { const f = favs().map(item).filter(Boolean), re = recent().map(item).filter((p) => p && !favs().includes(p.code)).slice(0, 5); body = html`${f.length > 0 && html`<div><div class="sect" style="margin-top:8px"><h2>Your favorites</h2></div><div class="plate list">${once(f).map(row)}</div></div>`}${re.length > 0 && html`<div><div class="sect" style="margin-top:8px"><h2>Used lately</h2></div><div class="plate list">${once(re).map(row)}</div></div>`}${GROUPS.map(([g, cs]) => html`<div><div class="sect" style="margin-top:8px"><h2>${g}</h2></div><div class="tiles">${cs.map((c) => html`<a class="tile" href="#/prices/${slug(c)}">${pic(c)}<b>${c}</b><small>${once(inCategory(c)).length} prices</small></a>`)}</div></div>`)}${boss() && html`<button type="button" class="btn" data-do="itemNew">${ico('plus')}Add your own price</button>${hiddenPrices().length > 0 && html`<button type="button" class="btn bare" data-do="itemsOut">Prices you took out (${hiddenPrices().length})</button>`}`}`; }
  return html`<div class="stack">${head}${body}</div>`;
}
export const screens = { prices: { draw } };
const again = () => dispatchEvent(new Event('vane-draw'));

// ---- one price ----
export function itemSheet(code) {
  if (!item(code)) return; const pk = picking(), member = pk && memberJob(pk.j) && item(code).price_member != null; ls.set('recent', JSON.stringify([code, ...recent().filter((c) => c !== code)].slice(0, 12)));
  openSheet((d) => {
    const p = item(d.code); if (!p) return { title: 'Price', body: html`<p>That price was taken out of the book.</p>` };
    const t = twin(p.code), tiers = tiersOf(p), tier = tiers.some((x) => x[0] === d.tier) ? d.tier : 'std', now = picking(), fav = favs().includes(p.code), each = num(priceOf(p, tier)), o = original(p.code);
    return { title: name(p), body: html`${t && seg('itemTwin', p.part_option === 'OEM' ? 'O' : 'U', [['U', 'Universal'], ['O', 'Factory part']], 'Part')}<div class="line"><span class="lit big">${usdx(each * d.qty)}</span><span class="grow"></span><span class="steps"><button type="button" data-do="itemQty" data-d="-1" aria-label="One less">${ico('minus')}</button><input id="iq" type="number" inputmode="decimal" min="0" step="any" value="${d.qty}" data-live="itemQty" aria-label="Quantity"><button type="button" data-do="itemQty" data-d="1" aria-label="One more">${ico('plus')}</button></span></div>
      ${p.includes && html`<p>${p.includes}</p>`}${tiers.length > 1 && html`<div class="stack" role="radiogroup" aria-label="Price and warranty">${tiers.map((x) => html`<button type="button" class="pickline ${tier === x[0] ? 'on' : ''}" role="radio" aria-checked="${tier === x[0] ? 'true' : 'false'}" data-do="itemTier" data-v="${x[0]}"><span class="grow"><b>${x[1]}</b><small>${x[4]}</small></span><b class="num">${usdx(p[x[2]])}</b></button>`)}</div>`}
      <p class="small mute">${p.code}${p.unit && `, priced per ${p.unit}`}${p.changed && o ? `. You changed this from ${usdx(o.price)}.` : ''}</p>${boss() && html`<div class="line small mute"><span class="grow">Parts about ${usd0(num(p.parts_cost) + num(p.equipment_cost))}, ${num(p.tech_hours)} hr. Leaves ${usd0(each - (tier === 'mfr' ? 0 : num(p.parts_cost) + num(p.equipment_cost)) - (num(p.tech_hours) * num(costs().techWage) + num(p.helper_hours) * num(costs().helperWage)) * (1 + num(costs().burden) / 100))}.</span><button type="button" class="btn sm" data-do="itemEdit" data-code="${p.code}">Edit</button></div>`}`,
    foot: html`<button type="button" class="btn fit" data-do="fav" data-code="${p.code}" aria-label="${fav ? 'Take off favorites' : 'Add to favorites'}" aria-pressed="${fav ? 'true' : 'false'}" ${fav && html`style="color:var(--hot)"`}>${ico('star')}</button>${now ? html`<button type="button" class="btn main" data-do="itemAdd">Add to #${now.j.num}</button>` : html`<button type="button" class="btn" data-do="itemNewJob">New job</button><button type="button" class="btn main" data-do="itemWhich">Add to a job</button>`}` };
  }, { data: { code, tier: member ? 'member' : 'std', qty: 1 } });
}
/** Puts the open price on a job, or inside one of its options. */
function addTo(jobId, opt, d) {
  const p = item(d.code), old = get('jobs', jobId); if (!p || !old) return; if (!isOpen(old) && !boss()) return oops('That job is finished. Only the owner or office can change its price.'); if (!(num(d.qty) > 0)) return oops('How many? Set a quantity first.'); const l = { id: uid(), ...lineFrom(p, d.tier === 'member' && !memberJob(old) ? 'std' : d.tier === 'std' && memberJob(old) && !d.said ? 'member' : d.tier, Math.min(9999, num(d.qty))) };
  edit('jobs', jobId, (j) => { if (opt) { const o = j.options?.find((x) => x.id === opt); if (o) (o.lines ||= []).push(l); } else { (j.lines ||= []).push(l); if (startsPlan(l.code)) reprice(j, true); const c = pickList(j.lines.map((x) => x.code)); if (c && !j.checks) j.checks = { list: c, r: {}, n: {} }; } }); closeSheet();
  undoable(`Added ${name(p)}`, () => edit('jobs', jobId, (j) => { const a = opt ? j.options?.find((x) => x.id === opt)?.lines : j.lines, i = (a || []).findIndex((x) => x.id === l.id); if (i >= 0) a.splice(i, 1); if (startsPlan(l.code) && !memberJob(j)) reprice(j, false); }));
}
does({
  item: (el) => itemSheet(el.dataset.code), 'input:pq': (el) => { ui.q = el.value; again(); }, pqClear: () => { ui.q = ''; const e = $('#pq'); e._v = undefined; e._dirty = false; again(); e.focus(); },
  jump: (el) => { const s = document.getElementById(`s-${el.dataset.v}`); s?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); },
  pickDone: () => { const p = ui.pick; ui.pick = null; ui.q = ''; go(p ? `#/job/${p.job}/price` : '#/jobs'); },
  itemTwin: (el) => { const d = sheetData(), t = twin(d.code); if (t && t.code.endsWith(`-${el.dataset.v}`)) d.code = t.code; drawSheet(); }, itemTier: (el) => { const d = sheetData(); d.tier = el.dataset.v; d.said = true; drawSheet(); },
  itemQty: (el) => { const d = sheetData(); d.qty = Math.min(9999, Math.max(1, num(d.qty) + +el.dataset.d)); $('#iq')._dirty = false; $('#iq')._v = undefined; drawSheet(); }, 'input:itemQty': (el) => { sheetData().qty = Math.max(0, num(el.value)); drawSheet(); },
  itemAdd: () => { const pk = picking(); if (pk) addTo(pk.j.id, pk.opt, sheetData()); },
  itemWhich: () => { if (!(num(sheetData().qty) > 0)) return oops('How many? Set a quantity first.'); const d = { ...sheetData() }, js = jobsNewest().filter(isOpen).reverse(); openSheet(() => ({ title: 'Add to which job?', body: js.length ? html`<div class="plate list">${js.slice(0, 40).map((j) => html`<button type="button" class="row" data-do="itemTo" data-id="${j.id}"><span class="grow"><b>${customer(j.customer).name}</b><small>${whatOn(j)}</small></span>${state(j)}</button>`)}</div>` : empty('No open jobs', 'Book one and this goes on it.', html`<button type="button" class="btn main" data-do="itemNewJob">New job</button>`) }), { data: d }); },
  itemTo: (el) => { const d = sheetData(); addTo(el.dataset.id, '', d); ui.pick = { job: el.dataset.id, opt: '' }; again(); },
  itemNewJob: () => { const d = { ...sheetData() }, p = item(d.code); if (!(num(d.qty) > 0)) return oops('How many? Set a quantity first.'); newJob({ type: /^(SYS|MSI)-/.test(d.code) ? 'Estimate' : /^TU-/.test(d.code) ? 'Maintenance' : 'Service call', line: isDiag(d.code) ? null : (j) => lineFrom(p, d.tier === 'std' && memberJob(j) && !d.said ? 'member' : d.tier === 'member' && !memberJob(j) ? 'std' : d.tier, num(d.qty)) }); },
  fav: (el) => { const f = favs(), c = el.dataset.code, i = f.indexOf(c); i >= 0 ? f.splice(i, 1) : f.unshift(c); ls.set('favs', JSON.stringify(f)); drawSheet(); again(); },
  // the owner's own prices
  itemNew: (el) => editSheet({ id: '', custom: true, job: cap(el.dataset.name || ''), category: cats[0], price: '' }), itemEdit: (el) => { const p = item(el.dataset.code), m = get('items', p.code); editSheet({ id: p.code, custom: !!m?.custom, ...clone(p) }); },
  itemSave: (el) => {
    const f = formData(), id = el.dataset.code || `MY-${uid().slice(-6).toUpperCase()}`, custom = el.dataset.custom === '1', o = original(id); if (!f.job) return oops('Give it a name'); if (f.price === '' || f.price < 0) return oops('Type a price'); const x = { ...(get('items', id) || {}), id, ...(custom ? { custom: true } : {}) };
    for (const k of ['job', 'includes', 'category', 'price', 'price_member', 'price_3yr_pl', 'price_mfr_warranty', 'parts_cost', 'tech_hours']) if (f[k] !== undefined) { if (o && String(f[k]) === String(o[k] ?? '')) delete x[k]; else x[k] = f[k]; } delete x.hidden;
    put('items', x); closeSheet(); toast(custom && !el.dataset.code ? 'Added to your prices' : 'Price changed. Jobs already priced stay the same.');
  },
  itemsOut: () => openSheet(() => ({ title: 'Prices you took out', body: hiddenPrices().length ? html`<div class="plate list">${hiddenPrices().map((p) => html`<div class="row" data-key="out-${p.code}"><span class="grow"><b>${p.job}</b><small>${usdx(p.price)}</small></span><button type="button" class="btn sm" data-do="itemUnhide" data-code="${p.code}">Bring back</button></div>`)}</div>` : empty('Nothing is taken out', 'Every price is in your book.') })),
  itemUnhide: (el) => { const c = el.dataset.code, x = clone(get('items', c)); if (!x) return; delete x.hidden; if (x.custom || Object.keys(x).some((k) => k !== 'id')) put('items', x); else remove('items', c); toast('Back in your prices'); drawSheet(); },
  itemBack: (el) => { closeSheet(); undoable('Back to the built-in price', remove('items', el.dataset.code)); }, itemHide: (el) => { const c = el.dataset.code, had = get('items', c); closeSheet(); put('items', { ...(had || {}), id: c, hidden: true }); undoable('Taken out. Bring it back from the bottom of Prices.', () => { if (had) put('items', clone(had)); else remove('items', c); }); },
});
function editSheet(p) {
  const n = (k, l) => html`<label class="f">${l}<span class="unitin pre"><i>$</i><input type="number" name="${k}" inputmode="decimal" step="0.01" min="0" value="${p[k] ?? ''}"></span></label>`;
  openSheet(() => ({ title: p.id ? 'Edit price' : 'Add a price', body: html`<label class="f">Name<input name="job" value="${p.job}"></label>${p.custom && html`<label class="f">Where it goes<select name="category">${options(cats, p.category)}</select></label>`}<div class="two">${n('price', 'Price')}${n('price_member', 'Member price')}${n('price_3yr_pl', '3-year warranty price')}${n('price_mfr_warranty', 'With maker\'s warranty part')}${n('parts_cost', 'What the parts cost you')}<label class="f">Tech hours<input type="number" name="tech_hours" inputmode="decimal" step="0.25" min="0" value="${p.tech_hours ?? ''}"></label></div><label class="f">What's included<textarea name="includes" rows="3">${p.includes}</textarea></label>${p.id && html`<div class="btns">${get('items', p.id) && !p.custom && html`<button type="button" class="btn" data-do="itemBack" data-code="${p.id}">Use the built-in price</button>`}<button type="button" class="btn hot" data-do="itemHide" data-code="${p.id}">Take it out</button></div>`}`,
    foot: html`<button type="button" class="btn main" data-do="itemSave" data-code="${p.id}" data-custom="${p.custom ? 1 : ''}">Save</button>` }));
}


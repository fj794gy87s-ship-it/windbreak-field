// Handing the customer the phone: options side by side, then a signature for the price they picked.
import { html, does, ico, oops, toast, $ } from '../view.js';
import { get, edit } from '../store.js';
import { customer, cfg, goodOptions, linesTotal, money, choose, isDone, lineTotal } from '../rules.js';
import { known, plainDesc } from '../book.js';
import { pickList } from '../hvac.js';
import { nowISO, num, usd, usdx, firstName } from '../util.js';
import { lit, go, ui } from '../ui.js';
import { logIt } from './job.js';

const ES = { 'Your options': 'Sus opciones', Choose: 'Elegir', Chosen: 'Elegida', 'Swipe to compare': 'Deslice para comparar', 'Your name': 'Su nombre', 'Sign here': 'Firme aquí', Clear: 'Borrar', 'Approve this price': 'Aprobar este precio', Total: 'Total', 'I approve this work at this price.': 'Apruebo este trabajo a este precio.', Discount: 'Descuento', 'Diagnostic credit': 'Crédito por diagnóstico', 'Diagnostic waived': 'Diagnóstico sin cargo', 'Sales tax': 'Impuesto de venta', 'Price to approve': 'Precio por aprobar', Close: 'Cerrar' };
const ES_NAME = { Good: 'Buena', Better: 'Mejor', Best: 'Óptima' };
const say = (j) => (t) => (customer(j.customer).lang === 'es' && ES[t]) || t;

function draw(id, what) {
  const j = get('jobs', id); if (!j) return html`<div class="show"><header><b>That job was deleted</b><a class="round" href="#/jobs" aria-label="Close">${ico('x')}</a></header></div>`;
  return what === 'sign' ? sign(j) : reel(j);
}
function reel(j) {
  const t = say(j), es = customer(j.customer).lang === 'es', called = (o) => (es && ES_NAME[o.name]) || o.name, os = goodOptions(j), at = Math.min(ui.reel || 0, os.length - 1);
  return html`<div class="show"><h1 hidden>${t('Your options')}</h1><header><b>${cfg().company || t('Your options')}</b><a class="round" href="#/job/${j.id}/price" aria-label="${t('Close')}">${ico('x')}</a></header>
    <div class="reel" id="reel">${os.map((o) => html`<section class="pane" data-key="pn-${o.id}" aria-label="${called(o)}"><h2>${called(o)}</h2><span class="lit">${usdx(linesTotal(o.lines))}</span><ul>${o.lines.map((l) => { const p = known(l.code); return html`<li><b>${num(l.qty) > 1 && `${l.qty} × `}${plainDesc(l.desc)}</b>${p?.includes && html`<p>${p.includes}</p>`}</li>`; })}</ul><button type="button" class="btn main wide" data-do="choose" data-id="${j.id}" data-o="${o.id}">${j.chosen === o.id ? t('Chosen') : `${t('Choose')} ${called(o)}`}</button></section>`)}</div>
    ${os.length > 1 && html`<p class="mute small" style="text-align:center;padding:0 16px 8px">${t('Swipe to compare')}</p><div class="dots">${os.map((o, i) => html`<i class="${i === at ? 'on' : ''}"></i>`)}</div>`}</div>`;
}
function sign(j) {
  const t = say(j), m = money(j), c = customer(j.customer), extra = [[m.credit, m.mode === 'member' ? 'Diagnostic waived' : 'Diagnostic credit', -1], [m.disc, 'Discount', -1], [m.tax, 'Sales tax', 1]].filter((x) => x[0] > 0);
  return html`<div class="show"><h1 hidden>${t('Price to approve')}</h1><header><b>${cfg().company || t('Price to approve')}</b><a class="round" href="#/job/${j.id}/sign" aria-label="${t('Close')}">${ico('x')}</a></header>
    <div style="overflow:auto;padding:8px 20px;flex:1"><div class="stack narrow" style="margin:0 auto;max-width:560px"><div class="line"><h2 class="grow">${t('Total')}</h2>${lit(usdx(m.total), 'big')}</div><div class="plate list">${(j.lines || []).map((l) => html`<div class="line" style="padding:11px 0"><span class="grow">${num(l.qty) > 1 && `${l.qty} × `}${plainDesc(l.desc)}</span><span class="num">${usdx(lineTotal(l))}</span></div>`)}${extra.map(([v, l, s]) => html`<div class="line" style="padding:11px 0"><span class="grow">${t(l)}</span><span class="num">${usdx(v * s)}</span></div>`)}</div>
      <label class="f">${t('Your name')}<input id="signname" class="loose" value="${c.name}" autocomplete="off"></label><div><div class="line" style="min-height:44px"><span class="grow mute small">${t('Sign here')}</span><button type="button" class="btn sm bare" data-do="signClear">${t('Clear')}</button></div><canvas class="sign" id="pad" data-keep aria-label="${t('Sign here')}"></canvas></div><p class="small mute">${t('I approve this work at this price.')}</p></div></div>
    <div style="padding:10px 20px 0"><button type="button" class="btn main wide" style="min-height:58px;max-width:560px;margin:0 auto;display:flex" data-do="signSave" data-id="${j.id}" data-total="${m.total}">${t('Approve this price')}</button></div></div>`;
}

let ink = 0;
function pad() {
  const c = $('#pad'); if (!c || c._on) return; c._on = true; ink = 0; const x = c.getContext('2d'); let last = null, w = 0;
  const size = () => { const r = c.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); if (!r.width || Math.round(r.width) === w) return; const old = ink ? c.toDataURL() : ''; w = Math.round(r.width); c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); x.setTransform(k, 0, 0, k, 0, 0); Object.assign(x, { lineWidth: 2.6, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0f161b' }); if (old) { const i = new Image(); i.onload = () => x.drawImage(i, 0, 0, r.width, r.height); i.src = old; } };
  size(); new ResizeObserver(size).observe(c); const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* fine */ } last = at(e); x.beginPath(); x.arc(...last, 1.2, 0, 7); x.fillStyle = '#0f161b'; x.fill(); });
  c.addEventListener('pointermove', (e) => { if (!last) return; for (const p of e.getCoalescedEvents?.() || [e]) { const n = at(p); x.beginPath(); x.moveTo(...last); x.lineTo(...n); x.stroke(); ink += Math.hypot(n[0] - last[0], n[1] - last[1]); last = n; } });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { last = null; });
}
/** The signature on white, small enough to keep with the job. */
function picture(c) { const o = document.createElement('canvas'), k = Math.min(1, 600 / c.width); o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k)); const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); }

const drawn = (id, what) => { if (what === 'sign') return pad(); const r = $('#reel'); if (!r || r._on) return; r._on = true; r.addEventListener('scroll', () => { const kids = [...r.children], mid = r.scrollLeft + r.clientWidth / 2, i = kids.reduce((b, k, n) => (Math.abs(k.offsetLeft + k.offsetWidth / 2 - mid) < Math.abs(kids[b].offsetLeft + kids[b].offsetWidth / 2 - mid) ? n : b), 0); if (i !== ui.reel) { ui.reel = i; document.querySelectorAll('.dots i').forEach((d, n) => d.classList.toggle('on', n === i)); } }, { passive: true }); };
export const screens = { show: { draw, bare: true, drawn, enter: (id, what) => { if (what !== 'sign') { ui.reel = 0; const r = $('#reel'); if (r) r.scrollLeft = 0; } } } };

does({
  choose: (el) => { const j = edit('jobs', el.dataset.id, (x) => { if (x.chosen !== el.dataset.o) { choose(x, el.dataset.o); const k = pickList(x.lines.map((l) => l.code)); if (k && !x.checks) x.checks = { list: k, r: {}, n: {} }; logIt(x, `They chose ${x.options.find((o) => o.id === el.dataset.o)?.name}`); } }) || get('jobs', el.dataset.id); if (j) go(`#/show/${j.id}/sign`); },
  signClear: () => { const c = $('#pad'); c.getContext('2d').clearRect(0, 0, c.width, c.height); ink = 0; },
  signSave: (el) => {
    const j = get('jobs', el.dataset.id), name = $('#signname').value.trim(), m = money(j); if (!name) return oops('Add your name'); if (ink < 40) return oops('Please sign in the box');
    if (Math.abs(m.total - +el.dataset.total) > 0.004) return oops('The price just changed on another phone. Check it before signing.');
    edit('jobs', j.id, (x) => { x.sig = { img: picture($('#pad')), name, at: nowISO(), total: m.total, lines: (x.lines || []).map((l) => ({ id: l.id, desc: l.desc, qty: l.qty, price: l.price })) }; logIt(x, `${name} approved ${usd(m.total)}`); }); toast(`Thanks, ${firstName(name)}`); go(`#/job/${j.id}/${isDone(j) ? 'paid' : 'finish'}`);
  },
});

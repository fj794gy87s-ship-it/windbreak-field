// The estimate or invoice, the way it prints and sends.
import { html, does, ico, toast, $, oops } from '../view.js';
import { get, edit, practicing } from '../store.js';
import { cfg, customer, money, isDone, goodOptions, linesTotal, lineTotal, isOpen } from '../rules.js';
import { TIER, FINE_PRINT, plainDesc, isDiag, isPlan } from '../book.js';
import { analyze, LISTS, smsLink } from '../hvac.js';
import { fmtDay, FULL, dOf, today, usd, nowISO, num, has, addDays, slug, isIOS } from '../util.js';
import { topLine, empty, link, saveFile, copy, inFrame } from '../ui.js';
import { readingsOf, logIt } from './job.js';

const kind = (j) => (isDone(j) ? 'Invoice' : 'Estimate');
function found(j) {
  const L = LISTS[j.checks?.list], marks = L ? L.items.map(([t], i) => [t, j.checks.r?.[i], j.checks.n?.[i]]).filter((x) => x[1] && x[1] !== 'na') : [], fix = marks.filter((x) => x[1] === 'fix'), good = marks.filter((x) => x[1] === 'ok'), rows = Object.entries(j.readings || {}).some(([k, v]) => !['ref', 'meter', 'mode'].includes(k) && has(v)) ? analyze(readingsOf(j)).rows : [];
  if (!marks.length && !rows.length && !j.found) return '';
  return html`<h3>What we found</h3>${j.found && html`<p style="white-space:pre-line">${j.found}</p>`}${fix.length > 0 && html`<p style="margin-top:8px"><b>Needs attention:</b> ${fix.map((x) => `${x[0]}${x[2] ? ` (${x[2]})` : ''}`).join('; ')}.</p>`}${good.length > 0 && html`<p style="margin-top:8px"><b>Checked and good:</b> ${good.map((x) => x[0]).join('; ')}.</p>`}${rows.length > 0 && html`<table style="margin-top:8px"><tbody>${rows.map((x) => html`<tr><td>${x.label}</td><td class="n">${x.val} ${x.unit}</td></tr>`)}</tbody></table>`}`;
}
export function paper(j) {
  const s = cfg(), c = customer(j.customer), m = money(j), inv = isDone(j), os = !inv && !j.chosen ? goodOptions(j) : [], ls = j.lines || [], tiers = [...new Set(ls.filter((l) => !isDiag(l.code) && !isPlan(l.code)).map((l) => l.tier || 'std'))], date = inv ? dOf(j.invoicedAt || j.doneAt || nowISO()) : j.sentAt ? dOf(j.sentAt) : today();
  return html`<article class="paper" id="paper"><div class="line top0 wrap"><div class="grow"><h2>${s.company || 'Your company'}</h2>${s.tagline && html`<p class="mute">${s.tagline}</p>`}</div><div style="text-align:right"><b style="font-size:19px">${kind(j)}</b><p>#${j.num}</p><p>${fmtDay(date, FULL)}</p>${j.custPo && html`<p>Your PO ${j.custPo}</p>`}</div></div>
    <div class="two" style="margin:20px 0"><div><span class="mute">${inv ? 'Bill to' : 'For'}</span><p><b>${c.name}</b></p>${c.address && html`<p>${c.address}</p>`}${c.city && html`<p>${c.city}</p>`}${c.phone && html`<p>${c.phone}</p>`}</div><div style="text-align:right">${[s.address, s.phone, s.email, s.license].filter(Boolean).map((x) => html`<p>${x}</p>`)}</div></div>
    ${os.length > 0 && html`<table><thead><tr><th>Your options</th><th class="n">Price</th></tr></thead><tbody>${os.map((o) => html`<tr><td><b>${o.name}</b>${o.lines.map((l) => html`<p>${num(l.qty) > 1 && `${l.qty} × `}${plainDesc(l.desc)}</p>`)}</td><td class="n"><b>${usd(linesTotal(o.lines))}</b></td></tr>`)}</tbody></table>`}
    ${ls.length > 0 && html`<table><thead><tr><th>Work</th><th class="n">Qty</th><th class="n">Each</th><th class="n">Amount</th></tr></thead><tbody>${ls.map((l) => html`<tr><td>${plainDesc(l.desc)}${l.tier && l.tier !== 'std' && html`<br><span class="mute">${TIER[l.tier]?.[1]}</span>`}</td><td class="n">${l.qty}</td><td class="n">${usd(l.price)}</td><td class="n">${usd(lineTotal(l))}</td></tr>`)}</tbody></table>
      <table style="width:auto;min-width:min(270px,100%);margin:12px 0 0 auto" class="keep"><tbody><tr><td>Subtotal</td><td class="n">${usd(m.sub)}</td></tr>${m.credit > 0 && html`<tr><td>${m.mode === 'member' ? `Diagnostic waived, ${s.planName}` : 'Diagnostic credit'}</td><td class="n">${usd(-m.credit)}</td></tr>`}${m.disc > 0 && html`<tr><td>Discount</td><td class="n">${usd(-m.disc)}</td></tr>`}${m.tax > 0 && html`<tr><td>Sales tax, ${m.rate}%</td><td class="n">${usd(m.tax)}</td></tr>`}<tr class="due"><td>Total</td><td class="n">${usd(m.total)}</td></tr>${(inv || m.paid !== 0) && html`<tr><td>Paid</td><td class="n">${usd(m.paid)}</td></tr><tr class="due"><td>${m.bal < -0.004 ? 'We owe you' : 'Balance due'}</td><td class="n">${usd(Math.abs(m.bal))}</td></tr>`}</tbody></table>`}
    ${found(j)}${tiers.length > 0 && html`<p class="fine"><b>Warranty.</b> ${tiers.map((t) => TIER[t]?.[3]).filter(Boolean).join(' ')} ${FINE_PRINT}</p>`}<p class="fine">${inv ? s.terms : `This estimate is good through ${fmtDay(addDays(date, num(s.estimateDays) || 30), FULL)}. Work starts after you approve it.`}</p>
    ${j.sig && html`<div class="keep" style="margin-top:14px"><img class="sigimg" src="${j.sig.img}" alt="Signature"><p class="fine" style="margin-top:2px">${j.sig.name} approved ${usd(j.sig.total)} on ${fmtDay(dOf(j.sig.at), FULL)}</p></div>`}</article>`;
}
export function paperText(j) {
  const s = cfg(), c = customer(j.customer), m = money(j), inv = isDone(j), os = !inv && !j.chosen ? goodOptions(j) : [], out = [s.company, `${kind(j)} #${j.num} for ${c.name}`, j.custPo && `Your PO ${j.custPo}`, ''];
  for (const o of os) out.push(`${o.name}: ${o.lines.map((l) => plainDesc(l.desc)).join(', ')}  ${usd(linesTotal(o.lines))}`); if (os.length) out.push('');
  for (const l of j.lines || []) out.push(`${num(l.qty) > 1 ? `${l.qty} x ` : ''}${plainDesc(l.desc)}  ${usd(lineTotal(l))}`);
  if ((j.lines || []).length) { if (m.credit) out.push(`Diagnostic credit  ${usd(-m.credit)}`); if (m.disc) out.push(`Discount  ${usd(-m.disc)}`); if (m.tax) out.push(`Sales tax  ${usd(m.tax)}`); out.push('', `Total ${usd(m.total)}`); if (inv || m.paid) out.push(`Paid ${usd(m.paid)}`, m.bal < -0.004 ? `We owe you ${usd(-m.bal)}` : `Balance due ${usd(m.bal)}`); }
  out.push('', [s.phone, s.email].filter(Boolean).join('  ')); return out.filter((x) => x !== false && x != null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function draw(id) {
  const j = get('jobs', id); if (!j) return html`${topLine('Paperwork', { back: '#/jobs' })}<div class="plate">${empty('That job isn\'t here', 'It may have been deleted.', link('#/jobs', 'See all jobs'))}</div>`;
  const c = customer(j.customer), ready = (j.lines || []).length || goodOptions(j).length, sent = isDone(j) ? j.invoicedAt : j.sentAt;
  return html`<div class="stack">${topLine(`${kind(j)} #${j.num}`, { back: `#/job/${id}/${isDone(j) ? 'paid' : 'sign'}` })}${!ready && html`<p class="note hot noprint">Nothing is priced on this job yet.</p>`}${!cfg().company && html`<p class="note hot noprint">Add your company name and phone so they print here. <a href="#/setup/company">Set it up</a></p>`}
    ${paper(j)}
    <div class="noprint stack">${sent && html`<p class="mute" style="text-align:center">Marked sent ${fmtDay(dOf(sent))}</p>`}<div class="btns"><button type="button" class="btn main" data-do="paperMail" data-id="${id}" ${!ready && 'disabled'}>${ico('mail')}Email</button><button type="button" class="btn main" data-do="paperText" data-id="${id}" ${!ready && 'disabled'}>${ico('msg')}Text</button></div><div class="btns">${!inFrame() && html`<button type="button" class="btn" data-do="paperPrint" data-id="${id}">${ico('doc')}Print or PDF</button>`}<button type="button" class="btn" data-do="paperSave" data-id="${id}">${ico('down')}Save a copy</button><button type="button" class="btn" data-do="paperCopy" data-id="${id}">${ico('copy')}Copy text</button></div>${!sent && ready && html`<button type="button" class="btn bare wide" data-do="paperSent" data-id="${id}">Mark it sent</button>`}${!c.email && !c.phone && html`<p class="small mute" style="text-align:center">${c.name} has no phone or email saved.</p>`}</div></div>`;
}
export const screens = { paper: { draw } };

const sent = (id) => edit('jobs', id, (j) => { if (isDone(j)) j.invoicedAt ||= nowISO(); else if (isOpen(j)) j.sentAt = nowISO(); logIt(j, `${kind(j)} sent`); });
const page = (j) => { const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).map((r) => r.cssText).filter((t) => /^(\.paper|table|td|th|tr|\.line|\.two|\.grow|\.mute|b,|p|h1|\*|\.sigimg|\.wrap|\.top0|h2|h3)/.test(t)).join('\n'); return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${kind(j)} ${String(j.num).replace(/[<>&"]/g, '')}</title><style>body{margin:0;padding:16px;background:#fff;color:#12181c;font:400 15px/1.45 -apple-system,Segoe UI,Roboto,sans-serif}.paper{max-width:760px;margin:0 auto}\n${css}</style>${$('#paper').outerHTML}</html>`; };
does({
  paperMail: (el) => { const j = get('jobs', el.dataset.id), c = customer(j.customer), url = `mailto:${encodeURIComponent(c.email || '').replace(/%40/g, '@')}?subject=${encodeURIComponent(`${kind(j)} #${j.num} from ${cfg().company || 'your HVAC company'}`)}&body=${encodeURIComponent(paperText(j))}`; sent(j.id); if (practicing) toast('Practice shop: the email wasn\'t opened'); else location.href = url; },
  paperText: (el) => { const j = get('jobs', el.dataset.id), c = customer(j.customer); if (!c.phone) return oops('Add their phone number first'); sent(j.id); if (practicing) toast('Practice shop: Messages wasn\'t opened'); else location.href = smsLink(c.phone, paperText(j), isIOS); },
  paperPrint: () => window.print(),
  paperSave: async (el) => { const j = get('jobs', el.dataset.id); if (await saveFile(`${kind(j)} ${slug(j.num)} ${slug(customer(j.customer).name)}.html`, page(j))) toast('Saved'); },
  paperCopy: (el) => copy(paperText(get('jobs', el.dataset.id)), 'Copied. Paste it anywhere.'),
  paperSent: (el) => { sent(el.dataset.id); toast('Marked sent'); },
});

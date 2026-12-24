// Messages to customers. The app writes them, you read them over, and they go out from your own Messages app.
import { html, does, openSheet, closeSheet, sheetData, drawSheet, $, toast, ico, refreshField } from './view.js';
import { get, edit, practicing } from './store.js';
import { cfg, customer, money, isOpen, isDone, isQuote, setStatus, planOf, nextVisit } from './rules.js';
import { TEXTS, writeText, smsLink } from './hvac.js';
import { firstName, day, today, addDays, nowISO, uid, usd, isIOS } from './util.js';
import { me, myId } from './me.js';
import { ui, seg, windowOf, copy, options } from './ui.js';
import { EQUIPMENT, kindOf } from './book.js';

const KEEP_QUIET = new Set(['quote', 'pay', 'tune', 'renew']); // after these, the follow-up list rests for three days
export const canText = (kind, c, j) => { if (!c?.phone) return false; if (!j) return kind === 'tune' || (kind === 'renew' && !!planOf(c.id)?.until); if (kind === 'confirm') return isOpen(j) && !!j.date; if (kind === 'onway' || kind === 'late') return isOpen(j); if (kind === 'quote') return isQuote(j); if (kind === 'pay') return isDone(j) && money(j).bal > 0.004; return kind === 'review' && isDone(j); };
function facts(c, j, lang, eta) {
  const s = cfg(), es = lang === 'es', d = (x, o) => (x ? day(x).toLocaleDateString(es ? 'es-MX' : 'en-US', o) : ''), long = { weekday: 'long', month: 'long', day: 'numeric' }, who = me(), new0 = (j?.options || []).some((o) => o.lines?.some((l) => EQUIPMENT.has(kindOf(l))));
  return { first: firstName(c.name), co: s.company || 'your HVAC company', tech: firstName(who?.name) || s.company, phone: s.phone, eta, when: j ? d(j.date, long) + (j.time ? `, ${es ? windowOf(j).replace(' to ', ' a ') : windowOf(j)}` : '') : d(planOf(c.id)?.until, { month: 'long', day: 'numeric' }), amt: j ? usd(money(j).bal) : '', num: j?.num || '', link: s.reviewUrl, plan: s.planName, over: !j && (planOf(c.id)?.until || '9') < today(), what: new0 ? (es ? 'su equipo nuevo' : 'your new system') : es ? 'su trabajo' : 'your job' };
}
const write = (x) => { const c = customer(x.c), j = x.j && get('jobs', x.j); x.body = writeText(x.kind, x.lang, facts(c, j, x.lang, x.eta)); };
export function textSheet(kind, cid, jid) {
  const c = get('customers', cid); if (!c) return;
  if (!jid && kind === 'tune') { const next = nextVisit(cid); if (next) { jid = next.id; kind = next.date === today() ? 'onway' : 'confirm'; } } // already on the schedule, so don't ask them to get on it
  const j = jid && get('jobs', jid); const kinds = Object.keys(TEXTS).filter((k) => canText(k, c, j)); if (!c.phone) return toast('Add a phone number for them first', { bad: true });
  if (!kinds.includes(kind)) kind = kinds[0]; if (!kind) return toast('Nothing to text about on this one yet');
  const x = { kind, c: cid, j: jid || '', lang: c.lang || 'en', eta: ui.eta, kinds }; write(x);
  openSheet((d) => ({ title: `Text ${firstName(c.name)}`, body: html`${d.kinds.length > 1 && html`<div class="chips">${d.kinds.map((k) => html`<button type="button" class="chip ${k === d.kind ? 'on' : ''}" data-do="textKind" data-v="${k}">${TEXTS[k][0]}</button>`)}</div>`}
    ${seg('textLang', d.lang, [['en', 'English'], ['es', 'Español']], 'Language')}
    ${(d.kind === 'onway' || d.kind === 'late') && html`<label class="f">Minutes away<select data-change="textEta">${options([5, 10, 15, 20, 30, 45, 60, 90], d.eta)}</select></label>`}
    <textarea id="textbody" aria-label="Message" rows="6">${d.body}</textarea><p class="small mute">Opens in your Messages app, from your own number.</p>`,
  foot: html`<button type="button" class="btn fit" data-do="textCopy">${ico('copy')}Copy</button><button type="button" class="btn main" data-do="textSend">${ico('msg')}Open Messages</button>` }), { data: x });
}
function log(x) {
  const t = `Text: ${TEXTS[x.kind][0]}`; if (x.j) edit('jobs', x.j, (j) => { (j.log ||= []).push({ id: uid(), at: nowISO(), t, by: myId() }); if (x.kind === 'review') j.reviewAsked = today(); if (KEEP_QUIET.has(x.kind)) j.snooze = addDays(today(), 3); if (x.kind === 'onway' && j.status === 'Open') setStatus(j, 'On the way'); }); else edit('customers', x.c, (c) => { c.snooze = addDays(today(), 3); });
}
const fill = () => { const t = $('#textbody'); if (t) refreshField(t); drawSheet(); };
does({
  text: (el) => textSheet(el.dataset.k, el.dataset.c, el.dataset.j),
  textKind: (el) => { const x = sheetData(); x.kind = el.dataset.v; write(x); fill(); },
  textLang: (el) => { const x = sheetData(); x.lang = el.dataset.v; write(x); edit('customers', x.c, (c) => { if ((c.lang || 'en') !== x.lang) c.lang = x.lang; }); fill(); },
  'change:textEta': (el) => { const x = sheetData(); x.eta = ui.eta = +el.value; write(x); fill(); },
  textSend: () => { const x = sheetData(), body = $('#textbody').value.trim(); if (!body) return; const url = smsLink(customer(x.c).phone, body, isIOS); log(x); closeSheet(); if (practicing) toast('Practice shop: Messages wasn\'t opened'); else location.href = url; },
  textCopy: async () => { const x = sheetData(); if (await copy($('#textbody').value.trim(), 'Message copied')) { log(x); closeSheet(); } },
});

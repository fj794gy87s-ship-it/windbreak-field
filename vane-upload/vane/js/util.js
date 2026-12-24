// Small helpers with no page code: dates, money, text. Everything here can be tested by itself.

export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const tidyKeys = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v);
/** Same contents? The database hands fields back in its own order, so order doesn't count. */
export const same = (a, b) => { if (a === b) return true; if (typeof (a ?? 0) !== 'object' && typeof (b ?? 0) !== 'object') return (a ?? null) === (b ?? null); return JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || JSON.stringify(a ?? null, tidyKeys) === JSON.stringify(b ?? null, tidyKeys); };
export const num = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? n : 0; };
export const has = (v) => v !== '' && v != null && Number.isFinite(+v);
export const slug = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => [...w][0] || '').join('').slice(0, 2).toUpperCase() || '?';
export const firstName = (n) => String(n || '').replace(/\s+(family|residence)$/i, '').trim().split(/\s+/)[0] || '';
export const digits = (s) => String(s ?? '').replace(/\D/g, '');

// ---- money: rounded to the cent the way people expect (1.005 becomes 1.01) ----
export const r2 = (n) => { n = num(n); return Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100 + 1e-7) / 100 || 0; };
export const usd = (n, d = 2) => { n = r2(n); return (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
export const usd0 = (n) => usd(Math.round(num(n)), 0);
export const usdx = (n) => (Math.abs(r2(n) % 1) > 0.004 ? usd(n) : usd0(n)); // cents only when there are some

// ---- dates: plain 'YYYY-MM-DD' strings in the phone's own time zone ----
const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => ymd(new Date());
export const nowISO = () => new Date().toISOString();
export const day = (s) => { const [y, m, d] = String(s || '').split('-').map(Number); return new Date(y || 1970, (m || 1) - 1, d || 1); };
export const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return ymd(d); };
export const gap = (a, b) => Math.round((day(b) - day(a)) / 864e5); // whole days from a to b, safe across clock changes
export const monday = (s) => { const d = day(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
export const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s || '');
export const dOf = (iso) => ymd(new Date(iso));
export const fmtDay = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }, loc = 'en-US') => (isDay(s) ? day(s).toLocaleDateString(loc, o) : '');
export const SHORT = { month: 'short', day: 'numeric' };
export const LONG = { weekday: 'long', month: 'long', day: 'numeric' };
export const FULL = { month: 'long', day: 'numeric', year: 'numeric' };
export const tOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
export const fmtTime = (hm) => { if (!/^\d\d?:\d\d/.test(hm || '')) return ''; const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${p2(m)} ${h >= 12 ? 'PM' : 'AM'}`; };
export const localDT = (iso) => { const d = new Date(iso); return `${ymd(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const ago = (d) => { const n = gap(d, today()); return n === 0 ? 'today' : n === 1 ? 'yesterday' : n === -1 ? 'tomorrow' : n < 0 ? `in ${plural(-n, 'day')}` : `${plural(n, 'day')} ago`; };
export const when = (d) => { const n = gap(today(), d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmtDay(d); };

// ---- time on the clock ----
export const hours = (p, now = Date.now()) => Math.max(0, ((p.out ? new Date(p.out).getTime() : now) - new Date(p.in).getTime()) / 36e5) || 0;
export const hm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${p2(m % 60)}m`; };
export const clock = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}:${p2(m % 60)}`; };

// ---- nested paths, for form fields tied to a record ----
export function setPath(o, path, v) {
  const k = path.split('.'); let t = o;
  for (let i = 0; i < k.length - 1; i++) { if (t[k[i]] == null || typeof t[k[i]] !== 'object') t[k[i]] = /^\d+$/.test(k[i + 1]) ? [] : {}; t = t[k[i]]; }
  t[k[k.length - 1]] = v;
}
export const getPath = (o, path) => path.split('.').reduce((t, k) => (t == null ? t : t[k]), o);

// ---- saving small things on this device; private windows can refuse, so nothing here may throw ----
export const ls = {
  get: (k, d = '') => { try { const v = localStorage.getItem('vane-' + k); return v == null ? d : v; } catch { return d; } },
  set: (k, v) => { try { v === '' || v == null ? localStorage.removeItem('vane-' + k) : localStorage.setItem('vane-' + k, v); return true; } catch { return false; } },
  json: (k, d) => { try { return JSON.parse(localStorage.getItem('vane-' + k)) ?? d; } catch { return d; } },
};
export const isIOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

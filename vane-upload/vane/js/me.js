// Who is using the app on this phone, and what they're allowed to see.
import { get, practicing, changed } from './store.js';
import { crew, BOSS } from './rules.js';
import { hasDatabase, net } from './sync.js';
import { ls } from './util.js';

const slot = () => (practicing ? 'me-practice' : 'me');
const byEmail = () => (practicing || !hasDatabase || !net.email ? null : crew().find((t) => String(t.email || '').trim().toLowerCase() === net.email) || null);
/** Techs who sign in with their own email are always themselves. Owner and office can switch. With several people and no email match, nobody is guessed. */
export function me() {
  const mail = byEmail(); if (mail && !BOSS.has(mail.role)) return mail;
  const p = get('team', ls.get(slot())); if (p && p.active !== false) return p;
  if (mail) return mail; const c = crew(); return practicing ? c.find((t) => t.role === 'Owner') || c[0] || null : c.length === 1 ? c[0] : null;
}
export const myId = () => me()?.id || '';
export const locked = () => { const m = byEmail(); return !!m && !BOSS.has(m.role); };
export const boss = () => { if (!crew().some((t) => BOSS.has(t.role))) return true; const m = me(); return !!m && BOSS.has(m.role); };
/** Only an owner can change an owner, or make someone one. */
export const owner = () => !crew().some((t) => t.role === 'Owner') || me()?.role === 'Owner';
export const setMe = (id) => { ls.set(slot(), id); changed(); };

// Keeping this phone and the database in step.
// Each unsent change waits on the phone. When it goes out, the database only takes it if nobody else changed that record first;
// if they did, both changes are combined and it goes again. Nothing is ever overwritten blind.
import { Real, changed, practicing } from './store.js';
import { clone, ls, nowISO, uid } from './util.js';

const CONF = globalThis.VANE_CONFIG || {}, URL0 = String(CONF.url || '').replace(/\/+$/, ''), KEY = CONF.key || '';
export const hasDatabase = !!(URL0 && KEY);
export const net = { state: hasDatabase ? 'starting' : 'local', email: ls.get('email'), needsSetup: false, problem: '', loaded: false, busy: false };
let sb = null, disk = null, session = null, channel = null;
let turn = 0; // goes up when somebody signs out, so anything still in the air for them is ignored when it lands
const set = (o) => { let diff = false; for (const k in o) if (net[k] !== o[k]) { net[k] = o[k]; diff = true; } if (diff) changed(); };
export const online = () => navigator.onLine !== false;
export const token = () => session?.access_token || '';
export const api = (path) => URL0 + path;
export const apiKey = KEY;

const offline = (e) => !online() || e?.status === 0 || /fetch|network|load failed|time(d)? ?out|abort/i.test(String(e?.message || e || ''));
const expired = (e) => e?.status === 401 || /PGRST30[13]/.test(e?.code || '') || /jwt/i.test(e?.message || '');
const later = (e) => offline(e) || expired(e) || e.status >= 500 || e.status === 429 || e.status === 408;
const missing = (e) => /PGRST20[25]|42P01/.test(e?.code || '');
const ask = async (q) => { const r = await q; if (r.error) throw Object.assign(new Error(r.error.message || 'The database didn\'t answer'), { code: r.error.code, status: r.status || (r.error.message ? 0 : 500) }); return r.data; };

// ---- signing in ----
const lib = () => (globalThis.supabase ? Promise.resolve(true) : new Promise((ok) => { const s = document.createElement('script'); s.src = 'vendor/supabase.js'; s.onload = () => ok(!!globalThis.supabase); s.onerror = () => { s.remove(); ok(false); }; document.head.append(s); }));
async function client() {
  if (sb) return sb; if (!(await lib())) return null;
  sb = globalThis.supabase.createClient(URL0, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'vane-auth' }, global: { fetch: (u, o = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); o.signal?.addEventListener('abort', () => c.abort()); return fetch(u, { ...o, signal: c.signal }).finally(() => clearTimeout(t)); } } });
  sb.auth.onAuthStateChange((ev, s) => { if (s) session = s; else if (ev === 'SIGNED_OUT') { session = null; if (net.state === 'on' && online()) set({ state: 'signedout', problem: 'Please sign in again. Unsent changes are safe on this phone.' }); } });
  return sb;
}
export async function signIn(email, password) {
  const mail = email.trim().toLowerCase(), other = ls.get('email') && ls.get('email') !== mail && Real.rec.size > 0;
  if (other && waiting()) return `${ls.get('email')} still has ${waiting()} unsent change${waiting() === 1 ? '' : 's'} on this phone. Sign in as them first so nothing is lost.`;
  if (!(await client())) return 'No connection. Try again with signal.';
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password }).catch((e) => ({ error: e }));
  if (error) return offline(error) ? 'No connection. Try again with signal.' : /invalid login/i.test(error.message) ? 'That email and password don\'t match.' : error.message;
  if (other) { cutOff(); await disk.wipe(); ls.set('me', ''); } // a different person starts with a clean phone
  session = data.session; ls.set('email', mail); set({ email: mail, state: 'on', problem: '' }); await pull(true); live(); push(); return '';
}
const cutOff = () => { turn++; pulling = null; again = 0; since = ''; photoQ = []; };
/** Signs out and clears this phone. Refuses while something hasn't been sent, unless told to throw it away. */
export async function signOut(force = false) {
  eraseNow = true; try { return await leave(force); } finally { eraseNow = false; }
}
async function leave(force) {
  photoQ = await readQ(); if (photoQ.length && !waitingRecords()) await push();
  if (waiting() && !force) { await push(); if (waiting()) return false; }
  try { await Promise.race([sb?.auth.signOut({ scope: 'local' }), new Promise((ok) => setTimeout(ok, 4000))]); } catch { /* signed out here either way */ }
  session = null; cutOff(); if (channel) { sb.removeChannel(channel); channel = null; } await disk.wipe(); ls.set('email', ''); ls.set('me', ''); try { localStorage.removeItem('vane-auth'); } catch { /* fine */ }
  set({ state: 'signedout', email: '', loaded: false, needsSetup: false, problem: '' }); return true;
}

// ---- getting changes ----
let since = '', pulling = null, again = 0; // 1: something new may have come in, 2: a full download was asked for
export function pull(full = false) { if (pulling) { again = Math.max(again, full ? 2 : 1); return pulling; } const p = run(full).finally(() => { if (pulling !== p) return; pulling = null; if (again) { const f = again === 2; again = 0; pull(f); } }); return pulling = p; }
async function run(full) {
  if (!sb || !session) return false; const my = turn, day = nowISO().slice(0, 10); if (!since || (await disk.get('misc', 'fullDay')) !== day) full = true; if (my !== turn) return false;
  const seen = new Set(), had = new Map([...Real.rec].filter(([, r]) => !r.dirty && r.rev).map(([k, r]) => [k, r.rev])); let from = full ? '' : new Date(Date.parse(since) - 30000).toISOString(), id = '', newest = since, got = false;
  try {
    for (;;) {
      let q = sb.from('vane_docs').select('kind,id,data,rev,updated_at').order('updated_at').order('id').limit(1000); if (from) q = q.or(id ? `updated_at.gt."${from}",and(updated_at.eq."${from}",id.gt."${id}")` : `updated_at.gt."${from}"`);
      const rows = await fresh(() => ask(q)); if (my !== turn) return false; for (const r of rows) { seen.add(r.kind + '|' + r.id); if (Real.remote(r, full)) got = true; }
      if (rows.length) { const z = rows[rows.length - 1]; from = z.updated_at; id = z.id; if (!newest || Date.parse(from) >= Date.parse(newest)) newest = from; }
      if (rows.length < 1000) break;
    }
    // Anything that was here before the download began and isn't in the database any more goes away.
    if (full) { for (const [k, rev] of had) { const r = Real.rec.get(k); if (r && !r.dirty && r.rev === rev && !seen.has(k)) { Real.gone(k); got = true; } } disk.set('misc', 'fullDay', day); }
    since = newest; disk.set('misc', 'since', since); if (got) changed(); set({ loaded: true, needsSetup: false, problem: '' }); if (Real.waiting.size) push(); return true;
  } catch (e) {
    if (my !== turn) return false; if (missing(e)) set({ needsSetup: true, loaded: true }); else if (!offline(e) && !(e.status >= 500)) set({ problem: e.message }); return false;
  }
}
/** Runs a request, renewing an expired sign-in once. */
async function fresh(f) { try { return await f(); } catch (e) { if (!expired(e)) throw e; const { data } = await sb.auth.refreshSession().catch(() => ({ data: null })); if (!data?.session) throw e; session = data.session; return f(); } }

// ---- sending changes ----
export const waiting = () => (hasDatabase ? Real.waiting.size + photoQ.length : 0);
const waitingRecords = () => Real.waiting.size;
let eraseNow = false; // signing out doesn't wait for Undo to run out
let pushing = false, more = false, retryT = 0;
export async function push() {
  if (!hasDatabase || !sb || !session || net.needsSetup) return; if (pushing) { more = true; return; } pushing = true; set({ busy: true });
  const my = turn; let stop = false;
  try {
    do { more = false; for (const k of [...Real.waiting]) { if (Real.rec.get(k)?.err) continue; if (!(await send(k))) { stop = true; break; } } if (!stop) stop = !(await sendPhotos()); } while (more && !stop);
  } finally { pushing = false; set({ busy: false }); }
  if (my !== turn) return push(); // somebody else is signed in now
  clearTimeout(retryT); if (stop && waiting()) retryT = setTimeout(push, 15000);
}
async function send(k) {
  const my = turn;
  for (let tries = 0; tries < 6; tries++) {
    const r = Real.rec.get(k); if (my !== turn) return false; if (!r?.dirty) return true;
    if (r.out) { // the last try never got an answer, so see what the database has before sending again
      try { const now = await fresh(() => ask(sb.from('vane_docs').select('kind,id,data,rev').match({ kind: r.kind, id: r.id }))); if (my !== turn) return false; if (now.length && now[0].rev > r.rev) { Real.remote(now[0]); changed(); } delete r.out; continue; } catch (e) { return trouble(k, e, my); }
    } const n = r.n, rev = r.rev, data = clone(r.cur), at = { kind: r.kind, id: r.id }; // a download can move r along while this is in flight, so remember what was sent
    Real.sending(k, data);
    try {
      let rows;
      if (!rev) { try { rows = await fresh(() => ask(sb.from('vane_docs').insert({ ...at, data }).select('rev'))); } catch (e) { if (e.code !== '23505') throw e; rows = []; } }
      else rows = await fresh(() => ask(sb.from('vane_docs').update({ data }).match({ ...at, rev }).select('rev')));
      if (my !== turn) return false; if (rows.length) { Real.sent(k, n, data, rows[0].rev); changed(); if (Real.rec.get(k)?.dirty) more = true; return true; }
      const now = await fresh(() => ask(sb.from('vane_docs').select('kind,id,data,rev').match(at))); if (my !== turn) return false;
      if (now.length && now[0].rev === rev) { Real.refused(k, 'Only the owner or office can change that.'); changed(); return true; }
      delete r.out; // the database said no, so none of this is in the copy that came back
      if (now.length) { Real.remote(now[0]); changed(); } else if (rev) r.rev = 0; else { Real.refused(k, 'The database wouldn\'t take that change.'); changed(); return true; }
    } catch (e) { return trouble(k, e, my); }
  }
  return false; // somebody is changing the same record nonstop; try again shortly
}
function trouble(k, e, my) {
  if (my !== turn) return false; if (missing(e)) { set({ needsSetup: true }); return false; } if (later(e)) return false;
  Real.refused(k, e.code === '42501' ? 'Only the owner or office can change that.' : e.message); changed(); return true;
}
export const retryRefused = () => { for (const k of Real.waiting) { const r = Real.rec.get(k); if (r?.err) { delete r.err; Real.keep([r]); } } changed(); push(); };
export const dropRefused = () => { for (const k of [...Real.waiting]) if (Real.rec.get(k)?.err) Real.discard(k); changed(); };
export const refused = () => [...Real.waiting].map((k) => Real.rec.get(k)).filter((r) => r?.err);

// ---- photos wait in their own line, since they're big ----
let photoQ = []; // a copy of the line saved on the phone, which every open tab shares
const named = (a) => (a || []).map((x) => (x.q ? x : { ...x, q: `${x.t}-${x.id}` })), readQ = async () => named(await disk.get('misc', 'photoQ')), changeQ = async (fn) => { const my = turn, q = await disk.update('misc', 'photoQ', (a) => fn(named(a))); if (my === turn) photoQ = q; };
export async function queuePhoto(op) { if (!hasDatabase) return; op = { ...op, q: uid() }; photoQ = [...photoQ, op]; await changeQ((a) => [...a, op]); push(); }
async function sendPhotos() {
  const my = turn;
  for (;;) {
    const line = await readQ(); if (my !== turn) return false; photoQ = line; if (!photoQ.length) return true;
    const op = photoQ.find((x) => x.t === 'put' || eraseNow || Date.now() - x.at > 60000); if (!op) return true; // a removed photo is only erased after a minute, so Undo still works
    try {
      if (op.t === 'put') { const img = await disk.get('photos', op.id); if (img) { try { await fresh(() => ask(sb.from('vane_photos').insert({ id: op.id, job: op.job || '', img }))); } catch (e) { if (e.code !== '23505') throw e; } } } else await fresh(() => ask(sb.from('vane_photos').delete().match({ id: op.id })));
    } catch (e) { if (missing(e) || later(e)) return false; }
    if (my !== turn) return false; await changeQ((a) => a.filter((x) => x.q !== op.q)); changed();
  }
}
export const unqueuePhoto = (id) => { const keep = (a) => a.filter((x) => !(x.t === 'del' && x.id === id)); photoQ = keep(photoQ); if (hasDatabase) changeQ(keep); };
export async function fetchPhoto(id, old) {
  if (!sb || !session) return null;
  try { const rows = old ? await fresh(() => ask(sb.from('docs').select('data').match({ collection: 'photos', id }))) : await fresh(() => ask(sb.from('vane_photos').select('img').eq('id', id))); return (old ? rows[0]?.data?.img : rows[0]?.img) || null; } catch { return null; }
}
/** Reads the older Windbreak app's records, without changing them. */
export async function oldRecords() { const out = []; for (let i = 0; ; i += 1000) { const rows = await fresh(() => ask(sb.from('docs').select('collection,id,data').neq('collection', 'photos').order('collection').order('id').range(i, i + 999))); out.push(...rows); if (rows.length < 1000) return out; } }

// ---- staying connected ----
let nudge = 0;
function live() { if (channel || !sb) return; channel = sb.channel('vane').on('postgres_changes', { event: '*', schema: 'public', table: 'vane_docs' }, () => { clearTimeout(nudge); nudge = setTimeout(() => pull(), 250); }).subscribe((s) => { if (s === 'SUBSCRIBED') pull(); }); }
async function rejoin() {
  if (session || !hasDatabase || net.state === 'signedout' || !online() || !(await client())) return;
  const r = await Promise.race([sb.auth.getSession().catch((e) => ({ data: {}, error: e })), new Promise((ok) => setTimeout(() => ok({ data: {}, error: new Error('timeout') }), 9000))]);
  if (r.data?.session) { session = r.data.session; set({ state: 'on', email: (session.user?.email || net.email).toLowerCase() }); ls.set('email', net.email); await pull(); live(); push(); }
  else if (!r.error || !offline(r.error)) set({ state: 'signedout', problem: net.email ? 'Please sign in again. Unsent changes are safe on this phone.' : '' });
}
export const refresh = () => { if (session) { pull(); push(); } else rejoin(); };
export async function startSync(d) {
  disk = d; if (!hasDatabase) return; photoQ = await readQ(); since = (await disk.get('misc', 'since')) || '';
  let before = false; try { before = !!localStorage.getItem('vane-auth'); } catch { /* private window */ }
  disk.onWiped = () => { cutOff(); session = null; location.reload(); }; // signed out in another tab
  let soon = 0; Real.touched = () => { clearTimeout(soon); soon = setTimeout(push, 350); }; // send shortly after every change, a few keystrokes at a time
  // Signed in before: open right away with what's on the phone and catch up in the background.
  if (before) set({ state: 'on', loaded: Real.rec.size > 0 }); await rejoin(); if (!session && net.state === 'starting') set({ state: 'signedout', problem: online() ? '' : 'Connect once to sign in. After that the app works without signal.' });
  addEventListener('online', () => { changed(); refresh(); }); addEventListener('offline', changed);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); }); setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 45000);
}
/** One short line about syncing, or nothing when all is well. */
export function syncLine() {
  if (practicing || !hasDatabase || net.state !== 'on') return null; const n = waiting(), r = refused().length, c = (x) => `${x} change${x === 1 ? '' : 's'}`;
  if (net.needsSetup) return { t: 'Saved on this phone only. The database needs its one-time setup.', go: '#/setup/database', hot: true };
  if (r) return { t: `${c(r)} couldn't be saved`, act: 'syncHelp', hot: true };
  if (!online() || !session) return { t: n ? `No signal. ${c(n)} saved on this phone.` : 'No signal. Keep working, it\'ll sync later.' };
  if (net.problem) return { t: net.problem, act: 'syncHelp', hot: true }; if (n > 5) return { t: `Sending ${c(n)}` }; return null;
}
export async function renew() { const { data } = (await sb?.auth.refreshSession().catch(() => ({ data: null }))) || {}; if (data?.session) { session = data.session; return true; } return false; }

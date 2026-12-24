// Pictures live beside the records, not inside them, so jobs stay small and quick.
import { Real, Practice, practicing } from './store.js';
import { Disk } from './disk.js';
import { queuePhoto, unqueuePhoto, fetchPhoto } from './sync.js';
import { uid } from './util.js';
import { $$ } from './view.js';

export const realDisk = new Disk(Real), practiceDisk = new Disk(Practice);
const diskNow = (shared) => (practicing && !shared ? practiceDisk : realDisk), seen = new Map(), keep = (id, img) => { seen.delete(id); seen.set(id, img); if (seen.size > 80) seen.delete(seen.keys().next().value); return img; };

/** Shrinks a photo to something a phone can store by the thousand and still read a nameplate from. */
export async function shrink(file, max = 1400) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That file isn\'t a picture this phone can read.')); i.src = url; });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.74);
  } finally { URL.revokeObjectURL(url); }
}
/** shared: belongs to the Expert's chats, which are kept even while practicing. */
export async function savePhoto(img, job, shared = false) { const id = uid(); keep(id, img); const ok = await diskNow(shared).set('photos', id, img); if (!practicing || shared) await queuePhoto({ t: 'put', id, job }); return { id, ok }; }
export async function photo(id, old = false, shared = false) {
  if (seen.has(id)) return keep(id, seen.get(id)); const d = diskNow(shared), v = await d.get('photos', id); if (v) return keep(id, v);
  if (practicing && !shared) return null; const got = await fetchPhoto(id, old); if (got) { d.set('photos', id, got); return keep(id, got); } return null;
}
export function erasePhoto(id) { if (!practicing) queuePhoto({ t: 'del', id, at: Date.now() }); }
export const unerasePhoto = (id) => unqueuePhoto(id);
/** Fills in every <img data-img="id"> on the page. */
export function fillPhotos(root = document) {
  for (const el of $$('img[data-img]', root)) { const id = el.dataset.img; if (el._img === id) continue; el._img = id; el.removeAttribute('src'); photo(id, !!el.dataset.old, !!el.dataset.shared).then((v) => { if (el._img !== id) return; if (v) el.src = v; else { el._img = ''; el.alt = 'Photo not on this phone yet'; } }); }
}

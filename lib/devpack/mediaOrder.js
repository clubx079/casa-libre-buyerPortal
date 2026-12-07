// The project's photos as ONE list (owner 2026-12-07: "it should be just 1 field" — no separate
// 3D renders field; the first one is the thumbnail). Older projects may still have items in
// `renders`: they show in the same list after the photos, and the first reorder / thumbnail change
// moves them into `photos`. Pure, so it is tested (tests/devMediaOrder.test.mjs).
import { urlOf } from './photoCheck.js';

export const MAX_MEDIA = 50;   // photos + renders together (was 30 photos + 20 renders)

const arr = (x) => (Array.isArray(x) ? x : []);
// every item, photos first: the order the wizard shows
export const allMedia = (p) => [...arr(p?.photos), ...arr(p?.renders)].filter((x) => urlOf(x));

// order: [url, …] → { photos: every item in that order (urls left out keep theirs, after), renders: [] }
export function orderedMedia(p, order = []) {
  const o = arr(order).map(String);
  const list = allMedia(p);
  const pos = (x, i) => { const k = o.indexOf(urlOf(x)); return k === -1 ? o.length + i : k; };
  return { photos: list.map((x, i) => [x, pos(x, i)]).sort((a, z) => a[1] - z[1]).map(([x]) => x), renders: [] };
}

// A new upload: replace = the url it takes the place of (an adjusted photo), cover = put it first
// (a new thumbnail); else it goes last. → { photos, renders } | null when replace is not found.
export function placeMedia(p, item, { replace = null, cover = false } = {}) {
  const list = allMedia(p);
  if (replace) {
    const i = list.findIndex((x) => urlOf(x) === replace);
    if (i === -1) return null;
    list.splice(i, 1, item);
    if (cover && i !== 0) { list.splice(i, 1); list.unshift(item); }
  } else if (cover) list.unshift(item);
  else list.push(item);
  return { photos: list, renders: [] };
}

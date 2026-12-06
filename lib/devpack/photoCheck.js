// Developer Packages — the AI check of project photos and renders (owner 2026-12-07: the same
// check as listing photos, lib/imageScan.js scanImage). Pure: no I/O, used by the server
// (lib/devpack/photoScan.js), the public view (lib/devpack/view.js) and the wizard.
//
// projects.photo_check (migration 039) = { "<stored url>": { state, reason?, kind, at, attempts?,
//   error?, lang?, notified_at? } } — one entry per photo / render url.
//   state 'checking'  waiting for the AI (just uploaded, AI down, daily quota used up) → retried
//                     by the hourly cron (/api/cron/image-scan) and on "Send for review"
//   state 'ok'        passed: shown on the public pages
//   state 'rejected'  failed (reason = adult | violence | hate | unrelated | format): never shown,
//                     the developer sees why in the wizard and gets an email
// A project with NO photo_check at all (made before the check existed, or a DB without 039)
// shows its photos as before; once it has a check, only photos marked 'ok' are public.

export const PHOTO_STATE = { checking: 'checking', ok: 'ok', rejected: 'rejected' };
export const PHOTO_REASONS = ['adult', 'violence', 'hate', 'unrelated', 'format'];

export const urlOf = (x) => (typeof x === 'string' ? x : x?.url || null);
// Every photo + render of a project, in order: [{ url, key, kind }]
export function projectMedia(p) {
  const list = (arr, kind) => (Array.isArray(arr) ? arr : []).map((x) => ({ url: urlOf(x), key: typeof x === 'object' ? x?.key || null : null, kind })).filter((x) => x.url);
  return [...list(p?.photos, 'photo'), ...list(p?.renders, 'render')];
}

const isMap = (c) => !!c && typeof c === 'object' && !Array.isArray(c);
// One photo's state: missing entry in a checked project = still 'checking' (never public unchecked).
export function photoState(check, url) {
  if (!isMap(check)) return PHOTO_STATE.ok;   // legacy project: no check recorded
  const s = check[url]?.state;
  return s === PHOTO_STATE.ok || s === PHOTO_STATE.rejected ? s : PHOTO_STATE.checking;
}

// The photo/render list (raw jsonb array) reduced to what the public may see.
export function publicMediaOf(arr, check) {
  return (Array.isArray(arr) ? arr : []).filter((x) => urlOf(x) && photoState(check, urlOf(x)) === PHOTO_STATE.ok);
}
// The first public photo (else render): the project cover and its unit listings' photo.
export function publicCover(p) {
  const x = [...publicMediaOf(p?.photos, p?.photo_check), ...publicMediaOf(p?.renders, p?.photo_check)][0];
  return x ? urlOf(x) : null;
}

// New uploads (and any older photo with no entry yet) → 'checking'. Entries of photos that are
// gone are dropped. Returns the new photo_check map.
export function withPending(check, media, { now = new Date().toISOString(), lang = null } = {}) {
  const prev = isMap(check) ? check : {};
  const out = {};
  for (const m of media) {
    out[m.url] = prev[m.url] || { state: PHOTO_STATE.checking, kind: m.kind, at: now, ...(lang ? { lang } : {}) };
  }
  return out;
}
// Drop the entry of a removed photo.
export function withoutPhoto(check, url) {
  if (!isMap(check)) return check ?? null;
  const { [url]: _gone, ...rest } = check;
  return rest;
}

// The AI's verdict (lib/imageScan.js: pass | fail+category | error) → the photo's new entry.
export function entryFromVerdict(prev = {}, v = {}, now = new Date().toISOString()) {
  const base = { ...prev, at: now, attempts: (Number(prev.attempts) || 0) + 1 };
  delete base.error;
  if (v.verdict === 'pass') { delete base.reason; return { ...base, state: PHOTO_STATE.ok }; }
  if (v.verdict === 'fail') return { ...base, state: PHOTO_STATE.rejected, reason: PHOTO_REASONS.includes(v.category) ? v.category : 'unrelated' };
  delete base.reason;
  return { ...base, state: PHOTO_STATE.checking, error: String(v.error || 'unknown').slice(0, 200) };
}

// Urls still waiting for the AI.
export const pendingUrls = (check, media) => media.filter((m) => photoState(check, m.url) === PHOTO_STATE.checking).map((m) => m.url);

// Counts for the wizard / the submit rule: { total, ok, rejected, checking }
export function photoSummary(p) {
  const media = projectMedia(p);
  const s = { total: media.length, ok: 0, rejected: 0, checking: 0 };
  for (const m of media) s[photoState(p?.photo_check, m.url)]++;
  return s;
}

// Rejected photos the developer hasn't been emailed about yet: [{ url, kind, reason }]
export function unnotifiedRejections(check) {
  if (!isMap(check)) return [];
  return Object.entries(check).filter(([, e]) => e?.state === PHOTO_STATE.rejected && !e.notified_at).map(([url, e]) => ({ url, kind: e.kind || 'photo', reason: e.reason || 'unrelated', lang: e.lang || null }));
}
export function markNotified(check, urls, now = new Date().toISOString()) {
  if (!isMap(check)) return check;
  const out = { ...check };
  for (const u of urls) if (out[u]) out[u] = { ...out[u], notified_at: now };
  return out;
}

// Merge what a scan found into the LATEST photo_check (re-read just before saving): only entries
// that still exist and are still 'checking' take the scan's result, so an upload or a delete made
// while the AI was busy is never lost.
export function mergeScan(latest, results) {
  if (!isMap(latest)) return latest;
  const out = { ...latest };
  for (const [url, e] of Object.entries(results || {})) {
    if (out[url] && out[url].state === PHOTO_STATE.checking) out[url] = e;
  }
  return out;
}

// Why a photo was turned down, for the developer (wizard + email).
export function reasonText(lang, reason) {
  const t = {
    adult: ['Parece mostrar contenido para adultos (18+).', 'It seems to show adult (18+) content.', 'Parece mostrar conteúdo adulto (18+).'],
    violence: ['Parece mostrar violencia o contenido dañino.', 'It seems to show violence or harmful content.', 'Parece mostrar violência ou conteúdo nocivo.'],
    hate: ['Parece mostrar símbolos o texto ofensivo.', 'It seems to show offensive symbols or text.', 'Parece mostrar símbolos ou texto ofensivo.'],
    unrelated: ['No parece tener relación con el proyecto (por ejemplo una selfie, un meme o una captura de pantalla).', "It doesn't seem related to the project (for example a selfie, a meme or a screenshot).", 'Não parece ter relação com o projeto (por exemplo uma selfie, um meme ou uma captura de tela).'],
    format: ['No pudimos abrir el archivo. Subilo de nuevo en JPG o PNG.', "We couldn't open the file. Upload it again as JPG or PNG.", 'Não conseguimos abrir o arquivo. Envie de novo em JPG ou PNG.'],
  }[reason] || ['No pasó la revisión automática de fotos.', "It didn't pass the automatic photo check.", 'Não passou na revisão automática de fotos.'];
  return lang === 'en' ? t[1] : lang === 'pt' ? t[2] : t[0];
}

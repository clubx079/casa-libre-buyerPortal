// "Possible duplicate" (owner 2026-12-08): when every detail of a project is exactly the same as one
// of the developer's LIVE projects (approved, not paused or deleted), we say so — on My projects and
// before "Send for review" — but never stop them from sending it.
//
// Compared: name, stage, delivery month, address, neighbourhood, city, pin (to ~1 m), description,
// amenities, floors, total units, starting price + currency, video, and the units (type, bedrooms,
// bathrooms, studios, m², price, currency, availability, unit name). Text ignores case, accents
// and extra spaces. Photos are left out: every upload gets its own file address, so the same photo
// uploaded twice never matches.

const txt = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const num = (v, dp = 2) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Math.round(Number(v) * 10 ** dp) / 10 ** dp));

export const isLiveProject = (p) => !!p && p.status === 'approved' && !p.paused_at;

function unitKey(u) {
  return [
    txt(u.property_type ?? u.type), num(u.bedrooms ?? u.beds, 0), num(u.bathrooms ?? u.baths, 0), num(u.studios ?? 0, 0),
    num(u.covered_area ?? u.m2), num(u.price), txt(u.currency), txt(u.unit_availability ?? u.availability), txt(u.unit_label ?? u.label),
  ].join('|');
}

export function projectSignature(p, units = []) {
  const amen = (Array.isArray(p.amenities) ? p.amenities : String(p.amenities || '').split(',')).map(txt).filter(Boolean).sort();
  return JSON.stringify([
    txt(p.name), txt(p.stage), String(p.delivery_date || '').slice(0, 7), txt(p.address), txt(p.zone), txt(p.city),
    num(p.latitude, 5), num(p.longitude, 5), txt(p.description), amen, num(p.floors, 0), num(p.total_units, 0),
    num(p.price_from), txt(p.currency), txt(p.video_url),
    (units || []).map(unitKey).sort(),
  ]);
}

// The developer's live project that this one copies exactly, or null. `others` = projects with
// their units ({ ...project, units }).
export function duplicateOf(project, units, others = []) {
  if (!project) return null;
  const sig = projectSignature(project, units);
  return (others || []).find((o) => o && o.id !== project.id && isLiveProject(o) && projectSignature(o, o.units || []) === sig) || null;
}

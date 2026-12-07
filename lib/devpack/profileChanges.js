// Developer Packages — an APPROVED developer's edits to its company details (owner 2026-12-07).
// The edits don't go live at once: they are kept in developers.pending_changes (migration 040)
// and the team approves or declines them in the admin. The account stays 'approved' meanwhile,
// so its projects and units are not touched. The logo (AI-checked) and the sales WhatsApp numbers
// (code-verified) keep their own flows and change at once. Pure; the admin has a copy of the
// apply rule (lib/devpackAdmin.js changesPatch). Tests: tests/devpackProfileChanges.test.mjs.

// The columns that go through review, in the order the team sees them.
export const REVIEWED_FIELDS = ['brand', 'legal_name', 'tax_id', 'founded_year', 'website', 'instagram', 'facebook', 'about'];
// Required on the account: an edit can't empty them.
const REQUIRED = new Set(['brand', 'legal_name', 'tax_id']);
// form key (same names as the sign-up form) -> column, max length
const FORM = { brand: ['brand', 80], legal: ['legal_name', 120], ruc: ['tax_id', 40], website: ['website', 200], instagram: ['instagram', 200], facebook: ['facebook', 200], about: ['about', 600] };

const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);
const year = (v) => (Number(v) >= 1900 && Number(v) <= 2100 ? Number(v) : null);
const same = (a, b) => (a ?? null) === (b ?? null);

// The changes an edit form asks for, compared with the saved row → { column: newValue } ({} = none).
export function proposedChanges(dev, form = {}) {
  const out = {};
  for (const [key, [col, max]] of Object.entries(FORM)) {
    if (form[key] === undefined || form[key] === null) continue;
    const v = clip(form[key], max);
    if (v == null && REQUIRED.has(col)) continue;
    if (!same(v, dev?.[col])) out[col] = v;
  }
  if (form.founded !== undefined && form.founded !== null) {
    const v = String(form.founded).trim() === '' ? null : year(form.founded);
    if (!same(v, dev?.founded_year)) out.founded_year = v;
  }
  return out;
}

// The details as they will be once the waiting changes are approved (what the edit form starts from).
export function detailsWithChanges(dev) {
  const ch = dev?.pending_changes && typeof dev.pending_changes === 'object' ? dev.pending_changes : {};
  const out = { ...dev };
  for (const k of REVIEWED_FIELDS) if (k in ch) out[k] = ch[k];
  return out;
}

// current → proposed, one row per changed field (for the overview and the team's email).
export function changeRows(dev) {
  const ch = dev?.pending_changes && typeof dev.pending_changes === 'object' ? dev.pending_changes : {};
  return REVIEWED_FIELDS.filter((k) => k in ch).map((k) => ({ field: k, from: dev[k] ?? null, to: ch[k] ?? null }));
}

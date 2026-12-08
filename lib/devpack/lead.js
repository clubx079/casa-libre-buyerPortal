// Developer Packages — project-page lead form (name + phone + optional email), shared by the website form and
// POST /api/proyectos/<id>/lead. Pure, so tests can run it.
//   kind 'whatsapp' = the visitor tapped WhatsApp: we keep the lead, then WhatsApp opens.
//   kind 'callback' = "Prefiero que me contacten": we keep the lead, the team calls back.

export const LEAD_KINDS = ['whatsapp', 'callback'];
// Lead emails always go to this inbox too (same rule as the other Casa-Libre lead forms).
export const LEADS_INBOX = 'info@casa-libre.com';

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// → { ok: true, lead } or { ok: false, fields: [...] }
export function parseLead(b = {}, { prefix = '' } = {}) {
  const fields = [];
  const name = clean(b.name, 80);
  if (name.length < 2) fields.push('name');
  const raw = clean(b.phone, 30);
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) fields.push('phone');
  // email: optional (owner 2026-12-08); checked only when typed
  const email = clean(b.email, 120).toLowerCase();
  if (email && !EMAIL_RE.test(email)) fields.push('email');
  const kind = LEAD_KINDS.includes(b.kind) ? b.kind : 'whatsapp';
  const message = clean(b.message, 500) || null;
  const unitId = /^[0-9a-f-]{36}$/i.test(String(b.unitId || '')) ? String(b.unitId) : null;
  const source = String(b.source || 'web').replace(/[^a-z_-]/gi, '').slice(0, 24) || 'web';
  if (fields.length) return { ok: false, fields };
  // International form when we can tell: "+…" as typed, "0981…" → +595981…, "595981…" → +595981…
  let phone = digits;
  if (raw.startsWith('+')) phone = `+${digits}`;
  else if (prefix && digits.startsWith('0')) phone = `+${prefix}${digits.slice(1)}`;
  else if (prefix && digits.startsWith(prefix) && digits.length >= prefix.length + 7) phone = `+${digits}`;
  return { ok: true, lead: { name, phone, email: email || null, kind, message, unitId, source } };
}

// Recipients for the lead email: the devpack team address(es) plus the leads inbox, no repeats.
export function leadEmails(team) {
  const list = String(team || '').split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  const seen = new Set();
  return [...list, LEADS_INBOX].filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Email body lines (Spanish, for the team).
export function leadLines({ lead, project, unit, developer, url }) {
  return [
    lead.kind === 'callback'
      ? 'Un comprador pidió que lo contacten por un proyecto.'
      : 'Un comprador tocó WhatsApp en un proyecto y dejó sus datos (después se abrió WhatsApp con el desarrollador).',
    `Nombre: ${lead.name}`,
    `Teléfono / WhatsApp: ${lead.phone}`,
    ...(lead.email ? [`Email: ${lead.email}`] : []),
    `Proyecto: ${project.name} (${project.zone ? `${project.zone}, ` : ''}${project.city})`,
    ...(unit ? [`Unidad: ${[unit.label, unit.type, unit.m2 ? `${unit.m2} m²` : null].filter(Boolean).join(' · ')}`] : []),
    ...(developer ? [`Desarrollador: ${developer.brand}`] : []),
    ...(lead.message ? [`Mensaje: ${lead.message}`] : []),
    `Página: ${url}`,
  ];
}

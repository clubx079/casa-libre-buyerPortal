// Send a draft project to the team for review (status pending_review). POST { lang? }
// Same rule as the wizard (lib/devpack/projectWizard.js submitBlockers): location, description, at
// least one unit and one photo, and every photo has passed the AI check — photos still 'checking'
// are checked now first (lib/devpack/photoScan.js); a rejected photo must be removed.
// Then: "approval needed" email to the team list (notifyTeam: new project, or re-sent after the
// team asked for changes) and a confirmation email to the developer in the site's language.
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { myProject, getUnitsOf, emailTo, duplicateFor } from '@/lib/devpack/account';
import { isDeletedProject } from '@/lib/devpack/projectTrash';
import { update } from '@/lib/db';
import { notifyTeam, adminUrl } from '@/lib/devpack/notify';
import { submitBlockers, isResubmission } from '@/lib/devpack/projectWizard';
import { photoSummary } from '@/lib/devpack/photoCheck';
import { scanProjectPhotos, developerEmail } from '@/lib/devpack/photoScan';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LANGS = ['es', 'en', 'pt'];
const SITE = () => (process.env.APP_PUBLIC_URL || COUNTRY.defaultUrl).replace(/\/$/, '');

export async function POST(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const b = await readJson(req);
  const lang = LANGS.includes(b.lang) ? b.lang : 'es';
  let p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (isDeletedProject(p)) return fail('project_deleted', 409);
  if (p.status !== 'draft') return fail('not_draft', 409, { status: p.status });
  const units = await getUnitsOf([p.id]);
  // photos still waiting for the AI: check them now (AI down → they stay 'checking' and block)
  if (photoSummary(p).checking) {
    await scanProjectPhotos(p.id).catch(() => null);
    p = (await myProject(ctx, params.id)) || p;
  }
  const missing = submitBlockers(p, units);
  if (missing.length) return fail('incomplete', 400, { missing, photos: photoSummary(p) });

  // an exact copy of a live project is still sent (owner 2026-12-08); the team is told
  const duplicate = await duplicateFor(p, units, ctx.developer.id).catch(() => null);
  const resent = isResubmission(p);
  const now = new Date().toISOString();
  const [next] = await update('projects', `id=eq.${p.id}&status=eq.draft`, { status: 'pending_review', submitted_at: now, updated_at: now });
  if (!next) return fail('not_draft', 409);
  const photos = photoSummary(p);
  const dev = ctx.developer;

  // the team (English, only the admin-kept list)
  await notifyTeam(resent ? 'project_resubmitted' : 'new_project', {
    subject: resent ? `Project re-sent for review: ${p.name} (${dev.brand})` : `New project to approve: ${p.name} (${dev.brand})`,
    title: resent ? 'A project was sent again after changes' : 'New project waiting for approval',
    lines: [
      `Developer: ${dev.brand}`,
      `Project: ${p.name}`,
      `City: ${[p.zone, p.city].filter(Boolean).join(', ')}`,
      `Units: ${units.length} · Photos and renders: ${photos.total}`,
      ...(resent && p.review_note ? [`Changes the team had asked for: ${p.review_note}`] : []),
      ...(duplicate ? [`Possible duplicate: every detail is the same as their live project "${duplicate.name}".`] : []),
    ],
    cta: { label: 'Review in the admin', url: adminUrl('/developers') },
  }).catch(() => null);

  // the developer (site language, Spanish first)
  const { email } = await developerEmail(dev.id).catch(() => ({ email: dev.contact_email || ctx.session.email }));
  const to = email || ctx.session.email;
  if (to) {
    await emailTo(to,
      tr(lang, `Recibimos ${p.name} para revisión`, `We received ${p.name} for review`, `Recebemos ${p.name} para revisão`),
      tr(lang, 'Tu proyecto está en revisión', 'Your project is in review', 'Seu projeto está em revisão'),
      [
        tr(lang, `Gracias, ${dev.brand}. El equipo de Casa-Libre está revisando ${p.name}.`, `Thank you, ${dev.brand}. The Casa-Libre team is reviewing ${p.name}.`, `Obrigado, ${dev.brand}. A equipe da Casa-Libre está revisando ${p.name}.`),
        tr(lang, 'Te avisamos por email apenas esté publicado o si hace falta cambiar algo.', "We'll email you as soon as it is live or if something needs to change.", 'Avisamos por e-mail assim que for publicado ou se for preciso mudar algo.'),
      ],
      { label: tr(lang, 'Ver mis proyectos', 'See my projects', 'Ver meus projetos'), url: `${SITE()}/cuenta/desarrollador/proyectos` }).catch(() => null);
  }
  return json({ ok: true, project: next, duplicate });
}

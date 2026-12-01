// Brochure download: counts it (projects.brochure_downloads) and redirects to the PDF.
import { NextResponse } from 'next/server';
import { publicOrigin } from '@/lib/publicOrigin';
import { select, update } from '@/lib/db';
import { getLiveProjectById, projectPath } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  const p = /^[0-9a-f-]{36}$/i.test(params.id) ? await getLiveProjectById(params.id) : null;
  if (!p?.brochureUrl) return NextResponse.redirect(new URL(p ? projectPath(p) : '/proyectos', publicOrigin(req)), 302);
  const [row] = await select('projects', `select=brochure_downloads&id=eq.${p.id}&limit=1`).catch(() => []);
  await update('projects', `id=eq.${p.id}`, { brochure_downloads: (row?.brochure_downloads || 0) + 1 }, { returning: 'minimal' }).catch(() => {});
  return NextResponse.redirect(new URL(p.brochureUrl, publicOrigin(req)), 302);
}

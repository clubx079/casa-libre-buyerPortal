// One unit (= one listing): PATCH { availability, price, label, type, beds, baths, m2 } · DELETE.
// Marking a unit sold switches its listing off and drops every listings cache right away, so it
// leaves search, the map and the app feed at once (at most the 5-minute cache TTL as a fallback).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { refreshProjectPrices, validUnit } from '@/lib/devpack/account';
import { unitAdminStatus } from '@/lib/devpack/core';
import { select, update, remove } from '@/lib/db';
import { revalidateDevpack } from '@/lib/devpack/data';
import { isDeletedProject } from '@/lib/devpack/projectTrash';
import { getUsdToPyg } from '@/lib/fx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function myUnit(ctx, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const [u] = await select('properties', `select=id,project_id,developer_id,unit_availability,price,currency,property_type,bedrooms,bathrooms,covered_area,unit_label,admin_status&id=eq.${id}&developer_id=eq.${ctx.developer.id}&limit=1`);
  if (!u?.project_id) return null;
  const [p] = await select('projects', `select=*&id=eq.${u.project_id}&limit=1`);
  return p ? { u, p } : null;
}

export async function PATCH(req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const hit = await myUnit(ctx, params.id);
  if (!hit) return fail('not_found', 404);
  const { u, p } = hit;
  if (isDeletedProject(p)) return fail('project_deleted', 409);
  const b = await readJson(req);
  const next = {
    type: b.type ?? u.property_type, beds: b.beds ?? u.bedrooms, baths: b.baths ?? Math.round(Number(u.bathrooms) || 1),
    m2: b.m2 ?? u.covered_area, price: b.price ?? u.price, availability: b.availability ?? u.unit_availability,
  };
  const errors = validUnit(next);
  if (errors.length) return fail('invalid', 400, { fields: errors });
  const availability = next.availability;
  const patch = {
    property_type: String(next.type).slice(0, 60), bedrooms: Number(next.beds), bathrooms: Number(next.baths), covered_area: Number(next.m2),
    price: Number(next.price), unit_availability: availability, property_status: availability,
    admin_status: unitAdminStatus({ projectStatus: p.status, developerStatus: ctx.developer.status, availability, paused: !!p.paused_at }),
    updated_at: new Date().toISOString(),
  };
  if (b.label !== undefined) patch.unit_label = String(b.label || '').trim().slice(0, 40) || null;
  if (Number(next.price) !== Number(u.price)) {
    const rate = await getUsdToPyg().catch(() => null);
    patch.price_usd = String(u.currency).toUpperCase() === 'USD' ? Number(next.price) : rate ? Math.round((Number(next.price) / rate) * 100) / 100 : null;
  }
  const [row] = await update('properties', `id=eq.${u.id}`, patch);
  await refreshProjectPrices(p.id);
  revalidateDevpack();
  return json({ ok: true, unit: row, listed: row.admin_status === 'active', revalidatedAt: new Date().toISOString() });
}

export async function DELETE(_req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const hit = await myUnit(ctx, params.id);
  if (!hit) return fail('not_found', 404);
  if (isDeletedProject(hit.p)) return fail('project_deleted', 409);
  await remove('property_images', `property_id=eq.${hit.u.id}`).catch(() => {});
  await remove('properties', `id=eq.${hit.u.id}&origin=eq.developer`);
  await refreshProjectPrices(hit.p.id);
  revalidateDevpack();
  return json({ ok: true });
}

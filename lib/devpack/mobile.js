// Developer Packages — JSON shapes for the mobile app (/api/mobile/proyectos…, listing-extras).
import 'server-only';
import { projectPath } from './view.js';

const abs = (origin, u) => (!u ? null : /^https?:\/\//i.test(u) ? u : `${origin}${u.startsWith('/') ? '' : '/'}${u}`);

export function mobileProject(p, origin) {
  const d = p.developer || {};
  return {
    id: p.id, slug: p.slug, citySlug: p.citySlug, name: p.name, city: p.city, zone: p.zone, lat: p.lat, lng: p.lng,
    stage: p.stage, delivery: p.delivery, priceFrom: p.priceFrom, priceTo: p.priceTo, currency: p.currency,
    photo: abs(origin, p.photos[0]), photos: p.photos.map((u) => abs(origin, u)),
    developer: {
      id: d.id, slug: d.slug, brand: d.brand, logo: abs(origin, d.logo), initials: d.initials, color: d.color, founding: !!d.founding,
      // same contact path as the website project page (owner 2026-12-08): no sales WhatsApp → the call-back form;
      // the developer's website goes through /go (logged + our UTM tags)
      hasWhatsapp: d.hasWhatsapp !== false,
      websiteUrl: d.website ? `${origin}/api/proyectos/${p.id}/go?to=website&desde=app` : null,
    },
    sponsored: !!p.sponsored, logoPin: !!p.logoPin,
    unitsAvailable: p.units.filter((u) => u.availability === 'available' && u.listed).length, unitsTotal: p.units.length,
    url: `${origin}${projectPath(p)}`, waUrl: `${origin}/api/proyectos/${p.id}/wa?desde=app`,
  };
}

export function mobileProjectDetail(p, origin) {
  return {
    project: { ...mobileProject(p, origin), description: p.description, amenities: p.amenities || [], brochureUrl: p.brochureUrl ? `${origin}/api/proyectos/${p.id}/brochure?desde=app` : null },
    units: p.units.map((u) => ({ id: u.id, label: u.label, type: u.type, beds: u.beds, baths: u.baths, studios: u.studios || 0, m2: u.m2, price: u.price, currency: u.currency, availability: u.availability })),
  };
}

// The slim-feed listing fields the app's cards read.
export function mobileListing(l, origin) {
  return {
    id: l.id, lat: l.lat, lng: l.lng, mode: l.mode, usd: l.usd, pyg: l.pyg, price: l.price ?? null, currency: l.currency ?? null,
    type: l.type, city: l.city, neighborhood: l.neighborhood, beds: l.beds, baths: l.baths, area: l.area, image: abs(origin, l.image),
  };
}

export const sortForApp = (list) => [...list].sort((a, b) => Number(b.sponsored) - Number(a.sponsored) || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));

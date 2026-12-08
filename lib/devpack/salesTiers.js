// The developer sales page's tiers: a plan's features only, never its price (Roland 2026-12-07:
// "don't put the pricing on any of the Casa-Libre country domains"). Pure.
import { DEFAULT_PLANS, unitCap } from './core.js';

export function publicTiers(plans = DEFAULT_PLANS) {
  return (plans || []).filter((p) => ['proyecto', 'destacado', 'lanzamiento'].includes(p.code)).map((p) => ({
    code: p.code, name: p.name, maxProjects: Number(p.maxProjects) || 1,
    maxUnits: unitCap(p) === Infinity ? 0 : unitCap(p), maxWhatsapp: Number(p.maxWhatsapp) || 1,
    zones: Number(p.zones) || 0, logoPin: !!p.logoPin, nearbyBox: !!p.nearbyBox, nearbyKm: Number(p.nearbyKm) || 2,
    minMonths: Number(p.minMonths) || 1, comingSoon: !!p.comingSoon || p.active === false,
  }));
}

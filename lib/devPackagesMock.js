// Developer Packages — Phase 1 SAMPLE DATA for the front-end screens only (no backend yet).
// Every page under /proyectos, /desarrolladores, /mapa?tipo=preventa and /cuenta/desarrollador
// reads from here until the real tables exist. All names are invented (no real business).
// Prices are in local currency (Gs.); what developers pay is in US$ (PLANS).

export const SAMPLE_NOTE = 'Datos de ejemplo: pantalla de prueba, todavía sin conexión a la base de datos.';

export const PLANS = [
  { code: 'proyecto', name: 'Proyecto', priceUsd: 149, minMonths: 1, maxProjects: 1, maxUnits: 50, maxWhatsapp: 1, zones: 0,
    perks: ['Página del proyecto', 'Todas las unidades en el buscador y el mapa', 'Sello «Nuevo Proyecto»', 'Consultas por WhatsApp', 'Perfil de desarrollador'] },
  { code: 'destacado', name: 'Destacado', priceUsd: 399, minMonths: 3, maxProjects: 3, maxUnits: 150, maxWhatsapp: 3, zones: 1, popular: true,
    perks: ['Todo lo de Proyecto', 'Pin con tu logo en el mapa', 'Top 3 «Patrocinado» en 1 zona', '«Proyectos nuevos cerca» en avisos de reventa (2 km)'] },
  { code: 'lanzamiento', name: 'Lanzamiento', priceUsd: 999, minMonths: 3, maxProjects: 5, maxUnits: 400, maxWhatsapp: 5, zones: 2, comingSoon: true,
    perks: ['Todo lo de Destacado', '2 zonas', 'Carrusel de la portada todo el mes', '1 notificación push por proyecto al mes', 'Presupuesto de anuncios incluido'] },
];
export const PREPAY = [
  { months: 1, pct: 0, label: 'Mensual' },
  { months: 6, pct: 10, label: '6 meses' },
  { months: 12, pct: 15, label: '12 meses' },
];
export const FOUNDING = { code: 'FUNDADOR', pct: 50, months: 3, minTerm: 6, perCountry: 10, used: 3, badgeMonths: 12 };

export const DEVELOPERS = [
  { id: 'd1', slug: 'altura-desarrollos', brand: 'Altura Desarrollos', legal: 'Altura Desarrollos S.A. (ejemplo)', initials: 'AD', color: '#2f5d50',
    about: 'Edificios de departamentos de 1 a 3 dormitorios en Asunción y Luque, con entrega llave en mano.', founded: 2014, founding: true, plan: 'destacado', status: 'approved' },
  { id: 'd2', slug: 'grupo-ribera', brand: 'Grupo Ribera', legal: 'Ribera Inversiones S.R.L. (ejemplo)', initials: 'GR', color: '#2d4f7c',
    about: 'Barrios cerrados y dúplex para familias, cerca de los principales accesos de la ciudad.', founded: 2009, founding: false, plan: 'proyecto', status: 'approved' },
  { id: 'd3', slug: 'norte-urbano', brand: 'Norte Urbano', legal: 'Norte Urbano E.A.S. (ejemplo)', initials: 'NU', color: '#8a5a2b',
    about: 'Monoambientes y oficinas pensados para inversión y renta.', founded: 2019, founding: true, plan: 'destacado', status: 'approved' },
];

const img = (seed) => `https://picsum.photos/seed/cl-${seed}/900/600`;

export const PROJECTS = [
  { id: 'p1', slug: 'torre-mirador', developerId: 'd1', name: 'Torre Mirador', city: 'Asunción', citySlug: 'asuncion', zone: 'Villa Morra',
    lat: -25.2905, lng: -57.5786, stage: 'presale', delivery: '2028-06', priceFrom: 520000000, priceTo: 1450000000, sponsored: true,
    description: 'Torre de 18 pisos con amenities en la azotea, a dos cuadras de la avenida principal. Departamentos de 1 a 3 dormitorios con balcón.',
    photos: [img('p1a'), img('p1b'), img('p1c'), img('p1d')], video: 'https://www.youtube.com/watch?v=FcI87hgYEMY', brochure: true, whatsapp: ['+595 981 000 001', '+595 981 000 002'] },
  { id: 'p2', slug: 'jardines-del-lago', developerId: 'd2', name: 'Jardines del Lago', city: 'San Bernardino', citySlug: 'san-bernardino', zone: 'Costa del lago',
    lat: -25.3105, lng: -57.2957, stage: 'construction', delivery: '2027-03', priceFrom: 780000000, priceTo: 1900000000, sponsored: false,
    description: 'Barrio cerrado de 40 dúplex con piscina común y salida al lago.',
    photos: [img('p2a'), img('p2b'), img('p2c')], video: '', brochure: true, whatsapp: ['+595 981 000 003'] },
  { id: 'p3', slug: 'distrito-norte', developerId: 'd3', name: 'Distrito Norte', city: 'Luque', citySlug: 'luque', zone: 'Centro',
    lat: -25.2672, lng: -57.4873, stage: 'presale', delivery: '2028-12', priceFrom: 310000000, priceTo: 690000000, sponsored: true,
    description: 'Monoambientes y departamentos de 1 dormitorio a 10 minutos del aeropuerto, ideales para renta.',
    photos: [img('p3a'), img('p3b'), img('p3c')], video: '', brochure: true, whatsapp: ['+595 981 000 004', '+595 981 000 005', '+595 981 000 006'] },
  { id: 'p4', slug: 'residencias-carmelitas', developerId: 'd1', name: 'Residencias Carmelitas', city: 'Asunción', citySlug: 'asuncion', zone: 'Carmelitas',
    lat: -25.2830, lng: -57.5620, stage: 'ready', delivery: '2026-10', priceFrom: 890000000, priceTo: 2100000000, sponsored: false,
    description: 'Edificio boutique terminado, con últimas unidades disponibles para mudarse ya.',
    photos: [img('p4a'), img('p4b')], video: '', brochure: false, whatsapp: ['+595 981 000 001'] },
  { id: 'p5', slug: 'parque-san-lorenzo', developerId: 'd3', name: 'Parque San Lorenzo', city: 'San Lorenzo', citySlug: 'san-lorenzo', zone: 'Barrio Universitario',
    lat: -25.3397, lng: -57.5089, stage: 'construction', delivery: '2027-09', priceFrom: 260000000, priceTo: 540000000, sponsored: false,
    description: 'Departamentos económicos cerca de la universidad, con cocheras y seguridad 24 h.',
    photos: [img('p5a'), img('p5b')], video: '', brochure: true, whatsapp: ['+595 981 000 007'] },
];

let u = 0;
const unit = (projectId, type, beds, baths, m2, price, availability = 'available') =>
  ({ id: `u${++u}`, projectId, listingId: `CL-DEV-${1000 + u}`, type, beds, baths, m2, price, availability });
export const UNITS = [
  unit('p1', 'Departamento', 1, 1, 48, 520000000), unit('p1', 'Departamento', 1, 1, 52, 560000000, 'reserved'),
  unit('p1', 'Departamento', 2, 2, 78, 860000000), unit('p1', 'Departamento', 2, 2, 82, 905000000),
  unit('p1', 'Departamento', 3, 2, 112, 1310000000), unit('p1', 'Penthouse', 3, 3, 140, 1450000000, 'sold'),
  unit('p2', 'Dúplex', 3, 3, 160, 780000000), unit('p2', 'Dúplex', 3, 3, 175, 860000000), unit('p2', 'Dúplex', 4, 4, 230, 1900000000, 'reserved'),
  unit('p3', 'Monoambiente', 0, 1, 32, 310000000), unit('p3', 'Monoambiente', 0, 1, 34, 325000000), unit('p3', 'Departamento', 1, 1, 46, 480000000),
  unit('p3', 'Departamento', 1, 1, 50, 520000000, 'sold'), unit('p3', 'Departamento', 2, 2, 72, 690000000),
  unit('p4', 'Departamento', 2, 2, 95, 890000000), unit('p4', 'Departamento', 3, 3, 150, 2100000000),
  unit('p5', 'Departamento', 1, 1, 42, 260000000), unit('p5', 'Departamento', 2, 1, 60, 395000000), unit('p5', 'Departamento', 3, 2, 85, 540000000),
];

export const STAGES = {
  presale: { es: 'Preventa', en: 'Presale', pt: 'Pré-venda' },
  construction: { es: 'En construcción', en: 'Under construction', pt: 'Em construção' },
  ready: { es: 'Listo para entregar', en: 'Ready', pt: 'Pronto' },
};
export const AVAILABILITY = {
  available: { es: 'Disponible', en: 'Available', pt: 'Disponível' },
  reserved: { es: 'Reservada', en: 'Reserved', pt: 'Reservada' },
  sold: { es: 'Vendida', en: 'Sold', pt: 'Vendida' },
};

// ── helpers
export const developerOf = (p) => DEVELOPERS.find((d) => d.id === p.developerId);
export const unitsOf = (p) => UNITS.filter((x) => x.projectId === p.id);
export const availableUnits = (p) => unitsOf(p).filter((x) => x.availability === 'available');
export const projectBySlug = (citySlug, slug) => PROJECTS.find((p) => p.citySlug === citySlug && p.slug === slug);
export const projectsInCity = (citySlug) => PROJECTS.filter((p) => p.citySlug === citySlug);
export const projectsOf = (d) => PROJECTS.filter((p) => p.developerId === d.id);
export const developerBySlug = (slug) => DEVELOPERS.find((d) => d.slug === slug);
export const CITIES = [...new Map(PROJECTS.map((p) => [p.citySlug, { slug: p.citySlug, name: p.city }])).values()];
export const projectUrl = (p) => `/proyectos/${p.citySlug}/${p.slug}`;
export const planOf = (code) => PLANS.find((p) => p.code === code);
export const gs = (n) => `Gs. ${Math.round(n).toLocaleString('es-PY')}`;
export const gsShort = (n) => (n >= 1e9 ? `Gs. ${(n / 1e9).toLocaleString('es-PY', { maximumFractionDigits: 2 })} mil M` : `Gs. ${Math.round(n / 1e6).toLocaleString('es-PY')} M`);
export const deliveryLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('es-PY', { month: 'long', year: 'numeric' }); };
// WhatsApp lead routing (Phase 1): prefilled Spanish message, numbers rotate round-robin (front-end only: random pick).
export function waLink(p, unitRow) {
  const n = p.whatsapp[Math.floor(Math.random() * p.whatsapp.length)].replace(/\D/g, '');
  const what = unitRow ? `la unidad ${unitRow.type} de ${unitRow.m2} m² (${unitRow.listingId})` : 'el proyecto';
  const msg = `Hola, vi ${what} de ${p.name} en Casa-Libre y quiero más información: https://casa-libre.com.py${projectUrl(p)}?utm_source=casa-libre&utm_medium=whatsapp&utm_campaign=developer_project`;
  return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
}
// the signed-in developer for the /cuenta/desarrollador screens
export const ME = { developer: DEVELOPERS[0], subscription: { plan: 'destacado', status: 'active', started: '2026-11-10', renews: '2026-12-10', minTermEnd: '2027-05-10', prepayMonths: 6, coupon: 'FUNDADOR' } };

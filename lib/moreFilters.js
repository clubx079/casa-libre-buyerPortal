// The search's "More filters" (Roland, meeting 2026-12-02): "we need to add that little filter button
// that drops down and you can see like tons of different filters. You can filter by zoning, … by
// verified, … by how long it's been listed" + "a quick button and you just click it and you can see all
// the verified sellers". One list for the desktop panel (components/MoreFilters.js) and the phone sheet
// (components/MobileMarketplace.js). Server side: lib/marketplace.js moreFilterParts; developments:
// lib/devpack/projectSearch.js. Client-safe, pure — tests/moreFilters.test.mjs.

export const MORE_DEFAULTS = { beds: 'all', verified: false, photos: false, baths: 'all', parking: 'all', size: 'all', days: 'all', seller: 'all', stage: 'all', delivery: 'all' };

const L = (es, en, pt) => ({ es, en, pt });
export const MORE_TEXT = {
  button: L('Filtros', 'Filters', 'Filtros'),
  title: L('Más filtros', 'More filters', 'Mais filtros'),
  verifiedQuick: L('Verificados', 'Verified', 'Verificados'),
  verified: L('Solo vendedores verificados', 'Verified sellers only', 'Somente vendedores verificados'),
  photos: L('Solo con fotos', 'With photos only', 'Somente com fotos'),
  beds: L('Dormitorios', 'Bedrooms', 'Quartos'),
  baths: L('Baños', 'Bathrooms', 'Banheiros'),
  parking: L('Cocheras', 'Parking', 'Vagas'),
  size: L('Superficie construida', 'Built area', 'Área construída'),
  days: L('Publicado', 'Listed', 'Publicado'),
  seller: L('Publicado por', 'Listed by', 'Publicado por'),
  zoning: L('Zonificación · Asunción', 'Zoning · Asunción', 'Zoneamento · Asunción'),
  stage: L('Etapa del proyecto', 'Project stage', 'Etapa do projeto'),
  delivery: L('Entrega', 'Delivery', 'Entrega'),
  clear: L('Borrar todo', 'Clear all', 'Limpar tudo'),
  show: L('Ver resultados', 'Show results', 'Ver resultados'),
  any: L('Todos', 'Any', 'Todos'),
};
export const txt = (k, lang) => MORE_TEXT[k]?.[lang] || MORE_TEXT[k]?.es || k;

export const MORE_OPTIONS = {
  beds: [['all', L('Todos', 'Any', 'Todos')], ['1', '1+'], ['2', '2+'], ['3', '3+'], ['4', '4+']],
  baths: [['all', L('Todos', 'Any', 'Todos')], ['1', '1+'], ['2', '2+'], ['3', '3+']],
  parking: [['all', L('Todos', 'Any', 'Todos')], ['1', '1+'], ['2', '2+']],
  size: [['all', L('Todos', 'Any', 'Todos')], ['s', L('Hasta 60 m²', 'Up to 60 m²', 'Até 60 m²')], ['m', '60–120 m²'], ['l', '120–250 m²'], ['xl', L('Más de 250 m²', 'Over 250 m²', 'Mais de 250 m²')]],
  days: [['all', L('Cuando sea', 'Any time', 'Qualquer data')], ['1', L('Últimas 24 h', 'Last 24 hours', 'Últimas 24 h')], ['7', L('Últimos 7 días', 'Last 7 days', 'Últimos 7 dias')], ['30', L('Últimos 30 días', 'Last 30 days', 'Últimos 30 dias')]],
  seller: [['all', L('Todos', 'Anyone', 'Todos')], ['owner', L('Dueño directo', 'Owner', 'Proprietário')], ['agent', L('Inmobiliaria', 'Agency', 'Imobiliária')]],
  stage: [['all', L('Todas', 'Any', 'Todas')], ['presale', L('Preventa', 'Pre-sale', 'Pré-venda')], ['construction', L('En construcción', 'Under construction', 'Em construção')], ['ready', L('Listo para entregar', 'Ready', 'Pronto')]],
  delivery: [['all', L('Cuando sea', 'Any time', 'Qualquer data')], ['2026', '2026'], ['2027', '2027'], ['2028+', L('2028 o después', '2028 or later', '2028 ou depois')]],
};
export const optLabel = (o, lang) => (typeof o[1] === 'string' ? o[1] : o[1][lang] || o[1].es);

const SIZE = { s: { areaMax: 60 }, m: { areaMin: 60, areaMax: 120 }, l: { areaMin: 120, areaMax: 250 }, xl: { areaMin: 250 } };

// state → the search API params (only what is set). projects = the Type is New developments.
export function moreParams(m = MORE_DEFAULTS, { projects = false } = {}) {
  const beds = m.beds && m.beds !== 'all' ? { beds: m.beds } : {};
  if (projects) {
    return {
      ...beds,
      ...(m.stage !== 'all' ? { stage: m.stage } : {}),
      ...(m.delivery !== 'all' ? { delivery: m.delivery } : {}),
    };
  }
  return {
    ...beds,
    ...(m.verified ? { verified: '1' } : {}),
    ...(m.photos ? { photos: '1' } : {}),
    ...(m.baths !== 'all' ? { baths: m.baths } : {}),
    ...(m.parking !== 'all' ? { parking: m.parking } : {}),
    ...(SIZE[m.size] || {}),
    ...(m.days !== 'all' ? { days: m.days } : {}),
    ...(m.seller !== 'all' ? { seller: m.seller } : {}),
  };
}

// how many "more" filters are on (the number on the Filters button); zoning (height) counts too
export function moreCount(m = MORE_DEFAULTS, { projects = false, height = 'all' } = {}) {
  if (projects) return ['beds', 'stage', 'delivery'].filter((k) => m[k] && m[k] !== 'all').length;
  return ['beds', 'baths', 'parking', 'size', 'days', 'seller'].filter((k) => m[k] && m[k] !== 'all').length
    + (m.verified ? 1 : 0) + (m.photos ? 1 : 0) + (height !== 'all' ? 1 : 0);
}

// every search param the Filters panel can set (so a preview can swap the applied ones for the draft's)
export const MORE_PARAM_KEYS = ['beds', 'verified', 'photos', 'baths', 'parking', 'areaMin', 'areaMax', 'days', 'seller', 'stage', 'delivery', 'height'];

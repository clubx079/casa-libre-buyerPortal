// Sharing a new-development project (owner 2026-12-07: "the share button should work the same as for
// the listings"): the same share window, images and tracked /l/<code> links as a listing; the code
// comes from the project's id and /l/<code> finds the project when no listing matches.
// Pure: shapes a project (lib/devpack/view.js projectView) for the share kit and writes its captions
// (templates in es / en / pt; no AI — the listing prompt is written for an owner selling their home).
import { moneyShort, money } from './devpack/view.js';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const tag = (s) => clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '');

// project view → the fields the share kit / image need (kind: 'project')
export function projectShareable(p, path = '') {
  if (!p) return null;
  return {
    kind: 'project', id: p.id, name: clean(p.name), path,
    image: p.photos?.[0] || null, neighborhood: p.zone || '', city: p.city || '',
    priceFrom: p.priceFrom ?? null, currency: p.currency || null,
    priceText: p.priceFrom ? moneyShort(p.priceFrom, p.currency) : '', priceLong: p.priceFrom ? money(p.priceFrom, p.currency) : '',
    developer: clean(p.developer?.brand), developerId: p.developerId || null,
  };
}

const WORDS = {
  es: {
    kind: 'Proyecto nuevo', in: 'en', by: 'de', from: 'Desde',
    wa: 'Mirá las unidades y las fotos, y escribile directo al desarrollador por WhatsApp en Casa-Libre:',
    fb: 'Unidades, fotos y contacto directo con el desarrollador en Casa-Libre. Si conocés a alguien que esté buscando, compartilo.',
    short: 'Unidades y contacto directo en Casa-Libre:',
    tags: ['ProyectosNuevos', 'Preventa'],
  },
  en: {
    kind: 'New development', in: 'in', by: 'by', from: 'From',
    wa: 'See the units and photos, and message the developer directly on WhatsApp on Casa-Libre:',
    fb: 'Units, photos and direct contact with the developer on Casa-Libre. If you know someone who is looking, share it.',
    short: 'Units and direct contact on Casa-Libre:',
    tags: ['NewDevelopment', 'PreSale'],
  },
  pt: {
    kind: 'Lançamento', in: 'em', by: 'da', from: 'A partir de',
    wa: 'Veja as unidades e as fotos, e fale direto com a incorporadora pelo WhatsApp na Casa-Libre:',
    fb: 'Unidades, fotos e contato direto com a incorporadora na Casa-Libre. Se você conhece alguém procurando, compartilhe.',
    short: 'Unidades e contato direto na Casa-Libre:',
    tags: ['Lancamento', 'PreVenda'],
  },
};

const lines = (...xs) => xs.filter((x) => x !== false && x != null && x !== '').join('\n').replace(/\n{3,}/g, '\n\n');
const BR = '\n';

// s = projectShareable(...); links = { ig, fb, wa, x, tt, li, copy } → { ig, fb, wa, x, tt, li }
export function projectCaptions(s, links = {}, lang = 'es') {
  const w = WORDS[lang] || WORDS.es;
  const L = (c) => links[c] || links.copy || '';
  const place = [...new Set([s.neighborhood, s.city].filter(Boolean))].join(', ');
  const head = `${s.name}${place ? ` · ${w.kind} ${w.in} ${place}` : ` · ${w.kind}`}`;
  const by = s.developer ? `${w.kind} ${w.by} ${s.developer}` : '';
  const price = s.priceText ? `${w.from} ${s.priceText}` : '';
  const hashtags = ['CasaLibre', ...w.tags, tag(s.city)].filter(Boolean).map((t) => `#${t}`).join(' ');
  const x = (() => {
    const base = `${head}${price ? ` · ${price}` : ''}. ${w.short}`;
    const link = L('x');
    const room = 280 - link.length - 1;
    return `${base.length > room ? `${base.slice(0, Math.max(0, room - 1))}…` : base} ${link}`;
  })();
  return {
    wa: lines(`*${head}*`, by, price, BR, w.wa, L('wa')),
    fb: lines(`${head}${price ? ` · ${price}` : ''}`, by, BR, w.fb, L('fb')),
    ig: lines(head, by, price, BR, `${w.short} ${L('ig')}`, BR, hashtags),
    tt: `${head}.${price ? ` ${price}.` : ''} ${w.short} ${L('tt')} ${hashtags}`.trim(),
    x,
    li: lines(`${head}${price ? ` (${price})` : ''}.`, by, `${w.short} ${L('li')}`),
  };
}

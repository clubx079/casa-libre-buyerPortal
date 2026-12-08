'use client';
// Mobile-only marketplace — mirrors the Casa Libre mobile-app listing UI
// (search, En venta/En alquiler segmented, Filtros/Tipo/Precio/Dorm. row,
// Lista/Mapa toggle, sort, filters bottom sheet, property cards). Rendered only
// below `md`; the desktop MarketplaceClient is untouched.
import { roundArea } from '@/lib/mapArea';
import { gatedFetch } from '@/lib/gatedFetch';
import { PROPERTY_TYPES } from '@/lib/propertyTypeOptions';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr, localeFor } from '@/lib/i18n';
import { useSellFlow } from '@/components/SellFlow';
import { useFavorites } from '@/components/FavoritesProvider';
import { typeLabel, typeKey } from '@/lib/propertyType';
import { T, fmtUsd, fmtPyg, shortUsd, titleCaseZone, bedAbbr, bathWord, parkWord, loc, isUnverified, contactSellerFor, NO_PRICE_PIN } from '@/lib/ui';
import { loadGoogleMapsAPI, mapOptions, pinIcon, clusterIcon, inParaguay, youAreHereIcon } from '@/utils/gmap';
import { distanceKm, getUserLocation, NEAR_RADIUS_KM } from '@/utils/geo';
import { COUNTRY } from '@/lib/country';
import { CATEGORIES } from '@/lib/zoning/categories';
import ZoningMapToggle, { useZoningOverlay } from '@/components/ZoningMapToggle';
import VerifiedTag from '@/components/VerifiedTag';
import useDevpackVisible from '@/components/devpack/useDevpackVisible';
import { ProjectSearchCardMobile, projectPill, projectPopupHtml } from '@/components/devpack/ProjectSearchCard';
import { PROJECTS_TYPE } from '@/lib/devpack/projectSearch';
import { SlidersIcon, usePreviewCount, draftBody } from '@/components/MoreFilters';
import { MORE_DEFAULTS, MORE_OPTIONS, optLabel, moreParams, moreCount, txt as moreTxt } from '@/lib/moreFilters';
import { StickyAppBadges } from '@/components/AppBadges';
import AuthButton from '@/components/AuthButton';
import { track } from '@/lib/analytics';
import { priceBand } from '@/lib/dataLayer';
import SearchSpinner from '@/components/SearchSpinner';
import PlaceAutocomplete, { submitSearch } from '@/components/PlaceAutocomplete';
import { exactPlace } from '@/lib/places';
import { usePlaces, loadPlaceArea } from '@/lib/placesClient';
import { searchBounds } from '@/lib/areaGeom';
import { fitBox, placeOutline, barrioLabelLayer } from '@/utils/placeOverlay';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PER_PAGE = 24;

const TXT = {
  es: { forSale: 'En venta', forRent: 'En alquiler', filters: 'Filtros', type: 'Tipo', price: 'Precio', beds: 'Dorm.', list: 'Lista', map: 'Mapa', cta: 'Publicá gratis', searchPh: 'Barrio, ciudad o edificio…', propType: 'Tipo de propiedad', priceUsd: 'Precio · US$', bedrooms: 'Dormitorios', barrio: 'Barrio', listedBy: 'Publicado por', ownerDirect: 'Perfil del vendedor', agent: 'Inmobiliaria', clearAll: 'Borrar todo', show: 'Ver', close: 'Cerrar', sortBy: 'Ordenar por', noResults: 'Sin resultados', inArea: 'Propiedades en el área del mapa', showAll: 'Ver todas', emptyArea: 'No hay propiedades en esta zona. Alejá o mové el mapa.', loadMore: 'Ver más', propsWord: 'propiedades', nearMe: 'Cerca de mí', myLocation: 'Mi ubicación', geoDenied: 'No pudimos acceder a tu ubicación' },
  en: { forSale: 'For sale', forRent: 'For rent', filters: 'Filters', type: 'Type', price: 'Price', beds: 'Beds', list: 'List', map: 'Map', cta: 'List for free', searchPh: 'Neighborhood, city or building…', propType: 'Property type', priceUsd: 'Price · US$', bedrooms: 'Bedrooms', barrio: 'Barrio', listedBy: 'Listed by', ownerDirect: 'Seller profile', agent: 'Agent', clearAll: 'Clear all', show: 'Show', close: 'Close', sortBy: 'Sort by', noResults: 'No results', inArea: 'Properties in the map area', showAll: 'Show all', emptyArea: 'No properties in this area. Zoom out or move the map.', loadMore: 'Load more', propsWord: 'listings', nearMe: 'Near me', myLocation: 'My location', geoDenied: "We couldn't access your location" },
  pt: { forSale: 'À venda', forRent: 'Para alugar', filters: 'Filtros', type: 'Tipo', price: 'Preço', beds: 'Quartos', list: 'Lista', map: 'Mapa', cta: 'Anuncie grátis', searchPh: 'Bairro, cidade ou prédio…', propType: 'Tipo de imóvel', priceUsd: 'Preço · US$', bedrooms: 'Quartos', barrio: 'Bairro', listedBy: 'Publicado por', ownerDirect: 'Perfil do vendedor', agent: 'Imobiliária', clearAll: 'Limpar tudo', show: 'Ver', close: 'Fechar', sortBy: 'Ordenar por', noResults: 'Sem resultados', inArea: 'Imóveis na área do mapa', showAll: 'Ver tudo', emptyArea: 'Nenhum imóvel nesta área. Aumente o zoom ou mova o mapa.', loadMore: 'Carregar mais', propsWord: 'imóveis', nearMe: 'Perto de mim', myLocation: 'Minha localização', geoDenied: "Não conseguimos acessar sua localização" },
};

// Same types as the desktop filter and the List-a-property form (lib/propertyTypeOptions.js).
const TYPE_PILLS = PROPERTY_TYPES.map((t) => ({ k: t.key, es: t.es, en: t.en, pt: t.pt }));
const typePillLabel = (k, lang) => { if (k === 'proyectos') return tr(lang, 'Proyectos en desarrollo', 'Development projects', 'Lançamentos'); const o = TYPE_PILLS.find((x) => x.k === k); return o ? o[lang] || o.es : ''; };

const priceBuckets = (mode, lang) => mode === 'alquiler'
  ? [{ k: 'p1', l: tr(lang, 'Hasta $500', 'Under $500', 'Até $500'), t: (v) => v < 500 },
     { k: 'p2', l: '$500 – 1.000', t: (v) => v >= 500 && v <= 1000 },
     { k: 'p3', l: '$1.000 – 2.000', t: (v) => v > 1000 && v <= 2000 },
     { k: 'p4', l: '$2.000+', t: (v) => v > 2000 }]
  : [{ k: 'p1', l: tr(lang, 'Hasta 80k', 'Under 80k', 'Até 80k'), t: (v) => v < 80000 },
     { k: 'p2', l: '80k – 200k', t: (v) => v >= 80000 && v <= 200000 },
     { k: 'p3', l: '200k – 400k', t: (v) => v > 200000 && v <= 400000 },
     { k: 'p4', l: '400k+', t: (v) => v > 400000 }];

const SORTS = [
  { k: 'relevancia', es: 'Relevancia', en: 'Relevance', pt: 'Relevância', esS: 'Relevancia', enS: 'Relevance', ptS: 'Relevância' },
  { k: 'precio_asc', es: 'Precio: menor a mayor', en: 'Price: low to high', pt: 'Preço: menor para maior', esS: 'Precio ↑', enS: 'Price ↑', ptS: 'Preço ↑' },
  { k: 'precio_desc', es: 'Precio: mayor a menor', en: 'Price: high to low', pt: 'Preço: maior para menor', esS: 'Precio ↓', enS: 'Price ↓', ptS: 'Preço ↓' },
  { k: 'area_desc', es: 'Superficie: mayor primero', en: 'Area: largest first', pt: 'Área: maior primeiro', esS: 'Mayor', enS: 'Largest', ptS: 'Maior' },
];

// A picked place → its box right away (Omar, Nov 22: "the zoom and the list should change at
// once"): the map flies to it, the list's area is that box (so the FIRST request is already
// "this place, on the map"), and pins / cards outside it go at once instead of after the reply.
// The box is the place's own (misplaced pins left out) plus ~200 m so its edge listings stay in.
const placeBox = (p) => (p?.bounds ? { n: p.bounds.n + 0.002, s: p.bounds.s - 0.002, e: p.bounds.e + 0.002, w: p.bounds.w - 0.002 } : null);

const SHOW_BARRIO_NAMES = false;

export default function MobileMarketplace({ initialListings = [], initialCount = 0, initialPins = [], totalCount = 0, initialOp = 'all', initialQuery = '', initialType = 'all', initialPlace = '', initialArea = null, zoningOn = false }) {
  const [lang, setLang] = useLang();
  const { openSell } = useSellFlow();
  const { isSaved, toggle } = useFavorites();
  const X = TXT[lang];
  const t = T[lang];

  const [mode, setMode] = useState(initialOp === 'alquiler' ? 'alquiler' : 'venta');
  // `q` is the APPLIED search (drives the fetches); `qInput` is just the text box.
  // Typing never searches — only the arrow button / Enter (or ✕) applies it.
  const [q, setQ] = useState(initialQuery || '');
  const [qInput, setQInput] = useState(initialQuery || '');
  const [searching, setSearching] = useState(false); // spinner in the arrow button
  // A barrio / city / departamento picked from the suggestions (lib/places.js): the list and
  // pins are that place's listings, the map fits to it and draws its outline.
  const [placeSel, setPlaceSel] = useState(initialPlace ? { id: initialPlace, name: initialQuery } : null);
  const placeId = placeSel ? placeSel.id : '';
  const places = usePlaces(true);   // suggestions + barrio names on the map
  const [placeArea, setPlaceArea] = useState(null);
  const placeAreaRef = useRef(null);
  placeAreaRef.current = placeArea;
  const [typeF, setTypeF] = useState(initialType || 'all');
  // "Proyectos en desarrollo" is a Type of the search (Roland 2026-12-02): list + map show the developments
  const projectsOn = useDevpackVisible();
  const [priceF, setPriceF] = useState('all');
  const [bedF, setBedF] = useState('all');
  const [heightF, setHeightF] = useState('all');     // allowed building height (Asunción zoning)
  const [showZoning, setShowZoning] = useState(false);
  const [barrioF, setBarrioF] = useState('all');
  const [sellerF, setSellerF] = useState('all');
  // "More filters" (lib/moreFilters.js — same list as the desktop panel); "Listed by" stays sellerF here
  const [more, setMore] = useState(MORE_DEFAULTS);
  const isProjects = typeF === PROJECTS_TYPE;
  const moreQ = moreParams(more, { projects: isProjects });
  const [sort, setSort] = useState('relevancia');
  const [view, setView] = useState('list');
  // "My location" / "Near me" — real user coords (country-agnostic; COUNTRY.mapCenter
  // fallback), radius toggle, and a small non-blocking toast on denial.
  const [userLoc, setUserLoc] = useState(null);
  const [nearMe, setNearMe] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMsg, setGeoMsg] = useState('');
  const youMarkerRef = useRef(null);
  const geoMsgTimer = useRef(null);
  const prevViewRef = useRef(null);   // map center+zoom saved when near-me is turned on
  const skipFitRef = useRef(false);   // one-shot: skip the next auto-fit (near-me toggle)
  const nearMeRef = useRef(false);    // latest nearMe, for the map-click listener closure
  const deactivateNearRef = useRef(null);
  const [page, setPage] = useState(1);
  // Listings follow the map (lib/mapArea.js): after the visitor drags/zooms the map,
  // the list shows only listings inside the visible area. null = everything.
  const [area, setArea] = useState(initialArea);
  const areaRef = useRef(null);
  areaRef.current = area;
  const placeBoxRef = useRef(!!initialArea);   // list area = the picked place's box (see desktop)
  // place pick: only the place's listings first, then the zoom (see desktop MarketplaceClient)
  const pendingFitRef = useRef(initialArea ? { bounds: initialArea, kind: String(initialPlace).startsWith('b:') ? 'barrio' : 'city' } : null);
  const listReqRef = useRef(0);
  const userMovedRef = useRef(false);
  const camMoveUntil = useRef(0);  // our own camera moves (auto-fit, near me) aren't the visitor's
  const moveCamera = (fn) => { camMoveUntil.current = Date.now() + 1500; try { fn(); } catch {} };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [imgMap, setImgMap] = useState({});
  const [nearListings, setNearListings] = useState(null); // hydrated nearby listings when near-me is on
  const imgReq = useRef(new Set());

  useEffect(() => { setPriceF('all'); }, [mode]);

  // Static barrio options (server-side search — we don't hold all listings client-side).
  const barrios = COUNTRY.barrios;
  const buckets = priceBuckets(mode, lang);

  // ---- server-driven data: filtered page + all-pins for the map ----
  const [rows, setRows] = useState(initialListings);
  const [count, setCount] = useState(initialCount || 0);
  const [pins, setPins] = useState(initialPins);
  const [mapOn, setMapOn] = useState(0);   // bumped once the Google map exists (see the redraw effect)
  const [loadingList, setLoadingList] = useState(false);
  const reqRef = useRef(0);
  const firstRun = useRef(true); // initial page is SSR'd → don't refetch on mount

  const priceBoundsFor = (pf = priceF) => {
    if (pf === 'all') return {};
    const bands = mode === 'alquiler'
      ? { p1: { priceMax: 500 }, p2: { priceMin: 500, priceMax: 1000 }, p3: { priceMin: 1000, priceMax: 2000 }, p4: { priceMin: 2000 } }
      : { p1: { priceMax: 80000 }, p2: { priceMin: 80000, priceMax: 200000 }, p3: { priceMin: 200000, priceMax: 400000 }, p4: { priceMin: 400000 } };
    return bands[pf] || {};
  };
  const searchBody = (pageN) => ({ op: mode, type: typeF === 'all' ? undefined : typeF, beds: bedF === 'all' ? undefined : bedF, q: q || undefined, place: placeId || undefined, barrio: barrioF === 'all' ? undefined : barrioF, seller: sellerF === 'all' ? undefined : sellerF, height: heightF === 'all' ? undefined : heightF, sort, page: pageN, pageSize: PER_PAGE, ...priceBoundsFor(), ...moreQ, ...(area || {}) });
  const pinsUrl = () => {
    const p = new URLSearchParams(); p.set('op', mode);
    if (typeF !== 'all') p.set('type', typeF);
    if (bedF !== 'all') p.set('beds', bedF);
    if (q) p.set('q', q);
    if (placeId) p.set('place', placeId);
    if (barrioF !== 'all') p.set('barrio', barrioF);
    if (sellerF !== 'all') p.set('seller', sellerF);
    if (heightF !== 'all') p.set('height', heightF);
    for (const [k, v] of Object.entries(moreQ)) p.set(k, v);
    const pb = priceBoundsFor();
    if (pb.priceMin != null) p.set('priceMin', pb.priceMin);
    if (pb.priceMax != null) p.set('priceMax', pb.priceMax);
    return `/api/listings/pins?${p.toString()}`;
  };

  useEffect(() => {
    const id = ++reqRef.current;
    const lid = ++listReqRef.current;
    const doSearch = !firstRun.current; // mount: list is SSR'd, only load the pins
    firstRun.current = false;
    if (doSearch) setLoadingList(true);
    const tmo = setTimeout(async () => {
      if (doSearch) {
        try {
          const res = await gatedFetch('/api/listings/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(searchBody(1)) });
          const j = await res.json();
          if (lid === listReqRef.current) { setRows(j.listings || []); setCount(j.count || 0); setPage(1); }
        } catch { if (lid === listReqRef.current) { setRows([]); setCount(0); } }
        finally { if (lid === listReqRef.current) setLoadingList(false); }
      }
      // A failed request keeps the pins already on the map instead of emptying it.
      try { const pr = await gatedFetch(pinsUrl()); const pj = pr.ok ? await pr.json() : null; if (id === reqRef.current && Array.isArray(pj?.pins)) setPins(pj.pins); } catch {}
    }, doSearch ? 220 : 0);
    return () => clearTimeout(tmo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typeF, priceF, bedF, barrioF, sellerF, heightF, q, placeId, sort, JSON.stringify(moreQ)]);

  // The visitor moved the map (or chose "Show all") → reload the list only.
  const areaFirstRun = useRef(true);
  useEffect(() => {
    if (areaFirstRun.current) { areaFirstRun.current = false; return; }
    const lid = ++listReqRef.current;
    setLoadingList(true);
    (async () => {
      try {
        const res = await gatedFetch('/api/listings/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(searchBody(1)) });
        const j = await res.json();
        if (lid === listReqRef.current) { setRows(j.listings || []); setCount(j.count || 0); setPage(1); }
      } catch { if (lid === listReqRef.current) { setRows([]); setCount(0); } }
      finally { if (lid === listReqRef.current) setLoadingList(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area]);

  // Apply a search term. Unchanged text = nothing to fetch. The spinner clears when
  // the list request it triggers settles (loadingList true -> false).
  // A new search starts on the whole map again (not inside the area of the last one).
  const applySearch = (raw) => {
    const next = String(raw ?? '').trim();
    setQInput(next);
    if (next === q && !placeId) return;
    setSearching(true); setArea(null);
    setPlaceSel(null); setQ(next);
  };
  const pickPlace = (p) => {
    setQInput(p.name);
    if (p.id === placeId && p.name === q) return;
    setSearching(true);
    const box = placeBox(p);
    placeBoxRef.current = !!box;
    setArea(box ? roundArea(box) : null);
    pendingFitRef.current = p.bounds ? { bounds: p.bounds, kind: p.kind } : null;
    setPins([]); setRows([]);        // nothing from outside the place, not even for a moment
    setPlaceSel({ id: p.id, name: p.name }); setQ(p.name);
  };
  // Enter / the arrow: a text naming a place picks it (lib/places.js exactPlace), else a text search.
  const onSearchSubmit = (e) => {
    e.preventDefault();
    try { e.currentTarget.querySelector('input')?.blur(); } catch {} // close the phone keyboard
    if (placeSel && qInput.trim() === placeSel.name) return;   // the picked place, unchanged
    submitSearch(places.index, qInput, { onPick: pickPlace, onText: applySearch, lang });
  };
  // ✕ is an explicit "remove my search": clears the box AND the applied term.
  const clearSearch = () => applySearch('');
  useEffect(() => { if (!loadingList) setSearching(false); }, [loadingList]);

  // Report the active search to analytics once the results have settled (after the
  // fetch above), debounced so typing doesn't fire per keystroke. Only while this
  // phone layout is the visible one — the desktop MarketplaceClient is also mounted
  // (hidden by CSS) and reports for md+ widths itself.
  useEffect(() => {
    if (loadingList) return;
    const tmo = setTimeout(() => {
      if (typeof window === 'undefined' || !window.matchMedia('(max-width: 767px)').matches) return;
      track('search_applied', {
        operation: mode,
        query: q || null,
        property_type: typeF,
        price_range: priceBand(priceBoundsFor()),
        bedrooms: bedF,
        allowed_height: heightF,
        sort,
        results_count: count,
      });
    }, 600);
    return () => clearTimeout(tmo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typeF, priceF, bedF, barrioF, sellerF, heightF, q, sort, loadingList]);

  const loadMore = async () => {
    const next = page + 1;
    try {
      const res = await gatedFetch('/api/listings/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(searchBody(next)) });
      const j = await res.json();
      setRows((prev) => { const seen = new Set(prev.map((x) => x.id)); return [...prev, ...(j.listings || []).filter((x) => !seen.has(x.id))]; }); setPage(next);
    } catch { /* keep current */ }
  };

  const activeCount = (typeF !== 'all' && !isProjects ? 1 : 0) + (priceF !== 'all' ? 1 : 0) + (bedF !== 'all' ? 1 : 0) + (barrioF !== 'all' ? 1 : 0) + (sellerF !== 'all' ? 1 : 0) + (heightF !== 'all' ? 1 : 0) + moreCount(more, { projects: isProjects });
  const clearAll = () => { setTypeF(isProjects ? PROJECTS_TYPE : 'all'); setPriceF('all'); setBedF('all'); setBarrioF('all'); setSellerF('all'); setHeightF('all'); setMore({ ...MORE_DEFAULTS }); };
  // a row of the "More filters" options (tap the chosen one again → any)
  const MoreRow = ({ k }) => <div className="flex flex-wrap gap-2.5">{MORE_OPTIONS[k].filter((o) => o[0] !== 'all').map((o) => <Pill key={o[0]} label={optLabel(o, lang)} on={more[k] === o[0]} onClick={() => setMore({ ...more, [k]: more[k] === o[0] ? 'all' : o[0] })} />)}</div>;
  const nf = (x) => x.toLocaleString(loc(lang));
  // The Filters sheet edits a DRAFT: nothing changes in the results until "Show …" (closing drops it).
  const [draft, setDraft] = useState(null);
  const openFilters = () => { setDraft({ typeF, priceF, bedF, barrioF, sellerF, heightF, more }); setFiltersOpen(true); };
  const closeFilters = () => { setFiltersOpen(false); setDraft(null); };
  const applyFilters = () => {
    if (draft) { setTypeF(draft.typeF); setPriceF(draft.priceF); setBedF(draft.bedF); setBarrioF(draft.barrioF); setSellerF(draft.sellerF); setHeightF(draft.heightF); setMore(draft.more); }
    closeFilters();
  };
  // the search body the draft would send (for its result count on the Show button)
  const draftSearch = (s) => {
    const live = { ...searchBody(1), priceMin: undefined, priceMax: undefined, ...priceBoundsFor(s.priceF) };
    const b = draftBody(live, s.more, { projects: s.typeF === PROJECTS_TYPE, height: s.heightF });
    return { ...b, type: s.typeF === 'all' ? undefined : s.typeF, beds: s.bedF === 'all' ? undefined : s.bedF, barrio: s.barrioF === 'all' ? undefined : s.barrioF, seller: s.sellerF === 'all' ? undefined : s.sellerF };
  };
  const draftCount = usePreviewCount(filtersOpen && draft ? draftSearch(draft) : null);
  const liveCount = count;

  // lazy feature images for visible cards
  const ensureImages = useCallback(async (ids) => {
    const need = ids.filter((id) => id && !imgReq.current.has(id));
    if (!need.length) return;
    need.forEach((id) => imgReq.current.add(id));
    let got = {};
    try { const res = await gatedFetch('/api/listings/images', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: need }) }); got = (await res.json()).images || {}; } catch { got = {}; }
    setImgMap((prev) => { const m = { ...prev }; need.forEach((id) => { m[id] = got[id] || null; }); return m; });
  }, []);
  useEffect(() => { ensureImages(rows.filter((l) => !l.project).map((l) => l.id)); }, [rows, ensureImages]);

  // ---- map (lazy: only init when the map tab is first opened) — Google Maps ----
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const zoningLoading = useZoningOverlay(mapRef, zoningOn && showZoning && view === 'map', heightF);
  const clusterRef = useRef(null);
  const promotedMarkersRef = useRef([]);    // paid pins kept OUT of the clusterer (always visible)
  const infoRef = useRef(null);             // shared InfoWindow (tap-preview popup)
  const previewRef = useRef(null);          // { id, l } of the pin currently previewed
  const imgMapRef = useRef({});             // fresh image map for the click closure (avoids stale state)
  useEffect(() => {
    if (view !== 'map' || !mapEl.current) return;
    // Back from the list: the map's box is a new element, so put the existing map
    // (camera + pins kept) back inside it. Without this the map stayed blank.
    if (mapRef.current) {
      const div = mapRef.current.map.getDiv();
      if (div.parentNode !== mapEl.current) mapEl.current.appendChild(div);
      return;
    }
    let cancelled = false;
    (async () => {
      const { MarkerClusterer, SuperClusterAlgorithm } = await import('@googlemaps/markerclusterer');
      await loadGoogleMapsAPI();
      if (cancelled || !mapEl.current || mapRef.current || !window.google?.maps) return;
      const google = window.google;
      camMoveUntil.current = Date.now() + 2500;   // the map's own first render isn't a visitor move
      const holder = document.createElement('div');   // the map lives in its own div so it can move between boxes
      holder.style.cssText = 'position:absolute;inset:0';
      mapEl.current.appendChild(holder);
      const map = new google.maps.Map(holder, mapOptions(google, { center: COUNTRY.mapCenter, zoom: COUNTRY.mapZoomMobile, gestureHandling: 'greedy' }));
      const renderer = { render: ({ count, position }) => new google.maps.Marker({ position, zIndex: 1000 + count, icon: clusterIcon(google, count, false) }) };
      // Bigger radius → fewer, larger clusters so the streets stay readable when
      // there are many listings (was 46). Zoom in to break clusters apart.
      const cluster = new MarkerClusterer({ map, renderer, algorithm: new SuperClusterAlgorithm({ radius: 90, maxZoom: 16 }) });
      mapRef.current = { google, map }; clusterRef.current = cluster;
      const info = new google.maps.InfoWindow();
      infoRef.current = info;
      map.addListener('click', () => {
        info.close(); previewRef.current = null;
        // A click on the map (not a pin) exits near-me and returns to the prior view.
        if (nearMeRef.current && deactivateNearRef.current) deactivateNearRef.current();
      });
      // Listings follow the map: after a drag or zoom the list switches to the visible area.
      map.addListener('dragstart', () => { userMovedRef.current = true; });
      map.addListener('zoom_changed', () => { if (Date.now() > camMoveUntil.current) userMovedRef.current = true; });
      map.addListener('idle', () => {
        if (!userMovedRef.current) return;
        userMovedRef.current = false;
        placeBoxRef.current = false;
        if (nearMeRef.current) return;
        const b = map.getBounds();
        if (!b) return;
        const ne = b.getNorthEast(); const sw = b.getSouthWest();
        setArea(roundArea({ n: ne.lat(), s: sw.lat(), e: ne.lng(), w: sw.lng() }));
      });
      setMapOn((n) => n + 1);   // → the redraw effect draws the CURRENT pins (they can arrive before the map exists)
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Pins shown on the map: all of them, or — when "near me" is active — only the
  // ones within NEAR_RADIUS_KM of the user, so the map and list stay in sync.
  const displayPins = useMemo(() => {
    if (!nearMe || !userLoc) return pins;
    return pins.filter((p) => p.lat != null && p.lng != null && distanceKm(userLoc.lat, userLoc.lng, p.lat, p.lng) <= NEAR_RADIUS_KM);
  }, [nearMe, userLoc, pins]);

  // "Show all": the whole list again AND the map zoomed out to fit every listing
  // (a camera move of ours, so it doesn't filter the list to the map again).
  // On phones "Show all" sits in the list view (map not on screen) → the map zooms out
  // to every listing the next time it's shown (drawMarkers).
  const fitAllRef = useRef(false);
  const showAllArea = () => {
    setArea(null);
    const ref = mapRef.current;
    if (!ref || view !== 'map') { fitAllRef.current = true; return; }
    // Lone pins far from all the others (a bad geocode) don't stretch the view.
    const b = searchBounds(displayPins.filter((l) => l.lat != null && l.lng != null && inParaguay(l.lat, l.lng)).map((l) => [l.lat, l.lng]));
    if (b) moveCamera(() => fitBox(ref.google, ref.map, b, { padding: 40, maxZoom: 16 }));
  };

  const drawMarkers = useCallback(() => {
    const ref = mapRef.current, cluster = clusterRef.current;
    if (!ref || !cluster) return;
    const { google, map } = ref;
    cluster.clearMarkers();
    promotedMarkersRef.current.forEach((m) => { try { m.setMap(null); } catch {} });
    promotedMarkersRef.current = [];
    const markers = [];
    const pts = [];
    let n = 0;
    displayPins.forEach((l) => {
      if (!inParaguay(l.lat, l.lng)) return; // never plot mis-geocoded listings outside PY
      const promoted = !!(l.hl || l.verified);
      const mk = new google.maps.Marker({ position: { lat: l.lat, lng: l.lng }, icon: pinIcon(google, l.project ? projectPill(l) : (l.nv || isUnverified(l, 'price')) ? NO_PRICE_PIN : shortUsd(l.usd), false, { promoted }), zIndex: promoted ? 10000 : undefined });
      // Tap a pin → show a preview card (image + price + details); tapping the card
      // opens the listing in a NEW TAB. (Was: navigate directly in the same tab.)
      mk.addListener('click', () => {
        const info = infoRef.current; if (!info) return;
        previewRef.current = { id: l.id, l };
        info.setContent(popupHtml(l, imgMapRef.current[l.id]));
        info.open({ map, anchor: mk });
        ensureImages([l.id]);
      });
      // A paid listing is never swallowed by a cluster — add it straight to the map.
      if (promoted) { mk.setMap(map); promotedMarkersRef.current.push(mk); }
      else markers.push(mk);
      pts.push([l.lat, l.lng]); n++;
    });
    cluster.addMarkers(markers);
    // Fits use the matches minus lone pins far from all the others (a flat geocoded into the
    // Chaco), never closer than a couple of blocks (lib/areaGeom.js); a picked place uses its
    // own box (misplaced pins left out).
    const fitPins = () => { const b = searchBounds(pts); if (b) moveCamera(() => fitBox(google, map, b, { padding: 36, maxZoom: 16 })); };
    if (fitAllRef.current && n && !areaRef.current) { fitAllRef.current = false; fitPins(); skipFitRef.current = false; return; }   // after "Show all"
    // Don't refit while near-me is locked, nor on the toggle itself (so deselect
    // can restore the previous view instead of snapping to the filtered bounds).
    // a picked place: its pins are on the map now → zoom to it
    if (n && pendingFitRef.current && placeId) {
      const f = pendingFitRef.current; pendingFitRef.current = null;
      moveCamera(() => fitBox(google, map, f.bounds, { padding: 36, maxZoom: f.kind === 'barrio' ? 16 : 15 }));
      skipFitRef.current = false;
      return;
    }
    const pa = placeId ? placeAreaRef.current : null;
    if (n && !nearMe && !skipFitRef.current && (!areaRef.current || (placeBoxRef.current && pa)) && (typeF !== 'all' || priceF !== 'all' || bedF !== 'all' || barrioF !== 'all' || heightF !== 'all' || q || placeId)) {
      if (pa) {
        moveCamera(() => fitBox(google, map, pa.bounds, { padding: 36, maxZoom: pa.kind === 'barrio' ? 16 : 15 }));
        // the list = the place's listings that are ON THE MAP (same as the desktop view)
        if (!placeBoxRef.current) google.maps.event.addListenerOnce(map, 'idle', () => {
          if (nearMeRef.current) return;
          const b = map.getBounds();
          if (!b) return;
          const ne = b.getNorthEast(); const sw = b.getSouthWest();
          setArea(roundArea({ n: ne.lat(), s: sw.lat(), e: ne.lng(), w: sw.lng() }));
        });
      } else fitPins();
    }
    skipFitRef.current = false;
  }, [displayPins, nearMe, typeF, priceF, bedF, barrioF, heightF, q, placeId, placeArea]);
  useEffect(() => { if (view === 'map') drawMarkers(); }, [view, drawMarkers, mapOn]);

  // A search that arrived as text (?q=Villa Morra from a home chip / an old link, or Enter
  // pressed before the suggestions loaded) and names a place outright → that place, so the
  // map shows its area instead of every listing that mentions the words.
  const upgradedRef = useRef(false);
  useEffect(() => {
    if (upgradedRef.current || !places.index) return;
    upgradedRef.current = true;
    if (placeId || !q || q !== initialQuery || qInput.trim() !== q) return;
    const p = exactPlace(places.index, q);
    if (p) { setQInput(p.name); setPlaceSel({ id: p.id, name: p.name }); setQ(p.name); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places.index]);

  // The picked place's outline / label / box (lib/placeIndex.js via /api/listings/places?id=);
  // drawMarkers fits the map to its box.
  useEffect(() => {
    setPlaceArea(null);
    if (!placeId) return undefined;
    let on = true;
    loadPlaceArea(placeId).then((a) => { if (on) setPlaceArea(a); });
    return () => { on = false; };
  }, [placeId]);
  useEffect(() => {
    const ref = mapRef.current;
    if (!ref || !placeArea) return undefined;
    const outline = placeOutline(ref.google, ref.map, placeArea);
    return () => outline.remove();
  }, [placeArea, mapOn]);
  // Barrio names on the map: OFF (Omar, Nov 23) — Google's own map already names the
  // neighborhoods, ours doubled them and mixed with the pins. The picked barrio keeps its pill.
  useEffect(() => {
    const ref = mapRef.current;
    if (!ref || !places.labels || !SHOW_BARRIO_NAMES) return undefined;
    const layer = barrioLabelLayer(ref.google, ref.map, places.labels, { hide: () => (placeAreaRef.current && placeAreaRef.current.kind === 'barrio' ? placeAreaRef.current.id : null) });
    return () => layer.remove();
  }, [places.labels, mapOn]);

  // A price we couldn't verify (lib/unverified.js; pins carry nv) reads "Contact seller for price".
  const noPrice = (l) => !!l.nv || isUnverified(l, 'price');
  const priceMain = (l) => (noPrice(l) ? contactSellerFor('price', lang) : (fmtUsd(l.usd, lang) || '—') + (l.mode === 'alquiler' ? t.perMonth : ''));
  const priceSub = (l) => (!noPrice(l) && fmtPyg(l.pyg, lang) ? fmtPyg(l.pyg, lang) + (l.mode === 'alquiler' ? t.perMonth : '') : '');
  const title = (l) => { let tp = typeLabel(l.type, lang) || tr(lang, 'Inmueble', 'Property', 'Imóvel'); const zone = titleCaseZone(l.neighborhood || l.city || ''); const base = l.beds ? `${tp} · ${l.beds} ${bedAbbr(lang)}` : tp; return zone ? `${base} · ${zone}` : base; };
  const meta = (l) => [l.area && `${l.area} m²`, l.baths && `${l.baths} ${bathWord(l.baths, lang)}`, l.parking && `${l.parking} ${parkWord(l.parking, lang)}`].filter(Boolean).join(' · ');

  // ---- geolocation: "my location" recenter + "near me" radius filter ----
  const pinsById = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);
  const showGeoMsg = (text) => {
    setGeoMsg(text);
    if (geoMsgTimer.current) clearTimeout(geoMsgTimer.current);
    geoMsgTimer.current = setTimeout(() => setGeoMsg(''), 3400);
  };
  const coordsOf = (l) => {
    if (l && l.lat != null && l.lng != null) return { lat: l.lat, lng: l.lng };
    const p = pinsById.get(l?.id);
    return p && p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null;
  };
  const dropYouMarker = (loc) => {
    const ref = mapRef.current;
    if (!ref) return;
    const { google, map } = ref;
    if (youMarkerRef.current) { try { youMarkerRef.current.setMap(null); } catch {} }
    youMarkerRef.current = new google.maps.Marker({
      position: loc, map, zIndex: 99999, icon: youAreHereIcon(google),
      title: tr(lang, 'Estás aquí', 'You are here', 'Você está aqui'),
    });
  };
  // Locate + "near me" as ONE toggle, fired by the map's triangle button. On:
  // find the user, drop the you-are-here dot, zoom in and LOCK the map on that
  // spot (gestures off), restricting the list + pins to what's nearby. Off:
  // unlock, remove the dot, restore the full results.
  // Turn near-me OFF: clear the selection, drop the you-are-here dot, and return
  // the map to where it was before. The map is never locked, so drag/zoom stay
  // free while selected; a plain click on the map also calls this.
  const deactivateNear = () => {
    const ref = mapRef.current;
    skipFitRef.current = true;
    setNearMe(false);
    setNearListings(null);
    if (youMarkerRef.current) { try { youMarkerRef.current.setMap(null); } catch {} youMarkerRef.current = null; }
    if (ref && prevViewRef.current) { const v = prevViewRef.current; moveCamera(() => { ref.map.setZoom(v.zoom); ref.map.panTo(v.center); }); }
    prevViewRef.current = null;
  };
  nearMeRef.current = nearMe;
  deactivateNearRef.current = deactivateNear;

  const toggleNear = async () => {
    if (nearMe) { deactivateNear(); return; }
    setLocating(true);
    const loc = userLoc || await getUserLocation();
    setLocating(false);
    if (!loc) { showGeoMsg(X.geoDenied); return; }
    const ref = mapRef.current;
    // Remember the current view so deselect can return to it.
    if (ref) { try { prevViewRef.current = { center: ref.map.getCenter().toJSON(), zoom: ref.map.getZoom() }; } catch {} }
    skipFitRef.current = true;
    setUserLoc(loc);
    setNearMe(true);
    setArea(null);           // near me shows its own list
    loadNearListings(loc);   // hydrate the real nearby list + count
    if (ref) {
      moveCamera(() => { ref.map.panTo(loc); ref.map.setZoom(15); });   // no lock — user can pan/zoom freely
      dropYouMarker(loc);
    }
  };
  // Rows the user sees: normal, or — when "near me" is on and coords exist — only
  // listings within NEAR_RADIUS_KM, nearest first (combines with the other filters).
  // When near-me is on, the list = the nearby listings hydrated from the near
  // pins (nearest first); otherwise the normal paginated rows. The count follows
  // the same set, so it reflects the real number nearby — not the total.
  const displayRows = (nearMe && nearListings) ? nearListings : rows;
  const displayCount = (nearMe && nearListings) ? nearListings.length : count;

  // Fetch full card data for every listing within NEAR_RADIUS_KM of `loc`
  // (nearest first, capped at 200) so the near-me list + count are accurate.
  const loadNearListings = async (loc) => {
    const near = pins
      .filter((p) => p.lat != null && p.lng != null)
      .map((p) => ({ id: p.id, d: distanceKm(loc.lat, loc.lng, p.lat, p.lng) }))
      .filter((x) => x.d <= NEAR_RADIUS_KM)
      .sort((a, b) => a.d - b.d)
      .slice(0, 200);
    const ids = near.map((x) => x.id);
    if (!ids.length) { setNearListings([]); return; }
    try {
      const res = await fetch('/api/mobile/byids', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
      const j = await res.json();
      const byId = new Map((j.listings || []).map((l) => [l.id, l]));
      const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
      setNearListings(ordered);
      setImgMap((mp) => { const n = { ...mp }; ordered.forEach((l) => { if (l.image) n[l.id] = l.image; }); return n; });
    } catch { setNearListings([]); }
  };

  // Map tap-preview card (mirrors the desktop hover popup). The card is a link that
  // opens the listing in a NEW TAB.
  const popupHtml = (l, imgUrl) => {
    if (l.project) return projectPopupHtml(l, lang);
    const img = imgUrl
      ? `<img src="${imgUrl}" alt="" style="width:100%;height:118px;object-fit:cover;display:block" onerror="this.style.display='none'"/>`
      : `<div style="height:64px;display:flex;align-items:center;justify-content:center;background:repeating-linear-gradient(45deg,#EAE6DD,#EAE6DD 10px,#F4F1EA 10px,#F4F1EA 20px);font:600 10px 'IBM Plex Mono',monospace;color:rgba(17,17,17,.45)">${t.noImg}</div>`;
    return `<a href="/propiedad/${l.id}" target="_blank" rel="noopener noreferrer" style="display:block;width:210px;text-decoration:none;color:#111">
      ${img}
      <div style="padding:9px 11px 10px">
        <div style="font:700 15px 'Space Grotesk',sans-serif">${priceMain(l)}</div>
        ${priceSub(l) ? `<div style="font:500 11px 'Space Grotesk',sans-serif;color:rgba(17,17,17,.5)">${priceSub(l)}</div>` : ''}
        <div style="font:500 12px 'Space Grotesk',sans-serif;margin-top:2px">${title(l)}</div>
        <div style="font:400 11px 'Space Grotesk',sans-serif;color:rgba(17,17,17,.55);margin-top:1px">${meta(l)}</div>
        ${(l.sp || l.seller_photo) ? `<div style="display:flex;align-items:center;gap:6px;margin-top:6px"><img src="${String(l.sp || l.seller_photo).replace(/["<>]/g, '')}" alt="" style="width:20px;height:20px;border-radius:50%;object-fit:cover;border:1px solid rgba(17,17,17,.25)" onerror="this.parentNode.style.display='none'"/><span style="font:500 11px 'Space Grotesk',sans-serif;color:rgba(17,17,17,.55)">${X.ownerDirect}</span></div>` : ''}
      </div></a>`;
  };

  // When the previewed pin's image finishes loading, refresh the open preview card.
  useEffect(() => {
    imgMapRef.current = imgMap;
    const p = previewRef.current;
    if (p && infoRef.current && imgMap[p.id]) infoRef.current.setContent(popupHtml(p.l, imgMap[p.id]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgMap]);

  const Pill = ({ label, on, onClick }) => (
    <button onClick={onClick} className={`shrink-0 border-[1.5px] rounded-pill px-4 py-[9px] text-[14px] font-medium ${on ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/30 text-ink'}`}>{label}</button>
  );
  const Section = ({ children }) => <div className="font-mono text-[11px] tracking-[1px] text-ink/45 mt-[22px] mb-2.5 uppercase">{children}</div>;
  const sortShort = (SORTS.find((s) => s.k === sort) || SORTS[0])[`${['en', 'pt'].includes(lang) ? lang : 'es'}S`];

  return (
    // overflow-x-clip: nothing may make the page wider than the phone (a wider page
    // zooms out and pushes bottom-pinned bars off screen). Clip, not hidden — no scroll box.
    <div className="min-h-screen bg-paper flex flex-col overflow-x-clip">
      {/* Non-blocking geolocation toast (near-me can be toggled from the list view). */}
      {geoMsg && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[600] max-w-[90%] px-4 py-2.5 rounded-pill bg-ink text-paper text-[13px] font-medium shadow-hard text-center">{geoMsg}</div>
      )}
      {/* HEADER */}
      <div className="flex items-center justify-between gap-2 px-3 min-[400px]:px-4 py-2.5">
        <div className="flex flex-col gap-0.5 leading-none shrink-0">
          <Link href="/" className="text-[17px] min-[400px]:text-[20px] font-bold tracking-head whitespace-nowrap">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
        </div>
        <div className="flex items-center gap-1 min-[400px]:gap-1.5 shrink-0">
          <div className="flex items-center border-[1.5px] border-ink rounded-pill overflow-hidden text-[10px] min-[400px]:text-[11px] font-semibold">
            {['es', 'en', 'pt'].map((l) => <button key={l} onClick={() => setLang(l)} className={`px-1.5 min-[400px]:px-2 py-1.5 ${lang === l ? 'bg-ink text-paper' : 'text-ink'}`}>{l.toUpperCase()}</button>)}
          </div>
          <button onClick={openSell} className="bg-ink text-paper rounded-pill px-2.5 min-[400px]:px-3 py-[8px] text-[11.5px] min-[400px]:text-[12.5px] font-bold whitespace-nowrap">{X.cta}</button>
          <AuthButton compact />
        </div>
      </div>


      {/* SEARCH */}
      <div className="px-4 pb-3">
        <form role="search" onSubmit={onSearchSubmit} className="relative flex items-center bg-card border-[1.5px] border-ink/12 rounded-pill h-[54px] pl-[18px] pr-[5px]">
          <PlaceAutocomplete
            value={qInput}
            onChange={(v) => { setQInput(v); if (!v.trim() && (q || placeId)) applySearch(''); }}
            index={places.index} onNeedIndex={places.ensure} lang={lang} onPick={pickPlace} onText={applySearch}
            placeholder={X.searchPh} ariaLabel={X.searchPh}
            className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-ink placeholder:text-ink/45"
          />
          {qInput && <button type="button" onClick={clearSearch} aria-label={tr(lang, 'Borrar búsqueda', 'Clear search', 'Limpar busca')} className="w-9 h-11 flex-none flex items-center justify-center text-ink/30 text-[18px] leading-none touch-manipulation">✕</button>}
          <button type="submit" aria-label={searching ? tr(lang, 'Buscando…', 'Searching…', 'Buscando…') : tr(lang, 'Buscar', 'Search', 'Buscar')} disabled={searching} aria-busy={searching} className="w-11 h-11 flex-none rounded-pill bg-ink text-paper flex items-center justify-center text-[20px] touch-manipulation disabled:cursor-wait">{searching ? <SearchSpinner className="w-5 h-5" /> : <span aria-hidden="true">→</span>}</button>
        </form>
      </div>

      {/* EN VENTA / EN ALQUILER */}
      <div className="px-4 pb-3">
        <div className="flex bg-card border-[1.5px] border-ink rounded-pill p-1">
          {/* + Development projects (owner 2026-12-06: their own button, not a Type; the Type filter hides while on) */}
          {[['venta', X.forSale], ['alquiler', X.forRent]].map(([k, lb]) => (
            <button key={k} onClick={() => { if (isProjects) setTypeF('all'); setMode(k); }} className={`flex-1 text-center py-[11px] rounded-pill text-[15px] font-bold ${!isProjects && mode === k ? 'bg-ink text-paper' : 'text-ink'}`}>{lb}</button>
          ))}
          {(projectsOn || isProjects) && (
            <button onClick={() => { if (!isProjects) { track('projects_type_filter', { from: 'propiedades_button' }); setTypeF(PROJECTS_TYPE); } }} aria-pressed={isProjects}
              className={`flex-1 text-center py-[11px] rounded-pill text-[15px] font-bold whitespace-nowrap ${isProjects ? 'bg-ink text-paper' : 'text-ink'}`}>{tr(lang, 'Proyectos', 'Projects', 'Lançamentos')}</button>
          )}
        </div>
      </div>

      {/* FILTER ROW */}
      <div className="pb-3 overflow-x-auto no-scrollbar">
        <div className="flex gap-2 px-4 w-max">
          <button onClick={openFilters} className={`shrink-0 flex items-center gap-2 border-[1.5px] rounded-pill h-10 pl-4 ${activeCount ? 'bg-ink text-paper border-ink pr-2' : 'bg-card border-ink/30 text-ink pr-4'}`}>
            <SlidersIcon /><span className="text-[14px] font-bold">{X.filters}</span>
            {activeCount ? <span className="min-w-[20px] h-5 rounded-full bg-paper text-ink flex items-center justify-center px-[5px] font-mono text-[11px]">{activeCount}</span> : null}
          </button>
          {[(isProjects
            ? [moreTxt('stage', lang), more.stage !== 'all', more.stage !== 'all' ? optLabel(MORE_OPTIONS.stage.find((o) => o[0] === more.stage) || ['all', ''], lang) : moreTxt('stage', lang)]
            : [X.type, typeF !== 'all', typeF !== 'all' ? typePillLabel(typeF, lang) : X.type]), [X.price, priceF !== 'all', priceF !== 'all' ? (buckets.find((b) => b.k === priceF)?.l || X.price) : X.price], [X.beds, bedF !== 'all', bedF !== 'all' ? `${bedF}+` : X.beds]].map(([base, on, label], i) => (
            <button key={i} onClick={openFilters} className={`shrink-0 flex items-center gap-1.5 border-[1.5px] rounded-pill h-10 pl-4 pr-3 ${on ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/30 text-ink'}`}>
              <span className="text-[14px] font-medium">{label}</span><span className="text-[11px] opacity-70">▾</span>
            </button>
          ))}
        </div>
      </div>

      {/* RESULTS ROW — must fit a 360px phone: it used to run ~25px past the screen,
          which made the whole page wider than the phone (and pushed the pinned app
          bar below the bottom edge). Narrower controls under 400px; under 380px the
          sort button is just its icon; the count only shortens as a last resort. */}
      <div className="flex items-center gap-2.5 px-4 pb-3">
        <span className="font-mono text-[12.5px] text-ink/60 min-w-0 truncate">{nf(displayCount)} {X.propsWord}</span>
        <div className="ml-auto shrink-0 flex items-center gap-2">
          <div className="flex bg-ink rounded-pill p-[3px]">
            {[['list', X.list], ['map', X.map]].map(([k, lb]) => (
              <button key={k} onClick={() => setView(k)} className={`px-3 min-[400px]:px-4 py-[7px] rounded-pill text-[13px] font-bold ${view === k ? 'bg-paper text-ink' : 'text-paper'}`}>{lb}</button>
            ))}
          </div>
          <button onClick={() => setSortOpen(true)} aria-label={sortShort} className="flex items-center gap-1.5 border-[1.5px] border-ink/30 rounded-pill px-2.5 min-[400px]:px-3.5 h-9 text-[13px] font-medium text-ink"><span className="max-[379px]:hidden">{sortShort}</span><span className="text-[13px]" aria-hidden="true">⇅</span></button>
        </div>
      </div>

      {/* BODY */}
      {view === 'map' ? (
        // Distinct keys: React must not reuse the map's DOM node for the list view (Google's
        // map layers would stay inside it and cover the list, e.g. the "Show all" link).
        <div key="map-view" className="relative flex-1 min-h-0">
          <div ref={mapEl} className="absolute inset-0 z-0" />
          {/* "Near me" toggle — Google-style navigation triangle. Tap to lock the
              map on the user + show only nearby listings; tap again to reset.
              Selected state = filled ink. */}
          <button
            type="button" onClick={toggleNear} aria-pressed={nearMe} aria-label={X.nearMe} title={X.nearMe}
            className={`absolute bottom-[104px] right-4 z-[400] w-11 h-11 rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)] flex items-center justify-center active:translate-y-px ${nearMe ? 'bg-white text-ink ring-2 ring-ink' : 'bg-white text-[#3c4043]'}`}
          >
            {locating
              ? <span className="w-4 h-4 rounded-full border-2 border-current/20 border-t-current animate-spin" aria-hidden="true" />
              : <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" style={{ transform: 'rotate(45deg)' }} aria-hidden="true"><path d="M12 2 4.5 20.3l.7.7L12 18l6.8 3 .7-.7z" /></svg>}
          </button>
          {zoningOn && <ZoningMapToggle on={showZoning} onToggle={() => setShowZoning((v) => !v)} height={heightF} loading={zoningLoading} lang={lang} className="absolute top-3 right-3 z-[400]" />}
          <button onClick={() => setView('list')} className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[400] flex items-center gap-2 bg-ink text-paper rounded-pill py-3 px-5 text-[15px] font-medium">☰ {X.list}</button>
        </div>
      ) : (
        <div key="list-view" className="px-4 pb-8 flex flex-col gap-4">
          {area && !nearMe && (
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-ink/15 bg-card px-3.5 py-2.5 text-[13px]">
              <span className="font-medium text-ink/70">{X.inArea}</span>
              <button type="button" onClick={showAllArea} className="font-semibold underline text-ink" data-testid="m-area-show-all">{X.showAll}</button>
            </div>
          )}
          {displayRows.length === 0 && !loadingList && <div className="py-14 text-center font-mono text-[13px] text-ink/45">{area && !nearMe ? X.emptyArea : X.noResults}</div>}
          {displayRows.map((l) => (l.project ? (
            <ProjectSearchCardMobile key={l.id} l={l} lang={lang} onOpen={() => track('project_card_clicked', { project_id: l.id, from: 'propiedades_mobile' })} />
          ) : (
            <Link key={l.id} href={`/propiedad/${l.id}`} target="_blank" rel="noopener noreferrer" className={`block bg-card rounded-[18px] overflow-hidden ${l.verified ? 'border border-ink ring-[1.5px] ring-ink shadow-hard-sm' : 'border border-ink/12'}`}>
              <div className="relative h-[220px] cl-hatch">
                {imgMap[l.id] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={imgMap[l.id]} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <span className="absolute top-3 left-3 text-[12px] font-semibold bg-ink text-paper px-3 py-1.5 rounded-pill">{l.mode === 'alquiler' ? X.forRent : X.forSale}</span>
                <button
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(l.id, { mode: l.mode }); }}
                  aria-label="save"
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-paper/90 flex items-center justify-center text-[16px]"
                >{isSaved(l.id) ? '♥' : '♡'}</button>
              </div>
              <div className="relative px-4 pt-3.5 pb-4">
                {l.verified && <VerifiedTag lang={lang} className="absolute top-3.5 right-4 text-[10px] px-2.5 py-1" />}
                <div className="text-[24px] font-bold tracking-[-0.02em] pr-28">{priceMain(l)}</div>
                {priceSub(l) && <div className="text-[13px] font-medium text-ink/50">{priceSub(l)}</div>}
                <div className="text-[15px] font-bold mt-1.5 line-clamp-1">{title(l)}</div>
                <div className="text-[13px] text-ink/55 mt-0.5 line-clamp-1">{meta(l)}</div>
                
                {l.user_published && !l.newProject && (l.seller_photo
                  ? (
                    // The seller's approved profile photo inside the same chip (lib/sellerPhotos.js).
                    <span className="inline-flex items-center gap-1.5 mt-2.5 text-[12px] font-medium text-ink/60 border border-ink/20 rounded-pill pl-1 pr-3 py-1" data-testid="card-seller-photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={l.seller_photo} alt="" loading="lazy" width={20} height={20} className="w-5 h-5 rounded-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                      {X.ownerDirect}
                    </span>
                  )
                  : <span className="inline-block mt-2.5 text-[12px] font-medium text-ink/60 border border-ink/20 rounded-pill px-3 py-1">{X.ownerDirect}</span>)}
              </div>
            </Link>
          )))}
          {!nearMe && rows.length < count && (
            <button onClick={loadMore} className="self-center mt-1 px-6 py-2.5 rounded-pill bg-ink text-paper text-[13px] font-semibold">{X.loadMore}</button>
          )}
        </div>
      )}

      {/* SORT SHEET */}
      {/* APP BADGES — on the map: the last row of the screen (so it never covers it); on the
          list the site-wide bar (app/layout.js) is at the bottom. */}
      {view === 'map' && <StickyAppBadges placement="listings_phone" inline />}

      {sortOpen && (
        <div className="fixed inset-0 z-[500] bg-ink/40 flex items-end" onClick={() => setSortOpen(false)}>
          <div className="w-full bg-paper rounded-t-[24px] pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-center py-2.5"><div className="w-[42px] h-[5px] rounded-full bg-ink/12" /></div>
            <div className="font-mono text-[11px] tracking-[1px] text-ink/45 px-5 pb-1 uppercase">{X.sortBy}</div>
            {SORTS.map((s) => (
              <button key={s.k} onClick={() => { setSort(s.k); setSortOpen(false); }} className={`w-full flex items-center justify-between px-5 py-3.5 text-[15px] ${s.k === sort ? 'font-bold' : ''}`}>
                {s[lang] || s.es}{s.k === sort ? <span>✓</span> : null}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* FILTERS BOTTOM SHEET */}
      {filtersOpen && draft && (() => {
        const upd = (k) => (v) => setDraft((x) => ({ ...x, [k]: v }));
        const { typeF, priceF, bedF, barrioF, sellerF, heightF, more } = draft;
        const setTypeF = upd('typeF'), setPriceF = upd('priceF'), setBedF = upd('bedF'), setBarrioF = upd('barrioF'), setSellerF = upd('sellerF'), setHeightF = upd('heightF'), setMore = upd('more');
        const isProjects = typeF === PROJECTS_TYPE;
        const MoreRow = ({ k }) => <div className="flex flex-wrap gap-2.5">{MORE_OPTIONS[k].filter((o) => o[0] !== 'all').map((o) => <Pill key={o[0]} label={optLabel(o, lang)} on={more[k] === o[0]} onClick={() => setMore({ ...more, [k]: more[k] === o[0] ? 'all' : o[0] })} />)}</div>;
        const clearAll = () => setDraft({ typeF: isProjects ? PROJECTS_TYPE : 'all', priceF: 'all', bedF: 'all', barrioF: 'all', sellerF: 'all', heightF: 'all', more: { ...MORE_DEFAULTS } });
        const count = draftCount ?? liveCount;
        return (
        <div className="fixed inset-0 z-[500] bg-ink/40 flex items-end" onClick={closeFilters}>
          <div className="w-full bg-paper rounded-t-[24px] max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-center pt-2 pb-1"><div className="w-[42px] h-[5px] rounded-full bg-ink/12" /></div>
            <div className="flex items-center justify-between px-5 pb-1">
              <div className="text-[22px] font-bold">{X.filters}</div>
              <button onClick={closeFilters} className="border-[1.5px] border-ink/30 rounded-pill px-[18px] py-2 text-[14px] font-medium">{X.close}</button>
            </div>
            <div className="px-5 overflow-y-auto flex-1 pb-3">
              {isProjects && (<><Section>{moreTxt('stage', lang)}</Section><MoreRow k="stage" /></>)}
              {!isProjects && (<>
              <Section>{X.propType}</Section>
              <div className="flex flex-wrap gap-2.5">{TYPE_PILLS.map((tp) => <Pill key={tp.k} label={tp[lang] || tp.es} on={typeF === tp.k} onClick={() => setTypeF(typeF === tp.k ? 'all' : tp.k)} />)}</div>
              </>)}
              <Section>{X.priceUsd}</Section>
              <div className="flex flex-wrap gap-2.5">{buckets.map((b) => <Pill key={b.k} label={b.l} on={priceF === b.k} onClick={() => setPriceF(priceF === b.k ? 'all' : b.k)} />)}</div>
              <Section>{X.bedrooms}</Section>
              <div className="flex flex-wrap gap-2.5">{['1', '2', '3', '4'].map((b) => <Pill key={b} label={`${b}+`} on={bedF === b} onClick={() => setBedF(bedF === b ? 'all' : b)} />)}</div>
              {isProjects ? (
                <>
                  <Section>{moreTxt('delivery', lang)}</Section><MoreRow k="delivery" />
                </>
              ) : (
                <>
                  <Section>{moreTxt('verifiedQuick', lang)}</Section>
                  <div className="flex flex-wrap gap-2.5">
                    <Pill label={moreTxt('verified', lang)} on={more.verified} onClick={() => setMore({ ...more, verified: !more.verified })} />
                    <Pill label={moreTxt('photos', lang)} on={more.photos} onClick={() => setMore({ ...more, photos: !more.photos })} />
                  </div>
                  <Section>{moreTxt('baths', lang)}</Section><MoreRow k="baths" />
                  <Section>{moreTxt('parking', lang)}</Section><MoreRow k="parking" />
                  <Section>{moreTxt('size', lang)}</Section><MoreRow k="size" />
                  <Section>{moreTxt('days', lang)}</Section><MoreRow k="days" />
                </>
              )}
              {!isProjects && barrios.length > 0 && (<><Section>{X.barrio}</Section><div className="flex flex-wrap gap-2.5">{barrios.map((nb) => <Pill key={nb} label={nb} on={barrioF === nb} onClick={() => setBarrioF(barrioF === nb ? 'all' : nb)} />)}</div></>)}
              {zoningOn && !isProjects && (
                <>
                  <Section>{tr(lang, 'Zonificación · Asunción', 'Zoning · Asunción', 'Zoneamento · Asunción')}</Section>
                  <div className="flex flex-wrap gap-2.5">{CATEGORIES.filter((c) => c.id !== 'otro').map((c) => <Pill key={c.id} label={c[lang] || c.es} on={heightF === c.id} onClick={() => setHeightF(heightF === c.id ? 'all' : c.id)} />)}</div>
                </>
              )}
              {!isProjects && <Section>{X.listedBy}</Section>}
              {!isProjects && <div className="flex flex-wrap gap-2.5">
                <Pill label={X.ownerDirect} on={sellerF === 'owner'} onClick={() => setSellerF(sellerF === 'owner' ? 'all' : 'owner')} />
                <Pill label={X.agent} on={sellerF === 'agent'} onClick={() => setSellerF(sellerF === 'agent' ? 'all' : 'agent')} />
              </div>}
            </div>
            <div className="flex gap-3 p-5 pb-8 border-t border-ink/8">
              <button onClick={clearAll} className="flex-1 py-3.5 rounded-pill border-[1.5px] border-ink text-[15px] font-medium">{X.clearAll}</button>
              <button onClick={applyFilters} className="flex-[2] py-3.5 rounded-pill bg-ink text-paper text-[15px] font-bold shadow-hard-soft">{X.show} {nf(count)} {X.propsWord}</button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}

// Server-side listings loader for the buyer marketplace. Reads BUILDINGS only
// (land excluded) from the Casa Libre AiroBase DB, attaches images (served via the
// /api/media proxy) and the live USD/Gs conversion.
import 'server-only';
import { trashView } from './listingTrash';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { select, selectWithCount } from './db';
import { buildingsParts, isLandType } from './land';
import { NOT_DEV_UNIT } from './devpack/scope';
import { getUsdToPyg, getFxMeta } from './fx';
import { dualPrice } from './money';
import { isCompleteListing } from './completeness';
import { COUNTRY } from './country';
import { looseFor, hideUnverified } from './unverified';
import { zoningEnabled, zoningFromRow, ZONING_COLUMNS } from './zoning/categories';
import { attachSellerPhotos, attachSellerPhoto } from './sellerPhotos';
import { NO_PHOTO_URL } from './noPhoto';
import { loadPaidConfig } from './listingQuota';
import { freeUntil } from './paidListings';
export { isCompleteListing };

// Looser rule (lib/unverified.js): a listing is held back only for missing contact or
// location; any other field that fails the checks is blanked by shape() and shown
// as "Contact seller for …".
const GATE = { loose: looseFor(COUNTRY.code) };
const isShown = (l) => isCompleteListing(l, GATE);
const HIDDEN_STATUS = new Set(['payment_pending', 'expired', 'scanning', 'rejected', 'duplicate_review', 'deleted']);
// The "this listing is on us" gift on a listing waiting for payment (lib/automations/paymentFollowup.js).
const giftView = (g) => (g?.offered_at ? { open: !g.claimed_at && Date.parse(g.expires_at || 0) > Date.now(), expires_at: g.expires_at || null, claimed: !!g.claimed_at } : null);

// The per-property short_code (for the short WhatsApp /s/<code> link) currently
// exists only on the Paraguay DB. Selecting a missing column 400s the whole
// fetch, so include it ONLY for PY; BO/UY fall back to the UUID-embed link until
// their DBs get the column too.
const HAS_SHORT_CODE = COUNTRY.code === 'py';
const SELECT = [
  'id,slug,address,city,neighborhood,province,price,currency,listing_type,property_type',
  'bedrooms,bathrooms,floor_area,covered_area,land_area,parking_spaces,latitude,longitude',
  'description,features,feature_image_url,external_url,contact_name,contact_phone,created_at,first_scraped_at,source_id,promotion_plan,promotion_expires_at' + (HAS_SHORT_CODE ? ',short_code' : ''),
  'property_images(storage_url,is_feature,position)',
].join(',');

// Trimmed projection for the marketplace list/map/filters. It ships everything
// the cards, client-side filters and map need — but drops the heavy per-listing
// image ARRAY (the property_images join, ~16 urls/listing), description,
// features and contact_name, which the marketplace never reads. That per-listing
// weight is the bulk of the ~6MB page at a few thousand listings. shape() falls
// back to feature_image_url for the card image when the array isn't fetched.
// contact_phone is kept because the completeness gate (isCompleteListing) checks it.
const LIGHT_SELECT = [
  'id,slug,address,city,neighborhood,province,price,currency,listing_type,property_type',
  'bedrooms,bathrooms,floor_area,covered_area,land_area,parking_spaces,latitude,longitude',
  'created_at,first_scraped_at,source_id,contact_phone,promotion_plan,promotion_expires_at',
].join(',');

// Feature images for a set of ids — fetched lazily by the marketplace only for
// the cards/popups actually on screen, so the ~6MB "every image url up front"
// cost is removed from the initial page. Returns { [id]: url }.
// Zoning columns only exist after migration 007 → only selected when ZONING_ENABLED=1.
const withZoning = (sel) => (zoningEnabled() ? `${sel},${ZONING_COLUMNS}` : sel);

export async function getListingImages(ids) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) return {};
  const inList = list.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
  const q = [
    'select=id,feature_image_url',
    `id=in.(${inList})`,
    'feature_image_url=not.is.null',
    `limit=${list.length}`,
  ].join('&');
  let rows = [], ok = true;
  try { ({ rows } = await selectWithCount('properties', q)); } catch { rows = []; ok = false; }
  const out = {};
  for (const r of rows) if (r.feature_image_url) out[r.id] = r.feature_image_url;
  // Listings without a photo get the "Todavía no tengo foto" placeholder (lib/noPhoto.js).
  // Only when the lookup worked, so a DB blip never paints every card with it.
  if (ok) for (const id of list) if (!out[id]) out[id] = NO_PHOTO_URL;
  return out;
}

// Features can arrive as plain strings OR as objects (e.g. RE/MAX GryphTech:
// { FeatureID, FeatureName, GroupingName }). Coerce every entry to a label
// string so nothing renders an object as a React child (React error #31).
function featureLabel(f) {
  if (f == null) return null;
  if (typeof f === 'string') return f.trim() || null;
  if (typeof f === 'object') return (f.FeatureName || f.featureName || f.name || f.label || f.feature || f.Name || f.value || '').toString().trim() || null;
  return String(f);
}

function shape(r, rate) {
  const l = shapeRow(r, rate);
  return GATE.loose ? hideUnverified(l) : l;
}

const hasImageCols = (r) => 'feature_image_url' in r || 'property_images' in r;

function shapeRow(r, rate) {
  const imgs = (r.property_images || [])
    .slice()
    .sort((a, b) => (b.is_feature - a.is_feature) || (a.position - b.position))
    .map((x) => x.storage_url)
    .filter(Boolean);
  const m = dualPrice(r.price, r.currency, rate);
  const num = (v) => (v == null ? null : Number(v));
  return {
    id: r.id, slug: r.slug,
    lat: num(r.latitude), lng: num(r.longitude),
    mode: r.listing_type === 'rent' ? 'alquiler' : 'venta',
    price: num(r.price), currency: r.currency, usd: m.usd, pyg: m.pyg,
    type: r.property_type || null,
    city: r.city || null, neighborhood: r.neighborhood || null, province: r.province || null,
    address: r.address || null,
    beds: num(r.bedrooms), baths: num(r.bathrooms), parking: num(r.parking_spaces),
    area: num(r.covered_area) || num(r.floor_area) || num(r.land_area) || null,
    covered: num(r.covered_area) || num(r.floor_area) || null,
    lot: num(r.land_area) || null,
    created_at: r.created_at || null,
    // When WE first scraped/listed it into the Casa Libre ecosystem — the basis
    // for the "N days on Casa Libre" badge. created_at is unreliable for some
    // sources (e.g. Habitamia carries the source's original date, 2015-01-01).
    first_scraped_at: r.first_scraped_at || r.created_at || null,
    // No photo yet → the "Todavía no tengo foto" mascot placeholder (lib/noPhoto.js);
    // no_photo marks it for the home strip, JSON-LD and analytics.
    // (Only when the row was read with its image columns — the light marketplace read isn't.)
    image: imgs[0] || r.feature_image_url || (hasImageCols(r) ? NO_PHOTO_URL : null),
    images: imgs.length ? imgs : (r.feature_image_url ? [r.feature_image_url] : (hasImageCols(r) ? [NO_PHOTO_URL] : [])),
    no_photo: hasImageCols(r) && !(imgs[0] || r.feature_image_url),
    description: r.description || null,
    features: Array.isArray(r.features) ? r.features.map(featureLabel).filter(Boolean) : [],
    external_url: r.external_url || null,
    short_code: r.short_code || null,
    zoning: zoningFromRow(r),   // { code, category, maxFloors, source } — zoned cities only (lib/zoning)   // powers the short WhatsApp /s/<code> link (PY)
    contact_name: r.contact_name || null,
    contact_phone: r.contact_phone || null,
    // User-published listings (no source) may show the owner's own name; scraped
    // ones must NOT reveal the competitor source/agency in the public contact card.
    user_published: !r.source_id,
    // Paid promotion — live only while the 30-day window is open. Both plans are
    // "verified"; only the 'home' plan also shows on the landing page.
    ...promoFields(r),
  };
}

// Derive the client-facing promotion flags from the raw promotion_* columns.
function promoFields(r) {
  const promoted = !!(r.promotion_plan && r.promotion_expires_at && new Date(r.promotion_expires_at) > new Date());
  const plan = promoted ? r.promotion_plan : null;
  return {
    verified: promoted,                 // both 'verified' and 'home' show the Verified badge
    plan,                               // 'verified' | 'home' | null
    onHome: plan === 'home',            // only the landing plan appears on the home page
    highlighted: promoted,              // legacy alias (ring styling); kept so nothing breaks
    promotion_expires_at: promoted ? r.promotion_expires_at : null,
  };
}

// The completeness gate now lives in ./completeness (shared with the recompute
// script); imported + re-exported above.

// Buildings for the marketplace (land excluded). Newest first.
export async function getListings({ limit = 400, light = false, withImage = false, mode, promoted = false, site = false } = {}) {
  // site = the website's marketplace set (lib/marketplace.js baseParts): every complete active listing,
  // land and farms included (is_complete is set by the same gate) — the app's v2 feed (owner 2026-12-06:
  // "on the website there are 5000+ properties but on the mobile app less than 3000").
  const parts = site ? [
    `select=${withZoning(LIGHT_SELECT + (withImage ? ',feature_image_url' : ''))}`,
    'is_complete=eq.true',
    'admin_status=eq.active',
    ...(mode === 'venta' ? ['listing_type=neq.rent'] : mode === 'alquiler' ? ['listing_type=eq.rent'] : []),
    'order=created_at.desc',
    `limit=${limit}`,
  ] : [
    // withImage adds just the card cover url to the light projection (mobile slim feed).
    `select=${withZoning(light ? LIGHT_SELECT + (withImage ? ',feature_image_url' : '') : SELECT)}`,
    'admin_status=eq.active',
    // Pre-filter the two highest-impact completeness checks at the DB so the
    // limited fetch returns complete rows; isCompleteListing() then refines
    // (price floors, attribute caps, mode-swaps, area). See the gate above.
    'contact_phone=not.is.null',
    ...(GATE.loose ? [] : ['price=gt.0']),   // Paraguay shows a missing price as "Contact seller for price"
    // Optional operation filter — when set, BOTH the fetched rows and the exact
    // count (count=exact) reflect just that mode, so totalCount is per-mode
    // accurate. Default (undefined) = no filter → all existing callers unchanged.
    ...(mode === 'venta' ? ['listing_type=neq.rent'] : mode === 'alquiler' ? ['listing_type=eq.rent'] : []),
    // promoted = only listings with a live paid/gifted promotion (home strip).
    ...(promoted ? ['promotion_plan=not.is.null', `promotion_expires_at=gt.${encodeURIComponent(new Date().toISOString())}`] : []),
    // Normal order (newest first). Promotions no longer float to the top — a
    // "verified" listing keeps its natural relevance position; the paid value is the
    // Verified badge + the map star (and, for 'home', a spot on the landing page).
    'order=created_at.desc',
    `limit=${limit}`,
    ...buildingsParts(),
    NOT_DEV_UNIT,   // development units only via Developments
  ];
  // Retry a few times so a momentary network blip doesn't render an empty
  // marketplace (it would otherwise silently fall back to zero listings).
  let rows = [], count = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { ({ rows, count } = await selectWithCount('properties', parts.join('&'))); break; }
    catch (e) {
      if (attempt === 3) { rows = []; count = 0; }
      else await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  const fx = await getFxMeta();
  const rate = fx.rate;
  // Only complete deals reach the buyer portal; `count` is the loaded/complete
  // set, `totalCount` is the exact active-inventory total from the DB (uncapped,
  // via count=exact) — shown as the real "N propiedades" instead of the load cap.
  // site: is_complete already IS the gate (the website shows exactly these rows)
  const complete = site ? rows.map((r) => shape(r, rate)) : rows.map((r) => shape(r, rate)).filter(isShown);
  return { rate, rateSource: fx.source, rateDate: fx.updated, count: complete.length, totalCount: count || complete.length, listings: complete };
}

// Exact count of marketplace-visible (complete) buildings — the SAME set the
// marketplace list shows, so the homepage "active listings" stat matches it.
// Applies the full completeness gate (not just the SQL pre-filter), but stays
// light by selecting only the columns the gate needs (no image join).
export async function getActiveCount() {
  // Exact, uncapped total via count=exact (Content-Range) — no row fetch, so it
  // is cheap AND reflects the real active inventory (not an 8k/5k cap).
  const parts = [
    'select=id',
    'admin_status=eq.active',
    'contact_phone=not.is.null',
    ...(GATE.loose ? [] : ['price=gt.0']),   // Paraguay shows a missing price as "Contact seller for price"
    'limit=1',
    ...buildingsParts(),
    NOT_DEV_UNIT,   // development units only via Developments
  ];
  try {
    const { count } = await selectWithCount('properties', parts.join('&'));
    return count || 0;
  } catch { return 0; }
}

// ── Cached loaders ───────────────────────────────────────────────────────────
// The heavy marketplace/landing fetches run at most once per revalidate window
// (shared across all requests) instead of on every navigation — this is what
// makes clicking Buy/Rent feel instant instead of re-fetching thousands of rows.
// Marketplace browse/map set. Slimmed to ONLY the fields the list/map/filters
// read (feature images are lazy-loaded by id), which keeps the cached result
// well under Next's 2MB data-cache limit AND shrinks the payload the client
// downloads/hydrates — the two things that made Buy/Rent feel slow. The real
// inventory total rides along as totalCount.
const slimForMarketplace = (l) => ({
  id: l.id, lat: l.lat, lng: l.lng, mode: l.mode, usd: l.usd, pyg: l.pyg,
  type: l.type, city: l.city, neighborhood: l.neighborhood, address: l.address,
  province: l.province, beds: l.beds, baths: l.baths, parking: l.parking,
  area: l.area, user_published: l.user_published,
  highlighted: l.highlighted, verified: l.verified, plan: l.plan, onHome: l.onHome,
  unverified: l.unverified,   // fields shown as "Contact seller for …" (lib/unverified.js)
});
export const getMarketplaceListings = unstable_cache(
  async () => {
    const r = await getListings({ limit: 5000, light: true });
    return { rate: r.rate, rateSource: r.rateSource, rateDate: r.rateDate, totalCount: r.totalCount, listings: r.listings.map(slimForMarketplace) };
  },
  ['cl-marketplace-listings-v2'],
  { revalidate: 300, tags: ['listings'] },
);
// Mobile app browse/map set (slim feed). The app loads the WHOLE catalog once and
// filters it on-device to the visible map area, so this ships only card/map/filter
// fields + the cover url — never contact_phone/contact_name, description, features,
// the image array or external_url (those stay behind /api/mobile/listing/[id]).
// That keeps the anti-scraping hardening intact: the full-detail feed stays at 600.
const slimForMobile = (l) => ({
  id: l.id, lat: l.lat, lng: l.lng, mode: l.mode, usd: l.usd, pyg: l.pyg, price: l.price, currency: l.currency,
  type: l.type, city: l.city, neighborhood: l.neighborhood, province: l.province, address: l.address,
  beds: l.beds, baths: l.baths, parking: l.parking, area: l.area, covered: l.covered, lot: l.lot,
  image: l.image, no_photo: l.no_photo || false, verified: l.verified, plan: l.plan, created_at: l.created_at,
  // the app's More filters (website lib/marketplace.js moreFilterParts): Listed = first on Casa Libre; Listed by = owner/agency
  listed: l.first_scraped_at || l.created_at || null, owner: !!l.user_published,
  zc: l.zoning ? l.zoning.category : null,   // zoning category for the app's height filter
});
export const getMobileSlimListings = unstable_cache(
  async (mode) => {
    const r = await getListings({ limit: 5000, light: true, withImage: true, mode });
    // The app doesn't show "Contact seller for …" yet, so listings with a field we
    // couldn't verify stay website-only for now.
    return { rate: r.rate, totalCount: r.totalCount, listings: r.listings.filter((l) => !l.unverified).map(slimForMobile) };
  },
  ['cl-mobile-slim-listings-v1'],
  { revalidate: 300, tags: ['listings'] },
);
// v2 app feed: the SAME listings as the website (land + farms + "Contact seller for price"). Each row
// carries `unverified` (the fields to show as "Contact seller for …", their values already blanked)
// and `land`. Old app builds keep the v1 feed above (they can't show a missing price).
// In memory for 5 min (not unstable_cache: the ~3 MB result is over Next's 2 MB data-cache limit, so it
// was never cached and every app open re-read ~5,400 rows). Concurrent callers share one load.
const V2_TTL = 5 * 60 * 1000;
const v2Memo = new Map();   // mode → { at, promise }
async function loadMobileV2(mode) {
  const r = await getListings({ limit: 9000, light: true, withImage: true, mode, site: true });
  return {
    rate: r.rate, totalCount: r.totalCount,
    listings: r.listings.map((l) => ({ ...slimForMobile(l), ...(l.unverified ? { unverified: l.unverified } : {}), ...(isLandType(l.type) ? { land: true } : {}) })),
  };
}
export function getMobileSlimListingsV2(mode) {
  const k = mode || 'all';
  const hit = v2Memo.get(k);
  if (hit && Date.now() - hit.at < V2_TTL) return hit.promise;
  const load = loadMobileV2(mode);
  const keep = (v) => { if (v.listings.length) v2Memo.set(k, { at: Date.now(), promise: Promise.resolve(v) }); };
  if (hit) {
    // stale: keep serving the previous result; one refresh at a time (the entry counts as fresh meanwhile)
    v2Memo.set(k, { at: Date.now(), promise: hit.promise });
    load.then(keep).catch(() => { v2Memo.set(k, { at: 0, promise: hit.promise }); });
    return hit.promise;
  }
  // first load: callers share it; a failure or an empty result (DB blip) is not kept
  v2Memo.set(k, { at: Date.now(), promise: load });
  load.then((v) => (v.listings.length ? keep(v) : v2Memo.delete(k))).catch(() => v2Memo.delete(k));
  return load;
}
export const getLandingListings = unstable_cache(
  async () => getListings({ limit: 120 }),
  ['cl-landing-listings-v1'],
  { revalidate: 300, tags: ['listings'] },
);
// Every listing with a live promotion (Verified or Landing), however old — the home
// strip puts these first. The newest-120 landing fetch can miss older ones.
export const getPromotedListings = unstable_cache(
  async () => getListings({ limit: 200, promoted: true }),
  ['cl-promoted-listings-v1'],
  { revalidate: 300, tags: ['listings'] },
);
// Listings currently on a FREE first-listing gift (automation_runs gifted/reminded).
// The home strip shows paid Landing listings first and these only in leftover slots.
// Before migration 005 is applied the table doesn't exist → no free listings.
export async function getFreeHomeIdsRaw() {
  try {
    const rows = await select('automation_runs', 'select=property_id&status=in.(gifted,reminded)&limit=1000');
    return (rows || []).map((r) => String(r.property_id)).filter(Boolean);
  } catch { return []; }
}
export const getFreeHomeIds = unstable_cache(getFreeHomeIdsRaw, ['cl-free-home-ids-v1'], { revalidate: 300, tags: ['listings'] });

export const getActiveCountCached = unstable_cache(
  async () => getActiveCount(),
  ['cl-active-count-v1'],
  { revalidate: 600, tags: ['listings'] },
);

// Hydrate a set of property ids into shaped listings, preserving the id order.
export async function getListingsByIds(ids) {
  const rate = await getUsdToPyg();
  if (!ids || !ids.length) return { rate, listings: [] };
  const inList = ids.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',');
  const parts = [`select=${withZoning(SELECT)}`, `id=in.(${inList})`, `limit=${ids.length}`];
  let rows = [];
  try { rows = await select('properties', parts.join('&')); } catch { rows = []; }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const listings = ids.map((id) => byId.get(id)).filter(Boolean).map((r) => shape(r, rate)).filter(isShown);
  // The owner's approved profile photo (lib/sellerPhotos.js), when they have one.
  return { rate, listings: await attachSellerPhotos(listings) };
}

// All listings a user has published (any status), newest first. Carries the
// promotion state so the dashboard can show a Verified badge / days-left / renew.
export async function getUserListings(userId) {
  const rate = await getUsdToPyg();
  if (!userId) return { rate, listings: [] };
  const parts = [`select=${withZoning(SELECT)},admin_status,status,raw_data,created_at`, `created_by=eq.${encodeURIComponent(userId)}`, 'order=created_at.desc', 'limit=300'];
  let rows = [];
  try { rows = await select('properties', parts.join('&')); } catch { rows = []; }
  // FREE listings end too, `days` after they were published (lib/paidListings.js freeUntil) —
  // only while the paywall is on (otherwise nothing ends and nothing can be paid).
  const cfg = rows.length ? await loadPaidConfig(select) : null;
  const listings = rows.map((r) => ({
    ...shape(r, rate),
    admin_status: r.admin_status || null,
    created_at: r.created_at || null,
    // AI photo check (lib/listingScan.js): 'scanning' | 'rejected' | null, and which photos failed.
    scan: r.status === 'scanning' || r.status === 'rejected' ? r.status : null,
    // Paid listings (lib/paidListings.js): waiting for the payment / ended, and the paid window.
    payState: r.status === 'payment_pending' || r.status === 'expired' ? r.status : null,
    // Held as a possible duplicate of another of their listings (lib/duplicateCheck.js).
    review: r.status === 'duplicate_review' ? 'duplicate' : null,
    paid: r.raw_data?.paid_listing ? { state: r.raw_data.paid_listing.state || null, until: r.raw_data.paid_listing.until || null, price_cents: r.raw_data.paid_listing.price_cents || null, gift: giftView(r.raw_data.paid_listing.gift) } : null,
    freeUntil: cfg?.enabled && !r.raw_data?.paid_listing?.until ? (r.raw_data?.free_listing?.until || freeUntil({ ...r, created_by: userId }, cfg)) : null,
    // Deleted by the owner, recoverable (lib/listingTrash.js) — the dashboard's "Eliminadas" tab.
    trash: trashView(r),
    rejectedPhotos: r.status === 'rejected' ? (r.raw_data?.moderation?.photos || []).filter((x) => x.verdict === 'fail').map(({ position, url, category }) => ({ position, url, category })) : [],
    // shape() already yields verified/plan/onHome/highlighted/promotion_expires_at.
  }));
  return { rate, listings };
}

// A single building by slug (detail page).
async function getListingRaw(idOrSlug) {
  const key = String(idOrSlug || '');
  // Public URLs carry our internal uuid; old source-based slugs still resolve (fallback).
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
  const parts = [`select=${withZoning(SELECT)},status,admin_status,is_delisted`, `${isUuid ? 'id' : 'slug'}=eq.${encodeURIComponent(key)}`, 'limit=1'];
  let rows = [];
  try { rows = await select('properties', parts.join('&')); } catch { rows = []; }
  if (!rows.length) return null;
  // A user listing that isn't on the site yet / any more is not viewable by its link either:
  // waiting for its payment or ended (paid listings), or its photos are being checked /
  // were rejected by the AI check, or held as a possible duplicate.
  if (HIDDEN_STATUS.has(rows[0].status)) return null;
  // Switched off by an admin (admin_status not 'active', e.g. a source that asked to be removed —
  // Habitamia, Nov 23) or gone from its source (is_delisted): not viewable by an old link either,
  // exactly like the lists, the map and the app feed (admin_status=eq.active).
  if ((rows[0].admin_status && rows[0].admin_status !== 'active') || rows[0].is_delisted === true) return null;
  const rate = await getUsdToPyg();
  // Incomplete deals are never publicly viewable (direct-URL access 404s).
  const l = shape(rows[0], rate);
  return isShown(l) ? l : null;
}

// One listing, cached 60 s across requests (dropped on any listings change via the
// 'listings' tag) and de-duplicated within a request — the property page calls it
// from both generateMetadata and the page body. Keeps an ad-traffic spike on popular
// listings off the database.
const getListingCached = unstable_cache(getListingRaw, ['cl-listing-v1'], { revalidate: 60, tags: ['listings'] });
// The seller's approved profile photo is attached after the cache (lib/sellerPhotos.js), so an
// approval or removal shows within seconds instead of after the 60 s listing cache.
export const getListing = cache(async (idOrSlug) => attachSellerPhoto(await getListingCached(String(idOrSlug || ''))));

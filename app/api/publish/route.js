// POST /api/publish — saves a user-submitted listing (origin=user), uploads its photos
// to B2 and links them via property_images, then answers at once. The listing starts
// as status 'scanning' (admin_status inactive — not on the site): the AI photo check
// runs in the background (lib/listingScan.js) and publishes it, or rejects it, without
// the seller waiting. A listing without photos is published straight away.
// Multipart/form-data.
import { cleanPinSource } from '@/lib/pinLocate';
import { NextResponse } from 'next/server';
import { insert, update } from '@/lib/db';
import * as dbApi from '@/lib/db';
import { saveListingPhoneToProfile } from '@/lib/profilePhone';
import { deleteDraft, getDraft, draftPhotoKeys, orderedPhotoSources } from '@/lib/drafts';
import { ownerFolders, draftPhotoBytes, removeDraftPhotos } from '@/lib/draftPhotos';
import { claimGuestDrafts } from '@/lib/guestDrafts';
import { zoneCanonical, dedupeKey } from '@/lib/dedupe';
import { put } from '@/lib/b2';
import { stampLogo } from '@/lib/stampLogo';
import { rawStoreType } from '@/lib/heicPhoto';
import { readableImage } from '@/lib/heicConvert';
import { getSession } from '@/lib/auth';
import { startListingScan, publishListing, listingRef } from '@/lib/listingScan';
import { SCAN_STATUS } from '@/lib/scanVerdict';
import { COUNTRY } from '@/lib/country';
import { genShortCode } from '@/lib/shortcode';
import { getClientIP } from '@/lib/ip';
import { agreed, agreementRecord } from '@/lib/listingAgreement';
import { makeSignals } from '@/lib/samePerson';
import { listingQuota } from '@/lib/listingQuota';
import { takeCredit, attachCredit, releaseCredit, creditRecord } from '@/lib/listingCredits';
import { usd } from '@/lib/paidListings';
import { localPrice } from '@/lib/localPrice';
import { stripe } from '@/lib/stripe';
import { LISTING_STATUS } from '@/lib/listingPayments';
import { dHash } from '@/lib/photoHash';
import { getBytes } from '@/lib/b2';
import { findDuplicateOf, DUPLICATE_STATUS } from '@/lib/duplicateCheck';
import { holdInQuarantine } from '@/lib/listingScan';
import { sendDuplicateNotice } from '@/lib/duplicateNotice';
import { readListingFields } from '@/lib/listingFields';
import { geocode } from '@/lib/geocodeListing';
import { markListed } from '@/lib/userTypeStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Property types: lib/propertyTypeOptions.js (same list as the marketplace filter;
// older forms and the app send 'departamento' for an apartment).

const slugify = (s) =>
  String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 40);


export async function POST(req) {
  // Require login so every published deal has a known owner.
  const session = getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let form;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: 'invalid_form' }, { status: 400 }); }

  const get = (k) => { const v = form.get(k); return v == null ? '' : String(v).trim(); };
  // Every field, read and checked the same way as an edit (lib/listingFields.js): type,
  // street address, price + floors, area range, rooms, the WhatsApp proof (web form only).
  const fields = await readListingFields(get, session);
  if (fields.error) return NextResponse.json({ error: fields.error }, { status: fields.status });
  const { mode, ptype, property_type, isLand, neighborhood, city, price, currency, price_usd, entered, area, description,
    contactName, contactPhone, sellerType, street, bedrooms, bathrooms } = fields.v;
  const hasCoords = !!fields.v.coords;
  const latIn = fields.v.coords?.lat;
  const lngIn = fields.v.coords?.lng;
  // where the pin came from (lib/pinLocate.js): google | owner (placed on the map) | approx;
  // no position from the form → the server looks it up (OpenStreetMap) → approx
  const pinSource = hasCoords ? (cleanPinSource(get('pin_source')) || 'google') : 'approx';

  // The photos, read once: in the seller's order (photo_order) — photos already uploaded
  // to their draft (reused from storage, never sent again) and/or new files. Clients
  // without photo_order (the app, older pages) send files only.
  const files = form.getAll('photos').filter((f) => f && typeof f.arrayBuffer === 'function' && f.size > 0).slice(0, 20);
  let order = null;
  try { order = JSON.parse(get('photo_order') || 'null'); } catch { order = null; }
  const sources = Array.isArray(order) ? orderedPhotoSources(order, files.length, ownerFolders(session)) : files.map((_, i) => ({ file: i }));
  const raws = await Promise.all(sources.map(async (src) => {
    try {
      const f = src.file != null ? files[src.file] : null;
      const b = f ? Buffer.from(await f.arrayBuffer()) : await draftPhotoBytes(src.key);
      return b ? await readableImage(b) : null;   // iPhone HEIC → JPEG (lib/heicConvert.js)
    } catch { return null; }
  }));
  const photoHashes = await Promise.all(raws.map((b) => (b ? dHash(b).catch(() => null) : null)));

  // Same property listed twice by this account (lib/duplicateCheck.js): every detail
  // exactly the same AND half or more of the photos the same → the new copy is held
  // ('duplicate_review', not on the site, no payment, no photo check) and the owner is
  // emailed now. On while the "same property listed twice" automation is on.
  const [dupAuto] = await dbApi.select('automations', 'select=id,enabled,template_id&id=eq.duplicate_listings&limit=1').catch(() => []);
  const dup = dupAuto?.enabled ? await findDuplicateOf({
    select: dbApi.select, uid: session.uid, newHashes: photoHashes,
    newRow: { listing_type: mode === 'alquiler' ? 'rent' : 'sale', property_type, price, currency, neighborhood, city, [isLand ? 'land_area' : 'covered_area']: area, description: description || null, contact_phone: contactPhone },
    photoHashesOf: async (p) => {
      if (Array.isArray(p.raw_data?.photo_hashes) && p.raw_data.photo_hashes.length) return p.raw_data.photo_hashes;
      const imgs = await dbApi.select('property_images', `select=storage_key&property_id=eq.${encodeURIComponent(p.id)}&order=position.asc&limit=20`);
      return Promise.all(imgs.map(async (im) => { try { return await dHash(await getBytes(im.storage_key)); } catch { return null; } }));
    },
  }).catch(() => null) : null;

  // Free listings per month (lib/paidListings.js, set in the admin): past the free ones,
  // the listing is SAVED as 'payment_pending' (not on the site, no photo check yet) and
  // the wizard asks for the payment; paying starts the photo check
  // (/api/listing-payment). One person with several emails shares one quota
  // (lib/samePerson.js) — the signals are kept on every listing for that. A held
  // duplicate is never charged.
  const signals = makeSignals({ deviceId: get('device_id') || req.cookies?.get?.('cl_did')?.value, fp: get('device_fp'), ip: getClientIP(req) });
  const quota = stripe && !dup ? await listingQuota(dbApi, { uid: session.uid, signals, phone: contactPhone, phonePrefix: COUNTRY.phonePrefix, countryCode: COUNTRY.code }).catch(() => null) : null;
  let payFirst = !!quota?.paymentRequired;
  // The month's free listings are used up but the account has a gift credit (the selected offer /
  // the completed-profile bonus — lib/listingCredits.js) → this listing spends it, free.
  let credit = null;
  if (quota?.enabled && !payFirst && quota.useCredit) {
    credit = await takeCredit(dbApi, { userId: session.uid }).catch(() => null);
    if (!credit) payFirst = true;   // spent a moment ago by another publish
  }

  const slug = `${slugify(`${property_type}-${neighborhood}`) || 'propiedad'}-${Date.now().toString(36)}`;
  // Geocode runs in PARALLEL with the DB insert + photo uploads below (it's the
  // slowest external call), and its result is patched onto the row once ready — so
  // it no longer blocks publish start-to-finish.
  const geocodePromise = hasCoords ? Promise.resolve({ lat: latIn, lng: lngIn }) : geocode(neighborhood, city, street).catch(() => null);

  const row = {
    slug,
    property_type,
    listing_type: mode === 'alquiler' ? 'rent' : 'sale',
    price,
    currency,
    price_usd,
    price_period: mode === 'alquiler' ? 'monthly' : null,
    address: street || neighborhood,
    neighborhood,
    bedrooms,
    bathrooms,
    city,
    province: COUNTRY.defaultProvince,
    country: COUNTRY.name,
    [isLand ? 'land_area' : 'covered_area']: area,
    description: description || null,
    contact_name: contactName,
    contact_phone: contactPhone,
    latitude: null,   // patched after geocodePromise resolves
    longitude: null,
    status: dup ? DUPLICATE_STATUS : payFirst ? LISTING_STATUS.pending : SCAN_STATUS.scanning,   // the photo check publishes it (lib/listingScan.js)
    admin_status: 'inactive',
    property_status: 'available',
    is_complete: true, // passed the form's completeness validation → searchable immediately
    origin: 'user',
    // Short WhatsApp-link code (PY only — the column exists on the PY DB).
    ...(COUNTRY.code === 'py' ? { short_code: genShortCode() } : {}),
    seller_type: sellerType,
    is_delisted: false,
    created_by: session.uid,   // who published this deal
    posted_by: session.uid,
    raw_data: { published_via: 'buyer-portal', user_id: session.uid, user_email: session.email, pin_source: pinSource, ...(entered ? { entered_price: entered } : {}), signals,
      photo_hashes: photoHashes.filter(Boolean),
      // "I agree to the Listing Agreement" ticked on the last step (lib/listingAgreement.js)
      ...(agreed(get('agreement')) ? { listing_agreement: agreementRecord(null, { ip: getClientIP(req), via: 'publish' }) } : {}),
      ...(dup ? { duplicate_of: dup.id } : {}),
      ...(credit ? { listing_credit: creditRecord(credit) } : {}),
      ...(payFirst ? { paid_listing: { state: 'pending', price_cents: quota.priceCents, list_cents: quota.listCents, discount_pct: quota.discountPct, days: quota.days } } : {}),
      moderation: dup ? { state: 'duplicate', duplicate_of: dup.id, same_photos: `${dup.matched}/${dup.total}` } : payFirst ? { state: 'awaiting_payment' } : { state: 'scanning', started_at: new Date().toISOString() } },
  };

  // Ingest-pipeline parity: give the user listing a canonical zone + dedupe
  // fingerprint (same logic as the scraper), so the scraper dedupe DEFERS to this
  // authoritative owner listing instead of re-adding the same property later.
  const zc = zoneCanonical(row);
  row.zone_canonical = zc;
  row.dedupe_key = dedupeKey(row, zc);

  let created;
  try {
    const res = await insert('properties', row, { returning: 'representation' });
    created = Array.isArray(res) ? res[0] : res;
  } catch (e) {
    if (credit) await releaseCredit(dbApi, credit.id).catch(() => {});
    return NextResponse.json({ error: 'insert_failed', detail: e?.message || String(e) }, { status: 500 });
  }
  const propertyId = created?.id;
  if (credit && propertyId) await attachCredit(dbApi, credit.id, propertyId).catch(() => {});
  // The listing's phone becomes the profile phone when the profile has none (lib/profilePhone.js).
  await saveListingPhoneToProfile(dbApi, session.uid, contactPhone, COUNTRY.phonePrefix).catch(() => {});
  // Buyer or seller: the account has listed (users.first_listed_at); no type yet → seller.
  await markListed(session.uid).catch(() => {});

  // Upload photos to B2 and link them — CONCURRENTLY (was one-at-a-time, the main
  // cause of slow publishes). Non-fatal: a listing publishes even if a photo fails.
  const processed = await Promise.all(sources.map(async (src, i) => {
    try {
      const f = src.file != null ? files[src.file] : null;
      const raw = raws[i];
      if (!raw) return null;
      // Brand every user photo with the Casa Libre mascot — best-effort: if stamping
      // fails (e.g. sharp unavailable), fall back to the original bytes.
      const name = f ? f.name : src.key;
      // (not stamped → stored as what it really is: an iPhone HEIC named .jpg stays .heic, lib/heicPhoto.js)
      let buf = raw, { ext, ct } = rawStoreType(raw, name, f?.type);
      try { buf = await stampLogo(raw); ext = 'webp'; ct = 'image/webp'; } catch {}
      const stored = await put(`user-uploads/${slug}/${i}.${ext}`, buf, ct);
      return {
        __i: i, __url: stored.url, __raw: raw,   // __raw: as uploaded — the photo check reads it (no stamp)
        property_id: propertyId,
        source_url: stored.url, // no external source for user uploads — reuse the stored URL (NOT NULL column)
        storage_key: stored.key,
        storage_url: stored.url,
        content_type: stored.contentType,
        bytes: stored.bytes,
        is_feature: i === 0,
        position: i,
      };
    } catch { return null; }
  }));
  const images = processed.filter(Boolean).map(({ __i, __url, __raw, ...rec }) => rec);
  const originals = new Map(processed.filter(Boolean).map((r) => [r.storage_key, r.__raw]));
  const firstUrl = (processed.find((r) => r && r.__i === 0) || {}).__url || null;

  if (images.length) { try { await insert('property_images', images, { returning: 'minimal' }); } catch {} }

  // Patch the geocoded coords (resolved in parallel with the uploads) + the feature
  // image in ONE update.
  const coords = await geocodePromise;
  const patch = {};
  if (coords) { patch.latitude = coords.lat; patch.longitude = coords.lng; }
  if (firstUrl) patch.feature_image_url = firstUrl;
  if (propertyId && Object.keys(patch).length) { try { await update('properties', `id=eq.${propertyId}`, patch, { returning: 'minimal' }); } catch {} }

  const ref = listingRef(propertyId, created?.created_at);

  // Published from a draft ("Borradores") → the draft is done; remove it (owner-scoped).
  const draftId = get('draft_id');
  if (draftId && propertyId) {
    try {
      await claimGuestDrafts(dbApi, session.email, session.uid);
      const d = await getDraft(dbApi, session.uid, draftId);
      await deleteDraft(dbApi, session.uid, draftId);
      await removeDraftPhotos(draftPhotoKeys(d?.data));   // copied into the listing above
    } catch {}
  }

  // The AI photo check runs AFTER this response (the wizard goes on to its next steps
  // meanwhile; My listings shows "Checking photos…"). When the photos pass, the listing
  // goes live and the "your listing is live" email + search-engine ping are sent
  // (lib/listingScan.js). Nothing to check → live now.
  // A held duplicate: kept off the site, in the admin Quarantine ("Possible duplicate",
  // Approve anyway publishes it), and the owner is emailed now — instead of the photo
  // check / "your listing is live".
  if (dup && propertyId) {
    const held = { ...created, ...patch };
    await holdInQuarantine(held, [], 'duplicate', { duplicate_of: dup.id }).catch(() => {});
    await sendDuplicateNotice({ automation: dupAuto, held, original: dup.listing, count: dup.count, to: session.email, name: session.name }).catch(() => {});
    return NextResponse.json({ ok: true, slug, id: propertyId, ref, images: images.length, scanning: false, duplicate: { of: dup.id } });
  }
  if (payFirst && propertyId) {
    const local = await localPrice(quota.priceCents);
    return NextResponse.json({
      ok: true, slug, id: propertyId, ref, images: images.length, scanning: false,
      payment: { required: true, freePerMonth: quota.freePerMonth, price: usd(quota.priceCents), priceCents: quota.priceCents, listPrice: usd(quota.listCents), discountPct: quota.discountPct, days: quota.days, local },
    });
  }
  // A free listing while the paywall is on → one ledger row, so deleting it later
  // doesn't give the free slot back (lib/listingQuota.js).
  // (a listing that spent a gift credit has the credit row as its record instead)
  if (quota?.enabled && propertyId && !credit) {
    try { await insert('payments', { user_id: session.uid, property_id: propertyId, kind: 'listing_free', amount_usd: 0, currency: 'usd', status: 'free' }, { returning: 'minimal' }); } catch {}
  }

  if (propertyId && images.length) startListingScan(propertyId, originals);
  else if (propertyId) await publishListing({ ...created, ...patch }, { state: 'passed', checked_at: new Date().toISOString(), photos: 0 }).catch(() => {});

  return NextResponse.json({ ok: true, slug, id: propertyId, ref, images: images.length, scanning: images.length > 0, ...(quota?.enabled ? { freeLeft: Math.max(0, quota.freeLeft - 1), freePerMonth: quota.freePerMonth } : {}) });
}

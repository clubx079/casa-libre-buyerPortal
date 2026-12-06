// GET|POST /api/cron/automations — runs the automations for THIS country's DB:
// "first listing → free home display" (lib/automations/firstListing.js),
// "listing getting views" (lib/automations/viewsMilestone.js) and "unfinished draft
// reminders" (lib/automations/draftReminders.js), paid listings (lib/automations/paidListings.js) and "signed up but
// never listed" (lib/automations/noListingNudge.js) and "listing not published"
// (lib/automations/listingHeld.js) and "listing getting saved" (lib/automations/savesMilestone.js),
// the referral program (lib/referrals/) and its promo emails (lib/automations/referralPromo.js),
// "personalize your profile" (lib/automations/profileNudge.js) and the weekly newsletter
// (lib/automations/newsletter.js).
// Schedule hourly with the
// CRON_SECRET, like the other crons; also callable manually with ?secret=.
// Each does nothing until an admin switches it on (Automations page).
import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import * as db from '@/lib/db';
import { grantPromotion } from '@/lib/billing';
import { sendRenderedEmail, templateFrame, siteUrl } from '@/lib/email';
import { signRenewToken } from '@/lib/promoToken';
import { promoUsd } from '@/lib/stripe';
import { COUNTRY } from '@/lib/country';
import { inSendWindow } from '@/lib/sendWindow';
import { runFirstListing, AUTOMATION_ID, OFFER_DAYS } from '@/lib/automations/firstListing';
import { runViewsMilestone, VIEWS_AUTOMATION_ID } from '@/lib/automations/viewsMilestone';
import { runDraftReminders, DRAFTS_AUTOMATION_ID } from '@/lib/automations/draftReminders';
import { runPaidListings, PAID_AUTOMATION_ID } from '@/lib/automations/paidListings';
import { runNoListingNudge, NO_LISTING_AUTOMATION_ID } from '@/lib/automations/noListingNudge';
import { runListingHeld, LISTING_HELD_ID } from '@/lib/automations/listingHeld';
import { runSavesMilestone, SAVES_AUTOMATION_ID } from '@/lib/automations/savesMilestone';
import { runPaymentFollowup, PAYMENT_FOLLOWUP_ID, paymentFollowupConfig, OFFER_DAYS as GIFT_OFFER_DAYS } from '@/lib/automations/paymentFollowup';
import { fetchListingViews, viewsConfigured } from '@/lib/posthogViews';
import { sendPush, sendTokenPushes, checkReceipts } from '@/lib/push';
import { runDeletedAsk } from '@/lib/listingDeleted';
import { runOwnerPushes } from '@/lib/ownerPushes';
import { runBuyerPushes } from '@/lib/buyerPushes';
import { loadPushSettings } from '@/lib/pushCatalog';
import { runScheduledCampaigns } from '@/lib/pushCampaigns';
import { runReferralsCron, runReferralPromoCron } from '@/lib/referrals/run';
import { runProfileNudge, PROFILE_NUDGE_ID } from '@/lib/automations/profileNudge';
import { runProfileBonus, PROFILE_BONUS_ID } from '@/lib/automations/profileBonus';
import { runPhotoFace, PHOTO_FACE_ID, PHOTO_WRONG_ID } from '@/lib/automations/photoFace';
import { classifyMissingKinds } from '@/lib/profilePhotoKindScan';
import { runNewsletter, NEWSLETTER_ID } from '@/lib/automations/newsletter';
import { newsletterInsights } from '@/lib/newsletter/insights';
import { allEditions } from '@/lib/newsletter/editionStore';
import { runShareNudge, runShareReward } from '@/lib/automations/shareListing';
import { SHARE_NUDGE_ID, SHARE_REWARD_ID } from '@/lib/shareReward';
import { shareVisitsByListing } from '@/lib/shareStats';
import { runShareFeatureCron } from '@/lib/shareFeatureRun';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function handle(req) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get('authorization');
    const qs = new URL(req.url).searchParams.get('secret');
    if (auth !== `Bearer ${secret}` && qs !== secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // Owner push notifications (views milestones, highlight ending, unfinished drafts) —
  // daytime only, independent of the email automations below. lib/ownerPushes.js
  // On / off, hours, limits and texts: admin → Notifications → Settings (push_settings, lib/pushCatalog.js).
  const pushSettings = await loadPushSettings(db);
  // Delivery receipts of the last day's pushes first: failed ones are logged as errors and phones
  // that no longer exist are switched off before today's sends (lib/push.js checkReceipts).
  const pushReceipts = await checkReceipts(db).catch((e) => ({ error: e?.message || 'receipts_failed' }));
  const pushes = process.env.PUSH_AUTOMATIONS === 'off'
    ? { skipped: 'off' }
    : await runOwnerPushes(db, (o) => sendPush(db, o), { now: new Date(), countryCode: COUNTRY.code, settings: pushSettings }).catch((e) => ({ error: e?.message || 'push_failed' }));
  // Buyer push notifications — one a day per phone (guests too), 10:00–19:59 local, after the
  // owner pushes so a phone that just got one of those is left alone today. lib/buyerPushes.js
  // Off switch: BUYER_PUSHES=off. Needs migration 034 (push_tokens.interests); before it, it errors harmlessly.
  const buyerPushes = process.env.PUSH_AUTOMATIONS === 'off' || process.env.BUYER_PUSHES === 'off'
    ? { skipped: 'off' }
    : await runBuyerPushes(db, (msgs) => sendTokenPushes(db, msgs), { now: new Date(), countryCode: COUNTRY.code, settings: pushSettings }).catch((e) => ({ error: e?.message || 'buyer_push_failed' }));

  // Notifications the team scheduled (admin → Notifications → Send, lib/pushCampaigns.js).
  // Not affected by PUSH_AUTOMATIONS / BUYER_PUSHES: a person chose to send them.
  const pushCampaigns = await runScheduledCampaigns(db, (msgs) => sendTokenPushes(db, msgs), { now: new Date() }).catch((e) => ({ error: e?.message || 'campaigns_failed' }));

  let newsletterAutomation, profileAutomation, photoFaceAutomation, photoWrongAutomation, automation, viewsAutomation, draftsAutomation, paidAutomation, noListingAutomation, heldAutomation, savesAutomation, payFollowAutomation, templates;
  try {
    [automation] = await db.select('automations', `id=eq.${AUTOMATION_ID}&limit=1`);
    [viewsAutomation] = await db.select('automations', `id=eq.${VIEWS_AUTOMATION_ID}&limit=1`).catch(() => []);
    [draftsAutomation] = await db.select('automations', `id=eq.${DRAFTS_AUTOMATION_ID}&limit=1`).catch(() => []);
    [paidAutomation] = await db.select('automations', `id=eq.${PAID_AUTOMATION_ID}&limit=1`).catch(() => []);
    [noListingAutomation] = await db.select('automations', `id=eq.${NO_LISTING_AUTOMATION_ID}&limit=1`).catch(() => []);
    [heldAutomation] = await db.select('automations', `id=eq.${LISTING_HELD_ID}&limit=1`).catch(() => []);
    [savesAutomation] = await db.select('automations', `id=eq.${SAVES_AUTOMATION_ID}&limit=1`).catch(() => []);
    [payFollowAutomation] = await db.select('automations', `id=eq.${PAYMENT_FOLLOWUP_ID}&limit=1`).catch(() => []);
    [profileAutomation] = await db.select('automations', `id=eq.${PROFILE_NUDGE_ID}&limit=1`).catch(() => []);
    [photoFaceAutomation] = await db.select('automations', `id=eq.${PHOTO_FACE_ID}&limit=1`).catch(() => []);
    [photoWrongAutomation] = await db.select('automations', `id=eq.${PHOTO_WRONG_ID}&limit=1`).catch(() => []);
    [newsletterAutomation] = await db.select('automations', `id=eq.${NEWSLETTER_ID}&limit=1`).catch(() => []);
    templates = await db.select('email_templates', 'select=*');
  } catch (e) {
    // Migration 005 not applied on this country's DB yet.
    return NextResponse.json({ ok: true, pending: true, pushes, buyerPushes, pushCampaigns, pushReceipts, detail: e?.message });
  }

  const site = siteUrl();
  // Messages only 09:00–19:00 local (lib/sendWindow.js): at night every automation still
  // runs (grants, endings, state) but holds its messages until the first daytime run.
  const frame = { ...templateFrame(), quiet: !inSendWindow(new Date(), COUNTRY.code) && process.env.AUTOMATION_SEND_ANYTIME !== '1' };
  try {
    const result = await runFirstListing({
      db,
      automation,
      templates,
      now: new Date(),
      deliver: sendRenderedEmail,
      grant: (propertyId, days) => grantPromotion(propertyId, 'home', { days }),
      frame,
      siteUrl: site,
      extendUrl: (run) => `${site}/api/promo/extend?token=${encodeURIComponent(signRenewToken({ pid: run.property_id, uid: run.user_id, plan: 'home', purpose: 'extend' }))}`,
      // The gift is granted only when the seller clicks "Verificar mi publicación" (/api/gift/claim).
      claimUrl: (run) => `${site}/api/gift/claim?token=${encodeURIComponent(signRenewToken({ pid: run.property_id, uid: run.user_id, plan: 'home', purpose: 'gift_claim' }, OFFER_DAYS * 86400000))}`,
      formatDate: (s) => { try { return new Date(s).toLocaleDateString(COUNTRY.locale, { day: 'numeric', month: 'long' }); } catch { return s; } },
      price: `US$${promoUsd('home')}`,
      emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
    });
    if (result.gifted || result.done || result.converted || result.badged) revalidateTag('listings');

    // Listing getting views (needs migration 006 + PostHog read access).
    let views = { skippedReason: 'not_set_up' };
    if (viewsAutomation) {
      views = !viewsConfigured()
        ? { skippedReason: 'posthog_not_configured' }
        : await runViewsMilestone({
          db, automation: viewsAutomation, templates, now: new Date(),
          fetchViews: fetchListingViews, deliver: sendRenderedEmail, frame, siteUrl: site,
          emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        }).catch((e) => ({ error: e?.message || 'views_failed' }));
    }

    // Unfinished draft reminders (row seeded by migrations/013_draft_reminders.sql).
    const drafts = !draftsAutomation
      ? { skippedReason: 'not_set_up' }
      : await runDraftReminders({
        db, automation: draftsAutomation, templates, now: new Date(),
        deliver: sendRenderedEmail, frame, siteUrl: site,
        emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
      }).catch((e) => ({ error: e?.message || 'drafts_failed' }));
    // Same property listed twice: checked INSTANTLY when a listing is published
    // (lib/duplicateCheck.js — same details + half or more of the same photos → held +
    // emailed), no longer here. The automation row stays its on/off switch + template.
    const duplicates = { skippedReason: 'instant_at_publish' };
    // Paid listings: ends-soon / ended emails, ending the paid time, the agents-plan email
    // (lib/automations/paidListings.js). Off until switched on in the admin.
    const paid = !paidAutomation
      ? { skippedReason: 'not_set_up' }
      : await runPaidListings({
        db, automation: paidAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        formatDate: (s) => { try { return new Date(s).toLocaleDateString(COUNTRY.locale, { day: 'numeric', month: 'long' }); } catch { return String(s).slice(0, 10); } },
      }).catch((e) => ({ error: e?.message || 'paid_failed' }));
    if (paid.ended || paid.freeEnded) revalidateTag('listings');
    // Signed up but never listed: welcome + "post your first listing free" email(s).
    // The row is created by the admin's Automations page; until then nothing is sent.
    const noListing = !noListingAutomation
      ? { skippedReason: 'not_set_up' }
      : await runNoListingNudge({
        db, automation: noListingAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        countryCode: COUNTRY.code, emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
      }).catch((e) => ({ error: e?.message || 'no_listing_failed' }));
    // A user listing held off the site (waiting for payment, photos rejected, paused,
    // missing details) → tell the owner why, with a button to My listings.
    const held = !heldAutomation
      ? { skippedReason: 'not_set_up' }
      : await runListingHeld({
        db, automation: heldAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        countryCode: COUNTRY.code, emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        skipReasons: paymentFollowupConfig(payFollowAutomation || null).enabled ? ['payment'] : [],
      }).catch((e) => ({ error: e?.message || 'held_failed' }));
    // Waiting for payment: its own reminders, then a one-time "this listing is on us" gift
    // (lib/automations/paymentFollowup.js; the link → /api/listing-gift/claim).
    const payFollow = !payFollowAutomation
      ? { skippedReason: 'not_set_up' }
      : await runPaymentFollowup({
        db, automation: payFollowAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        phonePrefix: COUNTRY.phonePrefix || '', emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        claimUrl: (p) => `${site}/api/listing-gift/claim?token=${encodeURIComponent(signRenewToken({ pid: p.id, uid: p.created_by, plan: 'listing', purpose: 'listing_gift' }, GIFT_OFFER_DAYS * 86400000))}`,
        formatDate: (s) => { try { return new Date(s).toLocaleDateString(COUNTRY.locale, { day: 'numeric', month: 'long' }); } catch { return String(s).slice(0, 10); } },
      }).catch((e) => ({ error: e?.message || 'payment_followup_failed' }));
    // A listing reached a number of saves (accounts + visitors) → tell the seller once per number.
    const saves = !savesAutomation
      ? { skippedReason: 'not_set_up' }
      : await runSavesMilestone({
        db, automation: savesAutomation, templates, deliver: sendRenderedEmail, frame, siteUrl: site,
        emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
      }).catch((e) => ({ error: e?.message || 'saves_failed' }));
    // "Listing deleted → ask why": the deletions that haven't had their email yet (lib/listingDeleted.js).
    const deletedAsk = await runDeletedAsk({ frame }).catch((e) => ({ error: e?.message || 'deleted_ask_failed' }));
    // Referral program (lib/referrals/): referrals whose listing went live → rewards,
    // reward emails, "ends soon" reminders, expiry. Off until switched on in the admin.
    const referrals = await runReferralsCron({ frame }).catch((e) => ({ error: e?.message || 'referrals_failed' }));
    if (referrals.rewardsGranted || referrals.expired) revalidateTag('listings');
    // "Promote the referral program": invite-and-earn emails to members, with their link
    // (lib/automations/referralPromo.js). Off until switched on in the admin, and only while
    // the referral program itself is on.
    const referralPromo = await runReferralPromoCron({ frame }).catch((e) => ({ error: e?.message || 'referral_promo_failed' }));
    // "Personalize your profile": sign-up → +24 h → +48 h emails until the Perfil profesional is
    // personalized (lib/automations/profileNudge.js). Row created by the admin's Automations page.
    const profile = !profileAutomation
      ? { skippedReason: 'not_set_up' }
      : await runProfileNudge({
        db, automation: profileAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        countryName: COUNTRY.name, emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
      }).catch((e) => ({ error: e?.message || 'profile_failed' }));
    // "Complete your profile → +1 free listing": every N hours until the profile is complete, then a
    // free-listing credit + confirmation (lib/automations/profileBonus.js). Row 'profile_bonus'.
    const [profileBonusRow] = await db.select('automations', `id=eq.${PROFILE_BONUS_ID}&limit=1`).catch(() => []);
    const profileBonus = !profileBonusRow
      ? { skippedReason: 'not_set_up' }
      : await runProfileBonus({
        db, automation: profileBonusRow, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        countryCode: COUNTRY.code, emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        formatDate: (s) => { try { return new Date(s).toLocaleDateString(COUNTRY.locale, { day: 'numeric', month: 'long' }); } catch { return String(s).slice(0, 10); } },
      }).catch((e) => ({ error: e?.message || 'profile_bonus_failed' }));
    // "Show your face": the approved profile photo is a logo / text / something else → emails
    // until it is a real photo of the person (lib/automations/photoFace.js). Photos not checked
    // yet are checked first (lib/profilePhotoKindScan.js). Row created by the admin's Automations page.
    const photoFace = !photoFaceAutomation
      ? { skippedReason: 'not_set_up' }
      : await runPhotoFace({
        db, automation: photoFaceAutomation, wrongAutomation: photoWrongAutomation || null, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '', classifyMissing: () => classifyMissingKinds(20),
      }).catch((e) => ({ error: e?.message || 'photo_face_failed' }));
    // Weekly newsletter: on the chosen day/hour, the next template of the rotation to the chosen
    // audience, with this week's measured numbers. Row created by the admin's Automations page.
    const newsletter = !newsletterAutomation
      ? { skippedReason: 'not_set_up' }
      : await runNewsletter({
        db, automation: newsletterAutomation, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
        countryCode: COUNTRY.code, countryName: COUNTRY.name, insights: () => newsletterInsights({ fresh: true }),
        emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
        // the newest weekly generated edition (admin -> Auto-generate); used when it is this week's
        edition: await allEditions({ fresh: true }).then((list) => list.find((e) => e.stored) || null).catch(() => null),
      }).catch((e) => ({ error: e?.message || 'newsletter_failed' }));
    // "Share your listing" (lib/automations/shareListing.js): the share emails after publishing
    // + the low-views one, and the reward when the share links bring enough people. Rows
    // 'share_nudge' / 'share_reward' (admin → Automations); each off until switched on.
    const [[shareNudgeRow], [shareRewardRow]] = await Promise.all([
      db.select('automations', `id=eq.${SHARE_NUDGE_ID}&limit=1`).catch(() => []),
      db.select('automations', `id=eq.${SHARE_REWARD_ID}&limit=1`).catch(() => []),
    ]);
    let visitsOnce;
    const shareVisits = () => (visitsOnce ||= shareVisitsByListing().catch(() => new Map()));
    const shareNudge = await runShareNudge({
      db, automation: shareNudgeRow || null, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
      emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '',
      fetchViews: viewsConfigured() ? fetchListingViews : null, shareVisits,
    }).catch((e) => ({ error: e?.message || 'share_nudge_failed' }));
    const shareReward = await runShareReward({
      db, automation: shareRewardRow || null, templates, now: new Date(), deliver: sendRenderedEmail, frame, siteUrl: site,
      emailOverride: process.env.AUTOMATION_EMAIL_OVERRIDE || '', shareVisits,
      grant: (pid, plan, { days, extendFrom }) => grantPromotion(pid, plan, { days, extendFrom }),
      formatDate: (s) => { try { return new Date(s).toLocaleDateString(COUNTRY.locale, { day: 'numeric', month: 'long' }); } catch { return String(s).slice(0, 10); } },
    }).catch((e) => ({ error: e?.message || 'share_reward_failed' }));
    if (shareReward.granted) revalidateTag('listings');
    // "New: share your listing" announcement (lib/automations/shareFeature.js): every N hours to
    // verified members, up to N times (0 = no limit); test / team accounts never. Row
    // 'share_feature_promo' (admin → Automations); off until switched on.
    const shareFeature = await runShareFeatureCron({ frame }).catch((e) => ({ error: e?.message || 'share_feature_failed' }));
    return NextResponse.json({ ok: true, quietHours: frame.quiet, ...result, views, drafts, duplicates, paid, noListing, held, payFollow, saves, deletedAsk, referrals, referralPromo, profile, profileBonus, photoFace, newsletter, shareNudge, shareReward, shareFeature, pushes, buyerPushes, pushCampaigns, pushReceipts, at: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ error: 'automation_failed', detail: e?.message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;

// Deleted projects (My projects → Deleted), the same idea as deleted listings (lib/listingTrash.js,
// owner 2026-12-08): Delete does NOT remove anything. The project leaves the site and the app at
// once and waits in the developer's Deleted section with a Recover button, with no time limit.
//
// No new column: a deleted project is a paused one (projects.paused_at) with paused_reason
// 'deleted'. Everything that hides a paused project already hides it: the public catalog
// (core.js projectListed), its units (admin_status 'inactive'), the plan-limit logic (planChange.js
// only lives / un-pauses 'plan_limit' ones). It doesn't count toward the plan's project limit.
//
// A project waiting for review goes back to a draft when deleted (it leaves the team's queue);
// after Recover the developer sends it again. Recover needs a free project slot on the plan.

export const DELETED_REASON = 'deleted';

export const isDeletedProject = (p) => !!(p && p.paused_at && p.paused_reason === DELETED_REASON);

// The row change that moves a project to Deleted.
export function deletePatch(p, now = Date.now()) {
  const at = new Date(now).toISOString();
  return {
    paused_at: at, paused_reason: DELETED_REASON, updated_at: at,
    ...(p?.status === 'pending_review' ? { status: 'draft' } : {}),
  };
}

// The row change that brings it back (null = it isn't deleted).
export function restoreProjectPatch(p, now = Date.now()) {
  if (!isDeletedProject(p)) return null;
  return { paused_at: null, paused_reason: null, updated_at: new Date(now).toISOString() };
}

// Split the developer's projects: [active (incl. drafts, plan-limit pauses), deleted].
export function splitDeleted(projects = []) {
  const active = []; const deleted = [];
  for (const p of projects || []) (isDeletedProject(p) ? deleted : active).push(p);
  return [active, deleted];
}

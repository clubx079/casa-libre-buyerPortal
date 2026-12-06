// "Approval needed" emails to the Casa-Libre team (owner 2026-12-07): they go ONLY to the list the
// admins keep in the admin portal (Developers → Plans, prices & coupons → Approval emails, stored in
// dev_package_config.notify_emails). Empty list → DEVPACK_TEAM_EMAIL. Never throws: a failed send is
// returned, never blocks the developer's action.
//   notifyTeam(kind, { subject, title, lines, cta }) — kind: new_developer | developer_resubmitted |
//   new_project | project_resubmitted | bank_transfer | plan_change …
import 'server-only';
import { getConfig } from './data';
import { emailTo, teamEmail } from './account';

export async function teamRecipients() {
  let list = [];
  try { list = (await getConfig({ fresh: true })).notifyEmails || []; } catch { list = []; }
  return list.length ? list : [teamEmail()];
}

export function adminUrl(path = '/developers') {
  const base = String(process.env.ADMIN_PUBLIC_URL || 'https://casa-libre-adminportal.apps.airosofts.com').replace(/\/+$/, '');
  return `${base}${path}`;
}

export async function notifyTeam(kind, { subject, title, lines = [], cta = null }) {
  const to = await teamRecipients();
  const results = await Promise.all(to.map((addr) => emailTo(addr, subject, title, lines, cta)
    .then((r) => ({ to: addr, ok: r?.ok !== false }))
    .catch((e) => ({ to: addr, ok: false, error: String(e?.message || e).slice(0, 200) }))));
  return { kind, sent: results };
}

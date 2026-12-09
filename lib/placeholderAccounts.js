// Placeholder accounts made by the developer-project imports (owner 2026-12-09): each imported
// developer got a user that can not log in, with a made-up address on our own domain —
//   omar+tl-<slug>@airosofts.com        (the Tu Lugar developments, PY)
//   omar+dev-<cc>-<slug>@airosofts.com  (public developer pages, PY / BO / UY)
// Gmail delivers every omar+… address to the team's inbox, so these accounts must never be
// emailed by any automation (profile photo, first listing, referrals, newsletter …).
// lib/email.js blocks them at the one place every email goes through. Pure.
const PLACEHOLDER = /^omar\+(tl|dev)-[^@\s]+@airosofts\.com$/i;

export function isPlaceholderEmail(to) {
  return (Array.isArray(to) ? to : [to]).some((e) => typeof e === 'string' && PLACEHOLDER.test(e.trim()));
}

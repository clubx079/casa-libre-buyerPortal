// Who gets the team's lead emails (investor / business inquiries from /empresas on the website and
// the mobile app, partner payments). info@casa-libre.com ALWAYS gets them — it's in the code so a
// missing or old env can't drop it — plus whatever the deployment's env lists:
//   PARTNER_INQUIRY_EMAIL=roland@ableman.co, someone@example.com   (commas, ; or spaces)
// Pure — tests/leadRecipients.test.mjs.
export const LEADS_INBOX = 'info@casa-libre.com';

// 'a@x.com, b@y.com' → ['a@x.com', 'b@y.com'] (invalid entries and duplicates dropped)
export function parseRecipients(v) {
  const seen = new Set();
  return String(v || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().replace(/^<|>$/g, ''))
    .filter((s) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s))
    .filter((s) => (seen.has(s.toLowerCase()) ? false : (seen.add(s.toLowerCase()), true)));
}

// The first env value that holds a valid address (same fallback order as before), then info@.
export function leadRecipients(...envValues) {
  const fromEnv = envValues.map(parseRecipients).find((list) => list.length) || [];
  return parseRecipients([...fromEnv, LEADS_INBOX].join(','));
}

// Developer logo upload: the AI check (server side). Rules and messages: lib/devpack/logoCheck.js.
//   checkLogo({ uid, file, token })
//     -> { ok: true, bytes, sha, check }                 accepted (AI said logo, or AI down/slow)
//      | { ok: false, error: 'wrong_logo', what }        refused: nothing may be saved
//      | { ok: false, error: 'bad_type' | 'too_big' | 'no_file' }
// Counted in the same daily AI quota / api_usage_log as the profile photo; over the quota -> accept.
import 'server-only';
import { select, insert } from '../db';
import { COUNTRY } from '../country';
import { classifyLogoImage } from '../imageScan';
import { dailyQuota, usedToday, fitsQuota, logScans } from '../scanQuota';
import { IMAGE_TYPES, LIMITS } from './media.js';
import { logoDecision, makeLogoToken, readLogoToken, sha256 } from './logoCheck.js';

const SECRET = () => process.env.SESSION_SECRET || 'insecure-dev-secret';

async function askAi(uid, bytes) {
  try {
    const used = await usedToday(select, COUNTRY.code).catch(() => 0);
    if (!fitsQuota(used, 1, dailyQuota())) return { verdict: 'error', error: 'quota' };
    const v = await classifyLogoImage(bytes, { ref: `developer-logo:${uid}` });
    if (!(v.verdict === 'error' && /^(no_groq_key|unreadable_image)/.test(v.error || ''))) {
      await logScans(insert, 1, uid, { source: 'developer_logo_check', codePath: 'lib/devpack/logo.js' }).catch(() => {});
    }
    return v;
  } catch (e) {
    return { verdict: 'error', error: String(e?.message || e).slice(0, 200) };
  }
}

export async function checkLogo({ uid, file, token = null }) {
  if (!file || typeof file.arrayBuffer !== 'function' || !file.size) return { ok: false, error: 'no_file' };
  if (!IMAGE_TYPES[file.type]) return { ok: false, error: 'bad_type' };
  if (file.size > LIMITS.logo) return { ok: false, error: 'too_big' };
  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = sha256(bytes);
  const known = readLogoToken(SECRET(), token, uid, sha);
  if (known) return { ok: true, bytes, sha, check: known };
  const d = logoDecision(await askAi(uid, bytes));
  if (d.action === 'reject') return { ok: false, error: 'wrong_logo', what: d.what };
  return { ok: true, bytes, sha, check: d.check };
}

export const logoToken = (uid, sha, check) => makeLogoToken(SECRET(), uid, sha, check);

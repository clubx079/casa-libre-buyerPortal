// iPhone HEIC / HEIF photos. Our server's image library (sharp) can't decode them, and most
// browsers can't show them, so a HEIC that reached the server could never be stamped, checked
// or seen (a listing stayed "Checking photos…" for days, 2026-11-30: the file was named .jpg).
//   • in the browser (lib/photoPrep.js): converted to JPEG before upload where the browser can
//     decode it (Safari / iPhone); otherwise the seller is asked to choose it as JPG
//   • on the server: stored with its real type (.heic), and the photo check marks it
//     'format' (replace this photo) at once instead of retrying forever (lib/listingScan.js)
// Pure — tests/heicPhoto.test.mjs.
export const FORMAT_CATEGORY = 'format';
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);
const AVIF = new Set(['avif', 'avis']);   // the same container, but sharp reads AVIF fine

// The first bytes of a file (Buffer / Uint8Array) → is it HEIC / HEIF (not AVIF)?
export function isHeicBytes(b) {
  if (!b || b.length < 12) return false;
  const s = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (s(4) !== 'ftyp') return false;
  const major = s(8);
  if (!HEIC_BRANDS.has(major)) return false;
  // 'mif1' / 'msf1' are generic: an AVIF lists 'avif' among its compatible brands
  const boxLen = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  const end = Math.min(boxLen || 0, b.length, 128);
  for (let i = 16; i + 4 <= end; i += 4) if (AVIF.has(s(i))) return false;
  return true;
}

export const looksHeicName = (name = '', type = '') => /\.(heic|heif)$/i.test(String(name)) || /^image\/hei[cf]/i.test(String(type));

// When a photo couldn't be stamped (sharp failed), how to store the original bytes: by what
// they really are, not by the file name (an iPhone photo named .jpg can be HEIC).
export function rawStoreType(raw, name = '', type = '') {
  if (isHeicBytes(raw)) return { ext: 'heic', ct: 'image/heic' };
  const ext = (String(name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  return { ext, ct: type || (ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg') };
}

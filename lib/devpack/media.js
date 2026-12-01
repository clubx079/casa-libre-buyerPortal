// Developer Packages — uploads (logo, project photos/renders, brochure PDF) to the same
// Backblaze bucket the listing photos use (lib/b2.js), served through /api/media.
import 'server-only';
import { put } from '../b2';

export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const PDF_TYPES = { 'application/pdf': 'pdf' };
export const LIMITS = { logo: 3 * 1024 * 1024, photo: 12 * 1024 * 1024, render: 12 * 1024 * 1024, brochure: 25 * 1024 * 1024 };

// file = a web File from formData. → { ok, url, key } | { ok:false, error }
export async function storeFile(file, prefix, kind) {
  if (!file || typeof file.arrayBuffer !== 'function') return { ok: false, error: 'no_file' };
  const types = kind === 'brochure' ? PDF_TYPES : IMAGE_TYPES;
  const ext = types[file.type];
  if (!ext) return { ok: false, error: 'bad_type' };
  if (file.size > (LIMITS[kind] || LIMITS.photo)) return { ok: false, error: 'too_big' };
  const bytes = Buffer.from(await file.arrayBuffer());
  // the bytes must really be what the type says (magic numbers)
  const head = bytes.subarray(0, 12).toString('hex');
  const ok = ext === 'pdf' ? head.startsWith('25504446') : ext === 'png' ? head.startsWith('89504e47') : ext === 'jpg' ? head.startsWith('ffd8ff') : head.startsWith('52494646');
  if (!ok) return { ok: false, error: 'bad_type' };
  const key = `${prefix}/${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const stored = await put(key, bytes, file.type);
  return { ok: true, url: stored.url, key: stored.key };
}

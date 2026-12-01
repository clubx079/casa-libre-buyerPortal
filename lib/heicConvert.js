// Server side of lib/heicPhoto.js: an iPhone HEIC / HEIF photo → JPEG bytes, so sharp can stamp
// it, the photo check can read it and every browser can show it. heic-convert is pure
// JavaScript (libheif compiled to JS), loaded only when a HEIC actually arrives (~1 s for a
// 12 MP photo). Anything else, or a conversion that fails, comes back unchanged — the photo
// check then still marks an unconvertible HEIC as 'format' (lib/listingScan.js). Server only.
import 'server-only';
import { isHeicBytes } from './heicPhoto';

export async function readableImage(bytes) {
  if (!isHeicBytes(bytes)) return bytes;
  try {
    const mod = await import('heic-convert');
    const convert = mod.default || mod;
    const out = await convert({ buffer: bytes, format: 'JPEG', quality: 0.9 });
    return Buffer.from(out);
  } catch (e) {
    console.error('[heic] conversion failed:', e?.message || e);
    return bytes;
  }
}

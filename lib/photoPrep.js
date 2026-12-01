// Browser side of lib/heicPhoto.js: the photos a seller picks → the files we upload.
// HEIC / HEIF (iPhone) photos are converted to JPEG here when the browser can decode them
// (Safari on iPhone / Mac); when it can't, they are left out and listed in `heic` so the form
// can ask for JPG. Other images pass through untouched. Browser only.
import { isHeicBytes, looksHeicName } from './heicPhoto';

const MAX_SIDE = 2560;

async function decode(file) {
  try { return await createImageBitmap(file); } catch {}
  // some browsers decode HEIC in <img> but not in createImageBitmap
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
}

async function heicToJpeg(file) {
  const src = await decode(file);
  if (!src) return null;
  try {
    const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
    if (!w || !h) return null;
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
    if (!blob) return null;
    return new File([blob], `${String(file.name || 'foto').replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
  } catch { return null; } finally { src.close?.(); }
}

// FileList / File[] → { files: File[] ready to upload, heic: names we couldn't convert }
export async function prepPhotos(list) {
  const files = [], heic = [];
  for (const file of Array.from(list || [])) {
    const named = looksHeicName(file.name, file.type);
    if (!String(file.type || '').startsWith('image/') && !named) continue;
    let isHeic = named;
    if (!isHeic) { try { isHeic = isHeicBytes(new Uint8Array(await file.slice(0, 128).arrayBuffer())); } catch {} }
    if (!isHeic) { files.push(file); continue; }
    const jpg = await heicToJpeg(file);
    if (jpg) files.push(jpg); else heic.push(file.name || 'foto');
  }
  return { files, heic };
}

'use client';
// The developer logo picker: the same upload window as the profile photo (Mi cuenta -> "Tu foto o
// logo de perfil", components/account/ProfilePhotoCard.js): pick -> PhotoCropModal (drag + zoom
// inside the round frame, zoom out to fit a wide logo whole) -> the AI looks at it at once
// (/api/developer/logo). Not a logo (a house, an apartment, a person, an object...) -> the reason
// is shown here and nothing changes. Accepted -> the preview shows the new logo and the form sends
// it (with the check's token) when it is submitted.
// value / onChange: { url, file, token } | null.
import { useRef, useState } from 'react';
import PhotoCropModal from '@/components/account/PhotoCropModal';
import { tr } from '@/lib/i18n';
import { btnGhost } from './DevUi';

export default function LogoUpload({ lang, value, onChange }) {
  const [crop, setCrop] = useState(null);     // { src, file }
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');     // the AI's reason: not a logo
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const t = {
    cropTitle: tr(lang, 'Ajustá tu logo', 'Adjust your logo', 'Ajuste seu logo'),
    cropHint: tr(lang, 'Arrastrá la imagen y usá el zoom para que tu logo quede dentro del círculo.', 'Drag the image and use the zoom so your logo sits inside the circle.', 'Arraste a imagem e use o zoom para que seu logo fique dentro do círculo.'),
    cropSave: tr(lang, 'Guardar logo', 'Save logo', 'Salvar logo'),
    uploading: tr(lang, 'Revisando…', 'Checking…', 'Verificando…'),
    zoom: 'Zoom', zoomIn: tr(lang, 'Acercar', 'Zoom in', 'Aumentar zoom'), zoomOut: tr(lang, 'Alejar', 'Zoom out', 'Diminuir zoom'),
    cancel: tr(lang, 'Cancelar', 'Cancel', 'Cancelar'),
  };

  const pick = () => { setErr(''); setWrong(''); fileRef.current?.click(); };
  const closeCrop = () => { if (crop?.src) URL.revokeObjectURL(crop.src); setCrop(null); };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) { setErr(tr(lang, 'La imagen es muy pesada (máximo 15 MB).', 'The image is too large (15 MB max).', 'A imagem é grande demais (máx. 15 MB).')); return; }
    if (!/^image\//.test(f.type || '')) { setErr(tr(lang, 'Ese archivo no es una imagen. Probá con JPG o PNG.', "That file isn't an image. Try a JPG or PNG.", 'Esse arquivo não é uma imagem. Tente um JPG ou PNG.')); return; }
    setCrop({ src: URL.createObjectURL(f), file: f });
  };
  const save = async (blob) => {
    setBusy(true); setErr(''); setWrong('');
    try {
      const file = new File([blob], 'logo.jpg', { type: 'image/jpeg' });
      const fd = new FormData(); fd.set('logo', file);
      const r = await fetch(`/api/developer/logo?lang=${lang}`, { method: 'POST', credentials: 'same-origin', body: fd });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422 && j.error === 'wrong_logo') { setWrong(j.message || ''); return; }
      if (!r.ok) {
        setErr(j.error === 'too_many'
          ? tr(lang, 'Subiste muchas imágenes seguidas. Probá de nuevo en unos minutos.', 'You uploaded many images in a row. Try again in a few minutes.', 'Você enviou muitas imagens seguidas. Tente de novo em alguns minutos.')
          : tr(lang, 'Algo salió mal. Intentá de nuevo.', 'Something went wrong. Try again.', 'Algo deu errado. Tente novamente.'));
        return;
      }
      if (value?.file && value.url) URL.revokeObjectURL(value.url);
      onChange({ url: URL.createObjectURL(blob), file, token: j.token || '' });
    } catch {
      setErr(tr(lang, 'Sin conexión. Probá de nuevo.', 'No connection. Try again.', 'Sem conexão. Tente de novo.'));
    } finally { setBusy(false); closeCrop(); }
  };

  return (
    <div data-testid="dev-logo">
      <div className="flex items-center gap-4">
        <span className="w-16 h-16 shrink-0 rounded-full border border-ink/15 bg-paper overflow-hidden grid place-items-center text-[11px] text-ink/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value?.url ? <img src={value.url} alt="" className="w-full h-full object-contain" /> : 'Logo'}
        </span>
        <button type="button" onClick={pick} disabled={busy} className={btnGhost} data-testid="dev-logo-upload">
          {busy ? t.uploading : value?.url ? tr(lang, 'Cambiar logo', 'Change logo', 'Trocar logo') : tr(lang, 'Subir logo', 'Upload logo', 'Enviar logo')}
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} />
      </div>
      {wrong && (
        <div className="mt-3 rounded-[12px] border-[1.5px] border-red-200 bg-red-50 px-4 py-3" role="alert" data-testid="dev-logo-wrong">
          <div className="text-[14px] font-bold text-red-800">{tr(lang, 'Esta imagen no se pudo usar como logo', "This image can't be used as a logo", 'Esta imagem não pode ser usada como logo')}</div>
          <p className="text-[13px] text-red-700 mt-1">{wrong}</p>
          {value?.url && <p className="text-[12px] text-ink/55 mt-1">{tr(lang, 'Se mantiene el logo anterior.', 'Your previous logo stays.', 'O logo anterior continua.')}</p>}
        </div>
      )}
      {err && <div className="mt-3 text-[13px] font-medium rounded-[10px] px-3.5 py-2.5 text-red-700 bg-red-50 border border-red-200">{err}</div>}
      <p className="text-[12px] text-ink/45 mt-1.5">{tr(lang, 'Subí el logo de tu empresa. No se aceptan fotos de casas, departamentos, edificios, personas u objetos.', "Upload your company's logo. Photos of houses, apartments, buildings, people or objects are not accepted.", 'Envie o logo da sua empresa. Não aceitamos fotos de casas, apartamentos, prédios, pessoas ou objetos.')}</p>
      <PhotoCropModal open={!!crop} src={crop?.src} t={t} busy={busy} onCancel={closeCrop} onSave={save} />
    </div>
  );
}

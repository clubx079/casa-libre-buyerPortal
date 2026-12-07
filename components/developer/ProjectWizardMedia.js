'use client';
// The project wizard's "Photos" step (owner 2026-12-07: ONE photo field, no separate 3D renders
// field; the "Adjust" window on every photo; a thumbnail button on the accepted ones, or a new
// thumbnail uploaded and adjusted). Upload several at once; the first photo is the thumbnail (the
// project cover and its units' photo); move photos left / right, remove. Older projects' renders
// show in the same list (lib/devpack/mediaOrder.js). The brochure PDF; the YouTube link.
// Every photo goes through the AI photo check (lib/devpack/photoScan.js): while it runs the tile says
// "Checking…"; a photo that is turned down is marked with the reason and is never shown publicly.
import { useState } from 'react';
import { tr } from '@/lib/i18n';
import { card, btnGhost, input, label, eyebrow, api, ERR } from '@/components/developer/DevUi';
import { photoState, reasonText, urlOf, PHOTO_STATE } from '@/lib/devpack/photoCheck';
import { allMedia, MAX_MEDIA } from '@/lib/devpack/mediaOrder';
import PhotoCropModal from '@/components/account/PhotoCropModal';
import LoadingDots from '@/components/LoadingDots';

const ASPECT = 4 / 3;   // the project cards and the gallery
// the stored file through our own /api/media (same site, so the Adjust window can save it)
const editSrc = (x) => (x?.key ? `/api/media/${String(x.key).split('/').map(encodeURIComponent).join('/')}` : urlOf(x));

function Tile({ lang, url, state, reason, cover, first, last, onLeft, onRight, onCover, onAdjust, onRemove }) {
  return (
    <div className={`rounded-[10px] overflow-hidden border ${state === PHOTO_STATE.rejected ? 'border-[#8a2c22]' : cover ? 'border-ink' : 'border-ink/10'} bg-card`}>
      <div className="relative aspect-[4/3] bg-hatch1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className={`w-full h-full object-cover ${state === PHOTO_STATE.rejected ? 'opacity-40' : ''}`} />
        {cover && <span className="absolute left-1 top-1 px-1.5 py-0.5 rounded-pill bg-ink text-paper text-[10px] font-semibold">{tr(lang, 'Miniatura', 'Thumbnail', 'Miniatura')}</span>}
        {state === PHOTO_STATE.checking && <span className="absolute left-1 bottom-1 px-1.5 py-0.5 rounded-pill bg-[#f6ead2] text-[#7a5413] text-[10px] font-semibold">{tr(lang, 'Revisando…', 'Checking…', 'Verificando…')}</span>}
        {state === PHOTO_STATE.rejected && <span className="absolute left-1 bottom-1 px-1.5 py-0.5 rounded-pill bg-[#f5dfdc] text-[#8a2c22] text-[10px] font-semibold">{tr(lang, 'No aceptada', 'Not accepted', 'Não aceita')}</span>}
        <button type="button" onClick={onRemove} aria-label={tr(lang, 'Quitar', 'Remove', 'Remover')} className="absolute right-1 top-1 w-6 h-6 rounded-pill bg-card/90 text-[14px] leading-none">×</button>
      </div>
      {state === PHOTO_STATE.rejected && <p className="px-2 py-1.5 text-[11px] leading-snug text-[#8a2c22]">{reasonText(lang, reason)}</p>}
      <div className="flex items-center justify-between gap-1 px-1.5 py-1 text-[11px]">
        <button type="button" disabled={first} onClick={onLeft} aria-label={tr(lang, 'Mover a la izquierda', 'Move left', 'Mover para a esquerda')} className="w-6 h-6 rounded-pill hover:bg-ink/5 disabled:opacity-25">‹</button>
        <span className="flex items-center gap-2 min-w-0">
          {state !== PHOTO_STATE.rejected && <button type="button" onClick={onAdjust} className="font-semibold underline text-ink/70">{tr(lang, 'Ajustar', 'Adjust', 'Ajustar')}</button>}
          {onCover && <button type="button" onClick={onCover} className="font-semibold underline text-ink/70 truncate">{tr(lang, 'Usar de miniatura', 'Use as thumbnail', 'Usar como miniatura')}</button>}
        </span>
        <button type="button" disabled={last} onClick={onRight} aria-label={tr(lang, 'Mover a la derecha', 'Move right', 'Mover para a direita')} className="w-6 h-6 rounded-pill hover:bg-ink/5 disabled:opacity-25">›</button>
      </div>
    </div>
  );
}

export default function MediaStep({ lang, project, setProject, f, setF, setErr, busy, setBusy, errors = [] }) {
  const check = project?.photo_check;
  // the Adjust window: { src, fallback, replace?: url, cover?: bool, objectUrl?: string }
  const [crop, setCrop] = useState(null);
  const closeCrop = () => { if (crop?.objectUrl) URL.revokeObjectURL(crop.objectUrl); setCrop(null); };

  // files: File[]; opts: { replace: url, cover: true } for an adjusted photo / a new thumbnail
  const upload = async (kind, files, opts = {}) => {
    if (!project || !files?.length) return false;
    const form = new FormData(); form.append('kind', kind); form.append('lang', lang);
    if (opts.replace) form.append('replace', opts.replace);
    if (opts.cover) form.append('cover', '1');
    [...files].forEach((x) => form.append('file', x));
    setBusy(true); setErr('');
    const r = await api(`/api/developer/projects/${project.id}/media`, { method: 'POST', form });
    setBusy(false);
    if (!r.ok) { setErr(r.error === 'too_many' ? tr(lang, `Máximo ${r.max} fotos por proyecto.`, `At most ${r.max} photos per project.`, `No máximo ${r.max} fotos por projeto.`) : ERR(lang, r.error, r)); return false; }
    setProject(r.project);
    if (r.errors?.length) setErr(ERR(lang, r.errors[0].error));
    return true;
  };
  const remove = async (kind, url) => {
    const r = await api(`/api/developer/projects/${project.id}/media?kind=${kind}&url=${encodeURIComponent(url || '')}`, { method: 'DELETE' });
    if (r.ok) setProject(r.project); else setErr(ERR(lang, r.error, r));
  };
  const reorder = async (urls) => {
    const r = await api(`/api/developer/projects/${project.id}/media`, { method: 'PATCH', body: { order: urls } });
    if (r.ok) setProject(r.project); else setErr(ERR(lang, r.error, r));
  };
  const swap = (urls, i, j) => { const a = [...urls]; [a[i], a[j]] = [a[j], a[i]]; return a; };

  const items = allMedia(project);
  const urls = items.map(urlOf);
  const kindOf = (u) => ((project?.renders || []).some((x) => urlOf(x) === u) ? 'render' : 'photo');
  const thumb = items[0] || null;
  const thumbState = thumb ? photoState(check, urlOf(thumb)) : null;

  // pick one file → the Adjust window first; several → uploaded as they are (each can be adjusted later)
  const pick = (files, { cover = false } = {}) => {
    const list = [...(files || [])];
    if (!list.length) return;
    if (list.length === 1 || cover) {
      const objectUrl = URL.createObjectURL(list[0]);
      setCrop({ src: objectUrl, objectUrl, cover, file: list[0] });
    } else upload('photo', list);
  };
  const saveCrop = async (blob) => {
    const file = new File([blob], 'photo.jpg', { type: 'image/jpeg' });
    const ok = await upload('photo', [file], { replace: crop?.replace || null, cover: !!crop?.cover });
    if (ok) closeCrop();
  };
  const cropT = {
    cropTitle: crop?.cover ? tr(lang, 'Ajustá la miniatura', 'Adjust the thumbnail', 'Ajuste a miniatura') : tr(lang, 'Ajustá la foto', 'Adjust the photo', 'Ajuste a foto'),
    cropHint: tr(lang, 'Arrastrá la foto y usá el zoom para elegir qué parte se ve.', 'Drag the photo and use the zoom to choose what shows.', 'Arraste a foto e use o zoom para escolher o que aparece.'),
    cropSave: tr(lang, 'Guardar', 'Save', 'Salvar'), cancel: tr(lang, 'Cancelar', 'Cancel', 'Cancelar'), uploading: tr(lang, 'Subiendo…', 'Uploading…', 'Enviando…'),
    zoom: 'Zoom', zoomIn: tr(lang, 'Acercar', 'Zoom in', 'Aumentar zoom'), zoomOut: tr(lang, 'Alejar', 'Zoom out', 'Diminuir zoom'),
  };

  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-ink/60">{tr(lang,
        'Revisamos cada foto automáticamente, igual que en los avisos. Solo se publican las fotos aceptadas.',
        'Every photo is checked automatically, the same as on listings. Only accepted photos are published.',
        'Cada foto é verificada automaticamente, como nos anúncios. Só as fotos aceitas são publicadas.')}</p>

      {/* the thumbnail: the project card, the top of its page and its units' photo */}
      <div className={`${card} p-5 grid gap-3 sm:grid-cols-[220px_1fr] sm:items-center`}>
        <div className="relative aspect-[4/3] rounded-[10px] overflow-hidden border border-ink/15 bg-hatch1">
          {thumb
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={urlOf(thumb)} alt="" className={`w-full h-full object-cover ${thumbState === PHOTO_STATE.rejected ? 'opacity-40' : ''}`} />
            : <span className="absolute inset-0 grid place-items-center text-[12px] text-ink/45">{tr(lang, 'Sin miniatura', 'No thumbnail', 'Sem miniatura')}</span>}
        </div>
        <div className="grid gap-2">
          <div className={eyebrow}>{tr(lang, 'Miniatura', 'Thumbnail', 'Miniatura')}</div>
          <p className="text-[12px] text-ink/55">{tr(lang,
            'Es la foto del proyecto en los listados y la primera de su página. Elegí cualquier foto aceptada de abajo con "Usar de miniatura", o subí una nueva.',
            'It is the project photo in the listings and the first one on its page. Pick any accepted photo below with "Use as thumbnail", or upload a new one.',
            'É a foto do projeto nas listagens e a primeira da página. Escolha qualquer foto aceita abaixo com "Usar como miniatura", ou envie uma nova.')}</p>
          {thumbState === PHOTO_STATE.checking && <p className="text-[12px] text-[#7a5413]">{tr(lang, 'La estamos revisando; se muestra apenas se acepte.', 'We are checking it; it shows as soon as it is accepted.', 'Estamos verificando; aparece assim que for aceita.')}</p>}
          {thumbState === PHOTO_STATE.rejected && <p className="text-[12px] text-[#8a2c22]">{tr(lang, 'Esta foto no fue aceptada. Elegí otra o subí una nueva.', 'This photo was not accepted. Pick another one or upload a new one.', 'Esta foto não foi aceita. Escolha outra ou envie uma nova.')}</p>}
          <div className="flex flex-wrap gap-2">
            <label className={`${btnGhost} ${busy ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
              {tr(lang, 'Subir una nueva miniatura', 'Upload a new thumbnail', 'Enviar uma nova miniatura')}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { pick(e.target.files, { cover: true }); e.target.value = ''; }} />
            </label>
            {thumb && thumbState !== PHOTO_STATE.rejected && (
              <button type="button" disabled={busy} className={btnGhost} onClick={() => setCrop({ src: editSrc(thumb), fallback: urlOf(thumb), replace: urlOf(thumb), cover: true })}>
                {tr(lang, 'Ajustar la miniatura', 'Adjust the thumbnail', 'Ajustar a miniatura')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* every photo (and 3D render), one field */}
      <div className={`${card} p-5 grid gap-3 ${errors.includes('photos') ? 'border-[#8a2c22]' : ''}`}>
        <div>
          <div className={eyebrow}>{tr(lang, 'Fotos y renders', 'Photos and renders', 'Fotos e renders')}</div>
          <p className="text-[12px] text-ink/50 mt-1">{tr(lang,
            'Fotos de la obra, renders 3D, planos y amenities, todo acá. Podés subir varias a la vez; "Ajustar" para elegir qué parte se ve.',
            'Site photos, 3D renders, floor plans and amenities, all here. You can upload several at once; "Adjust" to choose what shows.',
            'Fotos da obra, renders 3D, plantas e áreas comuns, tudo aqui. Você pode enviar várias de uma vez; "Ajustar" para escolher o que aparece.')}</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {items.map((x, i) => {
            const u = urlOf(x);
            const state = photoState(check, u);
            return (
              <Tile key={u} lang={lang} url={u} state={state} reason={check?.[u]?.reason}
                cover={i === 0} first={i === 0} last={i === items.length - 1}
                onLeft={() => reorder(swap(urls, i, i - 1))} onRight={() => reorder(swap(urls, i, i + 1))}
                onCover={i > 0 && state === PHOTO_STATE.ok ? () => reorder([u, ...urls.filter((y) => y !== u)]) : null}
                onAdjust={() => setCrop({ src: editSrc(x), fallback: u, replace: u, cover: i === 0 })}
                onRemove={() => remove(kindOf(u), u)} />
            );
          })}
          {items.length < MAX_MEDIA && (
            <label className={`aspect-[4/3] rounded-[10px] border border-dashed border-ink/30 grid place-items-center text-[12px] text-ink/55 text-center px-1 ${busy ? 'opacity-50 pointer-events-none' : 'cursor-pointer hover:bg-ink/5'}`}>
              {busy ? <LoadingDots /> : `+ ${tr(lang, 'Agregar fotos', 'Add photos', 'Adicionar fotos')}`}
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
            </label>
          )}
        </div>
        {errors.includes('photos') && <p className="text-[13px] font-medium text-[#8a2c22]">{tr(lang, 'Subí al menos una foto.', 'Upload at least one photo.', 'Envie pelo menos uma foto.')}</p>}
      </div>
      <PhotoCropModal open={!!crop} src={crop?.src} fallbackSrc={crop?.fallback || null} t={cropT} busy={busy} aspect={ASPECT} round={false} onCancel={closeCrop} onSave={saveCrop}
        onError={() => { closeCrop(); setErr(tr(lang, 'Esta foto no se puede ajustar. Subila de nuevo y ajustala antes de guardar.', "This photo can't be adjusted. Upload it again and adjust it before saving.", 'Esta foto não pode ser ajustada. Envie de novo e ajuste antes de salvar.')); }} />

      <div className={`${card} p-5 grid gap-3`}>
        <div className={eyebrow}>{tr(lang, 'Brochure (PDF, opcional)', 'Brochure (PDF, optional)', 'Folheto (PDF, opcional)')}</div>
        <div className="flex flex-wrap items-center gap-3 text-[14px]">
          {project?.brochure_url
            ? <><a href={project.brochure_url} target="_blank" rel="noopener noreferrer" className="underline font-semibold">{tr(lang, 'Ver brochure', 'View brochure', 'Ver folheto')}</a><button type="button" onClick={() => remove('brochure')} className={btnGhost}>{tr(lang, 'Quitar', 'Remove', 'Remover')}</button></>
            : <span className="text-ink/50">{tr(lang, 'Todavía no subiste un brochure', 'No brochure PDF uploaded yet', 'Nenhum folheto em PDF enviado ainda')}</span>}
          <label className={`${btnGhost} cursor-pointer`}>{tr(lang, 'Subir PDF', 'Upload PDF', 'Enviar PDF')}<input type="file" accept="application/pdf" className="hidden" onChange={(e) => { upload('brochure', e.target.files); e.target.value = ''; }} /></label>
        </div>
      </div>

      <div className={`${card} p-5`}>
        <label className={label}>{tr(lang, 'Video (enlace de YouTube, opcional)', 'Video (YouTube link, optional)', 'Vídeo (link do YouTube, opcional)')}</label>
        <input className={`${input} ${errors.includes('video') ? 'border-[#8a2c22]' : ''}`} value={f.video} onChange={(e) => setF((s) => ({ ...s, video: e.target.value }))} placeholder="https://www.youtube.com/watch?v=" />
        {errors.includes('video') && <p className="mt-1 text-[12px] font-medium text-[#8a2c22]">{tr(lang, 'Pegá un enlace de YouTube (https://…).', 'Paste a YouTube link (https://…).', 'Cole um link do YouTube (https://…).')}</p>}
      </div>
    </div>
  );
}

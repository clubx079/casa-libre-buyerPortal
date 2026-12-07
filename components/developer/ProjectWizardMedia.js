'use client';
// The project wizard's "Photos and renders" step: upload (several at once), the first photo is the
// cover (move photos left / right or "Make cover"), remove; the brochure PDF; the YouTube link.
// Every photo and render goes through the AI photo check (lib/devpack/photoScan.js): while it runs
// the tile says "Checking…"; a photo that is turned down is marked with the reason and is never
// shown publicly — the developer removes it and uploads another.
import { tr } from '@/lib/i18n';
import { card, btnGhost, input, label, eyebrow, api, ERR } from '@/components/developer/DevUi';
import { photoState, reasonText, urlOf, PHOTO_STATE } from '@/lib/devpack/photoCheck';
import LoadingDots from '@/components/LoadingDots';

const MAX = { photo: 30, render: 20 };

function Tile({ lang, url, state, reason, cover, first, last, onLeft, onRight, onCover, onRemove }) {
  return (
    <div className={`rounded-[10px] overflow-hidden border ${state === PHOTO_STATE.rejected ? 'border-[#8a2c22]' : 'border-ink/10'} bg-card`}>
      <div className="relative aspect-[4/3] bg-hatch1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className={`w-full h-full object-cover ${state === PHOTO_STATE.rejected ? 'opacity-40' : ''}`} />
        {cover && <span className="absolute left-1 top-1 px-1.5 py-0.5 rounded-pill bg-ink text-paper text-[10px] font-semibold">{tr(lang, 'Portada', 'Cover', 'Capa')}</span>}
        {state === PHOTO_STATE.checking && <span className="absolute left-1 bottom-1 px-1.5 py-0.5 rounded-pill bg-[#f6ead2] text-[#7a5413] text-[10px] font-semibold">{tr(lang, 'Revisando…', 'Checking…', 'Verificando…')}</span>}
        {state === PHOTO_STATE.rejected && <span className="absolute left-1 bottom-1 px-1.5 py-0.5 rounded-pill bg-[#f5dfdc] text-[#8a2c22] text-[10px] font-semibold">{tr(lang, 'No aceptada', 'Not accepted', 'Não aceita')}</span>}
        <button type="button" onClick={onRemove} aria-label={tr(lang, 'Quitar', 'Remove', 'Remover')} className="absolute right-1 top-1 w-6 h-6 rounded-pill bg-card/90 text-[14px] leading-none">×</button>
      </div>
      {state === PHOTO_STATE.rejected && <p className="px-2 py-1.5 text-[11px] leading-snug text-[#8a2c22]">{reasonText(lang, reason)}</p>}
      <div className="flex items-center justify-between gap-1 px-1.5 py-1 text-[11px]">
        <button type="button" disabled={first} onClick={onLeft} aria-label={tr(lang, 'Mover a la izquierda', 'Move left', 'Mover para a esquerda')} className="w-6 h-6 rounded-pill hover:bg-ink/5 disabled:opacity-25">‹</button>
        {onCover && !cover ? <button type="button" onClick={onCover} className="font-semibold underline text-ink/70">{tr(lang, 'Hacer portada', 'Make cover', 'Tornar capa')}</button> : <span />}
        <button type="button" disabled={last} onClick={onRight} aria-label={tr(lang, 'Mover a la derecha', 'Move right', 'Mover para a direita')} className="w-6 h-6 rounded-pill hover:bg-ink/5 disabled:opacity-25">›</button>
      </div>
    </div>
  );
}

export default function MediaStep({ lang, project, setProject, f, setF, setErr, busy, setBusy, errors = [] }) {
  const check = project?.photo_check;
  const upload = async (kind, files) => {
    if (!project || !files?.length) return;
    const form = new FormData(); form.append('kind', kind); form.append('lang', lang);
    [...files].forEach((x) => form.append('file', x));
    setBusy(true); setErr('');
    const r = await api(`/api/developer/projects/${project.id}/media`, { method: 'POST', form });
    setBusy(false);
    if (!r.ok) { setErr(r.error === 'too_many' ? tr(lang, `Máximo ${r.max} por proyecto.`, `At most ${r.max} per project.`, `No máximo ${r.max} por projeto.`) : ERR(lang, r.error, r)); return; }
    setProject(r.project);
    if (r.errors?.length) setErr(ERR(lang, r.errors[0].error));
  };
  const remove = async (kind, url) => {
    const r = await api(`/api/developer/projects/${project.id}/media?kind=${kind}&url=${encodeURIComponent(url || '')}`, { method: 'DELETE' });
    if (r.ok) setProject(r.project); else setErr(ERR(lang, r.error, r));
  };
  const reorder = async (kind, urls) => {
    const r = await api(`/api/developer/projects/${project.id}/media`, { method: 'PATCH', body: { kind, order: urls } });
    if (r.ok) setProject(r.project); else setErr(ERR(lang, r.error, r));
  };
  const swap = (urls, i, j) => { const a = [...urls]; [a[i], a[j]] = [a[j], a[i]]; return a; };

  const group = (kind, col, title, hint) => {
    const urls = (project?.[col] || []).map(urlOf).filter(Boolean);
    return (
      <div className={`${card} p-5 grid gap-3`}>
        <div>
          <div className={eyebrow}>{title}</div>
          <p className="text-[12px] text-ink/50 mt-1">{hint}</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {urls.map((u, i) => (
            <Tile key={u} lang={lang} url={u} state={photoState(check, u)} reason={check?.[u]?.reason}
              cover={kind === 'photo' && i === 0} first={i === 0} last={i === urls.length - 1}
              onLeft={() => reorder(kind, swap(urls, i, i - 1))} onRight={() => reorder(kind, swap(urls, i, i + 1))}
              onCover={kind === 'photo' ? () => reorder(kind, [u, ...urls.filter((x) => x !== u)]) : null}
              onRemove={() => remove(kind, u)} />
          ))}
          {urls.length < MAX[kind] && (
            <label className={`aspect-[4/3] rounded-[10px] border border-dashed border-ink/30 grid place-items-center text-[12px] text-ink/55 text-center px-1 ${busy ? 'opacity-50 pointer-events-none' : 'cursor-pointer hover:bg-ink/5'}`}>
              {busy ? <LoadingDots /> : `+ ${title}`}
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" onChange={(e) => { upload(kind, e.target.files); e.target.value = ''; }} />
            </label>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-ink/60">{tr(lang,
        'Revisamos cada foto automáticamente, igual que en los avisos. Solo se publican las fotos aceptadas.',
        'Every photo is checked automatically, the same as on listings. Only accepted photos are published.',
        'Cada foto é verificada automaticamente, como nos anúncios. Só as fotos aceitas são publicadas.')}</p>
      {group('photo', 'photos', tr(lang, 'Fotos', 'Photos', 'Fotos'), tr(lang, 'La primera es la portada del proyecto y la foto de sus unidades.', 'The first one is the project cover and the photo of its units.', 'A primeira é a capa do projeto e a foto das suas unidades.'))}
      {group('render', 'renders', tr(lang, 'Renders', 'Renders', 'Renders'), tr(lang, 'Imágenes 3D del proyecto terminado.', '3D images of the finished project.', 'Imagens 3D do projeto pronto.'))}
      {errors.includes('photos') && <p className="text-[13px] font-medium text-[#8a2c22]">{tr(lang, 'Subí al menos una foto o render.', 'Upload at least one photo or render.', 'Envie pelo menos uma foto ou render.')}</p>}

      <div className={`${card} p-5 grid gap-3`}>
        <div className={eyebrow}>{tr(lang, 'Brochure (PDF, opcional)', 'Brochure (PDF, optional)', 'Folheto (PDF, opcional)')}</div>
        <div className="flex flex-wrap items-center gap-3 text-[14px]">
          {project?.brochure_url
            ? <><a href={project.brochure_url} target="_blank" rel="noopener noreferrer" className="underline font-semibold">{tr(lang, 'Ver brochure', 'View brochure', 'Ver folheto')}</a><button type="button" onClick={() => remove('brochure')} className={btnGhost}>{tr(lang, 'Quitar', 'Remove', 'Remover')}</button></>
            : <span className="text-ink/50">{tr(lang, 'Sin brochure', 'No brochure', 'Sem folheto')}</span>}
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

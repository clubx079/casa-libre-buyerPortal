'use client';
// Project form for the developer area (new + edit). Saves to /api/developer/projects (draft),
// uploads photos / renders / brochure to /api/developer/projects/<id>/media, and "Enviar a
// revisión" sends it to the team (/submit). A new project over the plan limit gets the upgrade offer.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import { STAGES, moneyShort } from '@/lib/devpack/view';
import { STAGE_DB_TO_UI } from '@/lib/devpack/core';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead, ReviewPill, api, ERR } from '@/components/developer/DevUi';

const MONTHS = { es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], pt: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] };
const YEAR0 = new Date().getFullYear();
const YEARS = Array.from({ length: 8 }, (_, i) => YEAR0 - 1 + i);
const urlOf = (x) => (typeof x === 'string' ? x : x?.url);

function Section({ title, children }) {
  return <div className={`${card} p-5 grid gap-4`}><div className={eyebrow}>{title}</div>{children}</div>;
}

// "You reached your plan limit" with the upgrade the server offered (core.upgradeOffer).
export function UpgradeOffer({ lang, plan, limit, onClose }) {
  const up = limit?.upgrade;
  return (
    <div data-testid="upgrade-offer">
      <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Llegaste al límite de tu plan', 'You reached your plan limit', 'Você atingiu o limite do seu plano')}</h2>
      <p className="mt-2 text-[14px] text-ink/65">{tr(lang, `Tu plan ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'proyecto' : 'proyectos'}.`, `Your ${plan?.name || ''} plan allows ${limit?.limit} ${limit?.limit === 1 ? 'project' : 'projects'}.`, `Seu plano ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'projeto' : 'projetos'}.`)}{' '}
        {up ? (up.comingSoon
          ? tr(lang, `Pasá a ${up.name} para publicar hasta ${up.maxProjects} proyectos (US$${up.priceUsd}/mes, disponible próximamente: escribinos y te avisamos primero).`, `Move to ${up.name} to list up to ${up.maxProjects} projects (US$${up.priceUsd}/month, coming soon: write to us and we'll tell you first).`, `Passe para o ${up.name} para publicar até ${up.maxProjects} projetos (US$${up.priceUsd}/mês, em breve: escreva para nós e avisamos primeiro).`)
          : tr(lang, `Pasá a ${up.name} para publicar hasta ${up.maxProjects} proyectos (US$${up.priceUsd}/mes).`, `Move to ${up.name} to list up to ${up.maxProjects} projects (US$${up.priceUsd}/month).`, `Passe para o ${up.name} para publicar até ${up.maxProjects} projetos (US$${up.priceUsd}/mês).`))
          : ''}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{tr(lang, 'Ver planes', 'See plans', 'Ver planos')}</Link>
        <a href="mailto:hola@casa-libre.com.py?subject=Cambio%20de%20plan" className={btnGhost}>{tr(lang, 'Escribinos', 'Write to us', 'Escreva para nós')}</a>
        {onClose && <button onClick={onClose} className={btnGhost}>{tr(lang, 'Cerrar', 'Close', 'Fechar')}</button>}
      </div>
    </div>
  );
}

export default function ProjectForm({ lang, project: initial, numbers = [] }) {
  const router = useRouter();
  const [project, setProject] = useState(initial || null);
  const editing = !!project;
  const [y0, m0] = (initial?.delivery_date ? String(initial.delivery_date).slice(0, 7) : `${YEAR0 + 2}-06`).split('-');
  const [f, setF] = useState({
    name: initial?.name || '', city: initial?.city || COUNTRY.cities?.[0]?.name || '', zone: initial?.zone || '', address: initial?.address || '',
    lat: initial?.latitude ?? '', lng: initial?.longitude ?? '', month: m0, year: y0, stage: STAGE_DB_TO_UI[initial?.stage] || 'presale',
    video: initial?.video_url || '', description: initial?.description || '', amenities: (initial?.amenities || []).join(', '),
    floors: initial?.floors ?? '', totalUnits: initial?.total_units ?? '',
  });
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cities = [...new Set([...(COUNTRY.cities || []).map((c) => c.name), ...(f.city ? [f.city] : [])])];

  const body = () => ({ name: f.name, city: f.city, zone: f.zone, address: f.address, lat: f.lat, lng: f.lng, stage: f.stage, delivery: `${f.year}-${f.month}`, video: f.video, description: f.description, amenities: f.amenities, floors: f.floors, totalUnits: f.totalUnits, currency: COUNTRY.currencyCode });

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true); setErr(''); setFlash('');
    const r = editing ? await api(`/api/developer/projects/${project.id}`, { method: 'PATCH', body: body() }) : await api('/api/developer/projects', { method: 'POST', body: body() });
    setBusy(false);
    if (!r.ok) { if (r.error === 'project_limit') { setLimit(r); return; } setErr(ERR(lang, r.error, r)); return; }
    setProject(r.project);
    setFlash(tr(lang, 'Guardado.', 'Saved.', 'Salvo.'));
    if (!editing) router.replace(`/cuenta/desarrollador/proyectos/${r.project.id}`);
  };

  const upload = async (kind, files) => {
    if (!project || !files?.length) return;
    const form = new FormData(); form.append('kind', kind);
    [...files].forEach((x) => form.append('file', x));
    setBusy(true); setErr('');
    const r = await api(`/api/developer/projects/${project.id}/media`, { method: 'POST', form });
    setBusy(false);
    if (!r.ok) { setErr(ERR(lang, r.error, r)); return; }
    setProject(r.project);
    if (r.errors?.length) setErr(ERR(lang, r.errors[0].error));
  };
  const removeMedia = async (kind, url) => {
    const r = await api(`/api/developer/projects/${project.id}/media?kind=${kind}&url=${encodeURIComponent(url || '')}`, { method: 'DELETE' });
    if (r.ok) setProject(r.project);
  };
  const submit = async () => {
    const saved = await api(`/api/developer/projects/${project.id}`, { method: 'PATCH', body: body() });
    if (!saved.ok) { setErr(ERR(lang, saved.error, saved)); return; }
    const r = await api(`/api/developer/projects/${project.id}/submit`, { method: 'POST' });
    if (!r.ok) { setErr(ERR(lang, r.error, r)); return; }
    setProject(r.project);
    setFlash(tr(lang, 'Enviado a revisión. Te avisamos por email y WhatsApp cuando esté publicado.', "Sent for review. We'll let you know by email and WhatsApp when it's live.", 'Enviado para revisão. Avisamos por e-mail e WhatsApp quando for publicado.'));
  };

  if (limit) return <div className={`${card} p-6 max-w-lg`}><UpgradeOffer lang={lang} plan={{ name: limit.plan }} limit={limit} /></div>;

  const media = (col) => (project?.[col] || []).map(urlOf).filter(Boolean);
  return (
    <div>
      <PageHead title={editing ? tr(lang, `Editar ${project.name}`, `Edit ${project.name}`, `Editar ${project.name}`) : tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}
        sub={editing ? <span className="inline-flex items-center gap-2"><ReviewPill lang={lang} status={project.status} />{project.status === 'approved' && <span>{tr(lang, 'Los cambios se ven enseguida.', 'Changes show right away.', 'As alterações aparecem na hora.')}</span>}</span> : tr(lang, 'Cada proyecto nuevo pasa por revisión antes de publicarse.', 'Every new project is reviewed before it goes live.', 'Cada projeto novo passa por revisão antes de ser publicado.')} />
      {project?.review_note && project.status === 'draft' && <div className="mb-4 max-w-3xl rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]"><b>{tr(lang, 'El equipo pidió cambios:', 'The team asked for changes:', 'A equipe pediu alterações:')}</b> {project.review_note}</div>}
      <form onSubmit={save} className="grid gap-4 max-w-3xl">
        <Section title={tr(lang, 'Datos del proyecto', 'Project details', 'Dados do projeto')}>
          <div><label className={label}>{tr(lang, 'Nombre del proyecto', 'Project name', 'Nome do projeto')}</label><input className={input} value={f.name} onChange={set('name')} placeholder="Torre Ejemplo" /></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Ciudad', 'City', 'Cidade')}</label><select className={input} value={f.city} onChange={set('city')}>{cities.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className={label}>{tr(lang, 'Zona o barrio', 'Area or neighbourhood', 'Zona ou bairro')}</label><input className={input} value={f.zone} onChange={set('zone')} placeholder="Villa Morra" /></div>
          </div>
          <div><label className={label}>{tr(lang, 'Dirección (opcional)', 'Address (optional)', 'Endereço (opcional)')}</label><input className={input} value={f.address} onChange={set('address')} /></div>
          <div>
            <label className={label}>{tr(lang, 'Ubicación en el mapa (latitud y longitud)', 'Map location (latitude and longitude)', 'Localização no mapa (latitude e longitude)')}</label>
            <div className="grid grid-cols-2 gap-3">
              <input className={input} value={f.lat} onChange={set('lat')} inputMode="decimal" placeholder="-25.2905" aria-label="lat" />
              <input className={input} value={f.lng} onChange={set('lng')} inputMode="decimal" placeholder="-57.5786" aria-label="lng" />
            </div>
            <p className="text-[12px] text-ink/45 mt-1.5">{tr(lang, 'En Google Maps: clic derecho sobre el terreno → copiá los dos números.', 'In Google Maps: right-click the plot → copy the two numbers.', 'No Google Maps: clique direito no terreno → copie os dois números.')}</p>
          </div>
        </Section>

        <Section title={tr(lang, 'Entrega y etapa', 'Delivery and stage', 'Entrega e etapa')}>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Entrega', 'Delivery', 'Entrega')}</label>
              <div className="grid grid-cols-2 gap-2">
                <select className={input} value={f.month} onChange={set('month')}>{MONTHS[lang].map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
                <select className={input} value={f.year} onChange={set('year')}>{YEARS.map((y) => <option key={y} value={String(y)}>{y}</option>)}</select>
              </div>
            </div>
            <div><label className={label}>{tr(lang, 'Etapa', 'Stage', 'Etapa')}</label>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.entries(STAGES).map(([k, v]) => (
                  <button type="button" key={k} onClick={() => setF({ ...f, stage: k })} className={`rounded-input border px-1.5 py-2.5 text-[12px] font-semibold leading-tight ${f.stage === k ? 'bg-ink text-paper border-ink' : 'border-ink/20 text-ink/70'}`}>{k === 'ready' ? tr(lang, 'Listo', 'Ready', 'Pronto') : v[lang] || v.es}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Pisos (opcional)', 'Floors (optional)', 'Andares (opcional)')}</label><input className={input} inputMode="numeric" value={f.floors} onChange={set('floors')} placeholder="18" /></div>
            <div><label className={label}>{tr(lang, 'Unidades en total (opcional)', 'Total units (optional)', 'Unidades no total (opcional)')}</label><input className={input} inputMode="numeric" value={f.totalUnits} onChange={set('totalUnits')} placeholder="96" /></div>
          </div>
          {project && (project.price_from || project.price_to) ? <p className="text-[13px] text-ink/60">{tr(lang, 'Precios (de tus unidades):', 'Prices (from your units):', 'Preços (das suas unidades):')} <b>{moneyShort(Number(project.price_from), project.currency)} – {moneyShort(Number(project.price_to), project.currency)}</b></p> : null}
        </Section>

        <Section title={tr(lang, 'Descripción', 'Description', 'Descrição')}>
          <textarea className={`${input} min-h-[130px]`} value={f.description} onChange={set('description')} placeholder="Torre de 18 pisos con amenities…" />
          <div><label className={label}>{tr(lang, 'Amenities (separados por coma)', 'Amenities (comma separated)', 'Amenidades (separadas por vírgula)')}</label><input className={input} value={f.amenities} onChange={set('amenities')} placeholder="Piscina, gimnasio, cowork" /></div>
          <div><label className={label}>{tr(lang, 'Video (enlace de YouTube)', 'Video (YouTube link)', 'Vídeo (link do YouTube)')}</label><input className={input} value={f.video} onChange={set('video')} placeholder="https://www.youtube.com/watch?v=" /></div>
        </Section>

        {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
        {flash && <p className="text-[13px] text-[#24533a]">{flash}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={btnPrimary}>{busy ? '…' : editing ? tr(lang, 'Guardar cambios', 'Save changes', 'Salvar alterações') : tr(lang, 'Crear proyecto', 'Create project', 'Criar projeto')}</button>
          <Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</Link>
        </div>
      </form>

      {project && (
        <div className="grid gap-4 max-w-3xl mt-6">
          {[['photo', 'photos', tr(lang, 'Fotos', 'Photos', 'Fotos')], ['render', 'renders', tr(lang, 'Renders', 'Renders', 'Renders')]].map(([kind, col, title]) => (
            <Section key={kind} title={title}>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {media(col).map((u, i) => (
                  <div key={u} className="relative aspect-[4/3] rounded-[10px] overflow-hidden bg-hatch1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="" className="w-full h-full object-cover" />
                    {kind === 'photo' && i === 0 && <span className="absolute left-1 top-1 px-1.5 py-0.5 rounded-pill bg-ink text-paper text-[10px] font-semibold">{tr(lang, 'Portada', 'Cover', 'Capa')}</span>}
                    <button type="button" onClick={() => removeMedia(kind, u)} aria-label={tr(lang, 'Quitar', 'Remove', 'Remover')} className="absolute right-1 top-1 w-6 h-6 rounded-pill bg-card/90 text-[14px] leading-none">×</button>
                  </div>
                ))}
                <label className="aspect-[4/3] rounded-[10px] border border-dashed border-ink/30 grid place-items-center text-[12px] text-ink/55 text-center cursor-pointer hover:bg-ink/5 px-1">
                  + {title}
                  <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" onChange={(e) => { upload(kind, e.target.files); e.target.value = ''; }} />
                </label>
              </div>
            </Section>
          ))}
          <Section title={tr(lang, 'Brochure (PDF)', 'Brochure (PDF)', 'Folheto (PDF)')}>
            <div className="flex flex-wrap items-center gap-3 text-[14px]">
              {project.brochure_url ? <><a href={project.brochure_url} target="_blank" rel="noopener noreferrer" className="underline font-semibold">{tr(lang, 'Ver brochure', 'View brochure', 'Ver folheto')}</a><button type="button" onClick={() => removeMedia('brochure')} className={btnGhost}>{tr(lang, 'Quitar', 'Remove', 'Remover')}</button></> : <span className="text-ink/50">{tr(lang, 'Sin brochure', 'No brochure', 'Sem folheto')}</span>}
              <label className={`${btnGhost} cursor-pointer`}>{tr(lang, 'Subir PDF', 'Upload PDF', 'Enviar PDF')}<input type="file" accept="application/pdf" className="hidden" onChange={(e) => { upload('brochure', e.target.files); e.target.value = ''; }} /></label>
            </div>
          </Section>
          <Section title={tr(lang, 'WhatsApp de ventas', 'Sales WhatsApp', 'WhatsApp de vendas')}>
            <div className="font-mono text-[14px]">{numbers.length ? numbers.join(' · ') : '—'}</div>
            <p className="text-[12px] text-ink/50">{tr(lang, 'Las consultas rotan entre tus números. Se cambian en tu perfil de desarrollador.', 'Enquiries rotate between your numbers. Change them in your developer profile.', 'As consultas alternam entre seus números. Altere no seu perfil.')}</p>
          </Section>
          <div className={`${card} p-5 flex flex-wrap items-center justify-between gap-3`}>
            <div className="text-[14px]">
              <Link href={`/cuenta/desarrollador/proyectos/${project.id}/unidades`} className="font-semibold underline">{tr(lang, 'Unidades del proyecto', 'Project units', 'Unidades do projeto')}</Link>
              <span className="text-ink/55"> · {tr(lang, 'una por una o con una planilla', 'one by one or with a spreadsheet', 'uma a uma ou com uma planilha')}</span>
            </div>
            {project.status === 'draft' && <button type="button" onClick={submit} className={btnPrimary}>{tr(lang, 'Enviar a revisión', 'Send for review', 'Enviar para revisão')}</button>}
            {project.status === 'pending_review' && <Pill tone="warn">{tr(lang, 'En revisión', 'In review', 'Em revisão')}</Pill>}
          </div>
        </div>
      )}
    </div>
  );
}

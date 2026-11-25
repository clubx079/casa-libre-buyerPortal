'use client';
// Project form for the developer area (new + edit). Phase 1: front-end only; "Guardar" just flips
// to the "Enviado a revisión" state. Files are previewed with object URLs and never uploaded.
import { useState } from 'react';
import Link from 'next/link';
import { tr } from '@/lib/i18n';
import { STAGES, ME, PROJECTS, CITIES, gs } from '@/lib/devPackagesMock';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead, myProjects } from '@/components/developer/DevUi';

const MONTHS = { es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], pt: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] };
const YEARS = [2026, 2027, 2028, 2029, 2030, 2031];
// The developer's WhatsApp sales numbers (sample: every number used on ME's projects).
export const devNumbers = () => [...new Set(myProjects().flatMap((p) => p.whatsapp))];
const digits = (s) => String(s || '').replace(/\D/g, '');

// Defined outside the form so inputs keep focus between renders.
function Section({ title, children }) {
  return <div className={`${card} p-5 grid gap-4`}><div className={eyebrow}>{title}</div>{children}</div>;
}

export default function ProjectForm({ lang, project }) {
  const editing = !!project;
  const [y0, m0] = (project?.delivery || '2028-06').split('-');
  const [f, setF] = useState({
    name: project?.name || '', city: project?.city || 'Asunción', zone: project?.zone || '',
    lat: project?.lat ?? '', lng: project?.lng ?? '', priceFrom: project?.priceFrom ?? '', priceTo: project?.priceTo ?? '',
    month: m0, year: y0, stage: project?.stage || 'presale', video: project?.video || '',
    descEs: project?.description || '', descEn: '',
  });
  const [photos, setPhotos] = useState((project?.photos || []).map((url) => ({ url, name: '' })));
  const [brochure, setBrochure] = useState(project?.brochure ? 'brochure.pdf' : '');
  const [wa, setWa] = useState(project?.whatsapp || devNumbers().slice(0, 1));
  const [descTab, setDescTab] = useState('es');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cities = [...new Set([...CITIES.map((c) => c.name), 'Encarnación', 'Ciudad del Este', 'Lambaré', 'Fernando de la Mora'])];

  const addPhotos = (e) => { const files = [...(e.target.files || [])]; setPhotos([...photos, ...files.map((x) => ({ url: URL.createObjectURL(x), name: x.name }))]); e.target.value = ''; };
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim() || !f.zone.trim() || !f.priceFrom || !f.descEs.trim() || !wa.length) {
      setErr(tr(lang, 'Completá nombre, barrio, precio desde, descripción en español y al menos un WhatsApp.', 'Fill in name, neighbourhood, price from, Spanish description and at least one WhatsApp.', 'Preencha nome, bairro, preço a partir de, descrição em espanhol e pelo menos um WhatsApp.'));
      return;
    }
    if (f.priceTo && Number(digits(f.priceTo)) < Number(digits(f.priceFrom))) { setErr(tr(lang, 'El precio hasta no puede ser menor que el precio desde.', 'Price to cannot be lower than price from.', 'O preço até não pode ser menor que o preço a partir de.')); return; }
    setErr(''); setSent(true);
  };

  if (sent) {
    return (
      <div className={`${card} p-6 max-w-lg`}>
        <Pill tone="warn">{tr(lang, 'Enviado a revisión', 'Sent for review', 'Enviado para revisão')}</Pill>
        <h1 className="mt-3 text-[24px] font-bold tracking-head leading-tight">{f.name}</h1>
        <p className="mt-2 text-[14px] text-ink/60">{tr(lang, 'El equipo revisa el proyecto, normalmente el mismo día. Te avisamos por email y WhatsApp cuando esté publicado.', "The team reviews the project, usually the same day. We'll let you know by email and WhatsApp when it's live.", 'A equipe revisa o projeto, normalmente no mesmo dia. Avisamos por e-mail e WhatsApp quando for publicado.')}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {editing && <Link href={`/cuenta/desarrollador/proyectos/${project.id}/unidades`} className={btnPrimary}>{tr(lang, 'Cargar unidades', 'Add units', 'Cadastrar unidades')}</Link>}
          <Link href="/cuenta/desarrollador/proyectos" className={editing ? btnGhost : btnPrimary}>{tr(lang, 'Volver a mis proyectos', 'Back to my projects', 'Voltar aos meus projetos')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead title={editing ? tr(lang, `Editar ${project.name}`, `Edit ${project.name}`, `Editar ${project.name}`) : tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}
        sub={tr(lang, 'Cada cambio pasa por revisión antes de publicarse.', 'Every change is reviewed before it goes live.', 'Cada alteração passa por revisão antes de ser publicada.')} />
      <form onSubmit={save} className="grid gap-4 max-w-3xl">
        <Section title={tr(lang, 'Datos del proyecto', 'Project details', 'Dados do projeto')}>
          <div><label className={label}>{tr(lang, 'Nombre del proyecto', 'Project name', 'Nome do projeto')}</label><input className={input} value={f.name} onChange={set('name')} placeholder="Torre Ejemplo" /></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Ciudad', 'City', 'Cidade')}</label><select className={input} value={f.city} onChange={set('city')}>{cities.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className={label}>{tr(lang, 'Zona o barrio', 'Area or neighbourhood', 'Zona ou bairro')}</label><input className={input} value={f.zone} onChange={set('zone')} placeholder="Villa Morra" /></div>
          </div>
          <div>
            <label className={label}>{tr(lang, 'Ubicación', 'Location', 'Localização')}</label>
            <div className="rounded-input border border-dashed border-ink/25 bg-[repeating-linear-gradient(45deg,#EAE6DD_0_10px,#F4F1EA_10px_20px)] h-40 grid place-items-center text-center px-4">
              <div><div className="text-[14px] font-semibold">{tr(lang, 'Marcar en el mapa', 'Pin on the map', 'Marcar no mapa')}</div><div className="text-[12px] text-ink/50">{tr(lang, 'El mapa llega en la próxima versión. Por ahora, latitud y longitud.', 'The map comes in the next version. For now, latitude and longitude.', 'O mapa chega na próxima versão. Por enquanto, latitude e longitude.')}</div></div>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-3">
              <input className={input} value={f.lat} onChange={set('lat')} inputMode="decimal" placeholder={tr(lang, 'Latitud', 'Latitude', 'Latitude')} aria-label="lat" />
              <input className={input} value={f.lng} onChange={set('lng')} inputMode="decimal" placeholder={tr(lang, 'Longitud', 'Longitude', 'Longitude')} aria-label="lng" />
            </div>
          </div>
        </Section>

        <Section title={tr(lang, 'Precio, entrega y etapa', 'Price, delivery and stage', 'Preço, entrega e etapa')}>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Precio desde (Gs.)', 'Price from (Gs.)', 'Preço a partir de (Gs.)')}</label><input className={input} inputMode="numeric" value={f.priceFrom} onChange={set('priceFrom')} placeholder="520000000" />{f.priceFrom && <div className="text-[12px] text-ink/50 mt-1">{gs(Number(digits(f.priceFrom)))}</div>}</div>
            <div><label className={label}>{tr(lang, 'Precio hasta (Gs.)', 'Price to (Gs.)', 'Preço até (Gs.)')}</label><input className={input} inputMode="numeric" value={f.priceTo} onChange={set('priceTo')} placeholder="1450000000" />{f.priceTo && <div className="text-[12px] text-ink/50 mt-1">{gs(Number(digits(f.priceTo)))}</div>}</div>
          </div>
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
        </Section>

        <Section title={tr(lang, 'Fotos, renders y archivos', 'Photos, renders and files', 'Fotos, renders e arquivos')}>
          <div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {photos.map((p, i) => (
                <div key={p.url} className="relative aspect-[4/3] rounded-[10px] overflow-hidden bg-hatch1">
                  <img src={p.url} alt="" className="w-full h-full object-cover" />
                  {i === 0 && <span className="absolute left-1 top-1 px-1.5 py-0.5 rounded-pill bg-ink text-paper text-[10px] font-semibold">{tr(lang, 'Portada', 'Cover', 'Capa')}</span>}
                  <button type="button" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label={tr(lang, 'Quitar', 'Remove', 'Remover')} className="absolute right-1 top-1 w-6 h-6 rounded-pill bg-card/90 text-[14px] leading-none">×</button>
                </div>
              ))}
              <label className="aspect-[4/3] rounded-[10px] border border-dashed border-ink/30 grid place-items-center text-[12px] text-ink/55 text-center cursor-pointer hover:bg-ink/5 px-1">
                {tr(lang, '+ Fotos y renders', '+ Photos & renders', '+ Fotos e renders')}
                <input type="file" accept="image/*" multiple className="hidden" onChange={addPhotos} />
              </label>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{tr(lang, 'Video (enlace de YouTube)', 'Video (YouTube link)', 'Vídeo (link do YouTube)')}</label><input className={input} value={f.video} onChange={set('video')} placeholder="https://www.youtube.com/watch?v=" /></div>
            <div><label className={label}>{tr(lang, 'Brochure (PDF)', 'Brochure (PDF)', 'Folheto (PDF)')}</label>
              <label className={`${input} flex items-center justify-between gap-2 cursor-pointer`}>
                <span className={`truncate ${brochure ? '' : 'text-ink/40'}`}>{brochure || tr(lang, 'Elegir PDF', 'Choose PDF', 'Escolher PDF')}</span>
                <span className="text-[12px] font-semibold underline shrink-0">{tr(lang, 'Subir', 'Upload', 'Enviar')}</span>
                <input type="file" accept="application/pdf" className="hidden" onChange={(e) => setBrochure(e.target.files?.[0]?.name || brochure)} />
              </label>
            </div>
          </div>
        </Section>

        <Section title={tr(lang, 'Descripción', 'Description', 'Descrição')}>
          <div className="flex gap-1.5">
            {[['es', 'Español'], ['en', tr(lang, 'Inglés (opcional)', 'English (optional)', 'Inglês (opcional)')]].map(([k, t]) => <button type="button" key={k} onClick={() => setDescTab(k)} className={`px-3.5 py-1.5 rounded-pill text-[13px] font-semibold ${descTab === k ? 'bg-ink text-paper' : 'border border-ink/20 text-ink/65'}`}>{t}</button>)}
          </div>
          {descTab === 'es'
            ? <textarea className={`${input} min-h-[130px]`} value={f.descEs} onChange={set('descEs')} placeholder="Torre de 18 pisos con amenities…" />
            : <textarea className={`${input} min-h-[130px]`} value={f.descEn} onChange={set('descEn')} placeholder="18-storey tower with rooftop amenities…" />}
        </Section>

        <Section title={tr(lang, 'WhatsApp de este proyecto', 'WhatsApp for this project', 'WhatsApp deste projeto')}>
          <div className="grid gap-2">
            {devNumbers().map((n) => (
              <label key={n} className="flex items-center gap-3 text-[14px] cursor-pointer">
                <input type="checkbox" className="accent-[#111] w-4 h-4" checked={wa.includes(n)} onChange={(e) => setWa(e.target.checked ? [...wa, n] : wa.filter((x) => x !== n))} />
                <span className="font-mono">{n}</span>
              </label>
            ))}
          </div>
          <p className="text-[12px] text-ink/50">{tr(lang, 'Las consultas rotan entre los números elegidos. Los números se cambian en tu perfil de desarrollador.', 'Enquiries rotate between the chosen numbers. Numbers are managed in your developer profile.', 'As consultas alternam entre os números escolhidos. Os números são gerenciados no seu perfil.')}</p>
        </Section>

        {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={btnPrimary}>{tr(lang, 'Guardar y enviar a revisión', 'Save and send for review', 'Salvar e enviar para revisão')}</button>
          <Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Cancelar', 'Cancel', 'Cancelar')}</Link>
        </div>
      </form>
    </div>
  );
}

export const findMyProject = (id) => PROJECTS.find((p) => p.id === id && p.developerId === ME.developer.id);

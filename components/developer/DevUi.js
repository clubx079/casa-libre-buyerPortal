'use client';
// Shared bits for the developer area in Mi cuenta (Developer Packages): styles, the sub-nav, and
// useDeveloper() — the signed-in developer's state from GET /api/developer.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { tr, localeFor } from '@/lib/i18n';

// One fetch per page; reload() after an action.
export function useDeveloper() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/developer', { cache: 'no-store', credentials: 'same-origin' });
      const j = await r.json().catch(() => ({}));
      setState({ loading: false, data: r.ok ? j : null, error: r.ok ? null : j.error || `http_${r.status}` });
    } catch { setState({ loading: false, data: null, error: 'network' }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

// fetch JSON helper for the area's actions → { ok, status, ...body }
export async function api(path, { method = 'GET', body, form } = {}) {
  try {
    const r = await fetch(path, { method, credentials: 'same-origin', ...(form ? { body: form } : body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, ...j };
  } catch { return { ok: false, status: 0, error: 'network' }; }
}

// A field code from the server / CSV (m2, precio, priceTo…) → words a developer understands.
const FIELD_WORDS = {
  name: ['el nombre del proyecto', 'the project name', 'o nome do projeto'],
  zone: ['el barrio', 'the neighbourhood', 'o bairro'],
  city: ['la ciudad', 'the city', 'a cidade'],
  address: ['la dirección', 'the address', 'o endereço'],
  location: ['la ubicación en el mapa', 'the location on the map', 'a localização no mapa'],
  stage: ['la etapa del proyecto', 'the project stage', 'a etapa do projeto'],
  delivery: ['la fecha de entrega (mes y año)', 'the delivery date (month and year)', 'a data de entrega (mês e ano)'],
  priceFrom: ['el precio «desde»', 'the "price from"', 'o preço «a partir de»'],
  priceTo: ['el precio «hasta» (tiene que ser mayor que «desde»)', 'the "price to" (it must be higher than "price from")', 'o preço «até» (tem que ser maior que «a partir de»)'],
  description: ['la descripción', 'the description', 'a descrição'],
  floors: ['la cantidad de pisos (número entero)', 'the number of floors (a whole number)', 'o número de andares (número inteiro)'],
  totalUnits: ['el total de unidades (número entero)', 'the total number of units (a whole number)', 'o total de unidades (número inteiro)'],
  video: ['el link del video (YouTube o Vimeo)', 'the video link (YouTube or Vimeo)', 'o link do vídeo (YouTube ou Vimeo)'],
  tipo: ['el tipo de unidad', 'the unit type', 'o tipo de unidade'],
  dormitorios: ['los dormitorios (0 a 20)', 'the bedrooms (0 to 20)', 'os quartos (0 a 20)'],
  estudios: ['los estudios (0 a 10)', 'the studios (0 to 10)', 'os estúdios (0 a 10)'],
  'baños': ['los baños (1 a 20)', 'the bathrooms (1 to 20)', 'os banheiros (1 a 20)'],
  m2: ['la superficie en m² (mayor que 0)', 'the size in m² (more than 0)', 'a área em m² (maior que 0)'],
  precio: ['el precio (mayor que 0)', 'the price (more than 0)', 'o preço (maior que 0)'],
  disponibilidad: ['la disponibilidad (disponible, reservada o vendida)', 'the availability (available, reserved or sold)', 'a disponibilidade (disponível, reservada ou vendida)'],
  photos: ['las fotos', 'the photos', 'as fotos'],
  photos_checking: ['que terminemos de revisar las fotos', 'the photos to finish being checked', 'que terminemos de revisar as fotos'],
  photos_rejected: ['cambiar las fotos rechazadas', 'replacing the rejected photos', 'trocar as fotos rejeitadas'],
  units: ['al menos una unidad', 'at least one unit', 'pelo menos uma unidade'],
};
export const fieldWords = (lang, k) => (FIELD_WORDS[k] ? tr(lang, ...FIELD_WORDS[k]) : k);
// "a, b and c" in the visitor's language
export const wordList = (lang, keys = []) => {
  const w = [...new Set(keys)].map((k) => fieldWords(lang, k));
  if (w.length < 2) return w.join('');
  const and = tr(lang, ' y ', ' and ', ' e ');
  return `${w.slice(0, -1).join(', ')}${and}${w[w.length - 1]}`;
};

export const ERR = (lang, code, x = {}) => ({
  missing_fields: tr(lang, 'Faltan datos obligatorios.', 'Required details are missing.', 'Faltam dados obrigatórios.'),
  not_approved: tr(lang, 'Tu cuenta de desarrollador todavía no está aprobada.', 'Your developer account is not approved yet.', 'Sua conta ainda não foi aprovada.'),
  no_plan: tr(lang, 'Primero elegí un plan.', 'Choose a plan first.', 'Primeiro escolha um plano.'),
  project_deleted: tr(lang, 'Este proyecto está en Eliminados. Recuperalo desde Mis proyectos para editarlo.', 'This project is in Deleted. Recover it from My projects to edit it.', 'Este projeto está em Excluídos. Recupere-o em Meus projetos para editá-lo.'),
  not_deleted: tr(lang, 'Este proyecto no está eliminado.', 'This project is not deleted.', 'Este projeto não está excluído.'),
  project_limit: tr(lang, `Llegaste al límite de ${x.limit} proyectos de tu plan.`, `You reached your plan's ${x.limit}-project limit.`, `Você atingiu o limite de ${x.limit} projetos do seu plano.`),
  unit_limit: tr(lang, `Tu plan permite ${x.limit} unidades por proyecto (te quedan ${x.left}).`, `Your plan allows ${x.limit} units per project (${x.left} left).`, `Seu plano permite ${x.limit} unidades por projeto (restam ${x.left}).`),
  invalid: tr(lang, `Revisá ${wordList(lang, x.fields)}.`, `Please check ${wordList(lang, x.fields)}.`, `Verifique ${wordList(lang, x.fields)}.`),
  incomplete: tr(lang, `Todavía falta ${wordList(lang, x.missing)}.`, `Still missing: ${wordList(lang, x.missing)}.`, `Ainda falta ${wordList(lang, x.missing)}.`),
  bad_type: tr(lang, 'Ese tipo de archivo no se acepta.', 'That file type is not accepted.', 'Esse tipo de arquivo não é aceito.'),
  too_big: tr(lang, 'El archivo es demasiado grande.', 'The file is too large.', 'O arquivo é grande demais.'),
  min_term: tr(lang, 'Todavía no termina tu plazo mínimo.', 'Your minimum term has not ended yet.', 'Seu prazo mínimo ainda não terminou.'),
  zone_required: tr(lang, 'Elegí la zona patrocinada.', 'Choose the sponsored zone.', 'Escolha a zona patrocinada.'),
  zone_full: tr(lang, 'Esa zona ya tiene 3 proyectos patrocinados. Elegí otra zona.', 'That zone already has 3 sponsored projects. Choose another zone.', 'Essa zona já tem 3 projetos patrocinados. Escolha outra zona.'),
  card_declined: tr(lang, 'La tarjeta no se pudo cobrar. No cambió nada: probá con otra tarjeta.', 'The card could not be charged. Nothing changed: try another card.', 'Não foi possível cobrar o cartão. Nada mudou: tente outro cartão.'),
  stripe_failed: tr(lang, 'El pago no está disponible en este momento. No cambió nada: probá de nuevo en unos minutos.', 'Payment is not available right now. Nothing changed: try again in a few minutes.', 'O pagamento não está disponível agora. Nada mudou: tente de novo em alguns minutos.'),
  payments_unavailable: tr(lang, 'Los pagos con tarjeta no están disponibles ahora.', 'Card payments are not available right now.', 'Pagamentos com cartão indisponíveis agora.'),
  past_due: tr(lang, 'Primero tiene que cobrarse el pago pendiente de tu plan.', 'The pending payment of your plan has to go through first.', 'Primeiro o pagamento pendente do seu plano precisa ser cobrado.'),
  canceling: tr(lang, 'Tu plan está terminando: elegí un plan nuevo cuando termine.', 'Your plan is ending: choose a new plan when it ends.', 'Seu plano está terminando: escolha um novo plano quando terminar.'),
  upgrade_pending: tr(lang, 'Ya pediste este cambio: estamos esperando la transferencia.', 'You already asked for this change: we are waiting for the transfer.', 'Você já pediu esta mudança: estamos aguardando a transferência.'),
  plan_unavailable: tr(lang, 'Ese plan no está disponible.', "That plan isn't available.", 'Esse plano não está disponível.'),
  not_paid: tr(lang, 'El pago no se completó. No cambió nada.', "The payment wasn't completed. Nothing changed.", 'O pagamento não foi concluído. Nada mudou.'),
  too_many: tr(lang, `Tu nuevo plan permite ${x.limit} ${x.limit === 1 ? 'proyecto' : 'proyectos'}.`, `Your new plan allows ${x.limit} ${x.limit === 1 ? 'project' : 'projects'}.`, `Seu novo plano permite ${x.limit} ${x.limit === 1 ? 'projeto' : 'projetos'}.`),
  network: tr(lang, 'Sin conexión. Probá de nuevo.', 'No connection. Try again.', 'Sem conexão. Tente de novo.'),
  migration_needed: tr(lang, 'Esta función todavía no está activa. Probá más tarde.', 'This feature is not switched on yet. Try again later.', 'Este recurso ainda não está ativo. Tente mais tarde.'),
}[code] || tr(lang, 'Algo salió mal. Probá de nuevo.', 'Something went wrong. Try again.', 'Algo deu errado. Tente de novo.'));

export const card = 'bg-card border border-ink/15 rounded-card';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-pill bg-ink text-paper text-[14px] font-semibold shadow-hard-soft disabled:opacity-40 disabled:shadow-none';
export const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-pill border border-ink/25 text-[13px] font-semibold text-ink hover:bg-ink/5 disabled:opacity-40';
export const input = 'w-full rounded-input border border-ink/20 bg-card px-3.5 py-2.5 text-[14px] outline-none focus:border-ink';
export const label = 'block text-[13px] font-semibold mb-1.5';
export const eyebrow = 'font-mono text-[11px] uppercase tracking-label text-ink/45';

export const fmtDate = (lang, iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!iso) return '—';
  try { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d || 1).toLocaleDateString(localeFor(lang, 'es-PY'), opts); } catch { return iso; }
};

// The developer's plan, as the area needs it: paid = a plan is on now (active / payment due / ending);
// paidOnce = a plan was paid at some point; waitingBank = a bank-transfer checkout waiting for the money.
export function planState(data) {
  const sub = data?.subscription || null;
  const paid = !!sub && ['active', 'past_due', 'canceling'].includes(sub.status);
  return { sub, paid, paidOnce: paid || !!(sub && (sub.commitment_end || sub.current_period_start)), waitingBank: sub?.status === 'incomplete' && sub?.payment_method === 'bank', approved: data?.developer?.status === 'approved' };
}

// Tabs: Overview, My projects, Plan. Payments live on the account's one Payments page (/cuenta/pagos),
// reached from the account sidebar (no tab here: owner 2026-12-07).
// Roland's order: once approved, the area leads to "Choose your plan" until a plan is paid: every
// tab but Plan shows the "choose your plan" bar. The Overview always opens (owner 2026-12-07: it
// used to jump to the Plan tab, so an approved developer who hadn't paid could never see it);
// a NEW project without a paid plan (or with a payment due) is what sends them to the Plan tab.
export function DevSubNav({ lang }) {
  const path = usePathname() || '';
  const { data, reload } = useDeveloper();
  useEffect(() => { reload(); }, [path, reload]);
  const st = planState(data);
  const needPlan = st.approved && !st.paid;
  const items = [
    ['/cuenta/desarrollador', tr(lang, 'Resumen', 'Overview', 'Resumo')],
    ['/cuenta/desarrollador/proyectos', tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')],
    ['/cuenta/desarrollador/plan', needPlan ? tr(lang, 'Elegí tu plan', 'Choose your plan', 'Escolha seu plano') : tr(lang, 'Plan', 'Plan', 'Plano')],
  ];
  return (
    <>
      <nav className="-mx-5 md:mx-0 px-5 md:px-0 mb-7 overflow-x-auto">
        <div className="flex gap-2 w-max">
          {items.map(([href, text]) => {
            const on = href === '/cuenta/desarrollador' ? path === href : path.startsWith(href);
            const nudge = needPlan && href.endsWith('/plan') && !on;
            return (
              <Link key={href} href={href} className={`px-4 py-2 rounded-pill text-[13px] font-semibold whitespace-nowrap border inline-flex items-center gap-2 ${on ? 'bg-ink text-paper border-ink' : nudge ? 'border-ink text-ink' : 'border-ink/20 text-ink/70 hover:bg-ink/5'}`}>
                {nudge && <span className="w-2 h-2 rounded-full bg-[#c2410c]" aria-hidden="true" />}{text}
              </Link>
            );
          })}
        </div>
      </nav>
      {needPlan && !path.startsWith('/cuenta/desarrollador/plan') && (
        <div className="mb-6 rounded-card border-2 border-ink bg-card px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="min-w-0">
            <div className="font-bold text-[16px] tracking-head">{st.waitingBank ? tr(lang, 'Esperando tu transferencia', 'Waiting for your bank transfer', 'Aguardando sua transferência') : st.paidOnce ? tr(lang, 'Tu plan no está activo', 'Your plan is not active', 'Seu plano não está ativo') : tr(lang, 'Tu cuenta está aprobada: elegí tu plan', 'Your account is approved: choose your plan', 'Sua conta foi aprovada: escolha seu plano')}</div>
            <div className="text-[13px] text-ink/60 mt-0.5">{st.waitingBank
              ? tr(lang, 'El plan se activa cuando se acredita el pago. Después podés cargar tus proyectos.', 'The plan turns on when the payment clears. Then you can add your projects.', 'O plano é ativado quando o pagamento for creditado. Depois você pode cadastrar seus projetos.')
              : st.paidOnce
                ? tr(lang, 'Tus proyectos siguen en Proyectos en desarrollo, sin los extras pagos. Elegí un plan para volver a tenerlos y cargar proyectos nuevos.', 'Your projects stay in Development projects, without the paid extras. Choose a plan to get them back and add new projects.', 'Seus projetos continuam em Lançamentos, sem os extras pagos. Escolha um plano para recuperá-los e cadastrar novos projetos.')
                : tr(lang, 'El siguiente paso es elegir un plan y pagarlo. Después cargás tu primer proyecto.', 'The next step is to choose a plan and pay for it. Then you add your first project.', 'O próximo passo é escolher um plano e pagar. Depois você cadastra seu primeiro projeto.')}</div>
          </div>
          <Link href="/cuenta/desarrollador/plan" className={`${btnPrimary} shrink-0`}>{st.waitingBank ? tr(lang, 'Ver mi plan', 'See my plan', 'Ver meu plano') : tr(lang, 'Elegir mi plan', 'Choose my plan', 'Escolher meu plano')}</Link>
        </div>
      )}
    </>
  );
}

// "You reached your plan's limit" → the next plan up (the Plan tab opens its upgrade directly).
export function UpgradeOffer({ lang, plan, limit, onClose }) {
  const up = limit?.upgrade;
  return (
    <div data-testid="upgrade-offer">
      <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Llegaste al límite de tu plan', 'You reached your plan limit', 'Você atingiu o limite do seu plano')}</h2>
      <p className="mt-2 text-[14px] text-ink/65">{tr(lang, `Tu plan ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'proyecto' : 'proyectos'}.`, `Your ${plan?.name || ''} plan allows ${limit?.limit} ${limit?.limit === 1 ? 'project' : 'projects'}.`, `Seu plano ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'projeto' : 'projetos'}.`)}{' '}
        {up ? (up.comingSoon
          ? tr(lang, `${up.name} (hasta ${up.maxProjects} proyectos) llega pronto.`, `${up.name} (up to ${up.maxProjects} projects) is coming soon.`, `${up.name} (até ${up.maxProjects} projetos) chega em breve.`)
          : tr(lang, `Pasá a ${up.name} para publicar hasta ${up.maxProjects} proyectos (US$${up.priceUsd}/mes). El cambio es inmediato y hoy pagás solo la diferencia por los días que quedan del período pagado.`, `Move to ${up.name} to list up to ${up.maxProjects} projects (US$${up.priceUsd}/month). The change is immediate and today you only pay the difference for the days left in the paid period.`, `Passe para o ${up.name} para publicar até ${up.maxProjects} projetos (US$${up.priceUsd}/mês). A mudança é imediata e hoje você paga só a diferença dos dias que faltam no período pago.`))
          : ''}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href={up && !up.comingSoon ? `/cuenta/desarrollador/plan?cambiar=${encodeURIComponent(up.code)}` : '/cuenta/desarrollador/plan'} className={btnPrimary}>{up && !up.comingSoon ? tr(lang, `Pasar a ${up.name}`, `Move to ${up.name}`, `Passar para ${up.name}`) : tr(lang, 'Ver planes', 'See plans', 'Ver planos')}</Link>
        {onClose && <button onClick={onClose} className={btnGhost}>{tr(lang, 'Cerrar', 'Close', 'Fechar')}</button>}
      </div>
    </div>
  );
}

export function Pill({ tone = 'neutral', children }) {
  const tones = { neutral: 'bg-ink/[.06] text-ink/70', ok: 'bg-[#e3efe6] text-[#24533a]', warn: 'bg-[#f6ead2] text-[#7a5413]', bad: 'bg-[#f5dfdc] text-[#8a2c22]', dark: 'bg-ink text-paper' };
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-pill text-[11px] font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

// A project's review state for the developer.
export function ReviewPill({ lang, status }) {
  const m = {
    draft: ['neutral', tr(lang, 'Borrador', 'Draft', 'Rascunho')],
    pending_review: ['warn', tr(lang, 'En revisión', 'In review', 'Em revisão')],
    approved: ['ok', tr(lang, 'Publicado', 'Live', 'Publicado')],
    rejected: ['bad', tr(lang, 'Rechazado', 'Rejected', 'Rejeitado')],
    suspended: ['bad', tr(lang, 'Suspendido', 'Suspended', 'Suspenso')],
  }[status] || ['neutral', status];
  return <Pill tone={m[0]}>{m[1]}</Pill>;
}

export function PageHead({ title, sub, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[clamp(24px,4vw,32px)] font-bold tracking-display leading-tight">{title}</h1>
        {sub && <p className="text-[14px] text-ink/55 mt-1">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, children, wide = false }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] bg-ink/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className={`${card} w-full ${wide ? 'max-w-5xl max-h-[92vh] overflow-y-auto' : 'max-w-md'} p-6 shadow-hard`} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}


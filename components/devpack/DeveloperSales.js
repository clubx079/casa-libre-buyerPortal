'use client';
// The developer sales page (/para-desarrolladores, Roland 2026-12-07). A sales pitch without numbers,
// the three tiers WITHOUT prices, and "Consultá el precio" → a small form (name, company, phone,
// email) that creates a lead (POST /api/para-desarrolladores). Bot checks: a hidden honeypot field,
// a signed token fetched when the page loads (too-fast / not-from-our-page submits are flagged), a JS
// marker, and server-side browser + rate checks. Bots get the same "thank you" and are not forwarded.
// Copy rules: voseo, "Casa-Libre", no emojis, no growth or "best" claims, iPhone + Android named.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import { tierName } from '@/lib/devpack/salesTiers';

const C = COUNTRY.name;

function features(lang, t) {
  const f = [];
  f.push(t.maxProjects > 1 ? tr(lang, `Hasta ${t.maxProjects} proyectos activos`, `Up to ${t.maxProjects} active projects`, `Até ${t.maxProjects} projetos ativos`) : tr(lang, '1 proyecto activo', '1 active project', '1 projeto ativo'));
  f.push(t.maxUnits ? tr(lang, `Hasta ${t.maxUnits} unidades por proyecto`, `Up to ${t.maxUnits} units per project`, `Até ${t.maxUnits} unidades por projeto`) : tr(lang, 'Unidades ilimitadas', 'Unlimited units', 'Unidades ilimitadas'));
  f.push(tr(lang, 'Página propia del proyecto con galería, unidades y fecha de entrega', 'A page for the project with gallery, units and delivery date', 'Página própria do projeto com galeria, unidades e data de entrega'));
  f.push(t.maxWhatsapp > 1 ? tr(lang, `Hasta ${t.maxWhatsapp} números de WhatsApp de ventas, se turnan las consultas`, `Up to ${t.maxWhatsapp} sales WhatsApp numbers, enquiries take turns`, `Até ${t.maxWhatsapp} números de WhatsApp de vendas, as consultas se alternam`) : tr(lang, '1 número de WhatsApp de ventas', '1 sales WhatsApp number', '1 número de WhatsApp de vendas'));
  if (t.logoPin) f.push(tr(lang, 'Pin destacado con tu logo en el mapa, en la web y en la app', 'A highlighted pin with your logo on the map, on the web and in the app', 'Pin destacado com seu logo no mapa, na web e no app'));
  if (t.zones) f.push(t.zones > 1 ? tr(lang, `Primeros lugares en ${t.zones} zonas por proyecto`, `Top places in ${t.zones} zones per project`, `Primeiros lugares em ${t.zones} zonas por projeto`) : tr(lang, 'Primeros lugares en la zona de tu proyecto', 'Top places in your project\'s zone', 'Primeiros lugares na zona do seu projeto'));
  if (t.nearbyBox) f.push(tr(lang, 'Tu proyecto en "Proyectos en desarrollo cerca" de las propiedades de la zona', 'Your project in "Development projects nearby" on the area\'s listings', 'Seu projeto em "Lançamentos perto" dos imóveis da região'));
  f.push(tr(lang, 'Reporte mensual: visitas, clics de WhatsApp y consultas', 'Monthly report: views, WhatsApp clicks and enquiries', 'Relatório mensal: visitas, cliques no WhatsApp e consultas'));
  f.push(t.minMonths > 1 ? tr(lang, `Plazo mínimo de ${t.minMonths} meses`, `${t.minMonths}-month minimum term`, `Prazo mínimo de ${t.minMonths} meses`) : tr(lang, 'Mes a mes, sin permanencia', 'Month to month, no minimum term', 'Mês a mês, sem fidelidade'));
  return f;
}

const BLURB = {
  proyecto: ['Para publicar un proyecto y recibir consultas desde el primer día.', 'To list one project and get enquiries from day one.', 'Para anunciar um projeto e receber consultas desde o primeiro dia.'],
  destacado: ['Para destacar tus proyectos en el mapa y en su zona.', 'To make your projects stand out on the map and in their zone.', 'Para destacar seus projetos no mapa e na sua zona.'],
  lanzamiento: ['Para la ventana de pre-venta de un lanzamiento.', 'For a launch\'s pre-sale window.', 'Para a janela de pré-venda de um lançamento.'],
};

export default function DeveloperSales({ tiers = [] }) {
  const [lang] = useLang();
  const [open, setOpen] = useState(null);   // null | { tier }
  const T = (es, en, pt) => tr(lang, es, en, pt);

  const why = [
    [T('Compradores que ya están buscando', 'Buyers who are already searching', 'Compradores que já estão procurando'),
      T(`Casa-Libre reúne propiedades de todo el mercado de ${C}. Tu proyecto aparece junto a las propiedades que tus compradores ya están mirando.`, `Casa-Libre brings together listings from across the ${C} market. Your project shows up next to the properties your buyers are already looking at.`, `A Casa-Libre reúne imóveis de todo o mercado de ${C}. Seu projeto aparece ao lado dos imóveis que seus compradores já estão vendo.`)],
    [T('Consultas directas a tu WhatsApp', 'Enquiries straight to your WhatsApp', 'Consultas direto no seu WhatsApp'),
      T('Cada interesado llega a tu equipo de ventas con el nombre del proyecto y la unidad que le interesa, para que respondas en minutos.', 'Every lead reaches your sales team with the project and the unit they want, so you can reply in minutes.', 'Cada interessado chega à sua equipe de vendas com o projeto e a unidade, para você responder em minutos.')],
    [T('Tu proyecto en el mapa', 'Your project on the map', 'Seu projeto no mapa'),
      T('La web y la app para iPhone y Android abren en el mapa: ahí es donde una torre o un barrio cerrado nuevo se ve primero.', 'The website and the iPhone and Android app open on the map: that is where a new tower or gated community is seen first.', 'O site e o app para iPhone e Android abrem no mapa: é ali que uma torre ou condomínio novo aparece primeiro.')],
    [T('Cada unidad, publicada', 'Every unit, listed', 'Cada unidade, anunciada'),
      T('Cargás tus unidades con su precio, superficie y disponibilidad. Cuando vendés una, sale del buscador al instante.', 'Add your units with price, size and availability. When one sells, it leaves search at once.', 'Cadastre suas unidades com preço, área e disponibilidade. Quando uma vende, sai da busca na hora.')],
    [T('Resultados que podés medir', 'Results you can measure', 'Resultados que você pode medir'),
      T('Cada mes ves cuántas personas vieron tu proyecto, cuántas tocaron WhatsApp y cuántas dejaron sus datos.', 'Each month you see how many people viewed your project, tapped WhatsApp and left their details.', 'Todo mês você vê quantas pessoas viram seu projeto, tocaram no WhatsApp e deixaram seus dados.')],
    [T('Más ventas, menos espera', 'More sales, less waiting', 'Mais vendas, menos espera'),
      T('Cada mes que un proyecto en pre-venta no se ve es capital que no entra. Ponelo frente a compradores desde hoy.', 'Every month a pre-sale project goes unseen is capital that doesn\'t come in. Put it in front of buyers today.', 'Cada mês que um projeto em pré-venda não é visto é capital que não entra. Coloque-o na frente dos compradores hoje.')],
  ];
  const steps = [
    [T('Contanos de tu proyecto', 'Tell us about your project', 'Conte sobre seu projeto'), T('Completá el formulario: nombre, empresa, teléfono y correo.', 'Fill in the form: name, company, phone and email.', 'Preencha o formulário: nome, empresa, telefone e e-mail.')],
    [T('Te contactamos', 'We contact you', 'Entramos em contato'), T('Nuestro equipo te cuenta los precios y coordinamos una llamada corta.', 'Our team goes over the pricing with you and we set up a short call.', 'Nossa equipe explica os preços e marcamos uma ligação rápida.')],
    [T('Publicás y recibís consultas', 'List and get enquiries', 'Anuncie e receba consultas'), T('Cargás el proyecto y sus unidades, y las consultas llegan a tu WhatsApp.', 'Add the project and its units, and enquiries arrive on your WhatsApp.', 'Cadastre o projeto e suas unidades, e as consultas chegam no seu WhatsApp.')],
  ];
  const faq = [
    [T('¿Cuánto cuesta?', 'How much does it cost?', 'Quanto custa?'), T('Depende del plan y de cuántos proyectos querés publicar. Completá el formulario y nuestro equipo te contacta con los precios.', 'It depends on the plan and how many projects you want to list. Fill in the form and our team will contact you with the pricing.', 'Depende do plano e de quantos projetos você quer anunciar. Preencha o formulário e nossa equipe entra em contato com os preços.')],
    [T('¿Quién recibe las consultas?', 'Who gets the enquiries?', 'Quem recebe as consultas?'), T('Tu equipo de ventas, por WhatsApp. Con más de un número, las consultas se reparten entre tus vendedores.', 'Your sales team, on WhatsApp. With more than one number, enquiries are shared among your sellers.', 'Sua equipe de vendas, pelo WhatsApp. Com mais de um número, as consultas são divididas entre seus vendedores.')],
    [T('¿Puedo cambiar de plan?', 'Can I change plans?', 'Posso mudar de plano?'), T('Sí. Podés pasar a un plan mayor cuando quieras; el cambio a uno menor se aplica al final del período.', 'Yes. You can move up whenever you like; moving down applies at the end of the period.', 'Sim. Você pode subir de plano quando quiser; a mudança para um menor vale no fim do período.')],
    [T('¿Sirve para otros países?', 'Does it work in other countries?', 'Funciona em outros países?'), T('Sí. Casa-Libre tiene sitios en varios países y podés publicar tu proyecto en más de uno.', 'Yes. Casa-Libre has sites in several countries and you can list your project in more than one.', 'Sim. A Casa-Libre tem sites em vários países e você pode anunciar seu projeto em mais de um.')],
  ];

  return (
    <div>
      {/* hero */}
      <section className="px-5 md:px-11 pt-16 pb-10 max-w-[900px] mx-auto text-center">
        <div className="font-mono text-[12px] uppercase tracking-label text-ink/45 mb-4">{T('Para desarrolladoras inmobiliarias', 'For real estate developers', 'Para incorporadoras')}</div>
        <h1 className="text-[clamp(34px,6vw,58px)] font-bold tracking-display leading-[1.04]">
          {T('Vendé más unidades de tu proyecto con', 'Sell more units of your project with', 'Venda mais unidades do seu projeto com')} <span className="font-serif italic font-normal">Casa-Libre.</span>
        </h1>
        <p className="text-[17px] text-ink/60 mt-5 max-w-[640px] mx-auto leading-relaxed">{T(`Tu proyecto en pre-venta, en el mapa donde los compradores de ${C} ya buscan propiedades. Consultas directas a tu WhatsApp y cada resultado medido.`, `Your pre-sale project on the map where buyers in ${C} already look for property. Enquiries straight to your WhatsApp, every result measured.`, `Seu projeto em pré-venda, no mapa onde os compradores de ${C} já procuram imóveis. Consultas direto no seu WhatsApp e cada resultado medido.`)}</p>
        <div className="flex flex-wrap gap-3 justify-center mt-8">
          <button type="button" onClick={() => setOpen({ tier: null })} className="px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[15px] shadow-hard-soft">{T('Hablar con ventas', 'Talk to sales', 'Falar com vendas')}</button>
          <Link href="/propiedades?type=proyectos" className="px-7 py-3.5 border-2 border-ink rounded-pill font-bold text-[15px]">{T('Ver proyectos publicados', 'See listed projects', 'Ver projetos anunciados')}</Link>
        </div>
      </section>

      {/* why */}
      <section className="px-5 md:px-11 py-8 max-w-[1100px] mx-auto">
        <h2 className="text-[clamp(24px,3.5vw,34px)] font-bold tracking-head mb-6 text-center">{T('Por qué publicar tu proyecto en Casa-Libre', 'Why list your project on Casa-Libre', 'Por que anunciar seu projeto na Casa-Libre')}</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {why.map(([h, d]) => (
            <div key={h} className="bg-card border border-ink/15 rounded-[18px] p-6">
              <h3 className="text-[17px] font-bold mb-2">{h}</h3>
              <p className="text-[14.5px] text-ink/65 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* tiers, no prices */}
      <section id="planes" className="px-5 md:px-11 py-10 max-w-[1100px] mx-auto">
        <h2 className="text-[clamp(24px,3.5vw,34px)] font-bold tracking-head mb-2 text-center">{T('Tres planes, uno para cada etapa', 'Three plans, one for every stage', 'Três planos, um para cada etapa')}</h2>
        <p className="text-[15px] text-ink/55 text-center mb-7">{T('Consultá el precio con nuestro equipo: te contactamos.', 'Ask our team for the price: we will contact you.', 'Consulte o preço com nossa equipe: entramos em contato.')}</p>
        <div className="grid md:grid-cols-3 gap-4 items-stretch">
          {tiers.map((t) => {
            const star = t.code === 'destacado';
            const blurb = BLURB[t.code] || ['', '', ''];
            return (
              <div key={t.code} className={`relative flex flex-col rounded-[20px] p-6 border ${star ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/15'}`}>
                {star && <span className="absolute -top-3 left-6 px-3 py-1 rounded-pill bg-paper text-ink text-[11px] font-bold uppercase tracking-label border border-ink">{T('El más elegido', 'Most chosen', 'O mais escolhido')}</span>}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[22px] font-bold tracking-head">{tierName(t.code, t.name, lang)}</h3>
                  {t.comingSoon && <span className={`px-2.5 py-0.5 rounded-pill text-[11px] font-semibold ${star ? 'bg-paper/15' : 'bg-ink/8 text-ink/60'}`}>{T('Próximamente', 'Coming soon', 'Em breve')}</span>}
                </div>
                <p className={`text-[14px] mt-1.5 ${star ? 'text-paper/70' : 'text-ink/60'}`}>{tr(lang, blurb[0], blurb[1], blurb[2])}</p>
                <ul className="mt-5 flex flex-col gap-2.5 text-[14px] flex-1">
                  {features(lang, t).map((x) => (
                    <li key={x} className="flex gap-2.5"><span aria-hidden="true" className={`mt-[7px] w-1.5 h-1.5 rounded-full shrink-0 ${star ? 'bg-paper' : 'bg-ink'}`} /><span className={star ? 'text-paper/85' : 'text-ink/75'}>{x}</span></li>
                  ))}
                </ul>
                <div className={`mt-6 pt-5 border-t ${star ? 'border-paper/20' : 'border-ink/10'}`}>
                  <div className={`text-[13px] mb-3 ${star ? 'text-paper/70' : 'text-ink/55'}`}>{T('Precio: a consultar con ventas', 'Price: contact sales', 'Preço: consulte vendas')}</div>
                  <button type="button" onClick={() => setOpen({ tier: t.code })} className={`w-full px-5 py-3 rounded-pill font-bold text-[14.5px] ${star ? 'bg-paper text-ink' : 'bg-ink text-paper'}`}>{T('Consultar precio', 'Contact sales for pricing', 'Consultar preço')}</button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* how */}
      <section className="px-5 md:px-11 py-8 max-w-[1000px] mx-auto">
        <h2 className="text-[clamp(24px,3.5vw,34px)] font-bold tracking-head mb-6 text-center">{T('Cómo empezar', 'How to start', 'Como começar')}</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {steps.map(([h, d], i) => (
            <div key={h} className="bg-card border border-ink/15 rounded-[18px] p-6">
              <div className="font-mono text-[12px] text-ink/45 mb-2">0{i + 1}</div>
              <h3 className="text-[17px] font-bold mb-1.5">{h}</h3>
              <p className="text-[14.5px] text-ink/65 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* faq */}
      <section className="px-5 md:px-11 py-8 max-w-[760px] mx-auto">
        <h2 className="text-[clamp(24px,3.5vw,34px)] font-bold tracking-head mb-5 text-center">{T('Preguntas frecuentes', 'FAQ', 'Perguntas frequentes')}</h2>
        <div className="flex flex-col gap-3">
          {faq.map(([q, a]) => (
            <details key={q} className="group bg-card border border-ink/15 rounded-[16px] p-5">
              <summary className="flex items-center justify-between gap-3 list-none cursor-pointer"><span className="text-[16px] font-semibold">{q}</span><span className="text-ink/40 group-open:rotate-45 transition-transform text-[20px] leading-none">+</span></summary>
              <p className="text-[15px] text-ink/70 leading-relaxed mt-3">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* closing CTA */}
      <section className="px-5 md:px-11 py-14">
        <div className="max-w-[900px] mx-auto bg-ink text-paper rounded-section p-10 md:p-14 text-center">
          <h2 className="text-[clamp(26px,4vw,40px)] font-bold tracking-display leading-tight">{T('Pongamos tu proyecto frente a compradores', 'Let\'s put your project in front of buyers', 'Vamos colocar seu projeto na frente dos compradores')}</h2>
          <p className="text-[16px] text-paper/70 mt-3 max-w-[520px] mx-auto">{T('Dejanos tus datos y nuestro equipo te contacta hoy.', 'Leave your details and our team will contact you today.', 'Deixe seus dados e nossa equipe entra em contato hoje.')}</p>
          <button type="button" onClick={() => setOpen({ tier: null })} className="mt-7 px-7 py-3.5 bg-paper text-ink rounded-pill font-bold text-[15px]">{T('Consultar precios', 'Contact sales for pricing', 'Consultar preços')}</button>
        </div>
      </section>

      {open && <SalesForm lang={lang} tier={open.tier} tiers={tiers} onClose={() => setOpen(null)} />}
    </div>
  );
}

// The "Contact sales" pop-up. The token comes from GET /api/para-desarrolladores when the form opens
// (with the page load time, so a too-fast submit is caught on the server).
function SalesForm({ lang, tier, tiers, onClose }) {
  const T = (es, en, pt) => tr(lang, es, en, pt);
  const [f, setF] = useState({ name: '', company: '', phone: '', email: '', tier: tier || '' });
  const [hp, setHp] = useState('');           // honeypot: people never see this field
  const [token, setToken] = useState('');
  const [state, setState] = useState('form'); // form | sending | done
  const [bad, setBad] = useState([]);
  const [err, setErr] = useState('');
  const first = useRef(null);
  // one id per opening + a hard lock: a double tap / Enter + click can never send twice (owner 2026-12-08)
  const refId = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);
  const sending = useRef(false);
  useEffect(() => {
    fetch('/api/para-desarrolladores', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => setToken(j?.token || '')).catch(() => {});
    first.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    const miss = [];
    if (f.name.trim().length < 2) miss.push('name');
    if (f.company.trim().length < 2) miss.push('company');
    if (f.phone.replace(/\D/g, '').length < 7) miss.push('phone');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) miss.push('email');
    setBad(miss);
    if (miss.length || sending.current) return;
    sending.current = true;
    setState('sending');
    try {
      const r = await fetch('/api/para-desarrolladores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, tier: f.tier || null, lang, page: window.location.href, token, website: hp, js: 1, ref: refId.current }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { sending.current = false; setBad(j.fields || []); setErr(T('Revisá los datos marcados.', 'Check the highlighted fields.', 'Verifique os campos marcados.')); setState('form'); return; }
      setState('done');
    } catch {
      sending.current = false;   // same id on retry → still one lead
      setErr(T('No se pudo enviar. Probá de nuevo.', 'Could not send. Try again.', 'Não foi possível enviar. Tente de novo.')); setState('form');
    }
  };

  const field = 'w-full rounded-input border border-ink/20 bg-card px-3.5 py-2.5 text-[15px] outline-none focus:border-ink';
  const red = (k) => (bad.includes(k) ? 'border-[#8a2c22] bg-[#f5dfdc]/40' : '');
  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-ink/50 p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={T('Hablar con ventas', 'Talk to sales', 'Falar com vendas')}>
      <div className="w-full sm:max-w-[460px] bg-paper rounded-t-[22px] sm:rounded-[22px] p-6 sm:p-7 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[22px] font-bold tracking-head leading-tight">{state === 'done' ? T('Listo, gracias', 'Done, thank you', 'Pronto, obrigado') : T('Consultá los precios', 'Get the pricing', 'Consulte os preços')}</h2>
          <button type="button" onClick={onClose} aria-label={T('Cerrar', 'Close', 'Fechar')} className="w-9 h-9 -mr-2 -mt-1 rounded-pill text-ink/50 hover:bg-ink/5 text-[22px] leading-none">×</button>
        </div>
        {state === 'done' ? (
          <>
            <p className="mt-3 text-[15px] text-ink/70 leading-relaxed">{T('Recibimos tus datos. Nuestro equipo te va a contactar para contarte los precios y coordinar una llamada.', 'We have your details. Our team will contact you to go over the pricing and set up a call.', 'Recebemos seus dados. Nossa equipe vai entrar em contato para falar dos preços e marcar uma ligação.')}</p>
            <button type="button" onClick={onClose} className="mt-6 w-full px-5 py-3 rounded-pill bg-ink text-paper font-bold">{T('Cerrar', 'Close', 'Fechar')}</button>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-3.5">
            <p className="text-[14px] text-ink/60 -mt-1">{T('Dejanos tus datos y nuestro equipo te contacta.', 'Leave your details and our team will contact you.', 'Deixe seus dados e nossa equipe entra em contato.')}</p>
            <div><label className="block text-[13px] font-semibold mb-1.5" htmlFor="ds-name">{T('Nombre y apellido', 'Full name', 'Nome e sobrenome')}</label>
              <input id="ds-name" ref={first} className={`${field} ${red('name')}`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" maxLength={90} /></div>
            <div><label className="block text-[13px] font-semibold mb-1.5" htmlFor="ds-company">{T('Empresa', 'Company', 'Empresa')}</label>
              <input id="ds-company" className={`${field} ${red('company')}`} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} autoComplete="organization" maxLength={120} /></div>
            <div><label className="block text-[13px] font-semibold mb-1.5" htmlFor="ds-phone">{T('Teléfono / WhatsApp', 'Phone / WhatsApp', 'Telefone / WhatsApp')}</label>
              <input id="ds-phone" className={`${field} ${red('phone')}`} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" inputMode="tel" maxLength={40} placeholder={COUNTRY.phonePrefix ? `${COUNTRY.phonePrefix} ...` : ''} /></div>
            <div><label className="block text-[13px] font-semibold mb-1.5" htmlFor="ds-email">{T('Correo', 'Email', 'E-mail')}</label>
              <input id="ds-email" type="email" className={`${field} ${red('email')}`} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" maxLength={160} /></div>
            <div><label className="block text-[13px] font-semibold mb-1.5" htmlFor="ds-tier">{T('Plan que te interesa (opcional)', 'Plan you are interested in (optional)', 'Plano de interesse (opcional)')}</label>
              <select id="ds-tier" className={`${field} cl-select appearance-none pr-9`} value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}>
                <option value="">{T('Todavía no sé', 'Not sure yet', 'Ainda não sei')}</option>
                {tiers.map((t) => <option key={t.code} value={t.code}>{tierName(t.code, t.name, lang)}</option>)}
              </select></div>
            {/* honeypot: hidden from people (off-screen, not focusable); bots fill it */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
              <label htmlFor="ds-website">Website</label>
              <input id="ds-website" name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
            </div>
            {err && <p className="text-[13px] font-medium text-[#8a2c22]">{err}</p>}
            <button type="submit" disabled={state === 'sending'} className="mt-1 w-full px-5 py-3.5 rounded-pill bg-ink text-paper font-bold text-[15px] disabled:opacity-60">{state === 'sending' ? T('Enviando...', 'Sending...', 'Enviando...') : T('Recibir los precios', 'Get the pricing', 'Receber os preços')}</button>
            <p className="text-[12px] text-ink/45 leading-relaxed">{T('Usamos tus datos solo para contactarte sobre tus proyectos.', 'We only use your details to contact you about your projects.', 'Usamos seus dados apenas para falar sobre seus projetos.')}</p>
          </form>
        )}
      </div>
    </div>
  );
}

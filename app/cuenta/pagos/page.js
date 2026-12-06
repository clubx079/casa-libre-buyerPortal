'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr, localeFor } from '@/lib/i18n';
import CardModal from '@/components/CardModal';
import { COUNTRY } from '@/lib/country';

const T = {
  es: { title: 'Pagos', sub: 'Tu tarjeta guardada y el historial de transacciones', cardTitle: 'Tarjeta guardada', noCard: 'Todavía no tenés una tarjeta guardada. Se guardará automáticamente la primera vez que destaques una propiedad.', histTitle: 'Historial de transacciones', empty: 'Todavía no realizaste ningún pago.', th: { prop: 'Propiedad', amount: 'Monto', status: 'Estado', date: 'Fecha' }, succeeded: 'Exitoso', failed: 'Fallido', deleted: 'Propiedad eliminada', highlight: 'Destacar propiedad', planV: 'Verificada', planH: 'Portada', renewal: 'Renovación', listingPaid: 'Publicación adicional', listingExtend: 'Extensión de publicación', loading: 'Cargando…', changeCard: 'Cambiar tarjeta', addCard: 'Agregar tarjeta', devPlan: 'Plan de desarrollador', month: 'mes', months: 'meses', first: 'Primer pago', renewalDev: 'Renovación', upgrade: 'Cambio de plan', bank: 'Transferencia bancaria', open: 'Pendiente', voidS: 'Anulada', invoice: 'Factura', receipt: 'Comprobante', discount: 'descuento', refunded: 'reembolsado' },
  en: { title: 'Payments', sub: 'Your saved card and transaction history', cardTitle: 'Saved card', noCard: "You don't have a saved card yet. It's saved automatically the first time you feature a property.", histTitle: 'Transaction history', empty: "You haven't made any payments yet.", th: { prop: 'Property', amount: 'Amount', status: 'Status', date: 'Date' }, succeeded: 'Succeeded', failed: 'Failed', deleted: 'Deleted property', highlight: 'Feature property', planV: 'Verified', planH: 'Landing', renewal: 'Renewal', listingPaid: 'Extra listing', listingExtend: 'Listing extension', loading: 'Loading…', changeCard: 'Change card', addCard: 'Add card', devPlan: 'Developer plan', month: 'month', months: 'months', first: 'First payment', renewalDev: 'Renewal', upgrade: 'Plan upgrade', bank: 'Bank transfer', open: 'Open', voidS: 'Void', invoice: 'Invoice', receipt: 'Receipt', discount: 'discount', refunded: 'refunded' },
  pt: { title: 'Pagamentos', sub: 'Seu cartão salvo e o histórico de transações', cardTitle: 'Cartão salvo', noCard: 'Você ainda não tem um cartão salvo. Ele será salvo automaticamente na primeira vez que você destacar um imóvel.', histTitle: 'Histórico de transações', empty: 'Você ainda não fez nenhum pagamento.', th: { prop: 'Imóvel', amount: 'Valor', status: 'Status', date: 'Data' }, succeeded: 'Concluído', failed: 'Falhou', deleted: 'Imóvel excluído', highlight: 'Destacar imóvel', planV: 'Verificado', planH: 'Capa', renewal: 'Renovação', listingPaid: 'Anúncio extra', listingExtend: 'Extensão de anúncio', loading: 'Carregando…', changeCard: 'Alterar cartão', addCard: 'Adicionar cartão', devPlan: 'Plano de incorporadora', month: 'mês', months: 'meses', first: 'Primeiro pagamento', renewalDev: 'Renovação', upgrade: 'Mudança de plano', bank: 'Transferência bancária', open: 'Pendente', voidS: 'Anulada', invoice: 'Fatura', receipt: 'Comprovante', discount: 'desconto', refunded: 'reembolsado' },
};
const brandLabel = (b) => ({ visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express' }[b] || (b ? b[0].toUpperCase() + b.slice(1) : 'Tarjeta'));

export default function PaymentsPage() {
  const [lang] = useLang();
  const t = T[lang];
  const [data, setData] = useState(null);
  const [showCard, setShowCard] = useState(false);
  const load = () => fetch('/api/account/payments').then((r) => r.json()).then(setData).catch(() => setData({ card: null, payments: [], devInvoices: [] }));
  useEffect(() => { load(); }, []);

  const card = data?.card;
  // one history: the account's payments + the developer plan invoices, newest first
  const payments = [...(data?.payments || []), ...(data?.devInvoices || [])].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString(localeFor(lang, COUNTRY.locale), { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
  const propLabel = (p) => { const pr = p.property; if (!pr) return t.deleted; return [pr.property_type, pr.neighborhood || pr.city].filter(Boolean).join(' · ') || t.highlight; };
  const money = (v) => `US$${Number.isInteger(Number(v)) ? Number(v) : Number(v).toFixed(2)}`;
  const devTitle = (p) => `${t.devPlan}${p.plan_name ? ` · ${p.plan_name}` : ''}`;
  const devText = (p) => [
    p.term_months ? `${p.term_months} ${p.term_months === 1 ? t.month : t.months}` : null,
    p.coupon_code ? `${p.coupon_code}${p.discount_usd ? ` (−${money(p.discount_usd)})` : ''}` : (p.discount_usd ? `${t.discount} −${money(p.discount_usd)}` : null),
    { first: t.first, renewal: t.renewalDev, upgrade: t.upgrade, bank: t.bank }[p.reason] || null,
    p.method === 'bank' ? (p.reason === 'bank' ? null : t.bank) : p.card,
    p.refunded_usd ? `${money(p.refunded_usd)} ${t.refunded}` : null,
  ].filter(Boolean).join(' · ');
  const planText = (p) => { if (p.kind === 'listing') return t.listingPaid; if (p.kind === 'listing_extend') return t.listingExtend; const base = p.plan === 'home' ? t.planH : p.plan === 'verified' ? t.planV : t.highlight; return p.kind === 'renewal' ? `${base} · ${t.renewal}` : base; };

  return (
    <div>
      <div className="mb-7">
        <h1 className="text-[clamp(26px,4vw,36px)] font-bold tracking-display leading-tight">{t.title}</h1>
        <p className="text-[14px] text-ink/55 mt-1">{t.sub}</p>
      </div>

      {/* Saved card */}
      <div className="bg-card border border-ink/15 rounded-card p-5 mb-6 max-w-md">
        <div className="font-mono text-[11px] uppercase tracking-label text-ink/45 mb-3">{t.cardTitle}</div>
        {data === null ? <div className="text-[13px] text-ink/40">{t.loading}</div>
          : card ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-11 h-8 rounded-[6px] bg-ink text-paper grid place-items-center text-[9px] font-bold uppercase tracking-wide">{(card.brand || 'card').slice(0, 4)}</span>
                <div>
                  <div className="font-semibold tracking-head">•••• {card.last4}</div>
                  <div className="text-[11px] text-ink/50">{brandLabel(card.brand)}</div>
                </div>
              </div>
              {card.exp_month && <span className="font-mono text-[12px] text-ink/50">{String(card.exp_month).padStart(2, '0')}/{String(card.exp_year).slice(-2)}</span>}
            </div>
          ) : <div className="text-[13px] text-ink/55">{t.noCard}</div>}
        {data !== null && (
          <button onClick={() => setShowCard(true)} className="mt-4 px-4 py-2 rounded-pill border-[1.5px] border-ink text-[13px] font-semibold hover:bg-ink hover:text-paper transition-colors">{card ? t.changeCard : t.addCard}</button>
        )}
      </div>

      {/* Transaction history */}
      <div className="bg-card border border-ink/15 rounded-card overflow-hidden">
        <div className="font-mono text-[11px] uppercase tracking-label text-ink/45 px-5 pt-5 pb-3">{t.histTitle}</div>
        {data === null ? <div className="px-5 pb-6 text-[13px] text-ink/40">{t.loading}</div>
          : payments.length === 0 ? <div className="px-5 pb-8 pt-2 text-[13px] text-ink/55">{t.empty}</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-ink/45 font-mono text-[11px] uppercase tracking-label border-t border-ink/10">
                    <th className="px-5 py-3 font-medium">{t.th.prop}</th>
                    <th className="px-3 py-3 font-medium">{t.th.amount}</th>
                    <th className="px-3 py-3 font-medium">{t.th.status}</th>
                    <th className="px-5 py-3 font-medium text-right">{t.th.date}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => p.source === 'developer' ? (
                    <tr key={p.id} className="border-t border-ink/[.08]">
                      <td className="px-5 py-3">
                        <Link href="/cuenta/desarrollador/plan" className="font-medium hover:underline">{devTitle(p)}</Link>
                        <div className="text-[11px] text-ink/45 mt-0.5">{devText(p)}{p.url && <>{devText(p) ? ' · ' : ''}<a href={p.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.url.includes('receipt') ? t.receipt : t.invoice}</a></>}</div>
                      </td>
                      <td className="px-3 py-3 font-semibold tabular-nums">{money(p.amount_usd)}</td>
                      <td className="px-3 py-3">
                        {p.status === 'paid'
                          ? <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{t.succeeded}</span>
                          : p.status === 'open'
                            ? <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" />{t.open}</span>
                            : <span className="inline-flex items-center gap-1.5 text-red-700 font-medium"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />{p.status === 'void' ? t.voidS : t.failed}</span>}
                      </td>
                      <td className="px-5 py-3 text-right text-ink/60 tabular-nums">{fmtDate(p.created_at)}</td>
                    </tr>
                  ) : (
                    <tr key={p.id} className="border-t border-ink/[.08]">
                      <td className="px-5 py-3">
                        {p.property_id && p.property ? <Link href={`/propiedad/${p.property_id}`} className="font-medium hover:underline">{propLabel(p)}</Link> : <span className="text-ink/55">{propLabel(p)}</span>}
                        <div className="text-[11px] text-ink/45 mt-0.5">{planText(p)}</div>
                      </td>
                      <td className="px-3 py-3 font-semibold tabular-nums">US${Number.isInteger(Number(p.amount_usd)) ? Number(p.amount_usd) : Number(p.amount_usd).toFixed(2)}</td>
                      <td className="px-3 py-3">
                        {p.status === 'succeeded'
                          ? <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{t.succeeded}</span>
                          : <span className="inline-flex items-center gap-1.5 text-red-700 font-medium" title={p.failure_reason || ''}><span className="w-1.5 h-1.5 rounded-full bg-red-500" />{t.failed}</span>}
                      </td>
                      <td className="px-5 py-3 text-right text-ink/60 tabular-nums">{fmtDate(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {showCard && <CardModal lang={lang} onClose={() => setShowCard(false)} onSaved={() => { setShowCard(false); load(); }} />}
    </div>
  );
}

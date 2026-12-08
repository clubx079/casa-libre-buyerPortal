// /para-desarrolladores — the developer sales page on every country site (Roland 2026-12-07): why
// Casa-Libre sells units, the three tiers WITHOUT prices, and "Contact sales for pricing" → a small
// form (name, company, phone, email) → a lead (POST /api/para-desarrolladores). Linked from the footer
// for SEO. The tiers' features come from the admin's plans (dev_package_config); prices never reach
// the page.
import MarketingShell from '@/components/MarketingShell';
import DeveloperSales from '@/components/devpack/DeveloperSales';
import { getConfig } from '@/lib/devpack/data';
import { DEFAULT_PLANS } from '@/lib/devpack/core';
import { publicTiers } from '@/lib/devpack/salesTiers';
import { COUNTRY } from '@/lib/country';

export const revalidate = 300;

export const metadata = {
  title: `Casa-Libre para desarrolladoras inmobiliarias en ${COUNTRY.name} — Publicá tu proyecto`,
  description: `Publicá tus proyectos en pre-venta en Casa-Libre ${COUNTRY.name}: página propia del proyecto, pin en el mapa, consultas directas a tu WhatsApp y resultados medidos cada mes. Consultá los planes con nuestro equipo de ventas.`,
  alternates: { canonical: '/para-desarrolladores' },
};

export default async function ParaDesarrolladoresPage() {
  const cfg = await getConfig().catch(() => null);
  return (
    <MarketingShell>
      <DeveloperSales tiers={publicTiers(cfg?.plans || DEFAULT_PLANS)} />
    </MarketingShell>
  );
}

// /cuenta/desarrollador/facturacion: the developer "Billing" tab is gone (owner 2026-12-07: ONE payments
// page). Old links and emails land on the account's Payments page, which lists the developer plan
// invoices with every other payment. The plan itself (renewal, minimum term, change, cancel) is on
// the Plan tab (/cuenta/desarrollador/plan).
import { redirect } from 'next/navigation';

export default function DeveloperBillingMoved() {
  redirect('/cuenta/pagos');
}

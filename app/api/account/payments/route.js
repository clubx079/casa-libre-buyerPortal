// GET /api/account/payments — the logged-in user's saved card (brand + last4 + expiry), their
// transaction history (highlights, paid listings …) and their developer plan invoices (Developer
// Packages: plan, term, coupon, discount, first / renewal / upgrade, card or bank transfer, invoice
// link). Powers the /cuenta/pagos page — the ONE payments page of the account.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getUserBilling } from '@/lib/billing';
import { developerPaymentsOf } from '@/lib/devpack/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const [{ card, payments }, devInvoices] = await Promise.all([getUserBilling(session.uid), developerPaymentsOf(session.uid)]);
  return NextResponse.json({ card, payments, devInvoices });
}

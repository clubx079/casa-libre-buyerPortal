// Developer Packages billing sweep (reminders for 7 days after a failed payment, then extras off;
// bank periods; canceled plans at period end). Hourly via /api/cron/tick (lib/cronJobs.js).
import { NextResponse } from 'next/server';
import { runDevpackBilling } from '@/lib/devpack/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function handle(req) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get('authorization');
    const qs = new URL(req.url).searchParams.get('secret');
    if (auth !== `Bearer ${secret}` && qs !== secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runDevpackBilling()) });
}
export const GET = handle;
export const POST = handle;

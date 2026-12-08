import { NextRequest, NextResponse } from 'next/server';
import { isAuthorized } from '@/lib/intel/auth';
import { listIntegrations, importRecords, healthCheck, configureConnector } from '@/lib/intel/integrations';
import { runJob } from '@/lib/intel/core';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ integrations: await listIntegrations() });
}

// POST (Bearer CRON_SECRET/ADMIN_SECRET)
//   {"action":"import","connector":"tally","records":[{"metric":"admin_expenses","period":"Q2 FY2027","value":12.4,"unit":"INR_crore"}]}
//   {"action":"configure","connector":"crm","endpoint":"https://..."}
//   {"action":"health"}
export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { action?: string; connector?: string; records?: unknown[]; endpoint?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  try {
    if (body.action === 'health') return NextResponse.json({ health: await healthCheck() });
    if (body.action === 'configure') return NextResponse.json({ state: await configureConnector(String(body.connector), { endpoint: body.endpoint ?? null }) });
    if (body.action === 'import') {
      if (!Array.isArray(body.records)) return NextResponse.json({ error: 'records[] required' }, { status: 400 });
      const res = await runJob(`integration_sync_${body.connector}`, () => importRecords(String(body.connector), body.records as never[]), 0);
      return NextResponse.json(res);
    }
    return NextResponse.json({ error: 'action must be import | configure | health' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

import { NextResponse } from 'next/server';
import { getServerClient } from '@/lib/db/client';
import { companyId, isShownFact } from '@/lib/company';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/kpis — every fact in the Company Brain, grouped by metric and period,
// so the dashboard tiles always show what is in Supabase right now.
export async function GET() {
  try {
    const db = getServerClient();
    const { data, error } = await db
      .from('facts')
      .select('id, metric, period, value, unit, source_id, source_ref, verification_status, raw')
      .eq('company_id', companyId());
    if (error) throw error;

    const facts: Record<string, Record<string, { id: string; value: number; unit: string | null; scope: string | null; sourceId: string | null; locator: string | null; url: string | null; web: boolean }>> = {};
    for (const row of data ?? []) {
      if (row.value === null || row.value === undefined || !row.period || !isShownFact(row)) continue;
      (facts[row.metric] ??= {})[row.period] = {
        id: row.id,
        value: Number(row.value),
        unit: row.unit,
        scope: (row.raw as { scope?: string } | null)?.scope ?? null,
        sourceId: row.source_id,
        locator: row.source_ref,
        url: row.source_ref && /^https?:/.test(row.source_ref) ? row.source_ref : null,
        web: row.verification_status === 'web-confirmed',
      };
    }

    // When the daily web refresh last ran (see /api/cron/refresh-stats)
    const { data: log } = await db.from('sources').select('raw').eq('id', 'WEB-REFRESH-LOG').maybeSingle();
    const webCheckedAt = (log?.raw as { ranAt?: string } | null)?.ranAt ?? null;

    return NextResponse.json(
      { facts, generatedAt: new Date().toISOString(), webCheckedAt },
      { headers: { 'Cache-Control': 's-maxage=60, stale-while-revalidate=300' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load KPIs';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

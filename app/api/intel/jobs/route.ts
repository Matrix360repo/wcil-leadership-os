import { NextResponse } from 'next/server';
import { db } from '@/lib/intel/core';

export const dynamic = 'force-dynamic';

// Execution log of scheduled jobs (audit_log action "job_run") + the stats-refresh log.
export async function GET() {
  const { data } = await db().from('audit_log').select('resource_type,new_state,created_at').eq('action', 'job_run').order('created_at', { ascending: false }).limit(100);
  const { data: stats } = await db().from('sources').select('raw').eq('id', 'WEB-REFRESH-LOG').maybeSingle();
  const runs = (data ?? []).map((r) => ({ job: r.resource_type, at: r.created_at, ...(r.new_state as object) }));
  const lastByJob: Record<string, unknown> = {};
  for (const r of runs) if (!lastByJob[r.job]) lastByJob[r.job] = r;
  return NextResponse.json({
    schedule: [
      { job: 'competitor_discovery / competitor_research / competitor_analysis', when: 'Daily ~04:30–05:30 IST' },
      { job: 'industry_news_scan / executive_briefing', when: 'Daily ~05:30–06:30 IST' },
      { job: 'company stats web refresh', when: 'Daily ~07:00 IST' },
    ],
    lastByJob, runs, statsRefresh: stats?.raw ?? null,
  }, { headers: { 'Cache-Control': 's-maxage=30' } });
}

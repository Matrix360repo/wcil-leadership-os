import { NextRequest, NextResponse } from 'next/server';
import { isAuthorized } from '@/lib/intel/auth';
import { runJob } from '@/lib/intel/core';
import { scanNews } from '@/lib/intel/news';
import { discoverCompetitors, researchCompetitors } from '@/lib/intel/competitors';
import { dailyBriefing, competitorAnalysis } from '@/lib/intel/briefing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Daily scheduled intelligence (see vercel.json):
//   ?job=competitors → discover (if needed) + research + AI comparison
//   ?job=news        → industry news scan + daily executive briefing
// Each step is logged to audit_log with retries; one failing step does not stop the next.
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const job = req.nextUrl.searchParams.get('job') ?? 'news';
  const out: Record<string, unknown> = { job, startedAt: new Date().toISOString() };
  if (job === 'competitors' || job === 'all') {
    out.discover = await runJob('competitor_discovery', () => discoverCompetitors(req.nextUrl.searchParams.get('force') === '1'));
    out.research = await runJob('competitor_research', researchCompetitors, 0);
    out.analysis = await runJob('competitor_analysis', competitorAnalysis);
  }
  if (job === 'news' || job === 'all') {
    out.news = await runJob('industry_news_scan', scanNews);
    out.briefing = await runJob('executive_briefing', dailyBriefing);
  }
  if (job === 'briefing') out.briefing = await runJob('executive_briefing', dailyBriefing);
  if (job === 'analysis') out.analysis = await runJob('competitor_analysis', competitorAnalysis);
  out.finishedAt = new Date().toISOString();
  return NextResponse.json(out);
}

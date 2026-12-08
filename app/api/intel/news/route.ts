import { NextRequest, NextResponse } from 'next/server';
import { db, companyId } from '@/lib/intel/core';
import { NEWS_CATEGORIES, OPPORTUNITY_TYPES } from '@/lib/intel/news';

export const dynamic = 'force-dynamic';

// GET /api/intel/news?q=&category=&minScore=&opportunity=&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  let q = db().from('events').select('id,event_name,event_date,description,impact,raw,created_at')
    .eq('event_type', 'industry_news').eq('company_id', companyId()).is('raw->>duplicateOf', null);
  if (p.get('from')) q = q.gte('event_date', p.get('from')!);
  if (p.get('to')) q = q.lte('event_date', p.get('to')!);
  if (p.get('category')) q = q.eq('raw->>category', p.get('category')!);
  if (p.get('opportunity')) q = q.eq('raw->>opportunityType', p.get('opportunity')!);
  const term = (p.get('q') ?? '').replace(/[^\w\s-]/g, ' ').trim();
  if (term) q = q.or(`event_name.ilike.*${term}*,description.ilike.*${term}*,impact.ilike.*${term}*`);
  const { data, error } = await q.order('event_date', { ascending: false }).limit(Math.min(Number(p.get('limit') ?? 200), 500));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const min = Number(p.get('minScore') ?? 0);
  const items = (data ?? []).filter((n) => (n.raw?.relevance ?? 0) >= min).map((n) => ({
    id: n.id, headline: n.event_name, summary: n.description, impact: n.impact, date: n.event_date, capturedAt: n.raw?.capturedAt ?? n.created_at,
    source: n.raw?.source, url: n.raw?.url, category: n.raw?.category, relevance: n.raw?.relevance ?? 0, impactLevel: n.raw?.impactLevel,
    opportunity: n.raw?.opportunity, opportunityType: n.raw?.opportunityType, priority: n.raw?.priority, alsoReported: n.raw?.alsoReported ?? [],
  }));
  return NextResponse.json({ items, categories: NEWS_CATEGORIES, opportunityTypes: OPPORTUNITY_TYPES }, { headers: { 'Cache-Control': 's-maxage=60' } });
}

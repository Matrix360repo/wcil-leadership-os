import { NextResponse } from 'next/server';
import { db, companyId } from '@/lib/intel/core';
import { listCompetitors } from '@/lib/intel/competitors';

export const dynamic = 'force-dynamic';

export async function GET() {
  const competitors = await listCompetitors();
  const { data: obs } = await db().from('events').select('id,event_name,event_date,description,raw')
    .eq('event_type', 'competitor_observation').eq('company_id', companyId()).order('event_date', { ascending: false }).limit(400);
  const { data: analysis } = await db().from('events').select('event_date,raw').eq('event_type', 'competitor_analysis')
    .eq('company_id', companyId()).order('event_date', { ascending: false }).limit(1);
  const observations = (obs ?? []).map((o) => ({ id: o.id, competitorId: o.raw?.competitorId, competitor: o.raw?.competitor, date: o.event_date, type: o.raw?.type, title: o.event_name, summary: o.description, url: o.raw?.url, source: o.raw?.source }));
  return NextResponse.json({
    competitors: competitors.map((c) => ({ id: c.id, name: c.name, why: c.description, ...c.attributes, observationCount: observations.filter((o) => o.competitorId === c.id).length })),
    observations,
    analysis: analysis?.[0] ? { date: analysis[0].event_date, ...analysis[0].raw } : null,
  }, { headers: { 'Cache-Control': 's-maxage=60' } });
}

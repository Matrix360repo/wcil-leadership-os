import { NextRequest, NextResponse } from 'next/server';
import { db, companyId } from '@/lib/intel/core';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get('date');
  let q = db().from('events').select('event_date,event_name,description,raw').eq('event_type', 'exec_summary').eq('company_id', companyId());
  if (date) q = q.eq('event_date', date);
  const { data } = await q.order('event_date', { ascending: false }).limit(30);
  const latest = data?.[0];
  return NextResponse.json({
    briefing: latest ? { date: latest.event_date, headline: latest.event_name, summary: latest.description, ...latest.raw } : null,
    history: (data ?? []).map((b) => ({ date: b.event_date, headline: b.event_name })),
  }, { headers: { 'Cache-Control': 's-maxage=60' } });
}

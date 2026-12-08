import { NextRequest, NextResponse } from 'next/server';
import { refreshStatsFromWeb } from '@/lib/web/refresh-stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Called daily by Vercel Cron (see vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>"; the same header triggers it manually.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const report = await refreshStatsFromWeb();
    return NextResponse.json(report);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'refresh failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

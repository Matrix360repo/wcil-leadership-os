import { NextRequest, NextResponse } from 'next/server';
import { departmentView } from '@/lib/intel/departments';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const v = await departmentView(params.id);
  if (!v) return NextResponse.json({ error: 'Unknown department' }, { status: 404 });
  return NextResponse.json(v, { headers: { 'Cache-Control': 's-maxage=60' } });
}

import { NextRequest, NextResponse } from 'next/server';
import { companyBrain } from '@/lib/brain';

type BrainType = 'facts' | 'passages' | 'events' | 'entities' | 'gaps' | 'scenarios' | 'sources';

export async function GET(req: NextRequest, { params }: { params: { type: BrainType } }) {
  const validTypes: BrainType[] = ['facts', 'passages', 'events', 'entities', 'gaps', 'scenarios', 'sources'];
  const { type } = params;

  if (!validTypes.includes(type)) {
    return NextResponse.json({ error: `Invalid type. Use: ${validTypes.join(', ')}` }, { status: 400 });
  }

  try {
    const data = await companyBrain.getByType(type);
    return NextResponse.json({ type, data, count: data.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error fetching brain data';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

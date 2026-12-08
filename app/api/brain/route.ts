import { NextRequest, NextResponse } from 'next/server';
import { companyBrain } from '@/lib/brain';

export const runtime = 'nodejs';

// GET /api/brain?query=...&limit=10&type=facts
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get('query');
  const type = searchParams.get('type') as 'facts' | 'passages' | 'events' | 'entities' | 'all' || 'all';
  const limit = Math.min(parseInt(searchParams.get('limit') || '10'), 50);

  if (!query) {
    // Return brain status/manifest
    const status = await companyBrain.getStatus();
    return NextResponse.json(status);
  }

  try {
    const results = await companyBrain.search({ query, type, limit });
    return NextResponse.json({ results, query, type, count: results.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Brain search error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// POST /api/brain — semantic search with embedding
export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Service config error' }, { status: 500 });

  const body = await req.json();
  const { query, type = 'all', limit = 10, minSimilarity = 0.4 } = body;

  if (!query) return NextResponse.json({ error: 'query required' }, { status: 400 });

  try {
    const results = await companyBrain.semanticSearch({ query, type, limit, minSimilarity, apiKey });
    return NextResponse.json({ results, query, count: results.length, semantic: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Semantic search error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

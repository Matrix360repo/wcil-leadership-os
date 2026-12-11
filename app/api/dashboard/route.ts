import { NextResponse } from 'next/server';
import { getServerClient } from '@/lib/db/client';
import { hasDatabase } from '@/lib/brain/local';
import { companyId, isShownFact, isShownGap, publicCompanyConfig } from '@/lib/company';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// GET /api/dashboard — everything the leadership dashboard renders, read live
// from the Company Brain (Supabase, or the local preview database built from
// brain-data/ when Supabase is not yet connected). Nothing here is hardcoded:
// identity comes from config/company.json, every number from the facts table.
export async function GET() {
  try {
    const db = getServerClient();
    const cid = companyId();
    const all = async (table: string, cols = '*') => {
      const { data, error } = await db.from(table).select(cols).eq('company_id', cid).limit(5000);
      if (error) throw new Error(`${table}: ${error.message}`);
      return (data ?? []) as unknown as Row[];
    };

    const [facts, sources, passages, entities, events, gaps, scenarios] = await Promise.all([
      all('facts'),
      all('sources', 'id,title,source_type,period_covered,filing_date,url,trust_level,document_status,raw'),
      all('passages', 'id,source_id,passage_type,page_ref,section_ref,tags,raw'),
      all('entities'),
      all('events', 'id,event_name,event_type,event_date,description,impact,source_id,raw,created_at'),
      all('gaps').then((rows) => rows.filter((g) => isShownGap(g as { id?: unknown }))),
      all('scenarios'),
    ]);

    const src = new Map(sources.map((s) => [s.id, s]));
    const sourceInfo = (id?: string | null) => {
      const s = id ? src.get(id) : null;
      return s ? { id: s.id, title: s.title, url: s.url || null, type: s.source_type, date: s.filing_date || s.period_covered || null } : id ? { id, title: id, url: null } : null;
    };

    const factRows = facts.filter(isShownFact).map((f) => ({
      id: f.id,
      metric: f.metric,
      value: f.value == null ? null : Number(f.value),
      unit: f.unit,
      period: f.period,
      periodEnd: f.period_end,
      scope: f.raw?.scope ?? null,
      claimType: f.raw?.claim_type ?? null,
      qualifier: f.raw?.qualifier ?? null,
      verification: f.verification_status,
      notes: f.notes ?? f.raw?.notes ?? null,
      locator: f.source_ref,
      source: sourceInfo(f.source_id),
    }));

    // Typed insights (leadership signals, SWOT, commentary, assets…) are passages tagged 'insight'
    const insights = passages
      .filter((p) => Array.isArray(p.tags) && p.tags.includes('insight'))
      .map((p) => ({ ...(p.raw ?? {}), id: p.id, kind: p.passage_type, source: sourceInfo(p.source_id) }));

    const leaderId = publicCompanyConfig().leader?.entityId;
    const leader = entities.find((e) => e.id === leaderId) ?? null;

    const { data: log } = await db.from('sources').select('raw').eq('id', 'WEB-REFRESH-LOG').maybeSingle();

    return NextResponse.json(
      {
        mode: hasDatabase() ? 'supabase' : 'local-preview',
        company: publicCompanyConfig(),
        leader: leader ? { id: leader.id, name: leader.name, description: leader.description, profile: leader.attributes?.profile ?? leader.raw?.profile ?? null, source: sourceInfo(leader.attributes?.source_id ?? leader.raw?.source_id) } : null,
        facts: factRows,
        insights,
        entities: entities.map((e) => ({ id: e.id, name: e.name, type: e.entity_type, description: e.description, verification: e.attributes?.verification ?? null, source: sourceInfo(e.attributes?.source_id ?? e.raw?.source_id) })),
        events: events.map((e) => ({ id: e.id, name: e.event_name, type: e.event_type, date: e.event_date, description: e.description, impact: e.impact, verification: e.raw?.verification ?? null, source: sourceInfo(e.source_id) })),
        gaps: gaps.map((g) => ({ id: g.id, issue: g.gap_description, owner: g.domain, status: g.status, action: g.recommended_action, source: sourceInfo(g.raw?.source_id) })),
        scenarios: scenarios.map((s) => ({ id: s.id, name: s.scenario_name, status: s.scenario_type, trigger: s.description, assumptions: s.assumptions, source: sourceInfo(s.raw?.source_id) })),
        sources: sources.filter((s) => s.id !== 'WEB-REFRESH-LOG').map((s) => ({
          id: s.id, title: s.title, type: s.source_type, period: s.period_covered, date: s.filing_date, url: s.url || null,
          state: s.document_status, verification: s.raw?.verification ?? null, notes: s.raw?.notes ?? null,
        })),
        counts: { facts: factRows.length, sources: sources.length, passages: passages.length, insights: insights.length, events: events.length, gaps: gaps.length },
        webCheckedAt: (log?.raw as { ranAt?: string } | null)?.ranAt ?? null,
        generatedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load dashboard';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

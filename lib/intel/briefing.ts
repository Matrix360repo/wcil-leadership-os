// ============================================================
// DAILY EXECUTIVE BRIEFING + COMPETITOR ANALYSIS
// Built only from stored, sourced items (news, competitor observations,
// company facts). Every point carries the ids of the items behind it.
// ============================================================
import { db, companyId, getCompanyProfile, llmJSON, todayIST } from './core';
import { listCompetitors } from './competitors';
import { company, isShownFact } from '@/lib/company';

// Headline metrics for the briefing context: the configured home tiles + tracked metrics
const briefingMetrics = () =>
  Array.from(new Set([...(company.dashboard.homeTiles as { metric: string }[]).map((t) => t.metric), ...company.trackedMetrics.map((m) => m.metric)]));

async function recent(type: string, days: number, limit: number) {
  const since = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const { data } = await db().from('events').select('id,event_name,event_date,description,impact,raw')
    .eq('event_type', type).eq('company_id', companyId()).is('raw->>duplicateOf', null).gte('event_date', since)
    .order('event_date', { ascending: false }).limit(limit);
  return data ?? [];
}

async function kpiLines(): Promise<string> {
  const { data } = await db().from('facts').select('metric,period,value,unit,id,raw')
    .in('metric', briefingMetrics()).eq('company_id', companyId())
    .order('period_end', { ascending: false, nullsFirst: false });
  const seen = new Set<string>();
  return (data ?? []).filter((f) => f.value != null && isShownFact(f) && !seen.has(f.metric) && seen.add(f.metric))
    .map((f) => `${f.metric}=${f.value} ${f.unit} (${f.period}, ${(f.raw as { scope?: string } | null)?.scope ?? 'scope n/a'}, fact ${f.id})`).join('; ');
}

export async function dailyBriefing(): Promise<Record<string, unknown>> {
  const profile = await getCompanyProfile();
  const news = (await recent('industry_news', 3, 60)).sort((a, b) => (b.raw?.relevance ?? 0) - (a.raw?.relevance ?? 0)).slice(0, 15);
  const moves = await recent('competitor_observation', 30, 40);
  const kpis = await kpiLines();
  if (!news.length && !moves.length) throw new Error('nothing new to brief on (no news or competitor items in window)');
  const brief = await llmJSON<Record<string, unknown>>(
    `You write the daily executive intelligence briefing for the CEO of ${profile.name}. Use ONLY the items and facts provided; cite item ids in "refs". ` +
    `Return JSON: {"headline":"one line","summary":"3-4 sentences","opportunities":[{"title","detail","refs":[ids]}],"threats":[{"title","detail","refs":[ids]}],` +
    `"competitorMoves":[{"competitor","move","soWhat","refs":[ids]}],"actions":[{"action","owner":"function e.g. Finance/Operations/Sales","urgency":"Today|This week|This month","refs":[ids]}]}. Max 4 per list.`,
    JSON.stringify({
      date: todayIST(), companyKPIs: kpis,
      news: news.map((n) => ({ id: n.id, date: n.event_date, headline: n.event_name, summary: n.description, relevance: n.raw?.relevance, opportunity: n.raw?.opportunity })),
      competitorObservations: moves.map((m) => ({ id: m.id, date: m.event_date, competitor: m.raw?.competitor, type: m.raw?.type, title: m.event_name, summary: m.description })),
    }),
    { model: process.env.OPENAI_MODEL_DEFAULT || 'gpt-4o', timeoutMs: 90000 }
  );
  if (!brief) throw new Error('briefing generation failed');
  const date = todayIST();
  const { error } = await db().from('events').upsert({
    id: `BRIEF-${companyId()}-${date}`, company_id: companyId(), event_name: String(brief.headline ?? 'Daily briefing').slice(0, 300),
    event_type: 'exec_summary', event_date: date, description: String(brief.summary ?? ''), impact: null,
    raw: { ...brief, inputs: { news: news.length, competitorObservations: moves.length }, generatedAt: new Date().toISOString() },
  });
  if (error) throw new Error('briefing store failed: ' + error.message);
  return { newsUsed: news.length, observationsUsed: moves.length, headline: brief.headline };
}

export async function competitorAnalysis(): Promise<Record<string, unknown>> {
  const profile = await getCompanyProfile();
  const comps = await listCompetitors();
  if (!comps.length) throw new Error('no competitors tracked yet');
  const moves = await recent('competitor_observation', 90, 150);
  const kpis = await kpiLines();
  const analysis = await llmJSON<Record<string, unknown>>(
    `You are the strategy analyst for ${profile.name}. Compare it with each competitor using ONLY the data given (company KPIs, competitor snapshots with sources, dated observations). ` +
    `If data is missing say "not publicly available" — never guess numbers. Return JSON: {"comparison":[{"competitorId","competitor","threatLevel":"High|Medium|Low","strengths":"...","weaknesses":"...","recentMoves":"...","opportunityForUs":"...","refs":[observation ids]}],` +
    `"threats":[{"title","detail","refs":[]}],"opportunities":[{"title","detail","refs":[]}],"trends":"2-3 sentences on what the dated history shows"}`,
    JSON.stringify({
      company: { name: profile.name, kpis },
      competitors: comps.map((c) => ({ id: c.id, name: c.name, why: c.description, segment: c.attributes?.segment, listed: c.attributes?.listed, latest: c.attributes?.latest ?? null })),
      observations: moves.map((m) => ({ id: m.id, date: m.event_date, competitorId: m.raw?.competitorId, type: m.raw?.type, title: m.event_name })),
    }),
    { model: process.env.OPENAI_MODEL_DEFAULT || 'gpt-4o', timeoutMs: 90000 }
  );
  if (!analysis) throw new Error('competitor analysis failed');
  const date = todayIST();
  await db().from('events').upsert({
    id: `CANALYSIS-${companyId()}-${date}`, company_id: companyId(), event_name: 'Competitor analysis', event_type: 'competitor_analysis',
    event_date: date, description: String(analysis.trends ?? ''), impact: null, raw: { ...analysis, generatedAt: new Date().toISOString(), observationsUsed: moves.length },
  });
  return { competitors: comps.length, observationsUsed: moves.length };
}

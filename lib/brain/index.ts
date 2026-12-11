// ============================================================
// LEADERSHIP OS — COMPANY BRAIN QUERY INTERFACE
// ============================================================
// All data served from the database (Supabase, or the local preview
// database built from brain-data/ when Supabase is not configured).
// Conflicting sources are shown side by side, never silently resolved.

import { getServerClient } from '@/lib/db/client';
import { companyStopwords, isShownFact, isShownGap } from '@/lib/company';
import companyConfig from '@/config/company.json';
import { hasDatabase } from '@/lib/brain/local';
import type {
  BrainFact,
  BrainSource,
  BrainPassage,
  BrainEntity,
  BrainEvent,
  BrainGap,
  BrainScenario,
  BrainQueryResult,
} from '@/types';

// ─── Embedding helper (OpenAI text-embedding-3-small) ────────

async function getEmbedding(text: string): Promise<number[]> {
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: text.slice(0, 8000),
    }),
  });

  if (!res.ok) {
    throw new Error(`Embedding API error: ${res.status} ${await res.text()}`);
  }

  const json = await res.json();
  return json.data[0].embedding as number[];
}

// ─── Search tuning ────────────────────────────────────────────
// text-embedding-3-small scores correct matches on this corpus at ~0.5–0.7,
// so a 0.70 cutoff returned nothing. 0.40 keeps relevant passages.
export const PASSAGE_MATCH_THRESHOLD = 0.4;

// ─── Row mapping (Supabase snake_case → app camelCase) ───────

function toCamel<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  }
  return out as T;
}
const mapRows = <T>(rows: unknown[] | null): T[] =>
  (rows || []).map((r) => toCamel<T>(r as Record<string, unknown>));

// ─── Query → keywords / period ────────────────────────────────

const STOPWORDS = new Set([
  'what', 'which', 'when', 'where', 'who', 'whom', 'why', 'how', 'is', 'are', 'was', 'were', 'the',
  'and', 'for', 'with', 'from', 'that', 'this', 'their', 'them', 'they', 'its', 'our', 'your', 'about',
  'into', 'over', 'under', 'between', 'does', 'did', 'has', 'have', 'had', 'can', 'could', 'should',
  'would', 'will', 'tell', 'show', 'give', 'me', 'please', 'compare', 'versus', 'vs', 'latest', 'current',
  'company', 'logistics', 'limited', 'ltd', 'crore', 'cr', 'inr', ...companyStopwords(),
  'year', 'quarter', 'period', 'value', 'number', 'total', 'much', 'many', 'some', 'any', 'all', 'been',
  'his', 'her', 'him', 'she', 'he', 'their', 'change', 'changed', 'changes', 'trend', 'move', 'moved',
  'between', 'during', 'since', 'last', 'next', 'previous', 'explain', 'describe', 'summarise', 'summarize',
]);

// Plain-language words → terms used in fact metric names
const SYNONYMS: Record<string, string[]> = {
  revenue: ['revenue'], turnover: ['revenue'], sales: ['revenue'], topline: ['revenue'], income: ['revenue', 'income'],
  profit: ['pat', 'pbt'], profitability: ['pat', 'margin', 'ebitda'], earnings: ['pat', 'ebitda'],
  debt: ['borrowings'], borrowing: ['borrowings'], loans: ['borrowings'], leverage: ['borrowings', 'lease'],
  interest: ['finance_cost'], finance: ['finance_cost'], cash: ['cash'], liquidity: ['cash', 'receivable'],
  receivables: ['receivable'], collection: ['receivable'], collections: ['receivable'], dso: ['receivables_days', 'receivable'], debtor: ['receivable'],
  fleet: ['fleet'], trucks: ['fleet'], vehicles: ['fleet'], lorry: ['lorry'], warehouse: ['warehouse'],
  warehousing: ['warehouse'], customers: ['customer'], clients: ['customer'],
  concentration: ['top_ten_customer', 'customer'], concentrated: ['top_ten_customer', 'customer'],
  employees: ['employee'], staff: ['employee'], salary: ['employee'], people: ['employee'],
  emissions: ['emission'], carbon: ['emission'], esg: ['emission'], containers: ['container'],
  rail: ['railway', 'container'], railway: ['railway'], branches: ['branches'], network: ['branches'],
  costs: ['cost'], cost: ['cost'], expenses: ['cost', 'expense'], margins: ['margin'], ownership: ['ownership'],
  shareholding: ['ownership', 'holding'], tax: ['tax'], equity: ['equity'], depreciation: ['depreciation'],
  promoter: ['holding'], promoters: ['holding'], stake: ['holding'], volume: ['throughput', 'teu'], volumes: ['throughput', 'teu'],
  teu: ['throughput', 'teu'], teus: ['throughput', 'teu'], throughput: ['throughput'], domestic: ['domestic'], exim: ['exim'],
  ipo: ['ipo'], capex: ['capex'], investment: ['capex'], contingent: ['contingent'], litigation: ['contingent'],
  orders: ['order'], contracts: ['order'], contract: ['order'], terminal: ['terminal'], headcount: ['employee'],
};

// Order fact periods: FY2026 · H1 FY2027 · Q2 FY2027 · ISO dates (2026-09-30)
export function periodRank(p?: string): number {
  const s = String(p ?? '');
  let m = s.match(/^(?:([QH])([1-4])\s+)?FY(\d{4})$/);
  if (m) return +m[3] * 10 + (!m[1] ? 4.5 : m[1] === 'H' ? +m[2] * 2 : +m[2]);
  m = s.match(/^(\d{4})-(\d{2})/);
  if (m) { const mo = +m[2]; return (+m[1] + (mo > 3 ? 1 : 0)) * 10 + Math.ceil((((mo + 8) % 12) + 1) / 3) - 0.1; }
  return 0;
}

// Headline metrics come from config/company.json (trackedMetrics), not from code
const HEADLINE_METRICS: string[] = Array.from(new Set(((companyConfig as { trackedMetrics?: { metric: string }[] }).trackedMetrics ?? []).map((t) => t.metric)));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function extractKeywords(query: string): string[] {
  const words = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (const w of words) {
    if (STOPWORDS.has(w) || /^(fy|q[1-4])?\d+$/.test(w) || w.length < 3) {
      if (w === 'pat') out.add('pat');
      continue;
    }
    (SYNONYMS[w] ?? [w.length > 4 ? w.replace(/s$/, '') : w]).forEach((t) => out.add(t));
  }
  return Array.from(out).slice(0, 8);
}

// Normalises "FY26", "2025-26", "Q1 FY27", "June 2026" → fact period labels.
// Returns every period mentioned, so "FY25 to FY26" yields both.
export function extractPeriods(query: string): string[] {
  let q = query.toLowerCase();
  const fy = (yy: string) => `FY20${yy.slice(-2)}`;
  const found: string[] = [];
  for (const m of Array.from(q.matchAll(/q([1-4])\s*fy\s*'?(\d{2,4})/g))) found.push(`Q${m[1]} ${fy(m[2])}`);
  for (const m of Array.from(q.matchAll(/fy\s*'?(\d{2,4})\s*q([1-4])/g))) found.push(`Q${m[2]} ${fy(m[1])}`);
  q = q.replace(/q[1-4]\s*fy\s*'?\d{2,4}|fy\s*'?\d{2,4}\s*q[1-4]/g, ' ');
  for (const m of Array.from(q.matchAll(/h([12])\s*fy\s*'?(\d{2,4})/g))) found.push(`H${m[1]} ${fy(m[2])}`);
  q = q.replace(/h[12]\s*fy\s*'?\d{2,4}/g, ' ');
  // "September 2026" → the Indian fiscal quarter it falls in (Apr–Jun = Q1 … Jan–Mar = Q4)
  for (const m of Array.from(q.matchAll(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*,?\s*(20\d{2})/g))) {
    const mo = MONTHS.indexOf(m[1]) + 1, y = +m[2];
    found.push(`Q${mo >= 4 ? Math.ceil((mo - 3) / 3) : 4} FY${mo > 3 ? y + 1 : y}`);
  }
  for (const m of Array.from(q.matchAll(/fy\s*'?(\d{2,4})/g))) found.push(fy(m[1]));
  for (const m of Array.from(q.matchAll(/20\d{2}\s*[-–\/]\s*(\d{2})\b/g))) found.push(fy(m[1]));
  return Array.from(new Set(found));
}

export function extractPeriod(query: string): string | undefined {
  return extractPeriods(query)[0];
}

// Builds a PostgREST OR filter of ILIKE matches across columns (keywords are [a-z0-9_] only)
function ilikeAny(columns: string[], keywords: string[]): string {
  return columns.flatMap((c) => keywords.map((k) => `${c}.ilike.*${k}*`)).join(',');
}

// ─── Keyword facts search ─────────────────────────────────────

export async function searchFacts(
  query: string,
  limit = 20
): Promise<BrainFact[]> {
  const db = getServerClient();
  const keywords = extractKeywords(query);
  const periods = extractPeriods(query);

  let q = db.from('facts').select('*');
  if (keywords.length > 0) q = q.or(ilikeAny(['metric', 'value_text'], keywords));
  else if (periods.length === 0) q = q.order('period', { ascending: false });
  if (periods.length > 0 && keywords.length === 0) q = q.in('period', periods);

  const { data, error } = await q.limit(keywords.length > 0 ? 200 : limit);
  if (error) throw new Error(`Facts search error: ${error.message}`);

  const facts = mapRows<BrainFact>(data).filter(isShownFact);
  if (keywords.length === 0) return facts.sort((a, b) => periodRank(b.period) - periodRank(a.period)).slice(0, limit);

  // Rank: more keyword hits in the metric name first, then requested period, then most recent
  const scored = facts.map((f) => {
    const metric = f.metric.toLowerCase();
    let score = keywords.reduce((s, k) => s + (metric.includes(k) ? 3 : 0) + (metric.startsWith(k) ? 2 : 0), 0);
    if (metric === keywords.join('_')) score += 2;
    if (f.period && periods.includes(f.period)) score += 5;
    return { f, score };
  });
  scored.sort((a, b) => b.score - a.score || periodRank(b.f.period) - periodRank(a.f.period));
  // Pick the best-matching metrics, then return EVERY period of each, so trends are complete
  const metricOrder: string[] = [];
  for (const s of scored) {
    if (s.score <= 0) break;
    if (!metricOrder.includes(s.f.metric)) metricOrder.push(s.f.metric);
    if (metricOrder.length >= 6) break;
  }
  if (!metricOrder.length) {
    // Nothing matched a metric name (e.g. "how is the company doing?"): give the headline metrics, every period
    const { data: head } = await db.from('facts').select('*').in('metric', HEADLINE_METRICS);
    return mapRows<BrainFact>(head ?? []).filter(isShownFact)
      .sort((a, b) => HEADLINE_METRICS.indexOf(a.metric) - HEADLINE_METRICS.indexOf(b.metric) || periodRank(b.period) - periodRank(a.period))
      .slice(0, Math.max(limit, 40));
  }
  const rank = new Map(metricOrder.map((m, i) => [m, i]));
  return facts
    .filter((f) => rank.has(f.metric))
    .sort((a, b) => rank.get(a.metric)! - rank.get(b.metric)! || periodRank(b.period) - periodRank(a.period))
    .slice(0, Math.max(limit, 48));
}

// ─── Semantic passage search (pgvector) ──────────────────────

export async function searchPassages(
  query: string,
  limit = 10
): Promise<BrainPassage[]> {
  // Vector search needs Supabase (pgvector); local preview mode uses keyword search only
  if (!hasDatabase() || !process.env.OPENAI_API_KEY) return [];
  const db = getServerClient();

  const embedding = await getEmbedding(query);

  const { data, error } = await db.rpc('match_passages', {
    query_embedding: embedding,
    match_threshold: PASSAGE_MATCH_THRESHOLD,
    match_count: limit,
  });

  if (error) throw new Error(`Passage search error: ${error.message}`);
  return mapRows<BrainPassage>(data);
}

// ─── Keyword passage search (fallback) ───────────────────────

export async function searchPassagesByKeyword(
  query: string,
  limit = 10
): Promise<BrainPassage[]> {
  const db = getServerClient();
  const keywords = extractKeywords(query);

  let q = db.from('passages').select('id,company_id,source_id,content,passage_type,page_ref,section_ref,tags');
  if (keywords.length > 0) q = q.or(ilikeAny(['content'], keywords));

  const { data, error } = await q.limit(keywords.length > 0 ? 100 : limit);
  if (error) throw new Error(`Passage keyword search error: ${error.message}`);

  const passages = mapRows<BrainPassage>(data);
  if (keywords.length === 0) return passages.slice(0, limit);
  const hits = (p: BrainPassage) => keywords.filter((k) => p.content.toLowerCase().includes(k)).length;
  return passages.sort((a, b) => hits(b) - hits(a)).slice(0, limit);
}

// ─── Source lookup ────────────────────────────────────────────

export async function getSourceById(id: string): Promise<BrainSource | null> {
  const db = getServerClient();

  const { data, error } = await db
    .from('sources')
    .select('*')
    .eq('id', id)
    .single();

  if (error) return null;
  return toCamel<BrainSource>(data as Record<string, unknown>);
}

export async function getSources(limit = 50): Promise<BrainSource[]> {
  const db = getServerClient();

  const { data, error } = await db
    .from('sources')
    .select('*')
    .order('filing_date', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Sources fetch error: ${error.message}`);
  return mapRows<BrainSource>(data);
}

// ─── Entity search ────────────────────────────────────────────

export async function searchEntities(query: string): Promise<BrainEntity[]> {
  const db = getServerClient();

  const keywords = extractKeywords(query);
  let q = db.from('entities').select('*');
  if (keywords.length > 0) q = q.or(ilikeAny(['name', 'description'], keywords));

  const { data, error } = await q.limit(20);
  if (error) throw new Error(`Entity search error: ${error.message}`);
  return mapRows<BrainEntity>(data);
}

// ─── Events search ────────────────────────────────────────────

export async function searchEvents(query: string): Promise<BrainEvent[]> {
  const db = getServerClient();

  const keywords = extractKeywords(query);
  let q = db.from('events').select('*');
  if (keywords.length > 0) q = q.or(ilikeAny(['event_name', 'description'], keywords));

  const { data, error } = await q.order('event_date', { ascending: false }).limit(20);
  if (error) throw new Error(`Events search error: ${error.message}`);
  return mapRows<BrainEvent>(data);
}

// ─── Gaps retrieval ───────────────────────────────────────────

export async function getGaps(priority?: string): Promise<BrainGap[]> {
  const db = getServerClient();

  let q = db.from('gaps').select('*');
  if (priority) q = q.eq('priority', priority);

  const { data, error } = await q.order('priority');
  if (error) throw new Error(`Gaps fetch error: ${error.message}`);
  return mapRows<BrainGap>(data).filter((g) => isShownGap(g as unknown as { id?: unknown; gap_id?: unknown }));
}

// ─── Scenarios retrieval ──────────────────────────────────────

export async function getScenarios(): Promise<BrainScenario[]> {
  const db = getServerClient();

  const { data, error } = await db.from('scenarios').select('*');
  if (error) throw new Error(`Scenarios fetch error: ${error.message}`);
  return mapRows<BrainScenario>(data);
}

// ─── Composite brain query (main entry point) ─────────────────

export async function queryBrain(
  query: string,
  options: {
    domains?: string[];
    limit?: number;
    semanticSearch?: boolean;
  } = {}
): Promise<BrainQueryResult> {
  const start = Date.now();
  const { limit = 20, semanticSearch = true } = options;

  const [facts, passagesSemantic, passagesKeyword, entities, events] =
    await Promise.allSettled([
      searchFacts(query, limit),
      semanticSearch ? searchPassages(query, Math.floor(limit / 2)) : Promise.resolve([]),
      searchPassagesByKeyword(query, Math.floor(limit / 2)),
      searchEntities(query),
      searchEvents(query),
    ]);

  const resolvedFacts = facts.status === 'fulfilled' ? facts.value : [];
  const resolvedPassagesSem = passagesSemantic.status === 'fulfilled' ? passagesSemantic.value : [];
  const resolvedPassagesKw = passagesKeyword.status === 'fulfilled' ? passagesKeyword.value : [];
  const resolvedEntities = entities.status === 'fulfilled' ? entities.value : [];
  const resolvedEvents = events.status === 'fulfilled' ? events.value : [];

  // Merge passages, deduplicate by id
  const passageMap = new Map<string, BrainPassage>();
  [...resolvedPassagesSem, ...resolvedPassagesKw].forEach(p => {
    if (!passageMap.has(p.id)) passageMap.set(p.id, p);
  });
  const passages = Array.from(passageMap.values()).slice(0, limit);

  // Collect unique source IDs from facts and passages
  const sourceIds = new Set<string>();
  resolvedFacts.forEach(f => f.sourceId && sourceIds.add(f.sourceId));
  passages.forEach(p => p.sourceId && sourceIds.add(p.sourceId));

  // Fetch relevant sources
  const db = getServerClient();
  let sources: BrainSource[] = [];
  if (sourceIds.size > 0) {
    const { data } = await db
      .from('sources')
      .select('*')
      .in('id', Array.from(sourceIds));
    sources = mapRows<BrainSource>(data);
  }

  return {
    facts: resolvedFacts,
    passages,
    sources,
    entities: resolvedEntities,
    events: resolvedEvents,
    gaps: [],
    scenarios: [],
    totalMatches:
      resolvedFacts.length +
      passages.length +
      resolvedEntities.length +
      resolvedEvents.length,
    queryTime: Date.now() - start,
  };
}

// ─── Financial metric lookup (typed accessor) ─────────────────

export async function getFinancialMetric(
  metric: string,
  period?: string
): Promise<BrainFact | null> {
  const db = getServerClient();

  let q = db
    .from('facts')
    .select('*')
    .ilike('metric', `%${metric}%`);

  if (period) {
    q = q.eq('period', period);
  }

  const { data, error } = await q
    .order('period', { ascending: false })
    .limit(10);

  if (error || !data) return null;
  const row = (data as Record<string, unknown>[]).find((r) => isShownFact(r as { id?: unknown }));
  return row ? toCamel<BrainFact>(row) : null;
}

// ─── pgvector SQL function (applied via migration) ────────────
// The match_passages RPC is defined in 001_initial_schema.sql:
//
// CREATE OR REPLACE FUNCTION match_passages(
//   query_embedding vector(1536),
//   match_threshold float,
//   match_count int
// )
// RETURNS SETOF passages
// LANGUAGE plpgsql AS $$
// BEGIN
//   RETURN QUERY
//   SELECT * FROM passages
//   WHERE 1 - (embedding <=> query_embedding) > match_threshold
//   ORDER BY embedding <=> query_embedding
//   LIMIT match_count;
// END;
// $$;

// ─── companyBrain namespace object ───────────────────────────
// Required by: app/api/agents/[id]/route.ts, app/api/brain/[type]/route.ts,
//              app/api/brain/route.ts, app/api/research/route.ts
export const companyBrain = {
  searchFacts,
  searchPassages,
  searchPassagesByKeyword,
  getSourceById,
  getSources,
  searchEntities,
  searchEvents,
  getGaps,
  getScenarios,
  queryBrain,
  getFinancialMetric,

  /**
   * Get all records of a given type.
   * Required by: app/api/research/route.ts (getByType('gaps')),
   *              app/api/brain/[type]/route.ts (getByType(type))
   */
  async getByType(type: string): Promise<unknown[]> {
    switch (type) {
      case 'gaps':
        return getGaps();
      case 'scenarios':
        return getScenarios();
      case 'entities':
        return searchEntities('');
      case 'events':
        return searchEvents('');
      case 'facts':
        return searchFacts('');
      case 'passages':
        return searchPassagesByKeyword('');
      case 'sources':
        return getSources();
      default:
        return [];
    }
  },

  /**
   * Return brain manifest / record counts for health checks.
   * Required by: app/api/brain/route.ts (getStatus())
   */
  async getStatus(): Promise<{
    status: string;
    tables: Record<string, number>;
    lastUpdated: string;
  }> {
    const [facts, passages, entities, events, gaps, scenarios, sources] = await Promise.all([
      searchFacts('').catch(() => [] as unknown[]),
      searchPassagesByKeyword('').catch(() => [] as unknown[]),
      searchEntities('').catch(() => [] as unknown[]),
      searchEvents('').catch(() => [] as unknown[]),
      getGaps().catch(() => [] as unknown[]),
      getScenarios().catch(() => [] as unknown[]),
      getSources().catch(() => [] as unknown[]),
    ]);
    return {
      status: 'ok',
      tables: {
        facts: (facts as unknown[]).length,
        passages: (passages as unknown[]).length,
        entities: (entities as unknown[]).length,
        events: (events as unknown[]).length,
        gaps: (gaps as unknown[]).length,
        scenarios: (scenarios as unknown[]).length,
        sources: (sources as unknown[]).length,
      },
      lastUpdated: new Date().toISOString(),
    };
  },

  /**
   * Keyword search routed by type.
   * Required by: app/api/brain/route.ts (search({ query, type, limit }))
   */
  async search({
    query,
    type = 'all',
    limit = 10,
  }: {
    query: string;
    type?: string;
    limit?: number;
  }): Promise<unknown[]> {
    const results: unknown[] = [];
    if (type === 'all' || type === 'facts') {
      const r = await searchFacts(query);
      results.push(...r.slice(0, limit));
    }
    if (type === 'all' || type === 'passages') {
      const r = await searchPassagesByKeyword(query);
      results.push(...r.slice(0, limit));
    }
    if (type === 'all' || type === 'entities') {
      const r = await searchEntities(query);
      results.push(...r.slice(0, limit));
    }
    if (type === 'all' || type === 'events') {
      const r = await searchEvents(query);
      results.push(...r.slice(0, limit));
    }
    return results.slice(0, limit);
  },

  /**
   * Vector (semantic) search using pgvector via match_passages RPC.
   * Required by: app/api/research/route.ts and app/api/brain/route.ts
   */
  async semanticSearch({
    query,
    type = 'all',
    limit = 10,
    minSimilarity = PASSAGE_MATCH_THRESHOLD,
    apiKey,
  }: {
    query: string;
    type?: string;
    limit?: number;
    minSimilarity?: number;
    apiKey: string;
  }): Promise<Array<{ id: string; content: string; type: string; source?: string; similarity: number }>> {
    // Generate embedding via OpenAI
    let embedding: number[];
    try {
      const embRes = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'text-embedding-3-small',
          input: query,
        }),
      });
      if (!embRes.ok) throw new Error(`Embedding failed: ${embRes.status}`);
      const embData = await embRes.json();
      embedding = embData.data?.[0]?.embedding;
      if (!embedding) throw new Error('No embedding returned');
    } catch {
      // Fallback to keyword search if embedding fails
      const kw = await searchPassagesByKeyword(query);
      return kw.slice(0, limit).map((p, i) => ({
        id: (p as { id?: string }).id ?? `passage-${i}`,
        content: (p as { content?: string }).content ?? '',
        type: 'passage',
        source: (p as { sourceId?: string }).sourceId,
        similarity: 0.5,
      }));
    }

    // Use Supabase match_passages RPC directly with pre-computed embedding
    const db = getServerClient();
    const { data: rpcData, error: rpcError } = await db.rpc('match_passages', {
      query_embedding: embedding,
      match_threshold: minSimilarity,
      match_count: limit,
    });
    if (rpcError) throw new Error(`Passage RPC error: ${rpcError.message}`);
    const passages = (rpcData || []) as BrainPassage[];
    return passages.map((p) => ({
      id: (p as { id?: string }).id ?? '',
      content: (p as { content?: string }).content ?? '',
      type: 'passage',
      source: (p as { sourceId?: string }).sourceId,
      similarity: (p as { similarity?: number }).similarity ?? minSimilarity,
    }));
  },
};

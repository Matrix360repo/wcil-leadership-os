// ============================================================
// DAILY INDUSTRY NEWS SCAN
// Web search per topic → keep only items whose link was actually
// retrieved and dated within the window → de-duplicate (URL + title)
// → AI scores relevance, impact and opportunity → store as events
// (event_type "industry_news"). History is kept, so it is searchable.
// ============================================================
import { webSearch, cleanUrl, hostOf } from '@/lib/web/search';
import { company } from '@/lib/company';
import { db, companyId, getCompanyProfile, hash, normaliseTitle, llmJSON, extractJSON, verifiedSource, todayIST } from './core';

// News categories come from config/company.json
export const NEWS_CATEGORIES: string[] = (company as unknown as { newsCategories?: string[] }).newsCategories ?? ['Policy & Regulation', 'Market & Demand', 'Deals & Investments', 'Competitors'];
export const OPPORTUNITY_TYPES = ['New business', 'Cost saving', 'Partnership', 'Risk mitigation', 'Regulatory', 'Technology', 'Investment', 'None'];

interface RawNews { headline?: string; summary?: string; source?: string; url?: string; published?: string; category?: string }
interface Assessed { i: number; relevance: number; impact: string; impactLevel: string; opportunity: string; opportunityType: string; priority: string; category: string }

const WINDOW_DAYS = 10;

function validDate(d?: string): string | null {
  if (!d) return null;
  const t = Date.parse(d);
  if (Number.isNaN(t)) return null;
  const age = (Date.now() - t) / 86400e3;
  if (age < -1 || age > WINDOW_DAYS) return null;
  return new Date(t).toISOString().slice(0, 10);
}

async function companyContext(): Promise<string> {
  const metrics = (company.dashboard.homeTiles as { metric: string }[]).map((t) => t.metric);
  const { data } = await db().from('facts').select('metric,period,value,unit')
    .in('metric', metrics).eq('company_id', companyId())
    .order('period_end', { ascending: false, nullsFirst: false }).limit(60);
  const latest = new Map<string, string>();
  for (const f of data ?? []) if (!latest.has(f.metric)) latest.set(f.metric, `${f.metric}=${f.value} ${f.unit} (${f.period})`);
  return Array.from(latest.values()).join('; ');
}

type ScoreInput = { headline: string; summary?: string; source?: string; date: string };

/** AI scores each item for this company. Throws if scoring fails, so unscored items are never stored. */
async function assess(items: ScoreInput[]): Promise<Map<number, Assessed>> {
  const profile = await getCompanyProfile();
  const ctx = await companyContext();
  const out = new Map<number, Assessed>();
  for (let s = 0; s < items.length; s += 15) {
    const batch = items.slice(s, s + 15);
    const res = await llmJSON<{ items: Assessed[] }>(
      `You are the market-intelligence analyst for ${profile.name} (${profile.industry}, ${profile.country}). Company facts: ${ctx}. ` +
      `For each news item judge, specifically for this company: relevance 0-100; impactLevel High|Medium|Low; impact (1 sentence on the business effect); ` +
      `opportunity (1 concrete sentence, or "No direct opportunity"); opportunityType one of ${OPPORTUNITY_TYPES.join(', ')}; priority P1|P2|P3; ` +
      `category one of ${NEWS_CATEGORIES.join(', ')}. Be sober — generic news scores below 40. Return JSON {"items":[{"i":index,...}]} covering every item.`,
      JSON.stringify(batch.map((x, i) => ({ i, ...x })))
    );
    if (!res?.items?.length) throw new Error('news scoring failed (AI returned no assessment)');
    for (const a of res.items) if (typeof a.i === 'number' && a.i >= 0 && a.i < batch.length) out.set(s + a.i, a);
  }
  return out;
}

function scoredRaw(a: Assessed | undefined, fallbackCategory: string) {
  return {
    category: NEWS_CATEGORIES.includes(a?.category ?? '') ? a!.category : fallbackCategory,
    relevance: Math.max(0, Math.min(100, Math.round(Number(a?.relevance) || 0))), impactLevel: a?.impactLevel ?? 'Low',
    opportunity: a?.opportunity ?? '', opportunityType: OPPORTUNITY_TYPES.includes(a?.opportunityType ?? '') ? a!.opportunityType : 'None',
    priority: a?.priority ?? 'P3', assessed: !!a,
  };
}

/** Re-scores recent items that were stored without an assessment. */
export async function rescoreUnassessed(): Promise<number> {
  const { data } = await db().from('events').select('id,event_name,description,event_date,impact,raw')
    .eq('event_type', 'industry_news').eq('company_id', companyId()).eq('raw->>assessed', 'false').limit(60);
  const rows = (data ?? []) as { id: string; event_name: string; description: string; event_date: string; raw: Record<string, unknown> }[];
  if (!rows.length) return 0;
  const scores = await assess(rows.map((r) => ({ headline: r.event_name, summary: r.description, source: String(r.raw?.source ?? ''), date: r.event_date })));
  let n = 0;
  for (const [i, r] of rows.entries()) {
    const a = scores.get(i);
    if (!a) continue;
    await db().from('events').update({ impact: a.impact ?? '', raw: { ...r.raw, ...scoredRaw(a, String(r.raw?.category ?? 'Market & Demand')) } }).eq('id', r.id);
    n++;
  }
  return n;
}

/** Generic section/listing pages are not articles. */
function looksLikeArticle(url: string): boolean {
  try {
    const p = new URL(url).pathname.replace(/\/+$/, '');
    const last = p.split('/').pop()?.toLowerCase() ?? '';
    return p.length >= 12 && !['news', 'latest', 'category', 'tag', 'tags', 'index', 'home', 'search'].includes(last);
  } catch { return false; }
}

type Also = { source: string; url: string; headline: string };

/**
 * Story-level de-duplication: different outlets report the same event with different
 * headlines. The AI marks each item that covers the same event as an EARLIER item in the
 * list (list is in keep-priority order). Returns index → root index. Never throws.
 */
async function sameStory(list: { headline: string; date: string }[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (list.length < 2) return out;
  const res = await llmJSON<{ duplicates?: { i: number; of: number }[] }>(
    'You de-duplicate a news feed. Items are listed in priority order. An item is a duplicate only if it reports the SAME underlying event or announcement ' +
    'as an EARLIER item (same decision, same deal, same data release). Different events on a similar topic are NOT duplicates. ' +
    'Return JSON {"duplicates":[{"i":laterIndex,"of":earlierIndex}]} — empty array if none.',
    JSON.stringify(list.map((x, i) => ({ i, headline: x.headline, date: x.date })))
  );
  for (const d of res?.duplicates ?? []) {
    if (!Number.isInteger(d.i) || !Number.isInteger(d.of) || d.of >= d.i || d.i >= list.length || d.of < 0) continue;
    let root = d.of;
    while (out.has(root)) root = out.get(root)!;
    out.set(d.i, root);
  }
  return out;
}

export async function scanNews(): Promise<Record<string, unknown>> {
  const rescored = await rescoreUnassessed();
  const profile = await getCompanyProfile();
  const today = todayIST();
  const searches = await Promise.all(profile.newsTopics.map((topic) =>
    webSearch(
      `Today is ${today}. Find up to 5 important news items published in the last 7 days in ${profile.country} about: ${topic}. ` +
      `Only real, dated articles from credible outlets (business press, government, regulators, company releases). ` +
      `Return ONLY a JSON array, no prose: [{"headline":"...","summary":"2 sentences","source":"publication name","url":"exact article URL","published":"YYYY-MM-DD","category":"one of ${NEWS_CATEGORIES.join(' | ')}"}]`,
      { timeoutMs: 90000 }
    ).then((r) => ({ topic, r }))
  ));

  const candidates: (RawNews & { url: string; published: string })[] = [];
  let rejected = 0;
  const seen = new Set<string>();
  for (const { r } of searches) {
    if (!r) continue;
    const parsed = extractJSON<RawNews[]>(r.text) ?? [];
    const items = Array.isArray(parsed) ? parsed : [];
    const urls = await Promise.all(items.map((it) => verifiedSource(it.url, r.citations)));
    for (const [i, it] of items.entries()) {
      const url = urls[i];
      const published = validDate(it.published);
      if (!url || !published || !it.headline || !looksLikeArticle(url)) { rejected++; continue; }
      const key = cleanUrl(url).replace(/[?#].*$/, '');
      const tkey = normaliseTitle(it.headline);
      if (seen.has(key) || seen.has(tkey)) continue;
      seen.add(key); seen.add(tkey);
      candidates.push({ ...it, url: cleanUrl(url), published });
    }
  }

  // De-duplicate against history (same URL or same headline)
  const ids = candidates.map((c) => `NEWS-${hash(c.url.replace(/[?#].*$/, ''))}`);
  const tids = candidates.map((c) => hash(normaliseTitle(c.headline!)));
  const { data: existing } = ids.length
    ? await db().from('events').select('id,event_name,event_date,raw').eq('event_type', 'industry_news').eq('company_id', companyId()).gte('event_date', new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10))
    : { data: [] as { id: string; raw: { titleHash?: string } }[] };
  const known = new Set<string>((existing ?? []).flatMap((e: { id: string; raw: { titleHash?: string } }) => [e.id, e.raw?.titleHash ?? '']));
  const urlFresh = candidates.map((c, i) => ({ c, id: ids[i], th: tids[i] })).filter((x) => !known.has(x.id) && !known.has(x.th));

  // Same story, different outlet: check new items against each other and the last 10 days
  type Ex = { id: string; event_name: string; event_date: string; raw: Record<string, unknown> };
  const recentStories = ((existing ?? []) as Ex[])
    .filter((e) => !e.raw?.duplicateOf && e.event_date >= new Date(Date.now() - 10 * 86400e3).toISOString().slice(0, 10))
    .sort((a, b) => Number(b.raw?.relevance ?? 0) - Number(a.raw?.relevance ?? 0));
  const storyList = [
    ...recentStories.map((e) => ({ headline: e.event_name, date: e.event_date })),
    ...urlFresh.map((x) => ({ headline: x.c.headline!, date: x.c.published })),
  ];
  const dupOf = await sameStory(storyList);
  const E = recentStories.length;
  const alsoFor = new Map<number, Also[]>();
  const addAlso = (root: number, a: Also) => alsoFor.set(root, [...(alsoFor.get(root) ?? []), a]);
  for (const [i, root] of dupOf) {
    const a: Also = i < E
      ? { source: String(recentStories[i].raw?.source ?? ''), url: String(recentStories[i].raw?.url ?? ''), headline: recentStories[i].event_name }
      : { source: urlFresh[i - E].c.source || hostOf(urlFresh[i - E].c.url), url: urlFresh[i - E].c.url, headline: urlFresh[i - E].c.headline! };
    addAlso(root, a);
  }
  // Earlier stored items that turn out to be repeats are folded into their main story
  for (let i = 0; i < E; i++) {
    const root = dupOf.get(i);
    if (root != null && root < E) await db().from('events').update({ raw: { ...recentStories[i].raw, duplicateOf: recentStories[root].id } }).eq('id', recentStories[i].id);
  }
  for (const [root, extra] of alsoFor) {
    if (root >= E) continue;
    const r = recentStories[root];
    const prev = (Array.isArray(r.raw?.alsoReported) ? r.raw.alsoReported : []) as Also[];
    const merged = [...prev, ...extra].filter((a, k, arr) => a.url && arr.findIndex((b) => b.url === a.url) === k);
    await db().from('events').update({ raw: { ...r.raw, alsoReported: merged } }).eq('id', r.id);
  }
  const fresh = urlFresh.filter((_, j) => !dupOf.has(E + j));
  const storyDuplicates = urlFresh.length - fresh.length;
  if (!fresh.length) return { rescored, searched: profile.newsTopics.length, candidates: candidates.length, rejected, duplicates: candidates.length, storyDuplicates, stored: 0 };

  const scores = await assess(fresh.map((x) => ({ headline: x.c.headline!, summary: x.c.summary, source: x.c.source, date: x.c.published })));
  const rows = fresh.map((x, i) => {
    const a = scores.get(i);
    const also = alsoFor.get(E + urlFresh.indexOf(x)) ?? [];
    return {
      id: x.id,
      company_id: companyId(),
      event_name: x.c.headline!.slice(0, 300),
      event_type: 'industry_news',
      event_date: x.c.published,
      description: x.c.summary ?? '',
      impact: a?.impact ?? '',
      raw: { url: x.c.url, source: x.c.source || hostOf(x.c.url), titleHash: x.th, capturedAt: new Date().toISOString(), ...(also.length ? { alsoReported: also } : {}), ...scoredRaw(a, x.c.category || 'Market & Demand') },
    };
  });
  const { error } = await db().from('events').upsert(rows);
  if (error) throw new Error('news store failed: ' + error.message);
  return { rescored, searched: profile.newsTopics.length, candidates: candidates.length, rejected, duplicates: candidates.length - fresh.length, storyDuplicates, stored: rows.length };
}

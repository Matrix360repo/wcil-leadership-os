// ============================================================
// COMPETITOR INTELLIGENCE
// discover: web research identifies the main competitors (stored as
//   entities, entity_type "competitor") — the list is not hard-coded.
// research: daily dated observations per competitor (expansions, launches,
//   partnerships, contracts, customer wins, technology, pricing, results),
//   each with a retrieved source link, stored as events
//   (event_type "competitor_observation") so history builds up over time.
// ============================================================
import { webSearch, cleanUrl, hostOf } from '@/lib/web/search';
import { db, companyId, getCompanyProfile, hash, normaliseTitle, extractJSON, verifiedSource, urlExists, todayIST } from './core';

export const OBSERVATION_TYPES = ['Expansion', 'Service launch', 'Partnership', 'Major contract', 'Customer win', 'Technology', 'Pricing / service change', 'Financial results', 'Leadership / corporate', 'Other'];

export interface Competitor { id: string; name: string; description: string; attributes: Record<string, unknown> }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export async function listCompetitors(): Promise<Competitor[]> {
  const { data } = await db().from('entities').select('id,name,description,attributes').eq('entity_type', 'competitor').eq('company_id', companyId()).order('name');
  return (data ?? []) as Competitor[];
}

export async function discoverCompetitors(force = false): Promise<Record<string, unknown>> {
  const profile = await getCompanyProfile();
  const current = await listCompetitors();
  if (!force && current.length >= profile.competitorCount) return { discovered: 0, tracked: current.length };
  const r = await webSearch(
    `Identify the ${profile.competitorCount} most significant direct competitors of ${profile.name} in the ${profile.country} ${profile.industry} market ` +
    `(companies competing for the same customers and services). Use credible sources (annual reports, filings, rating reports, business press). ` +
    `Return ONLY a JSON array: [{"name":"official company name","website":"https://...","segment":"main services","hq":"city","listed":true|false,"ticker":"NSE/BSE symbol or null","why":"one sentence on how they compete","source":"URL backing this"}]`,
    { timeoutMs: 120000 }
  );
  if (!r) throw new Error('competitor discovery: web search unavailable');
  const items = extractJSON<{ name?: string; website?: string; segment?: string; hq?: string; listed?: boolean; ticker?: string | null; why?: string; source?: string }[]>(r.text) ?? [];
  const self = profile.name.toLowerCase().split(' ').slice(0, 2).join(' ');
  const known = new Set(current.map((c) => c.id));
  const candidates = items.filter((c) => c.name && !c.name.toLowerCase().includes(self)).slice(0, profile.competitorCount);
  // Each competitor must be backed by a source that was retrieved or confirmed to exist
  // Fall back to the competitor's own official website when the cited article link can't be confirmed
  const sources = await Promise.all(candidates.map(async (c) =>
    (await verifiedSource(c.source, r.citations)) ?? (c.website ? await urlExists(c.website) : null)));
  const rejected = candidates.filter((_, i) => !sources[i]).map((c) => c.name);
  const rows = candidates
    .map((c, i) => ({ c, src: sources[i] }))
    .filter((x) => x.src)
    .map(({ c, src }) => ({
      id: `COMP-${slug(c.name!)}`,
      company_id: companyId(),
      name: c.name!,
      entity_type: 'competitor',
      description: c.why ?? '',
      attributes: {
        website: c.website ?? null, segment: c.segment ?? null, hq: c.hq ?? null, listed: !!c.listed, ticker: c.ticker ?? null,
        discoveredAt: new Date().toISOString(), discoverySource: src,
      },
    }))
    .filter((row) => force || !known.has(row.id));
  if (rows.length) {
    const { error } = await db().from('entities').upsert(rows);
    if (error) throw new Error('competitor store failed: ' + error.message);
  }
  if (!rows.length && !current.length) throw new Error('competitor discovery: no competitor had a verifiable source' + (rejected.length ? ' (' + rejected.join(', ') + ')' : ''));
  return { discovered: rows.length, tracked: current.length + rows.filter((x) => !known.has(x.id)).length, names: rows.map((x) => x.name), rejectedNoSource: rejected };
}

interface RawObs { date?: string; type?: string; title?: string; summary?: string; url?: string; source?: string }
interface Snapshot { revenue?: string; revenuePeriod?: string; fleet?: string; network?: string; positioning?: string; url?: string }

async function researchOne(c: Competitor, today: string) {
  const r = await webSearch(
    `Today is ${today}. Research ${c.name}${c.attributes?.website ? ` (${c.attributes.website})` : ''}, a logistics company. ` +
    `List its notable developments from the last 45 days: expansions, service launches, partnerships, major contracts, customer wins, technology adoption, ` +
    `pricing or service changes (only if reliably reported), financial results, leadership/corporate actions. Also give its latest publicly reported key numbers. ` +
    `Only use credible sources and real dates. Return ONLY JSON: {"observations":[{"date":"YYYY-MM-DD","type":"one of ${OBSERVATION_TYPES.join(' | ')}","title":"...","summary":"1-2 sentences","url":"exact source URL","source":"publication"}],` +
    `"snapshot":{"revenue":"latest reported revenue with unit or null","revenuePeriod":"period or null","fleet":"fleet size or null","network":"branches/warehouses or null","positioning":"one sentence","url":"source URL for these numbers"}}`,
    { timeoutMs: 120000 }
  );
  if (!r) return { competitor: c.name, stored: 0, rejected: 0, snapshot: false };
  const parsed = extractJSON<{ observations?: RawObs[]; snapshot?: Snapshot }>(r.text) ?? {};
  let rejected = 0;
  const rows = [];
  const seen = new Set<string>();
  const obs = Array.isArray(parsed.observations) ? parsed.observations : [];
  const obsUrls = await Promise.all(obs.map((o) => verifiedSource(o.url, r.citations)));
  for (const [i, o] of obs.entries()) {
    const url = obsUrls[i];
    const t = o.date ? Date.parse(o.date) : NaN;
    if (!url || !o.title || Number.isNaN(t) || (Date.now() - t) / 86400e3 > 60 || t - Date.now() > 86400e3) { rejected++; continue; }
    const th = hash(normaliseTitle(o.title));
    if (seen.has(th)) continue;
    seen.add(th);
    rows.push({
      id: `COBS-${hash(c.id + th)}`,
      company_id: companyId(),
      event_name: o.title.slice(0, 300),
      event_type: 'competitor_observation',
      event_date: new Date(t).toISOString().slice(0, 10),
      description: o.summary ?? '',
      impact: null,
      raw: { competitorId: c.id, competitor: c.name, type: OBSERVATION_TYPES.includes(o.type ?? '') ? o.type : 'Other', url: cleanUrl(url), source: o.source || hostOf(url), capturedAt: new Date().toISOString() },
    });
  }
  if (rows.length) {
    const { data: existing } = await db().from('events').select('id').in('id', rows.map((x) => x.id));
    const have = new Set((existing ?? []).map((e: { id: string }) => e.id));
    const fresh = rows.filter((x) => !have.has(x.id));
    if (fresh.length) await db().from('events').insert(fresh);
    rejected += 0;
    rows.length = 0;
    rows.push(...fresh);
  }
  // Snapshot: keep only if its numbers come from a retrieved source; append to dated history
  let snapshot = false;
  const s = parsed.snapshot;
  const sUrl = s ? await verifiedSource(s.url, r.citations) : null;
  if (s && sUrl) {
    const history = (Array.isArray(c.attributes?.snapshots) ? (c.attributes.snapshots as unknown[]) : []).slice(-29);
    const snap = { ...s, url: cleanUrl(sUrl), capturedAt: today };
    await db().from('entities').update({ attributes: { ...c.attributes, latest: snap, snapshots: [...history, snap], lastResearchedAt: new Date().toISOString() } }).eq('id', c.id);
    snapshot = true;
  } else {
    await db().from('entities').update({ attributes: { ...c.attributes, lastResearchedAt: new Date().toISOString() } }).eq('id', c.id);
  }
  return { competitor: c.name, stored: rows.length, rejected, snapshot };
}

export async function researchCompetitors(): Promise<Record<string, unknown>> {
  const comps = await listCompetitors();
  if (!comps.length) throw new Error('no competitors tracked yet');
  const today = todayIST();
  const out = [];
  for (let i = 0; i < comps.length; i += 4) {
    out.push(...(await Promise.all(comps.slice(i, i + 4).map((c) => researchOne(c, today).catch((e) => ({ competitor: c.name, error: String(e) }))))));
  }
  return { competitors: comps.length, observationsStored: out.reduce((s, o) => s + ((o as { stored?: number }).stored ?? 0), 0), details: out };
}

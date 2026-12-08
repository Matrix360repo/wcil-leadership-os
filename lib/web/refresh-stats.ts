// ============================================================
// LEADERSHIP OS — DAILY STATS REFRESH FROM THE WEB
// ------------------------------------------------------------
// 1. Reads the latest figure we hold for each tracked metric.
// 2. Searches the web for any NEWER reported figure (new year or quarter).
// 3. Every candidate must pass checks before it is saved:
//    - correct metric, unit, scope and period format, and newer than what we
//      hold FOR THE SAME SCOPE (consolidated and standalone never mix)
//    - its source URL must be one the search actually retrieved
//    - plausible versus the previous comparable figure
//    - a second, independent web search must CONFIRM the exact value
// 4. Saved figures become facts in Supabase, so the dashboard tiles and
//    the agents pick them up automatically. Filed data is never overwritten.
// ============================================================

import { getServerClient } from '@/lib/db/client';
import { company, companyId, companyName, primaryDomainPattern } from '@/lib/company';
import { webSearch, cleanUrl, hostOf } from '@/lib/web/search';

interface MetricSpec {
  metric: string;
  label: string;
  unit: string;
  kind: 'flow' | 'stock' | 'percent';
}

// Tracked metrics and the primary-source domains come from config/company.json.
// Flow = summed over a period (compare quarter with quarter, year with year).
// Stock = position at a date.
export const TRACKED_METRICS: MetricSpec[] = company.trackedMetrics as MetricSpec[];

const PRIMARY_DOMAINS = primaryDomainPattern();
const SCOPES = ['consolidated', 'standalone'];

export function periodRank(p: string): number {
  const m = String(p).match(/^(?:([QH])([1-4])\s+)?FY(\d{4})$/);
  if (!m) return -1;
  const end = !m[1] ? 4 : m[1] === 'H' ? Number(m[2]) * 2 : Number(m[2]); // H1 ends in Q2
  // full year ranks after its Q4/H2 so it is preferred as the "latest" annual figure
  return parseInt(m[3], 10) * 10 + end + (m[1] ? 0 : 0.5);
}
const periodType = (p: string) => (p.match(/^([QH])/)?.[1] ?? 'FY');

interface Candidate {
  metric: string;
  period: string;
  value: number;
  unit: string;
  scope?: string;
  source_url: string;
  source_title?: string;
  published?: string;
}

export interface RefreshReport {
  ranAt: string;
  searched: boolean;
  candidates: number;
  added: Array<{ metric: string; period: string; value: number; source: string }>;
  rejected: Array<{ metric: string; period?: string; reason: string }>;
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function shortHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

export async function refreshStatsFromWeb(): Promise<RefreshReport> {
  const db = getServerClient();
  const report: RefreshReport = { ranAt: new Date().toISOString(), searched: false, candidates: 0, added: [], rejected: [] };

  // 1. What we hold now
  const { data: rows, error } = await db.from('facts').select('metric, period, value, raw').eq('company_id', companyId());
  if (error) throw error;
  // Series are kept per metric AND scope, so a standalone figure is never compared with a consolidated one
  const key = (metric: string, scope?: string) => `${metric}|${scope || 'unspecified'}`;
  const held: Record<string, Array<{ period: string; value: number }>> = {};
  for (const r of rows ?? []) {
    if (r.value == null || !r.period || periodRank(r.period) < 0) continue;
    (held[key(r.metric, (r.raw as { scope?: string } | null)?.scope)] ??= []).push({ period: r.period, value: Number(r.value) });
  }
  for (const k of Object.keys(held)) held[k].sort((a, b) => periodRank(a.period) - periodRank(b.period));

  const latestLines = TRACKED_METRICS.map((m) => {
    const held_ = Object.entries(held).filter(([k]) => k.startsWith(`${m.metric}|`))
      .map(([k, s]) => `${s[s.length - 1].value} for ${s[s.length - 1].period} (${k.split('|')[1]})`);
    return `- ${m.metric} (${m.label}, unit ${m.unit}): latest we hold = ${held_.length ? held_.join('; ') : 'none'}`;
  }).join('\n');

  // 2. Search for anything newer
  const today = new Date().toISOString().slice(0, 10);
  const search = await webSearch(
    `Today is ${today}. Find the most recently PUBLISHED official figures for ${companyName()} ` +
      `(${company.webContext}; fiscal year runs April–March, so "FY2027" = Apr 2026–Mar 2027 and ` +
      `"Q2 FY2027" = Jul–Sep 2026). Check SEBI/NSE/BSE filings, results announcements, the company website, ` +
      `credit-rating reports and reputable business news.\n\n` +
      `For each metric below, report a figure ONLY if it is for a period NEWER than the one we already hold, ` +
      `and only if a source explicitly states it. Do not estimate, derive or guess.\n${latestLines}\n\n` +
      `Units: INR_million = rupees million (1 crore = 10 million); INR_crore = rupees crore; percent = number like 5.12; ` +
      `count = whole number; TEU = twenty-foot equivalent units.\n` +
      `Period format must be exactly "FY2027", "H1 FY2027" (Apr–Sep) or "Q2 FY2027". Never double a half-year figure.\n` +
      `State the scope exactly as "consolidated" or "standalone" as the source labels it; skip the figure if the source does not say.\n` +
      `Reply with ONLY a JSON array (empty [] if nothing newer is published), each item: ` +
      `{"metric":"...","period":"...","value":123.45,"unit":"...","scope":"consolidated|standalone","source_url":"...","source_title":"...","published":"YYYY-MM-DD"}`,
    { timeoutMs: 60000 }
  );
  if (!search) {
    report.rejected.push({ metric: '*', reason: 'web search unavailable' });
    return report;
  }
  report.searched = true;
  const retrieved = new Set(search.citations.map((c) => cleanUrl(c.url)));
  const retrievedHosts = new Set(search.citations.map((c) => hostOf(c.url)));
  const parsed = extractJson(search.text);
  const list: Candidate[] = Array.isArray(parsed) ? (parsed as Candidate[]) : [];
  report.candidates = list.length;

  // 3. Validate each candidate
  for (const c of list) {
    const spec = TRACKED_METRICS.find((m) => m.metric === c?.metric);
    const fail = (reason: string) => report.rejected.push({ metric: String(c?.metric), period: c?.period, reason });
    if (!spec) { fail('not a tracked metric'); continue; }
    const value = Number(c.value);
    if (!Number.isFinite(value) || value <= 0) { fail('value not a positive number'); continue; }
    if (c.unit !== spec.unit) { fail(`unit ${c.unit} ≠ ${spec.unit}`); continue; }
    if (spec.kind === 'percent' && value > 100) { fail('percentage above 100'); continue; }
    if (periodRank(c.period) < 0) { fail('bad period format'); continue; }
    if (!SCOPES.includes(String(c.scope))) { fail('scope not stated as consolidated/standalone'); continue; }

    const series = held[key(spec.metric, c.scope)] ?? [];
    const latest = series[series.length - 1];
    if (latest && periodRank(c.period) <= periodRank(latest.period)) { fail('not newer than data we hold'); continue; }

    const url = cleanUrl(String(c.source_url ?? ''));
    if (!/^https?:\/\//.test(url)) { fail('no source URL'); continue; }
    if (!retrieved.has(url) && !retrievedHosts.has(hostOf(url))) { fail('source was not actually retrieved by the search'); continue; }

    // Plausibility against the previous comparable figure
    const comparable = [...series].reverse().find((x) =>
      spec.kind === 'flow' ? periodType(x.period) === periodType(c.period) : true
    );
    if (comparable && comparable.value > 0) {
      const ratio = value / comparable.value;
      const [lo, hi] = spec.kind === 'percent' ? [0.5, 1.6] : [0.6, 1.8];
      if (ratio < lo || ratio > hi) { fail(`implausible change vs ${comparable.period} (${comparable.value})`); continue; }
    }

    // Independent confirmation
    const check = await webSearch(
      `Verify this single claim using primary sources if possible: "${companyName()} — ${spec.label} ` +
        `(${c.scope}) for ${c.period} was ${value} (${spec.unit})." Reply with exactly one word first — CONFIRMED, ` +
        `CONTRADICTED or UNKNOWN — then one line with the figure you found and its source.`,
      { timeoutMs: 45000 }
    );
    const verdict = check?.text.trim().split(/\s+/)[0]?.toUpperCase().replace(/[^A-Z]/g, '');
    if (verdict !== 'CONFIRMED') { fail(`second check: ${verdict ?? 'no answer'}`); continue; }

    // 4. Save source + fact
    const host = hostOf(url);
    const sourceId = `WEB-${shortHash(url)}`;
    await db.from('sources').upsert({
      id: sourceId,
      company_id: companyId(),
      title: c.source_title || host,
      source_type: 'web',
      url,
      filing_date: /^\d{4}-\d{2}-\d{2}$/.test(c.published ?? '') ? c.published : null,
      period_covered: c.period,
      trust_level: PRIMARY_DOMAINS.test(host) ? 'primary' : 'secondary',
      document_status: 'auto-refreshed',
      raw: { retrievedAt: report.ranAt, confirmation: check?.text.slice(0, 500) },
    });
    const { error: insErr } = await db.from('facts').upsert({
      id: `W-${spec.metric}-${c.scope}-${c.period.replace(/\s+/g, '')}`,
      company_id: companyId(),
      metric: spec.metric,
      value,
      unit: spec.unit,
      period: c.period,
      source_id: sourceId,
      source_ref: url,
      confidence: PRIMARY_DOMAINS.test(host) ? 'high' : 'medium',
      verification_status: 'web-confirmed',
      notes: `Auto-refreshed from the web on ${today}; confirmed by a second independent search.`,
      tags: ['web', 'auto-refresh', 'reported', String(c.scope)],
      raw: { candidate: c, scope: c.scope, claim_type: 'reported', verification: 'web-confirmed', url },
    });
    if (insErr) { fail(`save failed: ${insErr.message}`); continue; }
    (held[key(spec.metric, c.scope)] ??= []).push({ period: c.period, value });
    report.added.push({ metric: spec.metric, period: c.period, value, source: url });
  }

  // Log the run so the dashboard can show when stats were last checked
  await db.from('sources').upsert({
    id: 'WEB-REFRESH-LOG',
    company_id: companyId(),
    title: 'Daily web stats refresh — last run',
    source_type: 'system',
    document_status: 'log',
    raw: report,
  });

  return report;
}

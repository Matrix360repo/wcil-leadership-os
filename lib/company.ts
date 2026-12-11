// ============================================================
// COMPANY CONFIG — the single place company identity comes from.
// Everything company-specific (name, leader, competitors brief,
// news topics, tracked metrics, dashboard layout) lives in
// config/company.json. Numbers and narrative live in the Company
// Brain (brain-data → Supabase). Code never names the company.
// ============================================================
import raw from '@/config/company.json';

export interface TrackedMetric { metric: string; label: string; unit: string; kind: 'flow' | 'stock' | 'percent' }
export interface DeptKpiConfig { metric: string; label: string; format: string }
export interface DepartmentConfig {
  id: string; name: string; icon: string; scope: 'all' | 'own'; focus: string;
  kpis: DeptKpiConfig[]; missing: { data: string; system: string }[];
}
export interface CompanyConfig {
  id: string;
  legalName: string;
  shortName: string;
  abbreviation: string;
  aliases: string[];
  cin?: string;
  listing?: { exchanges: string[]; nseSymbol?: string; bseCode?: string; isin?: string; listedOn?: string };
  website?: string;
  registeredOffice?: string;
  headquarters?: string;
  industry: string;
  country: string;
  currency: string;
  displayUnit: string;
  webContext: string;
  primaryDomains: string[];
  leader: { entityId: string; name: string; title: string; shortTitle: string; sourceId: string };
  executiveResearch?: { sourceId: string; pagesFile: string; file: string; tags: string[] };
  consultancy?: { name: string; contactLabel: string };
  newsTopics: string[];
  competitorCount: number;
  competitorHint?: string;
  trackedMetrics: TrackedMetric[];
  dashboard: Record<string, unknown>;
  departments: DepartmentConfig[];
  metricLabels: Record<string, string>;
}

export const company = raw as unknown as CompanyConfig;

// Facts listed in dashboard.hiddenFacts are kept out of every dashboard view
// and every AI answer (for example a calculated figure that mixes reporting
// scopes). They stay in Supabase; removing the entry from the config shows them again.
const HIDDEN_FACT_IDS = new Set(
  (((company as unknown as { dashboard?: { hiddenFacts?: { id: string }[] } }).dashboard?.hiddenFacts) ?? []).map((f) => f.id)
);
export function isShownFact(row: { id?: unknown } | null | undefined): boolean {
  return !row || !HIDDEN_FACT_IDS.has(String(row.id ?? ''));
}

// Gaps listed in dashboard.hiddenGaps are internal research notes (not about
// the company itself). They stay in Supabase but are kept off the dashboard
// and out of AI context; removing the entry from the config shows them again.
const HIDDEN_GAP_IDS = new Set(
  (((company as unknown as { dashboard?: { hiddenGaps?: { id: string }[] } }).dashboard?.hiddenGaps) ?? []).map((g) => g.id)
);
export function isShownGap(row: { id?: unknown; gap_id?: unknown } | null | undefined): boolean {
  if (!row) return true;
  return !HIDDEN_GAP_IDS.has(String(row.id ?? '')) && !HIDDEN_GAP_IDS.has(String(row.gap_id ?? ''));
}

/** Company ID: the environment may override (e.g. staging), the config is the default. */
export function companyId(): string {
  return process.env.NEXT_PUBLIC_COMPANY_ID || process.env.COMPANY_ID || company.id;
}

export function companyName(): string {
  return process.env.NEXT_PUBLIC_COMPANY_NAME || company.legalName;
}

/** Words that refer to the company itself in a question (used to decide when to add company context). */
export function companyNamePattern(): RegExp {
  const words = [company.abbreviation, company.shortName, ...company.aliases]
    .filter(Boolean)
    .map((w) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'));
  return new RegExp(`\\b(${[...words, 'our', 'we', 'us', 'company'].join('|')})\\b`, 'i');
}

/** Tokens of the company name that carry no search meaning (e.g. "western", "carriers", "limited"). */
export function companyStopwords(): string[] {
  const parts = [company.legalName, company.shortName, company.abbreviation, ...company.aliases]
    .join(' ')
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
  return Array.from(new Set(parts));
}

export function primaryDomainPattern(): RegExp {
  const d = company.primaryDomains.map((x) => x.replace(/\./g, '\\.')).join('|');
  return new RegExp(`(${d})$`, 'i');
}

/** Public, non-secret view of the config for the dashboard page. */
export function publicCompanyConfig() {
  const { id, legalName, shortName, abbreviation, cin, listing, website, registeredOffice, headquarters, industry,
    country, currency, displayUnit, leader, consultancy, dashboard, departments, metricLabels, executiveResearch } = company;
  // hiddenFacts / hiddenGaps are server-side filters; keep their notes out of the browser.
  const { hiddenFacts: _hf, hiddenGaps: _hg, ...publicDashboard } = (dashboard ?? {}) as Record<string, unknown>;
  void _hf; void _hg;
  return { id: companyId(), configId: id, legalName, shortName, abbreviation, cin, listing, website, registeredOffice,
    headquarters, industry, country, currency, displayUnit, leader, consultancy, dashboard: publicDashboard, departments, metricLabels,
    executiveResearchSourceId: executiveResearch?.sourceId ?? null };
}

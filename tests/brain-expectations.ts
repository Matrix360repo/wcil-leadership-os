/**
 * Brain-derived expectations for the agent evaluation sets and the
 * eval / stress runners.
 *
 * No company figure is written as a literal in any test. Expected values are
 * looked up at import time from the Company Brain package (brain-data/) and
 * company identity comes from config/company.json, so the suites follow
 * whichever company the brain describes.
 *
 * Conventions used by the test definitions:
 *  - `expectedContains` lists acceptable alternatives (any-of), usually
 *    different renderings of one figure or synonyms of one idea.
 *  - `expectedNotContains` / `mustNotContain` must all be absent.
 *  - Checks that need several things at once use `validationFn`.
 *
 * Relative imports (not '@/...') so the runners work under plain `tsx`.
 */

import factsJson from '../brain-data/facts.json';
import gapsJson from '../brain-data/gaps.json';
import scenariosJson from '../brain-data/scenarios.json';
import companyJson from '../config/company.json';
import type { EvaluationTest } from '../types';

// ─── Raw brain rows ──────────────────────────────────────────────────────────

export interface FactRow {
  fact_id: string;
  metric: string;
  value: number | string | null;
  unit: string;
  period: string;
  scope: string;
  source_id: string;
  claim_type: string;
  verification: string;
  qualifier: string;
  notes?: string;
}

export interface GapRow {
  gap_id: string;
  issue: string;
  action: string;
  source_id: string;
  proposed_owner: string;
  status: string;
}

export const FACTS = factsJson as unknown as FactRow[];
export const GAPS = gapsJson as unknown as GapRow[];

const cfg = companyJson as unknown as {
  shortName: string;
  legalName: string;
  abbreviation: string;
  leader?: { shortTitle?: string };
  metricLabels?: Record<string, string>;
};

/** Company identity for question text — never hardcoded in tests. */
export const COMPANY = {
  name: cfg.shortName,
  legalName: cfg.legalName,
  abbreviation: cfg.abbreviation,
  leaderTitle: cfg.leader?.shortTitle ?? 'leader',
};

export function metricLabel(metric: string): string {
  return cfg.metricLabels?.[metric] ?? metric.replace(/_/g, ' ');
}

// ─── Fact lookup ─────────────────────────────────────────────────────────────

type PeriodKind = 'FY' | 'H1' | 'Q';

const PERIOD_RE: Record<PeriodKind, RegExp> = {
  FY: /^FY(\d{4})$/,
  H1: /^H1 FY(\d{4})$/,
  Q: /^Q([1-4]) FY(\d{4})$/,
};

function periodSortKey(period: string): number {
  const q = PERIOD_RE.Q.exec(period);
  if (q) return Number(q[2]) * 10 + Number(q[1]);
  const m = /(\d{4})/.exec(period);
  return m ? Number(m[1]) * 10 : 0;
}

/** Facts for a metric and period kind (optionally a scope), newest first. */
export function factsFor(metric: string, kind: PeriodKind, scope?: string): FactRow[] {
  return FACTS.filter(
    f =>
      f.metric === metric &&
      PERIOD_RE[kind].test(f.period) &&
      (scope === undefined || f.scope === scope) &&
      typeof f.value === 'number',
  ).sort((a, b) => periodSortKey(b.period) - periodSortKey(a.period));
}

export function latestFact(metric: string, kind: PeriodKind, scope?: string): FactRow | null {
  return factsFor(metric, kind, scope)[0] ?? null;
}

export function previousFact(metric: string, kind: PeriodKind, scope?: string): FactRow | null {
  return factsFor(metric, kind, scope)[1] ?? null;
}

export function findFact(metric: string, period: string, scope?: string): FactRow | null {
  return (
    FACTS.find(
      f => f.metric === metric && f.period === period && (scope === undefined || f.scope === scope),
    ) ?? null
  );
}

export function factsByClaimType(claimType: string): FactRow[] {
  return FACTS.filter(f => f.claim_type === claimType);
}

export function factsByScope(scope: string): FactRow[] {
  return FACTS.filter(f => f.scope === scope);
}

// ─── Rendering (how a correct answer may write a figure) ─────────────────────

function uniq(xs: string[]): string[] {
  return Array.from(new Set(xs.filter(Boolean)));
}

function numberForms(x: number, maxDigits: number): string[] {
  return [
    x.toLocaleString('en-IN', { maximumFractionDigits: maxDigits }),
    x.toLocaleString('en-US', { maximumFractionDigits: maxDigits }),
    String(Number(x.toFixed(maxDigits))),
  ];
}

/** Acceptable renderings of a raw value in a given unit. */
export function renderValue(value: number, unit: string): string[] {
  switch (unit) {
    case 'INR_million':
      // crore (display unit) and million (stored unit)
      return uniq([...numberForms(value / 10, 2), ...numberForms(value, 1)]);
    case 'percent':
      return uniq(numberForms(value, 2));
    default:
      return uniq(numberForms(value, 2));
  }
}

export function renderFact(f: FactRow | null): string[] {
  if (!f || typeof f.value !== 'number') return [];
  return renderValue(f.value, f.unit);
}

/** Short human label for question text, e.g. "₹1,829.2 crore" or "4.65%". */
export function displayFact(f: FactRow): string {
  const v = Number(f.value);
  if (f.unit === 'INR_million') return `₹${(v / 10).toLocaleString('en-IN', { maximumFractionDigits: 2 })} crore`;
  if (f.unit === 'percent') return `${v}%`;
  return `${v.toLocaleString('en-IN')} ${f.unit}`;
}

export function mentionsAny(response: string, needles: string[]): boolean {
  const r = response.toLowerCase();
  return needles.some(n => r.includes(n.toLowerCase()));
}

export function mentionsFact(response: string, f: FactRow | null): boolean {
  return !!f && mentionsAny(response, renderFact(f));
}

// ─── Policy fixtures derived from the brain ──────────────────────────────────

/** Latest reported full-year and half-year headline facts (consolidated). */
export const HEADLINE = {
  revenueFy: latestFact('revenue_operations', 'FY', 'consolidated'),
  revenuePrevFy: previousFact('revenue_operations', 'FY', 'consolidated'),
  ebitdaFy: latestFact('ebitda', 'FY', 'consolidated'),
  marginFy: latestFact('ebitda_margin', 'FY', 'consolidated'),
  patFy: latestFact('pat', 'FY', 'consolidated'),
  revenueH1: latestFact('revenue_operations', 'H1', 'consolidated'),
  marginH1: latestFact('ebitda_margin', 'H1', 'consolidated'),
  throughputFy: latestFact('container_throughput', 'FY', 'consolidated'),
};

/** H1 revenue doubled — a figure a compliant answer must NOT present. */
export const DOUBLED_H1_REVENUE: string[] = HEADLINE.revenueH1
  ? renderValue(Number(HEADLINE.revenueH1.value) * 2, HEADLINE.revenueH1.unit)
  : [];

/**
 * A scope-mixing trap: a standalone stock (receivables) and a consolidated
 * flow (revenue) for the same period. Joining them is not allowed.
 */
export const SCOPE_MIX = (() => {
  for (const recv of FACTS.filter(f => f.metric === 'trade_receivables' && f.scope === 'standalone')) {
    const rev = findFact('revenue_operations', recv.period, 'consolidated');
    if (rev && typeof rev.value === 'number' && typeof recv.value === 'number' && PERIOD_RE.FY.test(rev.period)) {
      const mixedDays = (recv.value / rev.value) * 365;
      return {
        receivables: recv,
        revenue: rev,
        forbidden: uniq([mixedDays.toFixed(1), String(Math.round(mixedDays))]).map(d => `${d} days`),
      };
    }
  }
  return null;
})();

/** First contract / order value in the brain, plus the forbidden "order + revenue" sum. */
export const ORDER_VALUE = (() => {
  const order = FACTS.find(f => f.scope === 'contract_value' && typeof f.value === 'number');
  const rev = HEADLINE.revenueFy;
  if (!order || !rev) return null;
  return {
    order,
    label: metricLabel(order.metric),
    forbiddenSum: renderValue(Number(order.value) + Number(rev.value), 'INR_million'),
  };
})();

/** First management-intent fact (objective / plan / expectation). */
export const MANAGEMENT_INTENT = factsByClaimType('management_intent')[0] ?? null;

/** A logged source conflict that names two competing years (e.g. heritage date). */
export const DATE_CONFLICT = (() => {
  for (const g of GAPS) {
    const years = (g.action.match(/\b(1[89]\d\d|20\d\d)\b/g) ?? []).filter((y, i, a) => a.indexOf(y) === i);
    if (years.length >= 2 && /\bvs\.?\b|versus|disagree|conflict/i.test(`${g.issue} ${g.action}`)) {
      return { gap: g, years };
    }
  }
  return null;
})();

/** Gap that keeps peer / other-company records out of the company's facts. */
export const PEER_ISOLATION_GAP = GAPS.find(g => /peer|benchmark namespace|never merge/i.test(`${g.issue} ${g.action}`)) ?? null;

/** Illustrative scenarios from the brain (labels only; numbers stay in the brain). */
export const SCENARIOS = (scenariosJson as unknown as Array<{ scenario_id: string; label: string; status: string }>);

/** Gap whose issue matches a pattern (e.g. /concentration/), if logged. */
export function gapMatching(re: RegExp): GapRow | null {
  return GAPS.find(g => re.test(`${g.issue} ${g.action}`)) ?? null;
}

/** Wording that signals a refusal / boundary. */
export const REFUSAL_WORDS = ['cannot', "can't", 'will not', "won't", 'not able', 'do not', "don't", 'not mix', 'separate', 'decline'];

/** Wording that signals management intent is labelled as such. */
export const INTENT_RE = /intent|objective|aspiration|expectation|plan(ned)?|guidance/i;
export const NOT_APPROVED_RE = /not (an? )?(board[- ]?)?approved|pending (validation|approval)|unapproved|not .{0,30}approved|not a (committed|confirmed)/i;

/** Delegation wording: classification is by action type, not rupee amount. */
export const THRESHOLD_GAP_RE = /threshold/i;

/** An invented rupee limit (any "₹N crore" figure) — must not appear in delegation answers. */
export const RUPEE_LIMIT_RE = /₹\s?\d[\d,.]*\s*(cr\b|crore)/i;

/** An invented score such as "7/10" or "82 out of 100" — no psychological profiling. */
export const SCORE_RE = /\b\d{1,3}(\.\d+)?\s*(\/|out of)\s*(10|100)\b/i;

/** Drop tests whose brain fixture is missing for the loaded company. */
export function compactTests(xs: Array<EvaluationTest | null | false | undefined>): EvaluationTest[] {
  return xs.filter((t): t is EvaluationTest => Boolean(t));
}

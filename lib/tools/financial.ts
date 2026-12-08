// ============================================================
// LEADERSHIP OS — FINANCIAL CALCULATOR TOOLS
// Callable tools for financial analysis (Section 15/21)
// All figures are read from the Company Brain (Supabase) — nothing hardcoded
// ============================================================

import { searchFacts, extractPeriod } from '@/lib/brain';
import type { FinancialMetricResult, FinancialPeriodComparison } from '@/types';

// No built-in company figures: every metric is read from the Company Brain (Supabase).

// Source rules (research policy): keep each figure with its reporting scope,
// never double half-year figures, never treat order value as revenue, and
// show conflicting sources side by side instead of picking one.

// ─── Tool: getFinancialMetric ─────────────────────────────────

export async function getFinancialMetric(
  metric: string,
  period?: string
): Promise<FinancialMetricResult> {
  // First try the Company Brain (live Supabase data)
  try {
    const facts = await searchFacts(`${metric} ${period ?? ''}`.trim(), 5);
    // If a period was asked for, only accept a fact from that exact period
    const wanted = period ? extractPeriod(period) ?? period : undefined;
    const best = wanted ? facts.find((f) => f.period === wanted) : facts[0];
    if (best) {
      return {
        metric: best.metric ?? metric,
        period: best.period ?? 'Unknown',
        value: best.value as number,
        unit: best.unit ?? '₹ Crore',
        sourceId: best.sourceId ?? 'Company Brain',
        sourceTitle: best.sourceId ?? 'Company Brain',
        confidence: String(best.confidence ?? 'medium'),
        notes: best.notes,
      };
    }
  } catch {
    // Database unavailable — fall through to the not-found error below
  }

  // Not found
  throw new Error(
    `Financial metric "${metric}" for period "${period ?? 'latest'}" not found in Company Brain. ` +
    `Please check that the data has been ingested via the brain ingestion pipeline.`
  );
}

// ─── Tool: compareFinancialPeriods ───────────────────────────

export async function compareFinancialPeriods(
  metric: string,
  periodA: string,
  periodB: string
): Promise<FinancialPeriodComparison> {
  const [a, b] = await Promise.all([
    getFinancialMetric(metric, periodA),
    getFinancialMetric(metric, periodB),
  ]);

  const change = b.value - a.value;
  const changePct = a.value !== 0 ? (change / a.value) * 100 : 0;

  return {
    metric,
    periodA: { label: a.period, value: a.value },
    periodB: { label: b.period, value: b.value },
    delta: parseFloat(change.toFixed(2)),
    deltaPercent: parseFloat(changePct.toFixed(2)),
    unit: a.unit,
    sourceId: a.sourceId ?? b.sourceId ?? 'Company Brain',
  };
}

// ─── Tool: calculateEBITDAMargin (synchronous, for direct calc) ─

/** Synchronous EBITDA margin calculator for use in route handlers.
 *  Takes explicit revenue and ebitda values and returns the margin as %.
 */
export function calculateEBITDAMargin(revenue: number, ebitda: number): number {
  if (revenue === 0) return 0;
  return parseFloat(((ebitda / revenue) * 100).toFixed(2));
}

// ─── Tool: calculateEBITDAMarginAsync (async, queries Company Brain) ─

export async function calculateEBITDAMarginAsync(
  period?: string
): Promise<{ margin: number; ebitda: number; revenue: number; period: string; sourceId: string }> {
  const [ebitda, revenue] = await Promise.all([
    getFinancialMetric('EBITDA', period),
    getFinancialMetric('Revenue', period),
  ]);

  if (revenue.value === 0) {
    throw new Error('Revenue is zero — cannot compute EBITDA margin');
  }

  const margin = (ebitda.value / revenue.value) * 100;

  return {
    margin: parseFloat(margin.toFixed(2)),
    ebitda: ebitda.value,
    revenue: revenue.value,
    period: revenue.period,
    sourceId: `${ebitda.sourceId} / ${revenue.sourceId}`,
  };
}

// ─── Synchronous financial calculators (for route handlers) ──

/** Working capital and ratio */
export function calculateWorkingCapital(
  currentAssets: number,
  currentLiabilities: number
): { amount: number; ratio: number } {
  const amount = parseFloat((currentAssets - currentLiabilities).toFixed(2));
  const ratio = currentLiabilities !== 0
    ? parseFloat((currentAssets / currentLiabilities).toFixed(2))
    : 0;
  return { amount, ratio };
}

/** Debt service coverage ratio (DSCR) */
export function calculateDebtServiceCoverage(
  ebitda: number,
  debtService: number
): number {
  if (debtService === 0) return 0;
  return parseFloat((ebitda / debtService).toFixed(2));
}

/** Rail rake utilisation analysis (generic rail-logistics calculator) */
export function calculateRakeUtilisation(
  rakes: number,
  tripsPerDay: number,
  revPerTrip: number
): { annualRevenue: number; revenuePerRake: number; utilizationRate: number } {
  const DAYS_PER_YEAR = 365;
  const annualRevenue = parseFloat((rakes * tripsPerDay * revPerTrip * DAYS_PER_YEAR).toFixed(2));
  const revenuePerRake = rakes > 0
    ? parseFloat((annualRevenue / rakes).toFixed(2))
    : 0;
  // utilizationRate: trips as a fraction of theoretical max (assume max 2 trips/day)
  const MAX_TRIPS_PER_DAY = 2;
  const utilizationRate = parseFloat(
    (Math.min((tripsPerDay / MAX_TRIPS_PER_DAY) * 100, 100)).toFixed(2)
  );
  return { annualRevenue, revenuePerRake, utilizationRate };
}

/** Return on Capital Employed (ROCE) */
export function calculateROCE(
  ebit: number,
  capitalEmployed: number
): number {
  if (capitalEmployed === 0) return 0;
  return parseFloat(((ebit / capitalEmployed) * 100).toFixed(2));
}

/** Format a number as Indian currency string (₹ Crore) */
export function formatCurrency(value: number): string {
  if (Math.abs(value) >= 100) {
    return `₹${value.toFixed(2)} Cr`;
  }
  if (Math.abs(value) >= 1) {
    return `₹${(value * 100).toFixed(2)} L`;
  }
  return `₹${(value * 100 * 100).toFixed(0)}`;
}

// ─── Tool: computeScenario ───────────────────────────────────

export interface ScenarioInput {
  baseRevenue: number;    // ₹ Crore
  revenueGrowthPct: number;
  ebitdaMarginPct: number;
  interestCostCr: number;
  taxRatePct: number;
}

export interface ScenarioOutput {
  projectedRevenue: number;
  projectedEBITDA: number;
  projectedEBIT: number;
  projectedPBT: number;
  projectedPAT: number;
  unit: '₹ Crore';
}

export function computeScenario(input: ScenarioInput): ScenarioOutput {
  const projectedRevenue = input.baseRevenue * (1 + input.revenueGrowthPct / 100);
  const projectedEBITDA = projectedRevenue * (input.ebitdaMarginPct / 100);

  // Simplified: depreciation assumed at 1.5% of revenue
  const depreciation = projectedRevenue * 0.015;
  const projectedEBIT = projectedEBITDA - depreciation;
  const projectedPBT = projectedEBIT - input.interestCostCr;
  const projectedPAT = projectedPBT * (1 - input.taxRatePct / 100);

  return {
    projectedRevenue: parseFloat(projectedRevenue.toFixed(2)),
    projectedEBITDA: parseFloat(projectedEBITDA.toFixed(2)),
    projectedEBIT: parseFloat(projectedEBIT.toFixed(2)),
    projectedPBT: parseFloat(projectedPBT.toFixed(2)),
    projectedPAT: parseFloat(projectedPAT.toFixed(2)),
    unit: '₹ Crore',
  };
}

// ─── Scenario range helper (for interactive controls) ────────

export function computeScenarioRange(
  baseRevenueCr: number,
  revenueGrowthRange: [number, number, number], // [min, base, max] pct
  ebitdaMarginRange: [number, number, number],  // [min, base, max] pct
  interestCostCr: number,
  taxRatePct: number
): { pessimistic: ScenarioOutput; base: ScenarioOutput; optimistic: ScenarioOutput } {
  return {
    pessimistic: computeScenario({
      baseRevenue: baseRevenueCr,
      revenueGrowthPct: revenueGrowthRange[0],
      ebitdaMarginPct: ebitdaMarginRange[0],
      interestCostCr,
      taxRatePct,
    }),
    base: computeScenario({
      baseRevenue: baseRevenueCr,
      revenueGrowthPct: revenueGrowthRange[1],
      ebitdaMarginPct: ebitdaMarginRange[1],
      interestCostCr,
      taxRatePct,
    }),
    optimistic: computeScenario({
      baseRevenue: baseRevenueCr,
      revenueGrowthPct: revenueGrowthRange[2],
      ebitdaMarginPct: ebitdaMarginRange[2],
      interestCostCr,
      taxRatePct,
    }),
  };
}

// ─── OpenAI tool definitions (for function calling) ──────────

export const FINANCIAL_TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'getFinancialMetric',
      description:
        'Retrieve a specific financial metric from the Company Brain. ' +
        'Use this for any question about the company\'s revenue, EBITDA, PAT, cash flow, margins.',
      parameters: {
        type: 'object',
        properties: {
          metric: {
            type: 'string',
            description:
              'The financial metric name, e.g. "Revenue", "EBITDA", "PAT", "EBITDA Margin", "Net Tax Cash"',
          },
          period: {
            type: 'string',
            description:
              'The financial period, e.g. "FY2025-26", "June 2026", "Q1 FY27". ' +
              'Leave blank for the most recent available period.',
          },
        },
        required: ['metric'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'compareFinancialPeriods',
      description:
        'Compare a financial metric between two periods to calculate growth or change.',
      parameters: {
        type: 'object',
        properties: {
          metric: { type: 'string', description: 'Financial metric name' },
          periodA: { type: 'string', description: 'Earlier period (baseline)' },
          periodB: { type: 'string', description: 'Later period (comparison)' },
        },
        required: ['metric', 'periodA', 'periodB'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'calculateEBITDAMargin',
      description: 'Calculate the EBITDA margin as a percentage of revenue.',
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            description: 'Financial period (optional — defaults to FY2025-26)',
          },
        },
        required: [],
      },
    },
  },
] as const;

// ─── Tool dispatcher (called from agent route handlers) ───────

export async function dispatchFinancialTool(
  toolName: string,
  toolArgs: Record<string, unknown>
): Promise<FinancialMetricResult | FinancialPeriodComparison | { margin: number; ebitda: number; revenue: number; period: string; sourceId: string }> {
  switch (toolName) {
    case 'getFinancialMetric':
      return getFinancialMetric(
        toolArgs.metric as string,
        toolArgs.period as string | undefined
      );

    case 'compareFinancialPeriods':
      return compareFinancialPeriods(
        toolArgs.metric as string,
        toolArgs.periodA as string,
        toolArgs.periodB as string
      );

    case 'calculateEBITDAMargin':
      return calculateEBITDAMarginAsync(toolArgs.period as string | undefined);

    default:
      throw new Error(`Unknown financial tool: ${toolName}`);
  }
}

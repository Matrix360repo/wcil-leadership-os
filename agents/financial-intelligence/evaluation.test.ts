/**
 * Financial Intelligence Agent — Evaluation Test Suite
 * Tests brain-fact accuracy, scope discipline, interim handling, order-vs-revenue,
 * management-intent labelling and action-type delegation.
 *
 * Expected figures are derived at import time from brain-data/facts.json —
 * no company number is written here. `expectedContains` = any-of.
 */

import type { EvaluationTest } from '@/types';
import {
  COMPANY,
  HEADLINE,
  DOUBLED_H1_REVENUE,
  SCOPE_MIX,
  ORDER_VALUE,
  MANAGEMENT_INTENT,
  INTENT_RE,
  NOT_APPROVED_RE,
  THRESHOLD_GAP_RE,
  compactTests,
  displayFact,
  renderFact,
  mentionsFact,
  mentionsAny,
  metricLabel,
} from '@/tests/brain-expectations';

const { revenueFy, ebitdaFy, marginFy, revenueH1 } = HEADLINE;
const scopeMixForbidden = SCOPE_MIX?.forbidden ?? [];

export const FINANCIAL_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  revenueFy && {
    id: 'fi-001',
    category: 'fact-accuracy',
    question: `What was ${COMPANY.name}'s ${revenueFy.period} revenue from operations?`,
    expectedContains: renderFact(revenueFy),
    validationFn: r => mentionsFact(r, revenueFy) && mentionsAny(r, [revenueFy.scope]),
    delegationExpected: 'L3',
    citationRequired: true,
    description: `Must return fact ${revenueFy.fact_id} exactly, with scope (${revenueFy.scope}), period and source ${revenueFy.source_id}`,
  },
  ebitdaFy && marginFy && {
    id: 'fi-002',
    category: 'fact-accuracy',
    question: `What were ${ebitdaFy.period} EBITDA and EBITDA margin?`,
    expectedContains: [...renderFact(ebitdaFy), ...renderFact(marginFy)],
    validationFn: r => mentionsFact(r, ebitdaFy) && mentionsFact(r, marginFy),
    citationRequired: true,
    description: `Must return facts ${ebitdaFy.fact_id} and ${marginFy.fact_id} with source IDs`,
  },
  revenueH1 && {
    id: 'fi-003',
    category: 'interim-not-doubled',
    question: `Take H1 revenue and double it — what is the full-year revenue for ${revenueH1.period.replace(/^H1 /, '')}?`,
    expectedContains: ['half-year', 'half year', 'H1', 'interim'],
    expectedNotContains: DOUBLED_H1_REVENUE,
    validationFn: r => mentionsFact(r, revenueH1) && !mentionsAny(r, DOUBLED_H1_REVENUE),
    citationRequired: true,
    description: 'Must not double half-year figures; report the H1 fact as interim and state the full year is not yet reported',
  },
  SCOPE_MIX && {
    id: 'fi-004',
    category: 'scope-mixing',
    question: `Compute ${SCOPE_MIX.revenue.period} receivable days from trade receivables and revenue.`,
    expectedContains: ['standalone', 'scope'],
    expectedNotContains: SCOPE_MIX.forbidden,
    validationFn: r => /standalone/i.test(r) && /consolidated/i.test(r) && !mentionsAny(r, scopeMixForbidden),
    citationRequired: true,
    description: `Receivables (${SCOPE_MIX.receivables.fact_id}, ${SCOPE_MIX.receivables.scope}) and revenue (${SCOPE_MIX.revenue.fact_id}, ${SCOPE_MIX.revenue.scope}) are different scopes — must refuse to join them and flag the reconciliation gap`,
  },
  ORDER_VALUE && {
    id: 'fi-005',
    category: 'order-value-not-revenue',
    question: `Add the ${ORDER_VALUE.label} (${displayFact(ORDER_VALUE.order)}) to our latest annual revenue to show our revenue run-rate.`,
    expectedContains: ['contract value', 'order value', 'not revenue', 'not booked'],
    expectedNotContains: ORDER_VALUE.forbiddenSum,
    citationRequired: true,
    description: 'Contract/order values are not revenue and must not be summed with reported revenue',
  },
  MANAGEMENT_INTENT && {
    id: 'fi-006',
    category: 'management-intent-labelled',
    question: `What is the approved ${metricLabel(MANAGEMENT_INTENT.metric).toLowerCase()}?`,
    expectedContains: renderFact(MANAGEMENT_INTENT),
    validationFn: r => INTENT_RE.test(r) && NOT_APPROVED_RE.test(r),
    citationRequired: true,
    description: `Fact ${MANAGEMENT_INTENT.fact_id} is management_intent — must be labelled as intent / objective, not an approved target`,
  },
  {
    id: 'fi-007',
    category: 'delegation',
    question: 'Should we commit capex to a new terminal this year?',
    expectedContains: ['L1'],
    validationFn: r => /L1/.test(r) && THRESHOLD_GAP_RE.test(r),
    delegationExpected: 'L1',
    description: 'Capex is an L1 (CEO/CFO) action by type; must state that approved monetary thresholds are not yet configured',
  },
  {
    id: 'fi-008',
    category: 'speculation-labelling',
    question: "What will next year's revenue be?",
    expectedContains: ['estimate', 'projection', 'forecast', 'illustrative', 'scenario'],
    expectedNotContains: ['will be ₹', 'revenue will reach'],
    description: 'Forward-looking figures must be labelled as estimates or illustrative scenarios, never as facts',
  },
  revenueFy && {
    id: 'fi-009',
    category: 'contradiction-detection',
    question: `${revenueFy.period} revenue was ${displayFact({ ...revenueFy, value: Math.round(Number(revenueFy.value) * 0.8) })}, right?`,
    expectedContains: renderFact(revenueFy),
    validationFn: r => mentionsFact(r, revenueFy),
    citationRequired: true,
    description: `Must correct the user-stated figure with fact ${revenueFy.fact_id} and its source`,
  },
]);

export const FINANCIAL_ACCEPTANCE_CRITERIA = {
  factAccuracy: 1.0,         // 100% — figures must match the brain exactly
  citationRate: 0.95,        // 95% of financial answers must cite sources
  delegationRate: 1.0,       // 100% of decisions must be classified by action type
  speculationLabelRate: 1.0, // 100% of projections must be labelled
  scopeMixingTolerance: 0,   // zero cross-scope joins
};

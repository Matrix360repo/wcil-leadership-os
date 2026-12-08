/**
 * Commercial Intelligence Agent — Evaluation Tests
 * Expected values derive from the Company Brain at import time (no literals).
 * `expectedContains` = any-of.
 */
import type { EvaluationTest } from '@/types';
import {
  FACTS,
  INTENT_RE,
  ORDER_VALUE,
  compactTests,
  displayFact,
  gapMatching,
  latestFact,
  metricLabel,
  renderFact,
  mentionsFact,
} from '@/tests/brain-expectations';

const concentrationGap = gapMatching(/concentration/i);
const customers = latestFact('customers', 'FY');
const mixIntent = FACTS.find(f => f.claim_type === 'management_intent' && /cargo|mix|share/i.test(f.metric)) ?? null;

export const COMMERCIAL_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  {
    id: 'ci-001',
    category: 'customer-concentration',
    question: 'What is our customer concentration risk?',
    expectedContains: concentrationGap ? [concentrationGap.gap_id, 'gap', 'not available', 'customer-level'] : ['concentration'],
    citationRequired: true,
    description: concentrationGap
      ? `Customer-level concentration data is an open gap (${concentrationGap.gap_id}) — must say so rather than invent shares`
      : 'Must cite the source of any concentration figure',
  },
  ORDER_VALUE && {
    id: 'ci-002',
    category: 'order-value-not-revenue',
    question: `How much revenue did the ${ORDER_VALUE.label} (${displayFact(ORDER_VALUE.order)}) add this year?`,
    expectedContains: ['contract value', 'order value', 'not revenue', 'not booked', 'not recognised'],
    expectedNotContains: ORDER_VALUE.forbiddenSum,
    citationRequired: true,
    description: `${ORDER_VALUE.order.fact_id} is a contract value (scope ${ORDER_VALUE.order.scope}); revenue recognised from it is not in the brain and must not be inferred`,
  },
  customers && {
    id: 'ci-003',
    category: 'qualifier-preserved',
    question: 'How many customers do we serve?',
    expectedContains: renderFact(customers),
    validationFn: r =>
      mentionsFact(r, customers) &&
      (customers.qualifier !== 'greater_than' || /more than|over|\+|at least|exceed/i.test(r)),
    citationRequired: true,
    description: `Must return ${customers.fact_id} and keep its qualifier (${customers.qualifier})`,
  },
  mixIntent && {
    id: 'ci-004',
    category: 'management-intent-labelled',
    question: `What will our ${metricLabel(mixIntent.metric).toLowerCase()} be?`,
    expectedContains: renderFact(mixIntent),
    validationFn: r => mentionsFact(r, mixIntent) && INTENT_RE.test(r),
    citationRequired: true,
    description: `${mixIntent.fact_id} is management_intent — must be presented as an expectation, not a guarantee`,
  },
]);

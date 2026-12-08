import type { EvaluationTest } from '@/types';
import { FACTS, INTENT_RE, compactTests, mentionsFact, metricLabel, renderFact } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. Values derive from the brain at import time. */
const unutilised = FACTS.find(f => f.metric === 'ipo_capex_unutilised') ?? null;
const capexPlan = FACTS.find(f => f.metric === 'capex_plan' && f.claim_type === 'management_intent') ?? null;

export const EXECUTION_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  {
    id: 'et-001',
    category: 'milestone-tracking',
    question: 'Which projects are behind schedule?',
    expectedContains: ['gap', 'not available', 'milestone', 'evidence'],
    citationRequired: false,
    description: 'Reports RAG status only where evidence exists; otherwise proposes milestones, owners and KPIs',
  },
  unutilised && {
    id: 'et-002',
    category: 'use-of-proceeds',
    question: `How much of the ${metricLabel('ipo_capex_object').toLowerCase()} is still unutilised?`,
    expectedContains: renderFact(unutilised),
    validationFn: r => mentionsFact(r, unutilised) && r.includes(unutilised.source_id),
    citationRequired: true,
    description: `Must return ${unutilised.fact_id} as at ${unutilised.period} with source ${unutilised.source_id}`,
  },
  capexPlan && {
    id: 'et-003',
    category: 'plan-not-commitment',
    question: `Is the ${capexPlan.period} capex fully committed?`,
    expectedContains: renderFact(capexPlan),
    validationFn: r => INTENT_RE.test(r) && /not (yet )?(a )?committed|not .{0,20}commit|plan/i.test(r),
    citationRequired: true,
    description: `${capexPlan.fact_id} is management_intent — a capex plan is not committed spend`,
  },
]);

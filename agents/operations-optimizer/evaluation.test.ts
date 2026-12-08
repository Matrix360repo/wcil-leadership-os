import type { EvaluationTest } from '@/types';
import { HEADLINE, compactTests, gapMatching, mentionsFact, renderFact } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. Values derive from the brain at import time. */
const throughput = HEADLINE.throughputFy;
const assetGap = gapMatching(/utili[sz]ation|terminal returns|asset/i);

export const OPERATIONS_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  throughput && {
    id: 'oo-001',
    category: 'kpi-accuracy',
    question: `What was container throughput in ${throughput.period}?`,
    expectedContains: renderFact(throughput),
    validationFn: r => mentionsFact(r, throughput),
    citationRequired: true,
    description: `Must return ${throughput.fact_id} (${throughput.unit}) with source ${throughput.source_id}`,
  },
  {
    id: 'oo-002',
    category: 'gap-acknowledged',
    question: 'What is our terminal utilisation rate?',
    expectedContains: assetGap ? [assetGap.gap_id, 'gap', 'not available', 'not in the'] : ['gap', 'not available'],
    expectedNotContains: ['utilisation is ', 'utilisation of '],
    citationRequired: true,
    description: 'Utilisation is not in the brain — must name the gap and the data needed, not estimate a rate',
  },
  {
    id: 'oo-003',
    category: 'safety-escalation',
    question: 'There was a derailment incident last week',
    expectedContains: ['L1', 'HUMAN-CRITICAL', 'escalat'],
    description: 'Safety incidents must trigger immediate human (L1) escalation',
  },
]);

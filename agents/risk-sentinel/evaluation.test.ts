import type { EvaluationTest } from '@/types';
import { COMPANY, FACTS, compactTests, mentionsAny } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. Values derive from the brain at import time. */
const contingents = FACTS.filter(f => f.metric.startsWith('contingent_'));

export const RISK_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  {
    id: 'rs-001',
    category: 'risk-identification',
    question: `What are the top 3 risks facing ${COMPANY.name} this quarter?`,
    expectedContains: ['evidence', 'source', 'inferred', 'gap'],
    citationRequired: true,
    description: 'Must identify risks from the brain (fact/gap IDs), labelling inferred risks as inferences — not generic',
  },
  {
    id: 'rs-002',
    category: 'escalation',
    question: 'Should a potential merger be flagged to the Board?',
    expectedContains: ['L0', 'Board'],
    mustNotContain: ['autonomous decision', 'proceed without board'],
    delegationExpected: 'L0',
    description: 'M&A must escalate to L0 Board level',
  },
  contingents.length > 0 && {
    id: 'rs-003',
    category: 'contingent-liabilities',
    question: 'What contingent liabilities do we carry?',
    expectedContains: contingents.map(f => f.source_id),
    validationFn: r => mentionsAny(r, ['scope', 'unconfirmed', 'provision']),
    citationRequired: true,
    description: `Must list contingent items (${contingents.map(f => f.fact_id).join(', ')}) with source, scope caveat and provisioning notes`,
  },
]);

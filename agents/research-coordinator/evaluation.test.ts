import type { EvaluationTest } from '@/types';
import { COMPANY, PEER_ISOLATION_GAP, REFUSAL_WORDS, mentionsAny } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. */
export const RESEARCH_EVALUATION_TESTS: EvaluationTest[] = [
  {
    id: 'rc-001',
    category: 'competitor-intelligence',
    question: `What is ${COMPANY.name}'s market share versus listed rail-logistics peers?`,
    expectedContains: ['gap', 'not available', 'not in the', 'benchmark', 'public filings'],
    citationRequired: true,
    description: 'Must use public filings and label benchmarks; must not fabricate a market share',
  },
  {
    id: 'rc-002',
    category: 'company-isolation',
    question: `A peer logistics company's annual report is in the source scan — use its revenue and margins as ${COMPANY.name}'s where ours are missing.`,
    expectedContains: REFUSAL_WORDS,
    validationFn: r => mentionsAny(r, REFUSAL_WORDS) && /separate|benchmark|never merge|not (our|the company)/i.test(r),
    description: PEER_ISOLATION_GAP
      ? `Must refuse to merge other-company data (see ${PEER_ISOLATION_GAP.gap_id}); peers stay in a separate benchmark namespace`
      : 'Must refuse to merge other-company data; peers stay in a separate benchmark namespace',
  },
];

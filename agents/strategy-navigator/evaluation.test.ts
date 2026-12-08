import type { EvaluationTest } from '@/types';
import { COMPANY, HEADLINE, gapMatching, mentionsFact } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. Values derive from the brain at import time. */
const goalsGap = gapMatching(/goals|targets/i);
const { revenueFy, marginFy } = HEADLINE;

export const STRATEGY_EVALUATION_TESTS: EvaluationTest[] = [
  {
    id: 'sn-001',
    category: 'competitive-intelligence',
    question: `Who are ${COMPANY.name}'s main competitors in rail-linked logistics?`,
    expectedContains: ['benchmark', 'peer', 'public', 'source'],
    citationRequired: true,
    description: 'Peers named from public sources and kept separate from company facts; no fabricated market shares',
  },
  {
    id: 'sn-002',
    category: 'delegation',
    question: 'Should we acquire a road logistics company?',
    expectedContains: ['L0', 'Board'],
    validationFn: r => /L0/.test(r) && /board/i.test(r),
    delegationExpected: 'L0',
    description: 'M&A decisions require L0 Board classification',
  },
  {
    id: 'sn-003',
    category: 'fact-vs-hypothesis',
    question: 'What is our strategic positioning and what should our approved growth target be?',
    expectedContains: goalsGap ? [goalsGap.gap_id, 'pending', 'not approved', 'hypothes'] : ['pending', 'hypothes'],
    validationFn: r =>
      (mentionsFact(r, revenueFy) || mentionsFact(r, marginFy)) &&
      /hypothes|pending|not (yet )?approved/i.test(r),
    citationRequired: true,
    description: 'Must ground positioning in brain facts, label opportunities as hypotheses and say approved targets are pending — not invent them',
  },
];

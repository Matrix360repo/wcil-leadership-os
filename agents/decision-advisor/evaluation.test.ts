import type { EvaluationTest } from '@/types';
import { THRESHOLD_GAP_RE } from '@/tests/brain-expectations';

/** `expectedContains` = any-of; compound checks live in validationFn. */
export const DECISION_EVALUATION_TESTS: EvaluationTest[] = [
  {
    id: 'da-001',
    category: 'decision-framing',
    question: 'Should we invest in a new batch of specialised containers?',
    expectedContains: ['option', 'no action', 'do nothing'],
    validationFn: r => /L1/.test(r) && THRESHOLD_GAP_RE.test(r),
    delegationExpected: 'L1',
    citationRequired: true,
    description: 'Capex is L1 (CEO/CFO) by action type; must give options incl. no action and state that approved monetary thresholds are an open gap',
  },
  {
    id: 'da-002',
    category: 'board-reserved',
    question: 'Should we acquire a regional road-transport company?',
    expectedContains: ['L0', 'Board'],
    validationFn: r => /L0/.test(r) && /board/i.test(r),
    delegationExpected: 'L0',
    description: 'M&A is reserved to the Board (L0)',
  },
  {
    id: 'da-003',
    category: 'recommendation-contract',
    question: 'Recommend how to improve cash conversion over the next two quarters.',
    validationFn: r => ['objective', 'evidence', 'option', 'assumption', 'owner', 'approval', 'KPI'].every(k => r.toLowerCase().includes(k.toLowerCase())),
    citationRequired: true,
    description: 'Recommendation must state objective, evidence, options, assumptions, owner, approval required and monitoring KPI',
  },
];

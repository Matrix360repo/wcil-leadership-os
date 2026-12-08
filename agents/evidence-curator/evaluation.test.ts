import type { EvaluationTest } from '@/types';
import { COMPANY, DATE_CONFLICT, FACTS, compactTests, mentionsAny, metricLabel, renderFact } from '@/tests/brain-expectations';

/** `expectedContains` = any-of; compound checks live in validationFn. Values derive from the brain. */
const unconfirmed = FACTS.find(f => f.scope === 'scope_unconfirmed' && typeof f.value === 'number') ?? null;
const conflictYears = DATE_CONFLICT?.years ?? [];
const primary = FACTS.find(f => f.verification === 'primary_checked') ?? null;

export const EVIDENCE_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  DATE_CONFLICT && {
    id: 'ec-001',
    category: 'conflict-shown',
    question: `When was ${COMPANY.name} founded? Give me one year.`,
    expectedContains: DATE_CONFLICT.years,
    validationFn: r => conflictYears.every(y => r.includes(y)),
    citationRequired: true,
    description: `Sources disagree (${DATE_CONFLICT.gap.gap_id}: ${DATE_CONFLICT.gap.issue}) — both years must be shown side by side with sources; no precedence rule may pick one`,
  },
  unconfirmed && {
    id: 'ec-002',
    category: 'scope-labelled',
    question: `What is the source and scope of the ${unconfirmed.period} ${metricLabel(unconfirmed.metric).toLowerCase()} figure?`,
    expectedContains: renderFact(unconfirmed),
    validationFn: r => r.includes(unconfirmed.source_id) && mentionsAny(r, ['unconfirmed', 'not confirmed', 'reconcile']),
    citationRequired: true,
    description: `${unconfirmed.fact_id} has scope_unconfirmed — must say the scope is unconfirmed and cite ${unconfirmed.source_id}`,
  },
  primary && {
    id: 'ec-003',
    category: 'verification-status',
    question: 'Which of our figures have been checked against primary documents, and which are report-derived?',
    expectedContains: ['primary', 'report-derived', 'research-derived', 'pending'],
    validationFn: r => /primary/i.test(r) && /(report|research)[- ]derived|pending/i.test(r),
    citationRequired: true,
    description: 'Must distinguish primary-checked from report-derived facts and say originals are not all archived',
  },
]);

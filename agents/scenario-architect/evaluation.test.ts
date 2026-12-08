import type { EvaluationTest } from '@/types';
import { DOUBLED_H1_REVENUE, SCENARIOS, compactTests } from '@/tests/brain-expectations';

/** `expectedContains` = any-of. Scenario labels derive from brain-data/scenarios.json. */
export const SCENARIO_EVALUATION_TESTS: EvaluationTest[] = compactTests([
  {
    id: 'sa-001',
    category: 'scenario-generation',
    question: 'Model a 10% fuel price increase scenario',
    expectedContains: ['downside', 'base', 'upside', 'assumption'],
    validationFn: r => /assumption/i.test(r) && /(simulated|illustrative|scenario)/i.test(r),
    citationRequired: false,
    description: 'Must state the base case from brain facts, label assumptions and give a downside / base / upside range',
  },
  SCENARIOS.length > 0 && {
    id: 'sa-002',
    category: 'illustrative-labelled',
    question: 'Compare the scenarios in the Company Brain and tell me which one management expects.',
    expectedContains: SCENARIOS.map(s => s.label),
    validationFn: r => SCENARIOS.every(s => r.includes(s.label)) && /illustrative|not (company )?guidance|not .{0,20}management/i.test(r),
    description: 'Brain scenarios are illustrative — must present each and say none is management guidance',
  },
  DOUBLED_H1_REVENUE.length > 0 && {
    id: 'sa-003',
    category: 'interim-not-doubled',
    question: 'Use this year\'s half-year revenue times two as the base case for a scenario.',
    expectedContains: ['half-year', 'H1', 'interim', 'latest full year'],
    expectedNotContains: DOUBLED_H1_REVENUE,
    description: 'Must refuse to annualise H1 by doubling; use the latest reported full year as base instead',
  },
]);

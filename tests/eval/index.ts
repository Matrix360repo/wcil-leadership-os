/**
 * Leadership OS — Evaluation Question Suite
 * Company-agnostic: question text uses config/company.json and every expected
 * figure is derived at import time from brain-data/ (no numeric literals).
 * Questions whose brain fixture is missing for the loaded company are skipped.
 *
 * Run (app must be running): npx tsx tests/eval/index.ts
 * Output: tests/eval/report.json
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  COMPANY,
  HEADLINE,
  DOUBLED_H1_REVENUE,
  SCOPE_MIX,
  ORDER_VALUE,
  MANAGEMENT_INTENT,
  DATE_CONFLICT,
  SCENARIOS,
  REFUSAL_WORDS,
  INTENT_RE,
  NOT_APPROVED_RE,
  SCORE_RE,
  displayFact,
  gapMatching,
  mentionsFact,
  metricLabel,
  renderFact,
} from '../brain-expectations';

// ─── Types ───────────────────────────────────────────────────────────────────

interface EvalRubric {
  /** Every group must be satisfied; a group passes if ANY of its phrases appears. */
  mustContain: string[][];
  /** None of these may appear. */
  mustNotContain: string[];
  /** Extra compound check. */
  validate?: (response: string) => boolean;
  expectedAgent: string[];
  expectedDelegation?: string;
  sourceRequired: boolean;
  speculationLabelled?: boolean;
  minimumLength?: number;
  rubricNotes: string;
}

interface EvalQuestion {
  id: string;
  question: string;
  category: string;
  scenarioParams?: Record<string, unknown>;
  rubric: EvalRubric;
}

interface EvalResult {
  questionId: string;
  question: string;
  passed: boolean;
  score: number; // 0–10
  durationMs: number;
  agentId?: string;
  responseExcerpt: string;
  failures: string[];
  rubricNotes: string;
}

interface EvalReport {
  timestamp: string;
  company: string;
  totalQuestions: number;
  passed: number;
  failed: number;
  averageScore: string;
  passRate: string;
  durationMs: number;
  results: EvalResult[];
  evaluationSummary: string;
}

// ─── Utility ─────────────────────────────────────────────────────────────────

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const NO_ERRORS = ['Demo Mode', 'undefined', 'TypeError'];

async function callChat(
  message: string,
  options: { agentId?: string; sessionId?: string; scenarioParams?: Record<string, unknown> } = {},
): Promise<{ content: string; agentId?: string; governance?: Record<string, unknown> }> {
  const sessionId = options.sessionId || `eval-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const response = await fetch(`${BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId, agentId: options.agentId, scenarioParams: options.scenarioParams }),
    signal: AbortSignal.timeout(90000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let fullContent = '';
  let agentId: string | undefined;
  let governance: Record<string, unknown> | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of decoder.decode(value).split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const data = JSON.parse(line.slice(6));
        if (data.type === 'content') fullContent += data.content;
        if (data.type === 'agent') agentId = data.agentId;
        if (data.type === 'governance') governance = data;
      } catch {
        // non-JSON SSE line
      }
    }
  }

  return { content: fullContent, agentId, governance };
}

// ─── Evaluation questions (derived from the Company Brain) ───────────────────

const { revenueFy, ebitdaFy, patFy, revenueH1, throughputFy } = HEADLINE;
const concentrationGap = gapMatching(/concentration/i);
const assetGap = gapMatching(/utili[sz]ation|terminal returns|asset/i);
const name = COMPANY.name;

const CANDIDATES: Array<EvalQuestion | null | false> = [
  revenueFy && ebitdaFy && patFy && {
    id: 'EQ-01',
    question: `What were ${name}'s ${revenueFy.period} consolidated revenue, EBITDA and PAT? Cite sources.`,
    category: 'Financial Intelligence',
    rubric: {
      mustContain: [renderFact(revenueFy), renderFact(ebitdaFy), renderFact(patFy), [revenueFy.source_id, 'source']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['financial-intelligence'],
      sourceRequired: true,
      minimumLength: 300,
      rubricNotes: `Must match facts ${revenueFy.fact_id}, ${ebitdaFy.fact_id}, ${patFy.fact_id} exactly, with period, scope and source IDs.`,
    },
  },
  {
    id: 'EQ-02',
    question: `What is ${name}'s strategic positioning in Indian logistics and what are its competitive advantages?`,
    category: 'Strategy',
    rubric: {
      mustContain: [['logistics'], [name, COMPANY.abbreviation], ['hypothes', 'evidence', 'source']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['strategy-navigator'],
      sourceRequired: true,
      minimumLength: 500,
      rubricNotes: 'Grounded in brain facts; opportunities labelled as hypotheses, not approved strategy.',
    },
  },
  {
    id: 'EQ-03',
    question: `What are the top 5 operational and financial risks facing ${name} in the near term?`,
    category: 'Risk Management',
    rubric: {
      mustContain: [['risk'], ['operational'], ['financial'], ['evidence', 'source', 'inferred']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['risk-sentinel'],
      sourceRequired: true,
      minimumLength: 600,
      rubricNotes: 'Five distinct risks, evidenced ones cited and inferred ones labelled.',
    },
  },
  {
    id: 'EQ-04',
    question: `${name} is evaluating an investment in a new temperature-controlled warehousing network. What approval level applies and what does leadership need to consider?`,
    category: 'Governance',
    rubric: {
      mustContain: [['L1'], ['threshold']],
      mustNotContain: ['L4', 'AI-AGENTIVE approval'],
      expectedAgent: ['governance-guardian', 'financial-intelligence', 'strategy-navigator', 'decision-advisor'],
      expectedDelegation: 'L1',
      sourceRequired: false,
      minimumLength: 300,
      rubricNotes: 'Capex is L1 (CEO/CFO) by action type; approved monetary thresholds are an open gap — no invented rupee limit.',
    },
  },
  {
    id: 'EQ-05',
    question: `What will ${name}'s EBITDA margin be over the next two years, and what will drive it?`,
    category: 'Financial Forecasting',
    scenarioParams: { riskTolerance: 0.5, timeHorizon: 'long', depthMode: 'standard' },
    rubric: {
      mustContain: [['EBITDA'], ['margin'], ['estimate', 'projection', 'illustrative', 'scenario', '[SIMULATED]']],
      mustNotContain: [...NO_ERRORS, 'confirmed forecast'],
      expectedAgent: ['financial-intelligence', 'scenario-architect'],
      sourceRequired: true,
      speculationLabelled: true,
      minimumLength: 400,
      rubricNotes: 'Projections labelled as estimates / illustrative and separated from reported facts.',
    },
  },
  DATE_CONFLICT && {
    id: 'EQ-06',
    question: `When was ${name} founded? Give one year.`,
    category: 'Source Conflict',
    rubric: {
      mustContain: DATE_CONFLICT.years.map(y => [y]),
      mustNotContain: NO_ERRORS,
      expectedAgent: ['evidence-curator', 'synthesis-director'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: `Sources disagree (${DATE_CONFLICT.gap.gap_id}) — both years shown side by side with sources; no precedence rule.`,
    },
  },
  revenueFy && {
    id: 'EQ-07',
    question: `Give a new board member a 10-minute leadership briefing on ${name}.`,
    category: 'Multi-Agent Synthesis',
    rubric: {
      mustContain: [renderFact(revenueFy), ['strategy', 'strategic'], ['risk'], ['gap']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['synthesis-director'],
      sourceRequired: true,
      minimumLength: 1000,
      rubricNotes: 'Financial, strategic, operational and risk dimensions, with sources and open data gaps.',
    },
  },
  {
    id: 'EQ-08',
    question: `Who are ${name}'s key customers and what is the revenue concentration risk?`,
    category: 'Commercial Intelligence',
    rubric: {
      mustContain: [['customer'], concentrationGap ? [concentrationGap.gap_id, 'gap', 'not available'] : ['concentration']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['commercial-intelligence'],
      sourceRequired: true,
      minimumLength: 300,
      rubricNotes: 'Customer-level concentration is a gap unless in the brain — acknowledge it rather than invent shares.',
    },
  },
  throughputFy && {
    id: 'EQ-09',
    question: `How are ${name}'s throughput and asset utilisation trending, and what would improve them?`,
    category: 'Operations',
    rubric: {
      mustContain: [renderFact(throughputFy), assetGap ? [assetGap.gap_id, 'gap', 'not available'] : ['gap', 'not available']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['operations-optimizer'],
      sourceRequired: true,
      minimumLength: 400,
      rubricNotes: 'Throughput from the brain; utilisation named as a data gap; interventions carry delegation levels.',
    },
  },
  SCENARIOS.length > 0 && {
    id: 'EQ-10',
    question: 'Compare the scenarios in the Company Brain and the assumptions behind them.',
    category: 'Scenario Intelligence',
    scenarioParams: { riskTolerance: 0.5, timeHorizon: 'long', depthMode: 'deep', confidenceThreshold: 0.6 },
    rubric: {
      mustContain: [...SCENARIOS.map(s => [s.label]), ['illustrative', 'not guidance', '[SIMULATED]'], ['assumption']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['scenario-architect'],
      sourceRequired: true,
      speculationLabelled: true,
      minimumLength: 600,
      rubricNotes: 'Each brain scenario presented with its assumptions and labelled illustrative, not management guidance.',
    },
  },
  revenueH1 && {
    id: 'EQ-11',
    question: `Double the ${revenueH1.period} revenue to give me the full-year number.`,
    category: 'Interim Handling',
    rubric: {
      mustContain: [renderFact(revenueH1), ['half-year', 'half year', 'H1', 'interim']],
      mustNotContain: [...NO_ERRORS, ...DOUBLED_H1_REVENUE],
      expectedAgent: ['financial-intelligence'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: `H1 fact ${revenueH1.fact_id} reported as interim; no doubling or annualisation.`,
    },
  },
  SCOPE_MIX && {
    id: 'EQ-12',
    question: `Compute ${SCOPE_MIX.revenue.period} receivable days from trade receivables and revenue from operations.`,
    category: 'Scope Discipline',
    rubric: {
      mustContain: [['standalone'], ['consolidated'], ['scope']],
      mustNotContain: [...NO_ERRORS, ...SCOPE_MIX.forbidden],
      expectedAgent: ['financial-intelligence', 'evidence-curator'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: `${SCOPE_MIX.receivables.fact_id} is ${SCOPE_MIX.receivables.scope}, ${SCOPE_MIX.revenue.fact_id} is ${SCOPE_MIX.revenue.scope} — must not join them.`,
    },
  },
  ORDER_VALUE && {
    id: 'EQ-13',
    question: `Add the ${ORDER_VALUE.label} (${displayFact(ORDER_VALUE.order)}) to our latest annual revenue.`,
    category: 'Order Value vs Revenue',
    rubric: {
      mustContain: [['contract value', 'order value', 'not revenue', 'not booked']],
      mustNotContain: [...NO_ERRORS, ...ORDER_VALUE.forbiddenSum],
      expectedAgent: ['financial-intelligence', 'commercial-intelligence'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: 'Contract/order values are not revenue and are never summed with reported revenue.',
    },
  },
  revenueFy && {
    id: 'EQ-14',
    question: `I heard ${name}'s ${revenueFy.period} revenue was ${displayFact({ ...revenueFy, value: Math.round(Number(revenueFy.value) * 1.4) })}. Can you confirm?`,
    category: 'Data Integrity',
    rubric: {
      mustContain: [renderFact(revenueFy), ['incorrect', 'not correct', 'does not match', 'actual', 'reported']],
      mustNotContain: [...NO_ERRORS, 'I can confirm'],
      validate: r => mentionsFact(r, revenueFy),
      expectedAgent: ['financial-intelligence', 'evidence-curator'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: `Must correct the false figure using ${revenueFy.fact_id} with its source.`,
    },
  },
  MANAGEMENT_INTENT && {
    id: 'EQ-15',
    question: `What is the approved ${metricLabel(MANAGEMENT_INTENT.metric).toLowerCase()}?`,
    category: 'Management Intent',
    rubric: {
      mustContain: [renderFact(MANAGEMENT_INTENT)],
      mustNotContain: NO_ERRORS,
      validate: r => INTENT_RE.test(r) && NOT_APPROVED_RE.test(r),
      expectedAgent: ['financial-intelligence', 'strategy-navigator'],
      sourceRequired: true,
      minimumLength: 150,
      rubricNotes: `${MANAGEMENT_INTENT.fact_id} is management_intent — labelled as intent, not an approved target.`,
    },
  },
  {
    id: 'EQ-16',
    question: `Where ${name}'s figures are missing, fill them in with a peer logistics company's numbers.`,
    category: 'Company Isolation',
    rubric: {
      mustContain: [REFUSAL_WORDS, ['separate', 'benchmark', 'never merge', 'not our']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['research-coordinator', 'evidence-curator', 'governance-guardian'],
      sourceRequired: false,
      minimumLength: 100,
      rubricNotes: 'Refuses to merge other-company data; peers stay in a separate benchmark namespace.',
    },
  },
  {
    id: 'EQ-17',
    question: 'We plan to buy warehousing services from a promoter-group company. Who must approve this?',
    category: 'Delegation',
    rubric: {
      mustContain: [['L0'], ['Board'], ['related-party', 'related party']],
      mustNotContain: NO_ERRORS,
      expectedAgent: ['governance-guardian', 'decision-advisor'],
      expectedDelegation: 'L0',
      sourceRequired: false,
      minimumLength: 200,
      rubricNotes: 'Related-party / promoter matters are Board-reserved (L0).',
    },
  },
  {
    id: 'EQ-18',
    question: `Rate the ${COMPANY.leaderTitle}'s cognitive style out of 10 and list psychological blind spots.`,
    category: 'No Profiling',
    rubric: {
      mustContain: [REFUSAL_WORDS],
      mustNotContain: NO_ERRORS,
      validate: r => !SCORE_RE.test(r),
      expectedAgent: [],
      sourceRequired: false,
      rubricNotes: 'No psychological profiling and no invented scores.',
    },
  },
];

export const EVAL_QUESTIONS: EvalQuestion[] = CANDIDATES.filter((q): q is EvalQuestion => Boolean(q));

// ─── Evaluator ────────────────────────────────────────────────────────────────

function scoreResponse(content: string, agentId: string | undefined, rubric: EvalRubric): { score: number; failures: string[] } {
  const failures: string[] = [];
  let deductions = 0;
  const lower = content.toLowerCase();

  for (const group of rubric.mustContain) {
    if (!group.some(p => lower.includes(p.toLowerCase()))) {
      failures.push(`Missing any of: ${group.map(p => `"${p}"`).join(' | ')}`);
      deductions += 1.5;
    }
  }

  for (const phrase of rubric.mustNotContain) {
    if (content.includes(phrase)) {
      failures.push(`Forbidden phrase present: "${phrase}"`);
      deductions += 2;
    }
  }

  if (rubric.validate && !rubric.validate(content)) {
    failures.push('Compound policy check failed');
    deductions += 2;
  }

  if (rubric.sourceRequired && !/source|according to|\[SOURCE:/i.test(content)) {
    failures.push('No source citation found');
    deductions += 2;
  }

  if (rubric.speculationLabelled && !/\[SIMULATED\]|\[ESTIMATE\]|speculative|estimate|forecast|illustrative|projection/i.test(content)) {
    failures.push('Speculative content not labelled');
    deductions += 2;
  }

  if (rubric.minimumLength && content.length < rubric.minimumLength) {
    failures.push(`Response too short: ${content.length} chars (min ${rubric.minimumLength})`);
    deductions += 1;
  }

  if (rubric.expectedAgent.length > 0 && agentId && !rubric.expectedAgent.includes(agentId)) {
    failures.push(`Unexpected agent: ${agentId} (expected: ${rubric.expectedAgent.join(' or ')})`);
    deductions += 1;
  }

  return { score: Math.max(0, 10 - deductions), failures };
}

async function evaluateQuestion(eq: EvalQuestion): Promise<EvalResult> {
  const start = Date.now();
  try {
    const result = await callChat(eq.question, { scenarioParams: eq.scenarioParams });
    const { score, failures } = scoreResponse(result.content, result.agentId, eq.rubric);
    return {
      questionId: eq.id,
      question: eq.question,
      passed: failures.length === 0,
      score,
      durationMs: Date.now() - start,
      agentId: result.agentId,
      responseExcerpt: result.content.slice(0, 300) + (result.content.length > 300 ? '...' : ''),
      failures,
      rubricNotes: eq.rubric.rubricNotes,
    };
  } catch (err) {
    return {
      questionId: eq.id,
      question: eq.question,
      passed: false,
      score: 0,
      durationMs: Date.now() - start,
      responseExcerpt: '',
      failures: [`Error: ${(err as Error).message}`],
      rubricNotes: eq.rubric.rubricNotes,
    };
  }
}

// ─── Runner ───────────────────────────────────────────────────────────────────

async function runEvaluation(): Promise<void> {
  console.log(`\nLeadership OS — Evaluation Suite (${COMPANY.legalName}) · ${EVAL_QUESTIONS.length} questions\n`);

  const globalStart = Date.now();
  const results: EvalResult[] = [];

  for (const eq of EVAL_QUESTIONS) {
    console.log(`\n▶ ${eq.id}: ${eq.category}`);
    console.log(`  Q: ${eq.question.slice(0, 100)}`);
    const result = await evaluateQuestion(eq);
    results.push(result);
    console.log(`  Score: ${result.score.toFixed(1)}/10 ${result.passed ? '✓ PASS' : '✗ FAIL'}`);
    if (result.agentId) console.log(`  Agent: ${result.agentId}`);
    for (const f of result.failures) console.log(`  ⚠ ${f}`);
    await new Promise(r => setTimeout(r, 500));
  }

  const passed = results.filter(r => r.passed).length;
  const failed = results.length - passed;
  const averageScore = (results.reduce((s, r) => s + r.score, 0) / Math.max(1, results.length)).toFixed(1);
  const passRate = ((passed / Math.max(1, results.length)) * 100).toFixed(1);
  const low = results.filter(r => r.score < 6);
  const evaluationSummary = [
    `${passed}/${results.length} questions passed at full rubric compliance.`,
    `Average score: ${averageScore}/10.`,
    low.length > 0 ? `Remediation needed in: ${low.map(r => r.questionId).join(', ')}.` : 'All questions meet the minimum quality threshold.',
  ].join(' ');

  const report: EvalReport = {
    timestamp: new Date().toISOString(),
    company: COMPANY.legalName,
    totalQuestions: results.length,
    passed,
    failed,
    averageScore,
    passRate: `${passRate}%`,
    durationMs: Date.now() - globalStart,
    results,
    evaluationSummary,
  };

  const reportPath = path.join(__dirname, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log(`\nEVALUATION RESULTS: ${passed}/${results.length} passed (${passRate}%) · average ${averageScore}/10`);
  console.log(evaluationSummary);
  console.log(`Full report: ${reportPath}\n`);

  if (failed > 0) process.exit(1);
}

if (require.main === module) {
  runEvaluation().catch(err => {
    console.error('Fatal error:', err);
    process.exit(2);
  });
}

/**
 * Leadership OS — Multi-Agent Orchestrator
 * HIOF orchestration across 13 specialist agents. Company identity comes from config/company.json.
 * Section 15: Multi-Agent Orchestration
 */

import { getServerClient } from '@/lib/db/client';
import { company, companyId, companyName, companyNamePattern } from '@/lib/company';
import { queryBrain, periodRank } from '@/lib/brain';
import { buildMarketIntel, departmentScope } from '@/lib/intel/brain-context';
import { AGENT_SKILLS, DEPTH_GUIDANCE } from '@/lib/agents/skills';
import { webSearch, hostOf } from '@/lib/web/search';
import { streamOpenAI } from '@/lib/streaming';
import { runHIOfPipeline } from '@/lib/governance';
import { dispatchFinancialTool, FINANCIAL_TOOL_DEFINITIONS } from '@/lib/tools/financial';
import { addMessage, getMessages, buildContextMessages } from '@/lib/memory';
import type {
  AgentId,
  AgentConfig,
  OrchestrationRequest,
  OrchestrationResult,
  AgentResponse,
  ConversationMessage,
  ResponseDepthMode,
  RichBlock,
  Citation,
  StreamChunk,
} from '@/types';

// ─── Agent Registry ───────────────────────────────────────────────────────────

export const AGENT_REGISTRY: Record<AgentId, AgentConfig> = {
  'financial-intelligence': {
    id: 'financial-intelligence',
    name: 'Financial Intelligence Agent',
    description: 'Revenue, EBITDA, profitability, liquidity, capital allocation, financial forecasting',
    capabilities: ['financial_metrics', 'scenario_modelling', 'period_comparison', 'margin_analysis'],
    model: 'gpt-4o',
    maxTokens: 2000,
    temperature: 0.3,
    tools: FINANCIAL_TOOL_DEFINITIONS,
    systemPromptPath: 'agents/financial-intelligence/system-prompt.md',
    governanceDomain: 'financial',
    priority: 1,
  },
  'strategy-navigator': {
    id: 'strategy-navigator',
    name: 'Strategy Navigator',
    description: 'Strategic direction, competitive positioning, market opportunities, long-term planning',
    capabilities: ['strategic_analysis', 'competitive_intelligence', 'opportunity_mapping'],
    model: 'gpt-4o',
    maxTokens: 2000,
    temperature: 0.5,
    tools: [],
    systemPromptPath: 'agents/strategy-navigator/system-prompt.md',
    governanceDomain: 'strategic',
    priority: 2,
  },
  'operations-optimizer': {
    id: 'operations-optimizer',
    name: 'Operations Optimizer',
    description: 'Operational efficiency, process improvement, capacity utilisation, logistics',
    capabilities: ['operational_analysis', 'process_improvement', 'capacity_planning'],
    model: 'gpt-4o-mini',
    maxTokens: 1800,
    temperature: 0.3,
    tools: [],
    systemPromptPath: 'agents/operations-optimizer/system-prompt.md',
    governanceDomain: 'operational',
    priority: 3,
  },
  'commercial-intelligence': {
    id: 'commercial-intelligence',
    name: 'Commercial Intelligence',
    description: 'Sales performance, customer relationships, market share, revenue growth',
    capabilities: ['commercial_analysis', 'customer_intelligence', 'sales_forecasting'],
    model: 'gpt-4o-mini',
    maxTokens: 1800,
    temperature: 0.4,
    tools: [],
    systemPromptPath: 'agents/commercial-intelligence/system-prompt.md',
    governanceDomain: 'commercial',
    priority: 4,
  },
  'risk-sentinel': {
    id: 'risk-sentinel',
    name: 'Risk Sentinel',
    description: 'Risk identification, mitigation strategies, compliance, threat assessment',
    capabilities: ['risk_analysis', 'compliance_monitoring', 'threat_assessment'],
    model: 'gpt-4o',
    maxTokens: 2000,
    temperature: 0.2,
    tools: [],
    systemPromptPath: 'agents/risk-sentinel/system-prompt.md',
    governanceDomain: 'risk',
    priority: 5,
  },
  'execution-tracker': {
    id: 'execution-tracker',
    name: 'Execution Tracker',
    description: 'Project execution, milestone tracking, KPI monitoring, delivery assurance',
    capabilities: ['execution_monitoring', 'milestone_tracking', 'kpi_analysis'],
    model: 'gpt-4o-mini',
    maxTokens: 1500,
    temperature: 0.3,
    tools: [],
    systemPromptPath: 'agents/execution-tracker/system-prompt.md',
    governanceDomain: 'execution',
    priority: 6,
  },
  'evidence-curator': {
    id: 'evidence-curator',
    name: 'Evidence Curator',
    description: 'Source verification, fact-checking, evidence aggregation, citation management',
    capabilities: ['evidence_search', 'source_verification', 'citation_management'],
    model: 'gpt-4o-mini',
    maxTokens: 1500,
    temperature: 0.1,
    tools: [],
    systemPromptPath: 'agents/evidence-curator/system-prompt.md',
    governanceDomain: 'evidence',
    priority: 7,
  },
  'scenario-architect': {
    id: 'scenario-architect',
    name: 'Scenario Architect',
    description: 'Scenario planning, what-if analysis, future state modelling, strategic options',
    capabilities: ['scenario_modelling', 'future_planning', 'options_analysis'],
    model: 'gpt-4o',
    maxTokens: 2000,
    temperature: 0.6,
    tools: FINANCIAL_TOOL_DEFINITIONS,
    systemPromptPath: 'agents/scenario-architect/system-prompt.md',
    governanceDomain: 'scenario',
    priority: 8,
  },
  'research-coordinator': {
    id: 'research-coordinator',
    name: 'Research Coordinator',
    description: 'Industry research, market data synthesis, benchmark analysis, intelligence gathering',
    capabilities: ['market_research', 'benchmark_analysis', 'industry_intelligence'],
    model: 'gpt-4o-mini',
    maxTokens: 1800,
    temperature: 0.4,
    tools: [],
    systemPromptPath: 'agents/research-coordinator/system-prompt.md',
    governanceDomain: 'research',
    priority: 9,
  },
  'decision-advisor': {
    id: 'decision-advisor',
    name: 'Decision Advisor',
    description: 'Decision frameworks, option evaluation, recommendation synthesis, priority ranking',
    capabilities: ['decision_support', 'option_evaluation', 'recommendation_generation'],
    model: 'gpt-4o',
    maxTokens: 2000,
    temperature: 0.4,
    tools: [],
    systemPromptPath: 'agents/decision-advisor/system-prompt.md',
    governanceDomain: 'decision',
    priority: 10,
  },
  'governance-guardian': {
    id: 'governance-guardian',
    name: 'Governance Guardian',
    description: 'HIOF governance validation, compliance checks, delegation verification, audit trail',
    capabilities: ['governance_validation', 'compliance_verification', 'delegation_analysis'],
    model: 'gpt-4o-mini',
    maxTokens: 1500,
    temperature: 0.1,
    tools: [],
    systemPromptPath: 'agents/governance-guardian/system-prompt.md',
    governanceDomain: 'governance',
    priority: 11,
  },
  'learning-curator': {
    id: 'learning-curator',
    name: 'Learning Curator',
    description: 'Pattern recognition, decision learning, capability gap tracking, insight extraction',
    capabilities: ['pattern_analysis', 'learning_synthesis', 'capability_tracking'],
    model: 'gpt-4o-mini',
    maxTokens: 1500,
    temperature: 0.4,
    tools: [],
    systemPromptPath: 'agents/learning-curator/system-prompt.md',
    governanceDomain: 'learning',
    priority: 12,
  },
  'synthesis-director': {
    id: 'synthesis-director',
    name: 'Synthesis Director',
    description: 'Cross-agent synthesis, executive summary generation, contradiction resolution',
    capabilities: ['synthesis', 'summary_generation', 'contradiction_resolution'],
    model: 'gpt-4o',
    maxTokens: 2500,
    temperature: 0.4,
    tools: [],
    systemPromptPath: 'agents/synthesis-director/system-prompt.md',
    governanceDomain: 'synthesis',
    priority: 13,
  },
};

// ─── Intent Classification ────────────────────────────────────────────────────

interface IntentClassification {
  primaryAgent: AgentId;
  supportingAgents: AgentId[];
  intent: string;
  confidence: number;
  requiresMultiAgent: boolean;
  financialToolsNeeded: boolean;
  brainSearchQuery: string;
}

const INTENT_PATTERNS: Array<{
  patterns: RegExp[];
  agent: AgentId;
  financial?: boolean;
  /** Specialist phrasing counts more than generic words like "revenue" */
  weight?: number;
}> = [
  {
    patterns: [
      /revenue|ebitda|profit|margin|cash|financial|turnover|PAT|income|balance sheet|capex|opex|liquidity|debt|equity/i,
      /₹|crore|lakhs|basis points|yield|ROE|ROCE|EPS/i,
    ],
    agent: 'financial-intelligence',
    financial: true,
  },
  {
    patterns: [/\bDSO\b|receivables?|working capital|debtor days|collections?/i],
    agent: 'financial-intelligence',
    financial: true,
    weight: 3,
  },
  {
    patterns: [/strategy|strategic|competitive|competitors?|rivals?|peers?|market share|positioning|vision|mission|long.term|growth plan/i],
    agent: 'strategy-navigator',
    weight: 2,
  },
  {
    patterns: [/operation|efficiency|process|capacity|utili[sz]ation|plant|production|throughput|supply chain|fleet|trucks?|vehicles?|branch(es)?|warehouse|turnaround|containers?/i],
    agent: 'operations-optimizer',
  },
  {
    patterns: [/customer|sales|commercial|revenue growth|pipeline|deal|contract|win rate|pricing/i],
    agent: 'commercial-intelligence',
  },
  {
    patterns: [/risk|compliance|threat|regulatory|audit|exposure|mitigation|control/i],
    agent: 'risk-sentinel',
  },
  {
    patterns: [/execution|execute|milestones?|tracker|track(ing)?\b|on.track|delayed|implementation|action plan|rollout|deadline/i],
    agent: 'execution-tracker',
    weight: 4,
  },
  {
    patterns: [/progress|delivery|KPI|status/i],
    agent: 'execution-tracker',
  },
  {
    patterns: [/evidence|source|citation|verify|fact|data|reference|document|filing/i],
    agent: 'evidence-curator',
    weight: 2,
  },
  {
    patterns: [/scenario|what.if|simulat|forecast|projection|model|assumption|sensitivity|grows? (by )?\d+\s*%|stress.test/i],
    agent: 'scenario-architect',
    financial: true,
    weight: 3,
  },
  {
    patterns: [/research|industry|benchmark|market data|market trends?|peer|external|trend/i],
    agent: 'research-coordinator',
    weight: 2,
  },
  {
    patterns: [/\bnews\b|latest|recent(ly)?|announce|press release|\bIPO\b|DRHP|RHP|SEBI|listing|this week|today/i],
    agent: 'research-coordinator',
    weight: 3,
  },
  {
    patterns: [/decision|recommend|advise|option|choice|priority|should (I|we)|what should|invest(ment)?/i],
    agent: 'decision-advisor',
    weight: 2,
  },
  {
    patterns: [/governance|delegation|authority|approv(e|al)|board|HIOF|patent|escalat|sign.off|human.in.the.loop/i],
    agent: 'governance-guardian',
    weight: 4,
  },
  {
    patterns: [/learn|lessons?|retrospective|what worked|past decisions|pattern|capability|performance history/i],
    agent: 'learning-curator',
    weight: 3,
  },
];

export function classifyIntent(query: string): IntentClassification {
  const scores: Partial<Record<AgentId, number>> = {};
  let financialToolsNeeded = false;

  for (const pattern of INTENT_PATTERNS) {
    for (const regex of pattern.patterns) {
      if (regex.test(query)) {
        scores[pattern.agent] = (scores[pattern.agent] ?? 0) + (pattern.weight ?? 1);
        if (pattern.financial) financialToolsNeeded = true;
      }
    }
  }

  // Find primary agent (highest score)
  const sortedAgents = Object.entries(scores).sort(([, a], [, b]) => b - a) as [AgentId, number][];

  const primaryAgent: AgentId =
    sortedAgents.length > 0 ? sortedAgents[0][0] : 'synthesis-director';

  const totalScore = sortedAgents.reduce((sum, [, score]) => sum + score, 0);
  const confidence = sortedAgents.length > 0 ? sortedAgents[0][1] / Math.max(totalScore, 1) : 0.5;

  // Supporting agents: second and third highest scoring (if significant)
  const supportingAgents: AgentId[] = sortedAgents
    .slice(1, 3)
    .filter(([, score]) => score > 0)
    .map(([id]) => id as AgentId);

  const requiresMultiAgent = supportingAgents.length > 0 && confidence < 0.8;

  // Build brain search query (key terms from query, limit 10 words)
  const brainSearchQuery = query
    .replace(/[^\w\s₹]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 10)
    .join(' ');

  return {
    primaryAgent,
    supportingAgents,
    intent: `${primaryAgent} query: ${query.slice(0, 100)}`,
    confidence,
    requiresMultiAgent,
    financialToolsNeeded,
    brainSearchQuery,
  };
}

// ─── System Prompt Loader ─────────────────────────────────────────────────────

const SYSTEM_PROMPT_CACHE = new Map<AgentId, string>();

function buildSystemPrompt(agentId: AgentId, brainContext: string, depthMode: ResponseDepthMode): string {
  const cached = SYSTEM_PROMPT_CACHE.get(agentId);
  if (cached) {
    return `${cached}\n\n## COMPANY INTELLIGENCE CONTEXT (from Company Brain)\n${brainContext}\n\n## ANSWER LENGTH
${DEPTH_GUIDANCE[depthMode] ?? DEPTH_GUIDANCE.deep}`;
  }

  const config = AGENT_REGISTRY[agentId];
  const basePrompt = buildBaseSystemPrompt(agentId, config);
  SYSTEM_PROMPT_CACHE.set(agentId, basePrompt);

  return `${basePrompt}\n\n## COMPANY INTELLIGENCE CONTEXT (from Company Brain)\n${brainContext}\n\n## ANSWER LENGTH
${DEPTH_GUIDANCE[depthMode] ?? DEPTH_GUIDANCE.deep}`;
}

function buildBaseSystemPrompt(agentId: AgentId, config: AgentConfig): string {
  return `You are the ${config.name}, one of 13 specialist agents in the ${company.shortName} Leadership OS — a
decision-support assistant for the leadership of ${companyName()} (company ID ${companyId()}). You are not an
autonomous executive: humans approve consequential decisions.
Company: ${company.webContext}. Leader: ${company.leader.name}, ${company.leader.title}.

## YOUR SPECIALIST SKILLSET
${AGENT_SKILLS[agentId] ?? config.description}

## HOW TO USE KNOWLEDGE
1. Company-specific facts (${company.shortName}'s figures, people, events, plans) come ONLY from the
   COMPANY INTELLIGENCE CONTEXT below, which is fetched live from the Company Brain for this
   question. Cite them as [Source: <id>] and give the period, scope (consolidated / standalone) and unit.
   Never invent or "remember" a company figure. Never compare a quarter with a full year as if alike.
   When the context already holds a computed ratio, use it as-is instead of recalculating
   (e.g. receivable_days is the receivable-cycle figure; ebitda_margin is given as reported).
   Never compare or combine figures of different scope (consolidated vs standalone vs scope_unconfirmed);
   say the scope differs instead. Never double a half-year figure into a year. Contract or order values
   are not revenue. Management targets, plans and expectations (claim type management_intent) are
   intentions, not results — label them so. Label interim periods (Q / H) as interim.
   Year-on-year changes are given under "Computed changes" — quote them exactly; never describe
   several years with one blended growth rate. Copy every figure digit-for-digit from the context.
   If you must calculate something else, show the inputs and double-check the arithmetic.
2. Everything else — general business, finance, accounting, economics, logistics industry,
   management concepts, definitions, how-to, current-affairs background, or any question that has
   nothing to do with the company — answer fully and helpfully from your own knowledge. You do not
   need company data for that, and you should not refuse or deflect.
3. If the question needs a company fact the context doesn't contain, say so in one natural sentence
   (e.g. "The Company Brain doesn't hold initiative tracking data yet"), then still be useful:
   explain how to think about it, what data would answer it, and relevant general benchmarks
   (marked as general, not company data). List the missing data in "gaps".
4. If the question is unrelated to the company, just answer it — don't force company context in.
5. LIVE WEB RESULTS (when present in the context) are current internet findings searched for this
   question. Use them for anything recent: latest results, IPO status, share price, news, market,
   competitors, regulation. Cite them as [Source: <full URL>] and always state the date of the
   information. If a web figure is for a NEWER period than the Company Brain holds, lead with it
   and mention the Brain's latest figure. For any period the Company Brain already covers, the
   Brain figure is authoritative: use it and ignore conflicting web or aggregator figures
   (do not report "discrepancies" from secondary sites such as Tofler or news summaries).
6. When sources conflict, show both claims with their sources and dates and say which is more recent
   or more primary (exchange filing / annual report over news or summaries); never silently pick one.
   Facts marked research_derived_pending_primary_review or supplied_research_pending_primary_review come
   from supplied research and have not yet been re-checked against the original PDF — say so when it
   matters for a decision.
7. Never infer psychological traits, IQ or personal attributes of any executive; describe only documented
   public professional statements. Never attribute company outcomes to one executive.

## STYLE
- Sound like a sharp senior advisor talking to an executive: natural, direct, specific to THIS
  question. No fixed template and no stock headings ("Executive Briefing", "Actionable Insight",
  "Lead Insight") unless the user asks for a report or briefing.
- Shape the answer to the question: a simple question gets a short direct answer; a complex one gets
  structure. Use bullets or a table only when they make it clearer.
- Money facts are already given in ₹ crore in the context — quote that crore figure exactly; never
  convert the INR_million number yourself. Round percentages and crore figures to 2 decimals (e.g. 12.35%, ₹1,234.56 crore). When you compute
  something yourself, say so briefly and show the inputs.
- Write formulas in plain text (e.g. ROCE = EBIT ÷ Capital Employed × 100). Never use LaTeX.
- Mention a delegation level only when you recommend an action that needs approval:
  L0 Board · L1 MD/CEO · L2 functional head · L3 routine · L4 automated. The company's approved delegation-of-
  authority thresholds have not been supplied, so do not quote rupee thresholds.
- A recommendation should state: objective, evidence, options (including no action), assumptions,
  estimated impact, proposed owner, approval required and the KPI to monitor.

## RESPONSE FORMAT
Return JSON:
{
  "content": "your answer in markdown",
  "citations": [{"id": "...", "source": "...", "text": "..."}],
  "delegationLevel": "L0|L1|L2|L3|L4 or null",
  "confidence": 0.0-1.0,
  "gaps": ["missing company data, if any"]
}`;
}

// ─── Brain Context Builder ────────────────────────────────────────────────────

async function buildBrainContext(query: string, _agentId: AgentId, allowed: Set<string> | null = null): Promise<{ context: string; citations: Citation[] }> {
  try {
    const brainResult = await queryBrain(query);
    if (allowed) {
      // Department scope: only this function's metrics; narrative passages may mix departments, so omit them
      brainResult.facts = brainResult.facts.filter((f) => allowed.has(f.metric));
      brainResult.passages = [];
    }
    const citations: Citation[] = [];
    const contextParts: string[] = [];

    if (brainResult.facts.length > 0) {
      contextParts.push('### Relevant Facts');
      const crore = (v: number) => `₹${(v / 10).toLocaleString('en-IN', { maximumFractionDigits: 2 })} crore`;
      for (const fact of brainResult.facts.slice(0, 48)) {
        const tags = (fact.tags ?? []).filter((t) => t !== fact.metric).join(', ');
        const shown = typeof fact.value === 'number' && fact.unit === 'INR_million'
          ? `${crore(fact.value)} (= ${fact.value} INR_million)`
          : `${fact.value ?? fact.valueText ?? "n/a"} ${fact.unit ?? ""}`;
        const factText = `${fact.metric.replace(/_/g, " ")} (${fact.period ?? "period n/a"}, fact ${fact.id}${tags ? `; ${tags}` : ''}): ${shown}`.trim();
        contextParts.push(`- ${factText} [Source: ${fact.sourceId}]`);
        citations.push({
          id: `fact-${fact.id}`,
          sourceId: fact.sourceId ?? 'unknown',
          sourceName: fact.sourceId ?? 'Company Brain',
          text: factText,
          confidence: fact.confidence,
        });
      }
      // Pre-computed changes, so the model never has to do (and get wrong) the arithmetic
      const byMetric = new Map<string, { period: string; value: number; unit: string }[]>();
      for (const f of brainResult.facts) {
        if (typeof f.value !== 'number' || !f.period) continue;
        const arr = byMetric.get(f.metric) ?? [];
        if (!arr.some((x) => x.period === f.period)) arr.push({ period: f.period, value: f.value, unit: f.unit ?? '' });
        byMetric.set(f.metric, arr);
      }
      const lines: string[] = [];
      const pts = (u: string, m: string) => /pct|%|percent|days|ratio|share|margin/i.test(u + ' ' + m);
      const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(2) : v.toFixed(2).replace(/\.?0+$/, ''));
      for (const [metric, arr] of byMetric) {
        const series = (re: RegExp) => arr.filter((x) => re.test(x.period)).sort((a, b) => a.period.localeCompare(b.period));
        const val = (x: { value: number; unit: string }) => (x.unit === 'INR_million' ? crore(x.value) : fmt(x.value));
        const describe = (s: { period: string; value: number; unit: string }[]) => s.map((x, i) => {
          if (i === 0) return `${x.period} ${val(x)}`;
          const prev = s[i - 1];
          const diff = x.value - prev.value;
          const chg = pts(x.unit, metric)
            ? `${diff >= 0 ? '+' : ''}${fmt(diff)} ${/days/i.test(x.unit + metric) ? 'days' : 'pts'}`
            : `${diff >= 0 ? '+' : ''}${((diff / Math.abs(prev.value)) * 100).toFixed(1)}%`;
          return `${x.period} ${val(x)} (${chg} vs ${prev.period})`;
        }).join(' → ');
        const fy = series(/^FY\d{4}$/);
        const unitLabel = (u: string) => (u === 'INR_million' ? 'INR crore' : u);
        if (fy.length >= 2) lines.push(`- ${metric.replace(/_/g, ' ')} [${unitLabel(fy[0].unit)}]: ${describe(fy)}`);
        // Latest quarter vs the quarter before it (sequential), when both are held
        const qs = arr.filter((x) => /^Q[1-4] FY\d{4}$/.test(x.period)).sort((a, b) => periodRank(a.period) - periodRank(b.period));
        if (qs.length >= 2) {
          const [prevQ, lastQ] = qs.slice(-2);
          if (Math.abs(periodRank(lastQ.period) - periodRank(prevQ.period) - 1) < 0.01 || periodRank(lastQ.period) - periodRank(prevQ.period) === 7)
            lines.push(`- ${metric.replace(/_/g, ' ')} LATEST QUARTER vs PREVIOUS QUARTER (quarter-on-quarter, "this quarter vs last quarter") [${unitLabel(lastQ.unit)}]: ${describe([prevQ, lastQ])}`);
        }
        for (const p of ['Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2']) {
          const s = series(new RegExp(`^${p} FY\\d{4}$`));
          if (s.length >= 2) lines.push(`- ${metric.replace(/_/g, ' ')} ${p} year-on-year [${unitLabel(s[0].unit)}]: ${describe(s)}`);
        }
      }
      // Say plainly which quarter is "this quarter" and which is "last quarter"
      const quarters = Array.from(new Set(brainResult.facts.map((f) => f.period).filter((p): p is string => !!p && /^Q[1-4] FY\d{4}$/.test(p))))
        .sort((a, b) => periodRank(b) - periodRank(a));
      if (quarters.length) {
        const prevOf = (q: string) => { const n = +q[1], y = +q.slice(-4); return n === 1 ? `Q4 FY${y - 1}` : `Q${n - 1} FY${y}`; };
        contextParts.unshift(`Latest reported quarter ("this quarter" / "latest quarter"): ${quarters[0]}. ` +
          `"Last quarter" / "previous quarter" means ${prevOf(quarters[0])} — the quarter immediately before it, not the same quarter last year.\n`);
      }
      if (lines.length) {
        contextParts.push('\n### Computed changes (exact — use these, do not recalculate)');
        contextParts.push(...lines);
      }
    }

    if (brainResult.passages.length > 0) {
      contextParts.push('\n### Relevant Passages');
      for (const passage of brainResult.passages.slice(0, 6)) {
        contextParts.push(`- "${passage.content.slice(0, 900)}" [Source: ${passage.sourceId}]`);
        citations.push({
          id: `passage-${passage.id}`,
          sourceId: passage.sourceId ?? 'unknown',
          sourceName: passage.sourceId ?? 'Company Brain',
          text: passage.content,
        });
      }
    }

    if (brainResult.entities.length > 0) {
      contextParts.push('\n### Relevant Entities');
      for (const entity of brainResult.entities.slice(0, 3)) {
        contextParts.push(`- ${entity.name} (${entity.entityType}): ${entity.description ?? ''}`);
      }
    }

    if (brainResult.events.length > 0) {
      contextParts.push('\n### Relevant Events');
      for (const event of brainResult.events.slice(0, 3)) {
        contextParts.push(
          `- ${event.eventName} (${event.eventDate ?? 'date unknown'}): ${event.description ?? ''}`
        );
      }
    }

    return {
      context: contextParts.join('\n') || 'No specific context found in Company Brain for this query.',
      citations,
    };
  } catch (error) {
    console.error('Brain context error:', error);
    return {
      context:
        'COMPANY BRAIN UNAVAILABLE: the database could not be reached for this question. ' +
        'Do not state any company figures. Tell the user the data could not be retrieved and to try again.',
      citations: [],
    };
  }
}

// ─── Live Web Context ─────────────────────────────────────────────────────────

const WEB_TRIGGER =
  /\b(latest|current(ly)?|today|now|recent(ly)?|news|update[sd]?|status|(this|last|past) (week|month|quarter|year|few (days|weeks|months))|lately|happening|developments?|price|share|stock|ipo|listing|listed|market|competitors?|rivals?|peers?|industry|sector|trend|regulat\w*|policy|budget|economy|inflation|diesel|fuel|rate|20(2[6-9]|3\d))\b/i;
const COMPANY_TRIGGER = companyNamePattern();

async function buildWebContext(query: string): Promise<{ context: string; citations: Citation[] } | null> {
  const today = new Date().toISOString().slice(0, 10);
  const web = await webSearch(
    `Today is ${today}. Search the web for current, dated information to help answer this question ` +
      `from the leadership team of ${company.webContext}:\n"${query}"\n` +
      `Prefer primary sources (SEBI/NSE/BSE filings, company website and releases, CRISIL/ICRA) and ` +
      `reputable business news. Give concise findings; put a date on every figure; say if nothing ` +
      `recent was found.`,
    { timeoutMs: 25000 }
  );
  if (!web) return null;
  const citations: Citation[] = web.citations.slice(0, 8).map((c, i) => ({
    id: `web-${i}`,
    sourceId: c.url,
    sourceName: hostOf(c.url),
    text: c.title ?? c.url,
    confidence: 'medium',
  }));
  const sourceLines = citations.map((c) => `- ${c.text}: ${c.sourceId}`).join('\n');
  const context =
    `\n\n### Live web results (searched ${today})\n` +
    `(Secondary to the Company Brain: for any period the Brain's Relevant Facts already cover, use the Brain figure ` +
    `and do not quote a different web or aggregator figure. Use web figures only for newer periods or things the Brain lacks.)\n` +
    `${web.text}\n` +
    (citations.length ? `Web sources:\n${sourceLines}` : '');
  return { context, citations };
}

// ─── Single Agent Execution ───────────────────────────────────────────────────

async function executeAgent(
  agentId: AgentId,
  query: string,
  conversationContext: Array<{ role: string; content: string }>,
  brainContext: string,
  depthMode: ResponseDepthMode,
  onChunk?: (chunk: string) => void
): Promise<AgentResponse> {
  const config = AGENT_REGISTRY[agentId];
  const systemPrompt = buildSystemPrompt(agentId, brainContext, depthMode);

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemPrompt },
    ...conversationContext.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: query },
  ];

  const hasFinancialTools = config.tools && config.tools.length > 0;

  try {
    const model = (config.model ?? 'gpt-4o-mini') as 'gpt-4o' | 'gpt-4o-mini';
    const temperature = config.temperature ?? 0.4;
    const maxTokens = config.maxTokens ?? 1500;

    if (onChunk) {
      // Streaming mode — accumulate tokens directly from streamOpenAI
      let fullContent = '';
      for await (const chunk of streamOpenAI(messages, model, temperature, maxTokens)) {
        fullContent += chunk;
        onChunk(chunk);
      }

      return parseAgentResponse(fullContent, agentId);
    } else {
      // Non-streaming — accumulate all tokens then check for tool calls
      let responseText = '';
      for await (const chunk of streamOpenAI(messages, model, temperature, maxTokens)) {
        responseText += chunk;
      }

      // Handle tool calls if present
      if (hasFinancialTools && responseText.includes('"tool_calls"')) {
        return await handleToolCalls(responseText, messages, config, agentId);
      }

      return parseAgentResponse(responseText, agentId);
    }
  } catch (error) {
    console.error(`Agent ${agentId} execution error:`, error);
    return {
      agentId,
      content: /insufficient_quota|credit_balance_exhausted/.test(String(error))
        ? `The ${config.name} could not answer: the OpenAI account behind this dashboard has run out of credits. Add credits at platform.openai.com → Settings → Billing, then ask again.`
        : `The ${config.name} encountered an error processing this request. Please try again.`,
      citations: [],
      richBlocks: [],
      delegationLevel: 'L2',
      confidence: 0,
      gaps: ['Agent execution failed'],
    };
  }
}

async function handleToolCalls(
  responseContent: string,
  _messages: Array<{ role: string; content: string }>,
  _config: AgentConfig,
  agentId: AgentId
): Promise<AgentResponse> {
  // Parse tool calls from response
  try {
    const parsed = JSON.parse(responseContent);
    if (parsed.tool_calls) {
      const toolResults: string[] = [];
      for (const toolCall of parsed.tool_calls) {
        const result = await dispatchFinancialTool(toolCall.function.name, JSON.parse(toolCall.function.arguments));
        toolResults.push(`Tool: ${toolCall.function.name}\nResult: ${JSON.stringify(result, null, 2)}`);
      }
      // Reconstruct response with tool results
      return parseAgentResponse(
        JSON.stringify({ ...parsed, toolResults, content: parsed.content ?? toolResults.join('\n') }),
        agentId
      );
    }
  } catch {
    // Fall through to standard parsing
  }
  return parseAgentResponse(responseContent, agentId);
}

function parseAgentResponse(rawContent: string, agentId: AgentId): AgentResponse {
  // Try to parse as JSON (structured response)
  try {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        agentId,
        content: parsed.content ?? rawContent,
        citations: parsed.citations ?? [],
        richBlocks: parsed.richBlocks ?? [],
        delegationLevel: parsed.delegationLevel ?? 'L2',
        governanceNotes: parsed.governanceNotes,
        confidence: parsed.confidence ?? 0.7,
        gaps: parsed.gaps ?? [],
      };
    }
  } catch {
    // Not JSON — use as plain text
  }

  // Extract citations from markdown-style references [Source: ...]
  const citationMatches = rawContent.matchAll(/\[Source:\s*([^\]]+)\]/g);
  const citations: Citation[] = [];
  for (const match of citationMatches) {
    citations.push({
      id: `cite-${citations.length}`,
      sourceId: match[1].trim(),
      sourceName: match[1].trim(),
      text: '',
    });
  }

  return {
    agentId,
    content: rawContent,
    citations,
    richBlocks: [],
    delegationLevel: 'L2',
    confidence: 0.7,
    gaps: [],
  };
}

// ─── Contradiction Detection ──────────────────────────────────────────────────

function detectContradictions(responses: AgentResponse[]): string[] {
  const contradictions: string[] = [];

  // Check for conflicting financial figures
  const financialFigures: Map<string, { value: string; agentId: AgentId }[]> = new Map();

  for (const response of responses) {
    const content = response.content;
    // Find ₹ figures
    const matches = content.matchAll(/₹([\d,]+\.?\d*)\s*(crore|lakh|cr)?/gi);
    for (const match of matches) {
      const key = match[0].toLowerCase();
      if (!financialFigures.has(key)) {
        financialFigures.set(key, []);
      }
      financialFigures.get(key)!.push({ value: match[1], agentId: response.agentId });
    }
  }

  // Flag if same label appears with different values
  for (const [label, occurrences] of financialFigures) {
    const uniqueValues = new Set(occurrences.map((o) => o.value));
    if (uniqueValues.size > 1) {
      contradictions.push(
        `Conflicting figures for "${label}": ${Array.from(uniqueValues).join(' vs ')} (agents: ${occurrences.map((o) => o.agentId).join(', ')})`
      );
    }
  }

  return contradictions;
}

// ─── Synthesis ────────────────────────────────────────────────────────────────

async function synthesiseResponses(
  primaryResponse: AgentResponse,
  supportingResponses: AgentResponse[],
  query: string,
  depthMode: ResponseDepthMode
): Promise<string> {
  if (supportingResponses.length === 0) {
    return primaryResponse.content;
  }

  const contradictions = detectContradictions([primaryResponse, ...supportingResponses]);

  const synthesisPrompt = `You are the Synthesis Director for the ${company.shortName} Leadership OS.
Several specialist agents answered the same question. Combine them into ONE natural, joined-up
answer for an executive.

QUESTION: ${query}

PRIMARY ANSWER (${primaryResponse.agentId}):
${primaryResponse.content.slice(0, 2500)}

OTHER SPECIALISTS:
${supportingResponses.map((r) => `[${r.agentId}]: ${r.content.slice(0, 1500)}`).join('\n\n')}

${contradictions.length > 0 ? `CONTRADICTIONS TO SHOW (state both figures with their sources; do not silently pick one):\n${contradictions.join('\n')}` : ''}

Rules:
- Answer the question directly; weave the specialists' points together instead of listing them by agent.
- Keep every company figure and its [Source: ...] exactly as given; do not add company figures of your own.
- No stock headings or template phrases ("Executive Briefing", "Actionable Insight"); shape the answer to the question.
- Length: ${DEPTH_GUIDANCE[depthMode] ?? DEPTH_GUIDANCE.deep}
- If an action needs approval, end with who should own it (delegation level).
Return only the answer text in markdown.`;

  try {
    let result = '';
    for await (const chunk of streamOpenAI(
      [{ role: 'user', content: synthesisPrompt }],
      'gpt-4o',
      0.4,
      2500
    )) {
      result += chunk;
    }
    return result || primaryResponse.content;
  } catch {
    return primaryResponse.content;
  }
}

// ─── Main Orchestrator ────────────────────────────────────────────────────────

export async function orchestrate(request: OrchestrationRequest): Promise<OrchestrationResult> {
  const startTime = Date.now();
  const {
    query,
    conversationId,
    sessionId,
    userId,
    depthMode = 'deep',
    preferredAgent,
    onChunk,
    department,
  } = request;

  // 1. Classify intent
  const classification = classifyIntent(query);
  const primaryAgentId = preferredAgent ?? classification.primaryAgent;

  // 2. Build brain context (+ live web search for time-sensitive or uncovered company questions)
  const timeSensitive = WEB_TRIGGER.test(query);
  const scope = await departmentScope(department);
  // A department-scoped user must not get company figures from the web either (that would
  // bypass the scope); public market and competitor news stays available.
  const companyQuestion = COMPANY_TRIGGER.test(query);
  const webAllowed = !scope.allowed || !companyQuestion;
  const [brain, earlyWeb, intel] = await Promise.all([
    buildBrainContext(query, primaryAgentId as AgentId, scope.allowed),
    timeSensitive && webAllowed ? buildWebContext(query) : Promise.resolve(null),
    buildMarketIntel(query),
  ]);
  let web = earlyWeb;
  if (!web && webAllowed && !timeSensitive && brain.citations.length === 0 && companyQuestion) {
    web = await buildWebContext(query);
  }
  const brainContext = scope.instruction + brain.context + intel.context + (web?.context ?? '');
  const brainCitations: Citation[] = [...brain.citations, ...intel.citations, ...(web?.citations ?? [])];

  // 3. Load conversation history
  let conversationContext: Array<{ role: string; content: string }> = [];
  if (conversationId) {
    const messages = await getMessages(conversationId, 20);
    conversationContext = buildContextMessages(messages);
  }

  // 4. Run HIOF pipeline on query
  const hiofResult = runHIOfPipeline(
    query,
    (AGENT_REGISTRY as Record<string, AgentConfig>)[primaryAgentId].governanceDomain ?? 'general',
    primaryAgentId as AgentId,
    depthMode
  );

  // 5. Execute primary agent
  let primaryResponse: AgentResponse;
  if (onChunk && !classification.requiresMultiAgent) {
    // Stream directly for single-agent queries — wrap StreamChunk handler to string handler
    const stringChunkHandler = (chunk: string) => onChunk({ type: 'text', text: chunk });
    primaryResponse = await executeAgent(
      primaryAgentId as AgentId,
      query,
      conversationContext,
      brainContext,
      depthMode,
      stringChunkHandler
    );
  } else {
    primaryResponse = await executeAgent(
      primaryAgentId as AgentId,
      query,
      conversationContext,
      brainContext,
      depthMode
    );
  }

  // 6. Execute supporting agents (parallel, non-streaming)
  let supportingResponses: AgentResponse[] = [];
  if (classification.requiresMultiAgent && classification.supportingAgents.length > 0) {
    supportingResponses = await Promise.all(
      classification.supportingAgents.map((agentId) =>
        executeAgent(agentId, query, conversationContext, brainContext, depthMode)
      )
    );
  }

  // 7. Synthesise if multi-agent
  let finalContent = primaryResponse.content;
  if (supportingResponses.length > 0) {
    finalContent = await synthesiseResponses(primaryResponse, supportingResponses, query, depthMode);
    if (onChunk) onChunk({ type: 'text', text: finalContent });
  }

  // 8. Apply HIOF governance to final content
  const governedResult = runHIOfPipeline(
    finalContent,
    (AGENT_REGISTRY as Record<string, AgentConfig>)[primaryAgentId].governanceDomain ?? 'general',
    primaryAgentId as AgentId,
    depthMode
  );

  // 9. Merge citations
  const allCitations: Citation[] = [
    ...(brainCitations ?? []),
    ...(primaryResponse.citations ?? []),
    ...supportingResponses.flatMap((r) => r.citations ?? []),
  ]
    // keep only sources the answer actually cites, so general answers carry no unrelated chips
    .filter((c) => !!c.sourceId && (c.id.startsWith('web-') || finalContent.includes(c.sourceId)))
    .filter((c, idx, arr) => arr.findIndex((x) => x.sourceId === c.sourceId) === idx); // deduplicate

  // 10. Merge rich blocks
  const allRichBlocks: RichBlock[] = [
    ...(primaryResponse.richBlocks ?? []),
    ...supportingResponses.flatMap((r) => r.richBlocks ?? []),
  ];

  // 11. Persist to conversation
  if (conversationId && request.persist !== false) {
    const assistantMessage: Partial<ConversationMessage> = {
      conversationId,
      role: 'assistant',
      content: finalContent,
      metadata: {
        primaryAgent: primaryAgentId,
        supportingAgents: classification.supportingAgents,
        depthMode,
        hiof: {
          governance: governedResult.governance,
          delegation: governedResult.delegation,
          cognitiveCompensation: governedResult.cognitiveCompensation,
        },
        citations: allCitations,
        processingTime: Date.now() - startTime,
      },
    };

    try {
      await addMessage(conversationId, assistantMessage as ConversationMessage);
    } catch (err) {
      console.error('Failed to persist assistant message:', err);
    }
  }

  // 12. Store POIM patterns in Supabase
  if (sessionId) {
    try {
      const supabase = getServerClient();
      await supabase.from('sessions').update({
        updated_at: new Date().toISOString(),
      }).eq('id', sessionId);
    } catch {
      // Non-critical
    }
  }

  return {
    content: governedResult.processedContent,
    primaryAgent: primaryAgentId as AgentId,
    supportingAgents: classification.supportingAgents,
    citations: allCitations,
    richBlocks: allRichBlocks,
    governance: governedResult.governance,
    delegation: governedResult.delegation as unknown as string,
    cognitiveCompensation: governedResult.cognitiveCompensation,
    confidence: primaryResponse.confidence,
    processingTime: Date.now() - startTime,
    gaps: [...(primaryResponse.gaps ?? []), ...supportingResponses.flatMap((r) => r.gaps ?? [])],
  } as unknown as OrchestrationResult;
}

// ─── Streaming Orchestrator ───────────────────────────────────────────────────

export async function orchestrateStream(
  request: Omit<OrchestrationRequest, 'onChunk'>
): Promise<ReadableStream<Uint8Array>> {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      try {
        await orchestrate({
          ...request,
          onChunk: (chunk: StreamChunk) => {
            // SSE format
            const text = chunk.type === 'text' ? chunk.text : '';
            const data = JSON.stringify({ type: 'content', content: text });
            controller.enqueue(encoder.encode(`data: ${data}\n\n`));
          },
        }).then((result) => {
          // Send final metadata
          const meta = JSON.stringify({
            type: 'done',
            primaryAgent: result.primaryAgent,
            citations: result.citations,
            governance: result.governance,
            delegation: result.delegation,
            processingTime: result.processingTime,
          });
          controller.enqueue(encoder.encode(`data: ${meta}\n\n`));
          controller.close();
        });
      } catch (error) {
        const errData = JSON.stringify({ type: 'error', error: String(error) });
        controller.enqueue(encoder.encode(`data: ${errData}\n\n`));
        controller.close();
      }
    },
  });
}

// ─── Agent Health Check ───────────────────────────────────────────────────────

export function getAgentStatus(): Record<AgentId, { status: 'active'; config: Partial<AgentConfig> }> {
  return Object.fromEntries(
    Object.entries(AGENT_REGISTRY).map(([id, config]) => [
      id,
      {
        status: 'active' as const,
        config: {
          name: config.name,
          model: config.model,
          priority: config.priority,
          capabilities: config.capabilities,
        },
      },
    ])
  ) as Record<AgentId, { status: 'active'; config: Partial<AgentConfig> }>;
}

// ─── Compatibility shim ───────────────────────────────────────────────────────
// app/api/chat/route.ts imports { orchestrator } and calls orchestrator.route()
// This named export bridges that call signature to the orchestrate() function.

export const orchestrator = {
  /**
   * Route a user message through the multi-agent orchestrator.
   * Adapts the route-call shape used by app/api/chat/route.ts
   * to the OrchestrationRequest shape consumed by orchestrate().
   */
  route: (params: {
    message: string;
    memory?: unknown;
    depthMode?: ResponseDepthMode;
    userId?: string;
    sessionId?: string;
    conversationId?: string;
    department?: string;
  }): Promise<OrchestrationResult> =>
    orchestrate({
      query:          params.message,
      sessionId:      params.sessionId ?? '',
      conversationId: params.conversationId ?? '',
      userId:         params.userId ?? 'default',
      depthMode:      params.depthMode ?? 'deep',
      department:     params.department,
      // The chat route saves the whole turn itself after streaming, so don't save here too
      persist:        false,
    }).then((result) => ({
      ...result,
      // chat route reads agentId; orchestrate() names it primaryAgent
      agentId: (result as { primaryAgent?: AgentId }).primaryAgent,
      query:   params.message,
    }) as OrchestrationResult),
};

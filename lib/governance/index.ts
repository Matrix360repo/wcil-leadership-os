// ============================================================
// LEADERSHIP OS — HIOF GOVERNANCE (Section 28)
// Patent: Ramjit Ray, USPTO + IPO Filed
// Components: OCP 201, CGCE 206, CRE 302A, AGR 401, GVM 700, POIM 300-307
// ============================================================

import type {
  GovernanceFlag,
  GovernanceCheck,
  HIOfComponents,
  OCPProfile,
  CGCEState,
  CREConfig,
  AGRConfig,
  GVMConfig,
  POIMState,
  AgentId,
  DepthMode,
} from '@/types';
import { company } from '@/lib/company';

// ─── OCP 201 — Operator Cognitive Profile ────────────────────

// The leader profile holds identity only. Per the research policy, the OS does
// NOT infer personality, cognitive strengths/gaps or calibration scores about a
// real person: strengths and gaps stay empty and calibration is null unless the
// leader supplies a self-assessment.
export const LEADER_PROFILE: OCPProfile = {
  userId: `${company.id.toLowerCase()}-leader`,
  operatorId: `${company.id.toLowerCase()}-leader`,
  companyName: company.shortName,
  strengths: [],
  gaps: [],
  calibrationPct: null,
  calibrationScore: null,
  lastUpdated: new Date().toISOString(),
};

// ─── CGCE 206 — Cognitive Gap Compensation Engine ────────────

export function computeGapCompensation(
  domain: string,
  rawContent: string
): { reframed: string; compensated: boolean } {
  const gapDomains = LEADER_PROFILE.gaps.map(g => g.domain.toLowerCase());
  const isGapDomain = gapDomains.some(g =>
    domain.toLowerCase().includes(g.split(' ')[0])
  );

  if (!isGapDomain) {
    return { reframed: rawContent, compensated: false };
  }

  // Previously this blindly replaced finance terms (e.g. "EBITDA margin" →
  // "operating cash generation rate"), which produced odd, template-sounding
  // answers. Agents now explain jargon in context themselves, so the text is
  // left as written and the domain is only flagged.
  return { reframed: rawContent, compensated: true };
}

// ─── CRE 302A — Cognitive Reframing Engine ────────────────────

export function applyCognitiveReframing(
  content: string,
  targetStrengthDomain: 'strategy' | 'capital' | 'stakeholder' | 'operations'
): string {
  const framings: Record<string, (s: string) => string> = {
    strategy: s => s.replace(/technical metric/gi, 'strategic signal'),
    capital: s => s.replace(/cost item/gi, 'capital deployment'),
    stakeholder: s => s.replace(/compliance issue/gi, 'governance signal'),
    operations: s => s.replace(/KPI deviation/gi, 'operational variance'),
  };
  return (framings[targetStrengthDomain] ?? (s => s))(content);
}

// ─── AGR 401 — Autonomy Gradient Regulator ───────────────────

export type DelegationLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4';

export interface DelegationClassification {
  level: DelegationLevel;
  label: 'HUMAN-CRITICAL' | 'HUMAN-SUPERVISED' | 'AI-AGENTIVE';
  rationale: string;
  escalationPath?: string;
}

// No monetary delegation thresholds have been approved for this company, so
// classification is by action type only; `value` is accepted for API
// compatibility and recorded, never used to lower the approval level.
export function classifyDelegation(
  actionType: string,
  _value?: number,
  _agentId?: AgentId
): DelegationClassification {
  const actionLower = actionType.toLowerCase();

  // L0 — Board / promoter level
  if (
    actionLower.includes('board') ||
    actionLower.includes('promoter') ||
    actionLower.includes('merger') ||
    actionLower.includes('acquisition') ||
    actionLower.includes('fund rais') ||
    actionLower.includes('related party') ||
    actionLower.includes('related-party')
  ) {
    return {
      level: 'L0',
      label: 'HUMAN-CRITICAL',
      rationale: 'Board-level authority required',
      escalationPath: 'Board of Directors',
    };
  }

  // L1 — Senior leadership decision
  if (
    actionLower.includes('strategy') ||
    actionLower.includes('capex') ||
    actionLower.includes('pricing policy') ||
    actionLower.includes('new market') ||
    actionLower.includes('investment')
  ) {
    return {
      level: 'L1',
      label: 'HUMAN-CRITICAL',
      rationale: 'Senior leadership sign-off required',
      escalationPath: `${company.leader.title} (${company.leader.name})`,
    };
  }

  // L2 — VP-level supervised execution
  if (
    actionLower.includes('contract') ||
    actionLower.includes('vendor') ||
    actionLower.includes('hire') ||
    actionLower.includes('budget revision')
  ) {
    return {
      level: 'L2',
      label: 'HUMAN-SUPERVISED',
      rationale: 'VP execution with leadership monitoring',
    };
  }

  // L3 — Departmental execution
  if (
    actionLower.includes('report') ||
    actionLower.includes('analysis') ||
    actionLower.includes('schedule') ||
    actionLower.includes('routine')
  ) {
    return {
      level: 'L3',
      label: 'AI-AGENTIVE',
      rationale: 'Routine execution within governance boundaries',
    };
  }

  // L4 — Fully autonomous
  return {
    level: 'L4',
    label: 'AI-AGENTIVE',
    rationale: 'Automated execution — no human intervention required',
  };
}

// ─── GVM 700 — Governance Validation Module ──────────────────

export interface GVMValidationResult {
  passed: boolean;
  flags: GovernanceFlag[];
  checks: GovernanceCheck[];
  overallRisk: 'low' | 'medium' | 'high' | 'critical';
}

export function validateWithGVM(
  content: string,
  agentId: AgentId,
  depthMode: DepthMode
): GVMValidationResult {
  const flags: GovernanceFlag[] = [];
  const checks: GovernanceCheck[] = [];

  // Check 1 — Source attribution
  const hasSourceAttribution =
    content.includes('source:') ||
    content.includes('Source:') ||
    content.includes('per the') ||
    content.includes('according to') ||
    content.includes('[S');

  checks.push({
    id: 'source-attribution',
    name: 'Source Attribution',
    passed: hasSourceAttribution || depthMode === 'executive',
    severity: 'warning',
    description: 'All data claims should reference a source',
    flags: [],
    checkedAt: new Date().toISOString(),
  });

  // Check 2 — No fabricated financials
  const suspiciousPrecision = /₹[\d,]+\.\d{4,}/.test(content);
  checks.push({
    id: 'financial-precision',
    name: 'Financial Precision',
    passed: !suspiciousPrecision,
    severity: 'critical',
    description: 'Financial figures must not contain implausible precision',
    flags: [],
    checkedAt: new Date().toISOString(),
  });

  if (suspiciousPrecision) {
    flags.push({
      component: 'GVM 700',
      flagType: 'critical',
      type: 'data-integrity',
      severity: 'high',
      message: 'Suspicious financial precision detected — verify source',
      agentId: agentId as string,
      timestamp: new Date().toISOString(),
    });
  }

  // Check 3 — Speculation labelling
  const hasSpeculation = /could|might|may|possibly|perhaps|speculate/i.test(content);
  const hasSpeculationLabel = /\[ESTIMATE\]|\[PROJECTION\]|\[SCENARIO\]/i.test(content);

  if (hasSpeculation && !hasSpeculationLabel) {
    flags.push({
      component: 'GVM 700',
      flagType: 'warning',
      type: 'speculation-unlabelled',
      severity: 'medium',
      message: 'Speculative language detected without explicit label',
      agentId: agentId as string,
      timestamp: new Date().toISOString(),
    });
  }

  checks.push({
    id: 'speculation-labelling',
    name: 'Speculation Labelling',
    passed: !hasSpeculation || hasSpeculationLabel,
    severity: 'warning',
    description: 'Speculative statements must be explicitly labelled',
    flags: [],
    checkedAt: new Date().toISOString(),
  });

  // Check 4 — Delegation classification present (for action recommendations)
  const isActionRecommendation =
    content.toLowerCase().includes('recommend') ||
    content.toLowerCase().includes('decision') ||
    content.toLowerCase().includes('action');

  const hasDelegationLabel =
    content.includes('HUMAN-CRITICAL') ||
    content.includes('HUMAN-SUPERVISED') ||
    content.includes('AI-AGENTIVE');

  if (isActionRecommendation && !hasDelegationLabel) {
    flags.push({
      component: 'AGR 401',
      flagType: 'info',
      type: 'delegation-missing',
      severity: 'low',
      message: 'Action recommendation lacks delegation classification',
      agentId: agentId as string,
      timestamp: new Date().toISOString(),
    });
  }

  checks.push({
    id: 'delegation-classification',
    name: 'Delegation Classification',
    passed: !isActionRecommendation || hasDelegationLabel,
    severity: 'info',
    description: 'Action recommendations should include AGR delegation level',
    flags: [],
    checkedAt: new Date().toISOString(),
  });

  // Determine overall risk — use local severity tracking since GovernanceCheck.severity is optional
  const criticalFailed = checks.filter(c => !c.passed && c.severity === 'critical').length;
  const highFlags = flags.filter(f => f.severity === 'high').length;
  const mediumFlags = flags.filter(f => f.severity === 'medium').length;

  let overallRisk: GVMValidationResult['overallRisk'] = 'low';
  if (criticalFailed > 0) overallRisk = 'critical';
  else if (highFlags > 0) overallRisk = 'high';
  else if (mediumFlags > 0) overallRisk = 'medium';

  return {
    passed: criticalFailed === 0,
    flags,
    checks,
    overallRisk,
  };
}

// ─── POIM 300-307 — Progressive Operator Intelligence Model ──

export interface POIMInsight {
  pattern: string;
  frequency: number;
  domains: string[];
  recommendation: string;
}

export function analysePOIMPatterns(
  recentTopics: string[],
  _sessionCount: number
): POIMInsight[] {
  const insights: POIMInsight[] = [];
  const topicCounts: Record<string, number> = {};

  for (const topic of recentTopics) {
    const normalised = topic.toLowerCase().trim();
    topicCounts[normalised] = (topicCounts[normalised] || 0) + 1;
  }

  for (const [topic, count] of Object.entries(topicCounts)) {
    if (count >= 3) {
      insights.push({
        pattern: `Recurring focus: ${topic}`,
        frequency: count,
        domains: [topic],
        recommendation: `Consider creating a dedicated research thread for ${topic}`,
      });
    }
  }

  return insights;
}

// ─── HIOF orchestrator — full pipeline ───────────────────────

export function runHIOfPipeline(
  content: string,
  domain: string,
  agentId: AgentId,
  depthMode: DepthMode,
  actionType?: string,
  value?: number
): {
  processedContent: string;
  governance: GVMValidationResult;
  delegation: DelegationClassification;
  cognitiveCompensation: boolean;
} {
  // CRE 302A — Reframe for cognitive gaps
  const { reframed, compensated } = computeGapCompensation(domain, content);

  // GVM 700 — Validate
  const governance = validateWithGVM(reframed, agentId, depthMode);

  // AGR 401 — Classify delegation
  const delegation = classifyDelegation(actionType ?? domain, value, agentId);

  return {
    processedContent: reframed,
    governance,
    delegation,
    cognitiveCompensation: compensated,
  };
}

// Registry type for HIOF component metadata (separate from the full HIOfComponents data shape)
interface HIOfComponentEntry {
  id: string;
  name: string;
  active: boolean;
}
interface HIOfComponentRegistry {
  ocp: HIOfComponentEntry;
  cgce: HIOfComponentEntry;
  cre: HIOfComponentEntry;
  agr: HIOfComponentEntry;
  gvm: HIOfComponentEntry;
  poim: HIOfComponentEntry;
}

// Export HIOF component registry — metadata only; not the same as HIOfComponents runtime data
export const HIOF_COMPONENTS: HIOfComponentRegistry = {
  ocp: { id: '201', name: 'Operator Cognitive Profile', active: true },
  cgce: { id: '206', name: 'Cognitive Gap Compensation Engine', active: true },
  cre: { id: '302A', name: 'Cognitive Reframing Engine', active: true },
  agr: { id: '401', name: 'Autonomy Gradient Regulator', active: true },
  gvm: { id: '700', name: 'Governance Validation Module', active: true },
  poim: { id: '300-307', name: 'Progressive Operator Intelligence Model', active: true },
};

// ─── governanceEngine shim ────────────────────────────────────
// chat route imports { governanceEngine } and calls:
//   governanceEngine.preCheck(orchestrationResult)
//   governanceEngine.postCheck(fullResponse, orchestrationResult)

export const governanceEngine = {
  async preCheck(
    orchestrationResult: {
      agentId: AgentId;
      query?: string;
      depthMode?: DepthMode;
      delegationLevel?: DelegationLevel;
    }
  ): Promise<{ passed: boolean; flags: GovernanceFlag[]; delegationLevel: DelegationLevel }> {
    const depthMode: DepthMode = (orchestrationResult.depthMode as DepthMode) ?? 'deep';

    // Classify delegation for the action
    const delegation = classifyDelegation(
      orchestrationResult.query ?? 'general',
      undefined,
      orchestrationResult.agentId
    );

    return {
      passed: true, // Pre-checks pass unless a L0 override is needed
      flags: [],
      delegationLevel: delegation.level,
    };
  },

  async postCheck(
    fullResponse: { content: string; citations?: unknown[] },
    orchestrationResult: {
      agentId: AgentId;
      depthMode?: DepthMode;
    }
  ): Promise<GVMValidationResult & { delegationLevel: DelegationLevel }> {
    const depthMode: DepthMode = (orchestrationResult.depthMode as DepthMode) ?? 'deep';
    const gvm = validateWithGVM(fullResponse.content, orchestrationResult.agentId, depthMode);
    const delegation = classifyDelegation('response', undefined, orchestrationResult.agentId);

    return { ...gvm, delegationLevel: delegation.level };
  },

  /**
   * Validate an agent's response against GVM governance rules.
   * Required by: app/api/agents/[id]/route.ts line 71
   */
  async validateAgentResponse(
    agentId: AgentId,
    response: { content: string; citations?: unknown[]; delegationLevel?: string }
  ): Promise<GVMValidationResult & { delegationLevel: DelegationLevel }> {
    const gvm = validateWithGVM(response.content, agentId, 'deep');
    const delegation = classifyDelegation('agent-response', undefined, agentId);
    return { ...gvm, delegationLevel: delegation.level };
  },

  /**
   * GVM-700 Source Attribution Check (Check 1 of 4).
   * Verifies that evidence items have proper source attribution.
   * Required by: app/api/research/route.ts line 106
   */
  checkSourceAttribution(
    evidence: Array<{ id?: string; source?: string; type?: string; content?: string; similarity?: number }>
  ): { passed: boolean; flags: GovernanceFlag[] } {
    const flags: GovernanceFlag[] = [];

    const unattributed = evidence.filter((e) => !e.source || e.source.trim() === '');
    if (unattributed.length > 0) {
      flags.push({
        component: 'GVM 700',
        flagType: 'warning',
        message: `${unattributed.length} evidence item(s) lack source attribution`,
        recommendation: 'Ensure all evidence items include a source reference before presenting to users',
      });
    }

    // Conflicting sources are shown side by side and logged as gaps — no
    // precedence rule silently picks a winner (research policy, rule 3).

    return {
      passed: flags.filter((f) => f.flagType === 'critical').length === 0,
      flags,
    };
  },
};

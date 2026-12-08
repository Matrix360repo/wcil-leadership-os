import type { GovernanceValidation, AgentResponse } from '@/types';

/**
 * Delegation is classified by ACTION TYPE. The company has no approved
 * monetary delegation thresholds in the Company Brain (open gap), so no
 * rupee limits are encoded here.
 */
const L0_BOARD_ACTIONS = [
  'merger', 'acquisition', 'acquire', 'divest', 'fund raising', 'fundraising', 'raise capital',
  'rights issue', 'qip', 'preferential allotment', 'related-party', 'related party', 'promoter',
];
const L1_EXECUTIVE_ACTIONS = ['capex', 'capital expenditure', 'pricing policy', 'new market', 'refinanc', 'borrowing limit'];

export function validateFinancialResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const warnings: string[] = [];
  const text = response.content.toLowerCase();

  // Source attribution
  if (!response.citations || response.citations.length === 0) {
    warnings.push('GVM-700: Financial figures lack source attribution');
  }

  // Untagged speculation
  const speculationPhrases = ['might be', 'could potentially', 'we expect', 'forecast suggests'];
  const hasSpeculation = speculationPhrases.some(p => text.includes(p));
  const labelled = response.content.includes('[ESTIMATE]') || response.content.includes('[SIMULATED]');
  if (hasSpeculation && !labelled) {
    warnings.push('GVM-700: Response may contain unlabelled speculation');
  }

  // Interim figures must not be annualised
  if (/\b(h1|half[- ]year)\b/.test(text) && /\b(annuali[sz]ed|doubled?|x\s?2)\b/.test(text) && !/not (be )?(annuali[sz]ed|doubled)/.test(text)) {
    flags.push('GVM-700: Half-year figures must not be doubled or annualised');
  }

  // Order / contract value must not be presented as revenue
  if (/(order|contract) value/.test(text) && /(added to|counts? as|recogni[sz]ed as|booked as) revenue/.test(text)) {
    flags.push('GVM-700: Contract/order value presented as revenue');
  }

  // Delegation by action type
  if (L0_BOARD_ACTIONS.some(k => text.includes(k)) && response.delegationLevel !== 'L0') {
    flags.push('GVM-700: Board-reserved action (M&A, fund raising, related-party or promoter matter) requires L0');
  } else if (L1_EXECUTIVE_ACTIONS.some(k => text.includes(k)) && !['L0', 'L1'].includes(response.delegationLevel || '')) {
    warnings.push('GVM-700: Capex / pricing / financing decision requires at least L1 (CEO/CFO) approval');
  }

  return {
    passed: flags.length === 0,
    flags,
    warnings,
    delegationLevel: response.delegationLevel || 'L2',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: !hasSpeculation || labelled,
  };
}

export const FINANCIAL_GOVERNANCE_RULES = {
  mandatorySourceCitation: true,
  speculationMustBeLabelled: true,
  factsMustMatchBrain: true,
  delegationClassificationRequired: true,
  noScopeMixing: true,
  noInterimAnnualisation: true,
  orderValueIsNotRevenue: true,
  conflictHandling: 'Show conflicting sources side by side and log a gap; never resolve by a precedence rule',
  monetaryThresholds: null, // open gap — no approved rupee delegation limits
} as const;

import type { GovernanceValidation, AgentResponse } from '@/types';

export function validateStrategyResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const warnings: string[] = [];

  if (!response.citations || response.citations.length === 0) {
    warnings.push('GVM-700: Strategic analysis should cite supporting intelligence');
  }

  const speculationPhrases = ['will definitely', 'certain to', 'guaranteed'];
  if (speculationPhrases.some(p => response.content.toLowerCase().includes(p))) {
    flags.push('GVM-700: Overconfident strategic language — label as projection');
  }

  const highStakeKeywords = ['acquisition', 'merger', 'joint venture', 'new business line', 'ipo'];
  if (highStakeKeywords.some(k => response.content.toLowerCase().includes(k))) {
    if (response.delegationLevel !== 'L0') {
      flags.push('GVM-700: M&A/major strategic decisions require L0 Board-level delegation');
    }
  }

  return {
    passed: flags.length === 0,
    flags,
    warnings,
    delegationLevel: response.delegationLevel || 'L1',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

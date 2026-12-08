import type { GovernanceValidation, AgentResponse } from '@/types';

export function validateRiskResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const warnings: string[] = [];

  // High-severity risks must be escalated
  if (response.content.toLowerCase().includes('high severity') && !response.delegationLevel?.match(/L0|L1/)) {
    flags.push('GVM-700: High-severity risk must be escalated to L0/L1 governance level');
  }

  // Check source attribution
  if (!response.citations || response.citations.length === 0) {
    warnings.push('GVM-700: Risk assessment should cite source filings or validated data');
  }

  return {
    passed: flags.length === 0,
    flags,
    warnings,
    delegationLevel: response.delegationLevel || 'L1',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: response.content.includes('[SIMULATED]') || response.content.includes('[VERIFIED]'),
  };
}

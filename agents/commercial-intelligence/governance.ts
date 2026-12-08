import type { GovernanceValidation, AgentResponse } from '@/types';

export function validateCommercialResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const warnings: string[] = [];

  const contractKeywords = ['terminate', 'breach', 'default', 'arbitration'];
  if (contractKeywords.some(k => response.content.toLowerCase().includes(k))) {
    flags.push('GVM-700: Contract dispute/termination — escalate to L1 (CEO/CFO + Legal)');
  }

  return {
    passed: flags.length === 0,
    flags,
    warnings,
    delegationLevel: response.delegationLevel || 'L2',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

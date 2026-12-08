import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateDecisionResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const boardKeywords = ['merger', 'acquisition', 'rights issue', 'listed'];
  if (boardKeywords.some(k => response.content.toLowerCase().includes(k)) && response.delegationLevel !== 'L0') {
    flags.push('GVM-700: Strategic transaction requires L0 Board delegation');
  }
  return { passed: flags.length === 0, flags, warnings: [], delegationLevel: response.delegationLevel || 'L1', sourceCount: response.citations?.length || 0, speculationLabelled: true };
}

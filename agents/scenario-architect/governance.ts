import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateScenarioResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  if (response.content.toLowerCase().includes('acquire') || response.content.toLowerCase().includes('merger')) {
    if (response.delegationLevel !== 'L0') flags.push('GVM-700: M&A scenarios must carry L0 Board delegation tag');
  }
  return {
    passed: flags.length === 0,
    flags,
    warnings: [],
    delegationLevel: response.delegationLevel || 'L1',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

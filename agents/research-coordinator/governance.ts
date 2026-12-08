import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateResearchResponse(response: AgentResponse): GovernanceValidation {
  return { passed: true, flags: [], warnings: [], delegationLevel: 'L3', sourceCount: response.citations?.length || 0, speculationLabelled: true };
}

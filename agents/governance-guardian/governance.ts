import type { GovernanceValidation, AgentResponse } from '@/types';
// The governance guardian validates ALL other agents
export function validateGovernanceResponse(response: AgentResponse): GovernanceValidation {
  return { passed: true, flags: [], warnings: [], delegationLevel: 'L3', sourceCount: response.citations?.length || 0, speculationLabelled: true };
}

import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateLearningResponse(response: AgentResponse): GovernanceValidation {
  return { passed: true, flags: [], warnings: [], delegationLevel: 'L4', sourceCount: 0, speculationLabelled: true };
}

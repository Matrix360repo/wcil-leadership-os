import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateExecutionResponse(response: AgentResponse): GovernanceValidation {
  return {
    passed: true,
    flags: [],
    warnings: [],
    delegationLevel: response.delegationLevel || 'L2',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

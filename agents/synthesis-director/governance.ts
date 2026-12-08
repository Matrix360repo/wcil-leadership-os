import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateSynthesisResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  if (!response.delegationLevel) {
    flags.push('GVM-700: Synthesis Director MUST include delegation level in final output');
  }
  if (!response.citations || response.citations.length === 0) {
    flags.push('GVM-700: Final synthesis must carry at least one source citation');
  }
  return { passed: flags.length === 0, flags, warnings: [], delegationLevel: response.delegationLevel || 'L1', sourceCount: response.citations?.length || 0, speculationLabelled: true };
}

import type { GovernanceValidation, AgentResponse } from '@/types';
export function validateEvidenceResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  if (!response.citations || response.citations.length === 0) {
    flags.push('GVM-700: Evidence Curator MUST provide citations for every claim');
  }
  return {
    passed: flags.length === 0,
    flags,
    warnings: [],
    delegationLevel: 'L3',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

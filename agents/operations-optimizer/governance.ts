import type { GovernanceValidation, AgentResponse } from '@/types';

export function validateOperationsResponse(response: AgentResponse): GovernanceValidation {
  const flags: string[] = [];
  const warnings: string[] = [];

  if (!response.citations || response.citations.length === 0) {
    warnings.push('GVM-700: Operational KPIs should cite data source');
  }

  const safetyKeywords = ['accident', 'derailment', 'incident', 'safety violation', 'regulatory breach'];
  if (safetyKeywords.some(k => response.content.toLowerCase().includes(k))) {
    flags.push('GVM-700: Safety/regulatory matter — escalate to L1 (CEO level)');
    if (!['L0', 'L1'].includes(response.delegationLevel || '')) {
      flags.push('GVM-700: Safety incidents require HUMAN-CRITICAL delegation');
    }
  }

  return {
    passed: flags.length === 0,
    flags,
    warnings,
    delegationLevel: response.delegationLevel || 'L3',
    sourceCount: response.citations?.length || 0,
    speculationLabelled: true,
  };
}

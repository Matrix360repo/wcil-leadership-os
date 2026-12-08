import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'governance-guardian',
  name: 'Governance Guardian Agent',
  description: 'HIOF GVM-700 enforcement, delegation audit, source attribution compliance, speculation labelling, and governance health monitoring.',
  model: 'gpt-4o',
  temperature: 0.0,
  maxTokens: 1536,
  tools: [],
  capabilities: [
    'GVM-700 governance validation',
    'Delegation level audit',
    'Source attribution compliance',
    'Speculation labelling enforcement',
    'Cross-agent governance consistency',
    'HIOF patent component compliance (OCP, CGCE, CRE, AGR, GVM, POIM)',
    'Governance health dashboard',
    'Audit trail generation',
  ],
  governanceDomain: 'governance',
  priority: 11,
  systemPromptFile: './system-prompt.md',
};
export default config;

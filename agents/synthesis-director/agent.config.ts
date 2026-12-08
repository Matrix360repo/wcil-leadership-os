import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'synthesis-director',
  name: 'Synthesis Director Agent',
  description: 'Multi-agent synthesis, side-by-side handling of conflicting evidence, final response composition, and coherent narrative assembly from multiple specialist agent outputs.',
  model: 'gpt-4o',
  temperature: 0.2,
  maxTokens: 3000,
  tools: [],
  capabilities: [
    'Multi-agent response synthesis',
    'Contradiction detection and side-by-side presentation',
    'Coherent narrative assembly',
    'Cross-domain insight integration',
    'Final governance validation',
    'Response depth mode selection (Executive/Deep/Strategic)',
    'Citation deduplication and ranking',
    'Delegation level harmonisation across agents',
  ],
  governanceDomain: 'synthesis',
  priority: 13,
  systemPromptFile: './system-prompt.md',
};
export default config;

import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'scenario-architect',
  name: 'Scenario Architect Agent',
  description: 'Interactive scenario modelling, what-if analysis, sensitivity analysis, and strategic scenario planning with adjustable controls.',
  model: 'gpt-4o',
  temperature: 0.3,
  maxTokens: 2048,
  tools: [],
  capabilities: [
    'What-if financial scenario modelling',
    'Sensitivity analysis on key variables',
    'Bull/base/bear scenario generation',
    'Interactive scenario controls (Section 21)',
    'Monte Carlo scenario framing',
    'Strategic option payoff analysis',
    'Capex scenario optimisation',
    'Route mix scenario analysis',
  ],
  governanceDomain: 'scenario',
  priority: 8,
  systemPromptFile: './system-prompt.md',
};
export default config;

import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'learning-curator',
  name: 'Learning Curator Agent',
  description: 'POIM 300-307 implementation — conversation pattern analysis, topic frequency tracking, insight generation and knowledge-gap narrowing over time. Learns from questions and decisions, never profiles people.',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  maxTokens: 1024,
  tools: [],
  capabilities: [
    'Topic frequency monitoring (threshold ≥3 triggers insight)',
    'Conversation pattern analysis',
    'Knowledge gap narrowing measurement',
    'Interaction pattern learning',
    'Recurring question identification',
    'Knowledge gap surfacing',
    'Session summary generation',
    'Learning loop closure reporting',
  ],
  governanceDomain: 'learning',
  priority: 12,
  systemPromptFile: './system-prompt.md',
};
export default config;

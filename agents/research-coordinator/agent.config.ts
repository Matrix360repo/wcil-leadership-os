import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'research-coordinator',
  name: 'Research Coordinator Agent',
  description: 'Industry intelligence, competitor analysis, macro research, market trends and external data synthesis for strategic decision support — peer data kept separate from company facts.',
  model: 'gpt-4o',
  temperature: 0.4,
  maxTokens: 2048,
  tools: [],
  capabilities: [
    'Competitor and peer intelligence (separate benchmark namespace)',
    'Industry trend synthesis',
    'Macro-economic research',
    'Government policy and regulatory research',
    'Infrastructure corridor intelligence',
    'Port and shipping intelligence',
    'Freight rate benchmarking',
    'Industry news digest',
  ],
  governanceDomain: 'research',
  priority: 9,
  systemPromptFile: './system-prompt.md',
};
export default config;

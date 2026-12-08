import type { AgentConfig } from '@/types';

export const config: AgentConfig = {
  id: 'strategy-navigator',
  name: 'Strategy Navigator Agent',
  description: 'Strategic positioning, competitive intelligence, market opportunity analysis, M&A assessment and long-term growth strategy for the company, separating facts, hypotheses and judgement.',
  model: 'gpt-4o',
  temperature: 0.3,
  maxTokens: 2048,
  tools: [],
  capabilities: [
    'Strategic positioning and competitive differentiation',
    'Market opportunity sizing and prioritisation',
    'Competitor landscape mapping',
    'M&A and partnership evaluation frameworks',
    'Business model evolution analysis',
    'Five-forces and SWOT synthesis',
    'Growth vector identification (organic vs inorganic)',
    'Strategic risk and scenario planning',
    'Regulatory and policy landscape assessment',
    'Capital allocation strategy recommendations',
  ],
  governanceDomain: 'strategy',
  priority: 2,
  systemPromptFile: './system-prompt.md',
};

export default config;

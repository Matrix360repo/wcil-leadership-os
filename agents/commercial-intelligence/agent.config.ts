import type { AgentConfig } from '@/types';

export const config: AgentConfig = {
  id: 'commercial-intelligence',
  name: 'Commercial Intelligence Agent',
  description: 'Customer intelligence, contract and order analysis (order value is not revenue), pricing strategy, cargo mix, key account management and commercial negotiation support for the company.',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  maxTokens: 1536,
  tools: [],
  capabilities: [
    'Customer concentration and dependency analysis (where data exists)',
    'Key account revenue contribution tracking',
    'Contract terms, order book and renewal intelligence',
    'Pricing strategy and rate card analysis',
    'Customer segment and cargo-mix profitability',
    'New customer acquisition pipeline',
    'Churn risk identification',
    'Commercial negotiation intelligence',
    'Service level agreement performance',
    'Revenue diversification assessment',
  ],
  governanceDomain: 'commercial',
  priority: 4,
  systemPromptFile: './system-prompt.md',
};

export default config;

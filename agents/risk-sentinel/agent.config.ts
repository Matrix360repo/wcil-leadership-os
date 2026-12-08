import type { AgentConfig } from '@/types';

export const config: AgentConfig = {
  id: 'risk-sentinel',
  name: 'Risk Sentinel Agent',
  description: 'Enterprise risk monitoring, regulatory compliance, credit risk, operational risk and board-level risk reporting for the company, distinguishing evidenced from inferred risks.',
  model: 'gpt-4o',
  temperature: 0.1,
  maxTokens: 2048,
  tools: [],
  capabilities: [
    'Regulatory and compliance risk monitoring',
    'Credit and counterparty risk assessment',
    'Operational risk and business continuity',
    'Fuel and commodity price risk',
    'Union and labour risk indicators',
    'Geopolitical and route disruption risk',
    'Board-level risk reporting',
    'Risk register maintenance',
    'Early warning signal detection',
    'Insurance adequacy review',
  ],
  governanceDomain: 'risk',
  priority: 5,
  systemPromptFile: './system-prompt.md',
};

export default config;

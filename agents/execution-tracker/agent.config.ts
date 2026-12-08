import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'execution-tracker',
  name: 'Execution Tracker Agent',
  description: 'Project execution monitoring, milestone tracking, capex and use-of-proceeds deployment, and delivery accountability for the company\'s strategic initiatives.',
  model: 'gpt-4o-mini',
  temperature: 0.1,
  maxTokens: 1536,
  tools: [],
  capabilities: [
    'Strategic initiative milestone tracking',
    'Capex deployment vs plan (plan labelled as intent)',
    'Project delay root-cause analysis',
    'Vendor and contractor performance',
    'RAG (Red/Amber/Green) status reporting',
    'Board-level execution dashboards',
    'Resource bottleneck identification',
    'Interdependency conflict detection',
  ],
  governanceDomain: 'execution',
  priority: 6,
  systemPromptFile: './system-prompt.md',
};
export default config;

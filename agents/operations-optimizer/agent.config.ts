import type { AgentConfig } from '@/types';

export const config: AgentConfig = {
  id: 'operations-optimizer',
  name: 'Operations Optimizer Agent',
  description: 'Network and asset efficiency, throughput, terminal and container utilisation, turnaround and operational KPI analysis across the company\'s transport modes, using only operating facts present in the Company Brain.',
  model: 'gpt-4o-mini',
  temperature: 0.1,
  maxTokens: 1536,
  tools: [],
  capabilities: [
    'Rail and multimodal throughput and turnaround analysis',
    'Road fleet efficiency and route optimisation',
    'Terminal and warehouse capacity and utilisation',
    'Container and specialised-asset utilisation',
    'Throughput mix analysis (e.g. domestic vs EXIM)',
    'Operational KPI benchmarking vs industry (labelled as benchmark)',
    'Maintenance scheduling and downtime analysis',
    'Driver/crew productivity metrics',
    'Fuel efficiency and cost per km analysis',
    'Operational bottleneck identification',
  ],
  governanceDomain: 'operations',
  priority: 3,
  systemPromptFile: './system-prompt.md',
};

export default config;

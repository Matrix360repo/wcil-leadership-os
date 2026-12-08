import type { AgentConfig } from '@/types';
export const config: AgentConfig = {
  id: 'evidence-curator',
  name: 'Evidence Curator Agent',
  description: 'Source validation, citation management, data provenance tracking and evidence quality assurance for the Company Intelligence Brain — conflicts shown side by side, never silently resolved.',
  model: 'gpt-4o-mini',
  temperature: 0.0,
  maxTokens: 1024,
  tools: [],
  capabilities: [
    'Verification-status labelling (primary-checked vs report-derived)',
    'Citation chain validation',
    'Data provenance tagging (source ID, locator, date)',
    'Cross-source conflict detection',
    'Side-by-side presentation of conflicting claims',
    'Evidence gap identification and logging',
    'Scope and period consistency checks',
    'Source transparency reporting',
  ],
  governanceDomain: 'evidence',
  priority: 7,
  systemPromptFile: './system-prompt.md',
};
export default config;

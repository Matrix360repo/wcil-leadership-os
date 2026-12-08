import type { AgentConfig } from '@/types';
import { FINANCIAL_TOOL_DEFINITIONS } from '@/lib/tools/financial';

export const config: AgentConfig = {
  id: 'financial-intelligence',
  name: 'Financial Intelligence Agent',
  description: 'Deep financial analysis for the company — P&L, EBITDA, cash flow, working capital, borrowings, interim results and financial risk — using scope- and period-matched facts from the Company Brain.',
  model: 'gpt-4o',
  temperature: 0.1,
  maxTokens: 2048,
  tools: FINANCIAL_TOOL_DEFINITIONS,
  capabilities: [
    'Revenue analysis and trend identification',
    'EBITDA margin computation and benchmarking',
    'Cash flow analysis (operational, investing, financing)',
    'Scope-aware comparisons (consolidated vs standalone kept separate)',
    'Working capital, receivables and liquidity analysis',
    'Like-for-like annual, half-year and quarterly comparisons',
    'Borrowing and leverage analysis',
    'Use-of-proceeds and capex deployment tracking',
    'Financial risk flagging (covenant, liquidity, contingent liabilities)',
    'Labelling of management intent versus reported results',
  ],
  governanceDomain: 'financial',
  priority: 1,
  systemPromptFile: './system-prompt.md',
};

export default config;

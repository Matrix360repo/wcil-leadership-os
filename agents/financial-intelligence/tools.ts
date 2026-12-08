import { dispatchFinancialTool } from '@/lib/tools/financial';
import type { FinancialToolCall, FinancialToolResult } from '@/types';

export async function executeFinancialTool(
  toolName: string,
  toolArgs: Record<string, unknown>
): Promise<FinancialToolResult> {
  const start = Date.now();
  try {
    const result = await dispatchFinancialTool(toolName, toolArgs);
    return {
      toolName,
      result,
      success: true,
      latencyMs: Date.now() - start,
      calledAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      toolName,
      result: null,
      success: false,
      error: error instanceof Error ? error.message : String(error),
      latencyMs: Date.now() - start,
      calledAt: new Date().toISOString(),
    };
  }
}

export { FINANCIAL_TOOL_DEFINITIONS } from '@/lib/tools/financial';

export const AGENT_TOOLS = [
  'getFinancialMetric',
  'compareFinancialPeriods',
  'calculateEBITDAMargin',
  'computeScenario',
  'computeScenarioRange',
] as const;

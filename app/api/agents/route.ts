import { NextRequest, NextResponse } from 'next/server';
import { AGENT_REGISTRY } from '@/lib/orchestrator';

// GET /api/agents — list all registered agents
export async function GET(_req: NextRequest) {
  const agents = Object.values(AGENT_REGISTRY).map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    model: a.model,
    governanceDomain: a.governanceDomain,
    priority: a.priority,
    capabilities: a.capabilities,
  }));
  return NextResponse.json({ agents, count: agents.length });
}

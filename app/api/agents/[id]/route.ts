import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { AGENT_REGISTRY, orchestrate } from '@/lib/orchestrator';
import type { AgentId, DepthMode } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// POST /api/agents/:id — ask one specific specialist agent.
// Runs through the same orchestrator as the chat, so the agent gets its own
// skillset plus the live Company Brain context (facts, passages, entities,
// events and, for time-sensitive questions, live web results).
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

  const agentId = params.id as AgentId;
  if (!AGENT_REGISTRY[agentId]) {
    return NextResponse.json({ error: `Agent '${params.id}' not found` }, { status: 404 });
  }

  let body: { message?: unknown; depthMode?: DepthMode; department?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) return NextResponse.json({ error: 'message required' }, { status: 400 });

  try {
    const result = await orchestrate({
      query: message,
      preferredAgent: agentId,
      depthMode: body.depthMode ?? 'deep',
      department: typeof body.department === 'string' ? body.department : undefined,
      sessionId: randomUUID(),
      conversationId: randomUUID(),
      userId: 'default',
      persist: false,
    });
    return NextResponse.json({
      agentId: result.agentId ?? result.primaryAgent,
      assistingAgents: result.assistingAgents,
      content: result.content ?? result.synthesizedResponse,
      citations: result.citations ?? [],
      sourceIds: result.sourceIds,
      followUpQuestions: result.followUpQuestions,
      governance: result.governance ?? result.governanceCheck,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Agent failed' }, { status: 500 });
  }
}

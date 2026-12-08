import { NextRequest, NextResponse } from 'next/server';
import { AGENT_REGISTRY } from '@/lib/orchestrator';
import type { AgentId } from '@/types';
import { companyBrain } from '@/lib/brain';
import { governanceEngine } from '@/lib/governance';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Service config error' }, { status: 500 });

  // Cast string param to AgentId for the registry lookup
  const agentId = params.id as AgentId;
  const agent = AGENT_REGISTRY[agentId];
  if (!agent) {
    return NextResponse.json({ error: `Agent '${params.id}' not found` }, { status: 404 });
  }

  const body = await req.json();
  const { message, evidence = [], sessionContext = {} } = body;

  if (!message) return NextResponse.json({ error: 'message required' }, { status: 400 });

  // Fetch relevant brain evidence via semantic passage search
  const brainEvidence = await companyBrain.searchPassages(message, 8);

  const allEvidence = [...evidence, ...brainEvidence];

  // Build agent prompt
  const systemPrompt = agent.buildSystemPrompt?.({ evidence: allEvidence, ...sessionContext }) ?? '';

  // Call OpenAI
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: agent.model,
      temperature: agent.temperature,
      max_tokens: agent.maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message },
      ],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    return NextResponse.json({ error: `OpenAI error: ${response.status}`, detail: err }, { status: 502 });
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = { raw: content };
  }

  // Governance validation
  const govResult = await governanceEngine.validateAgentResponse(agentId, { content });

  return NextResponse.json({
    agentId,
    response: parsed,
    governance: govResult,
    model: agent.model,
    evidenceCount: allEvidence.length,
    usage: data.usage,
  });
}

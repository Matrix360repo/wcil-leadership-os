import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/client';
import { orchestrator } from '@/lib/orchestrator';
import { createStream } from '@/lib/streaming';
import { memoryManager } from '@/lib/memory';
import { governanceEngine } from '@/lib/governance';
import type { ChatRequest, StreamChunk } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });
  }

  let body: ChatRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { message, sessionId, userId = 'default', depthMode = 'deep' } = body;
  const department = typeof (body as { department?: unknown }).department === 'string' ? (body as { department?: string }).department : undefined;

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return NextResponse.json({ error: 'Message is required' }, { status: 400 });
  }

  // Load conversation memory
  const memory = await memoryManager.loadSession(sessionId, userId);

  // Run orchestration (agent selection, intent classification, evidence retrieval)
  const orchestrationResult = await orchestrator.route({
    message: message.trim(),
    memory,
    depthMode,
    userId,
    sessionId: memory.sessionId,
    conversationId: memory.conversationId,
    department,
  });

  // Governance pre-check
  const govCheck = await governanceEngine.preCheck({
    ...orchestrationResult,
    agentId: (orchestrationResult.agentId ?? orchestrationResult.primaryAgent),
  });
  if (!govCheck.passed) {
    return NextResponse.json({
      error: 'Governance block',
      flags: govCheck.flags,
      delegationLevel: govCheck.delegationLevel,
    }, { status: 403 });
  }

  // Stream the response
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const send = (chunk: StreamChunk) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
        };

        send({ type: 'meta', agentId: orchestrationResult.agentId, delegationLevel: govCheck.delegationLevel });

        await createStream({
          orchestrationResult: {
            ...orchestrationResult,
            agentId: orchestrationResult.agentId ?? orchestrationResult.primaryAgent,
            citations: (orchestrationResult.citations as Array<{ id: string; source: string; excerpt: string }> | undefined),
          },
          apiKey,
          onChunk: (text) => send({ type: 'text', text }),
          onCitation: (citation) => send({ type: 'citation', citation }),
          onDone: async (fullResponse) => {
            // Governance post-check
            const postGov = await governanceEngine.postCheck(fullResponse, {
              ...orchestrationResult,
              agentId: (orchestrationResult.agentId ?? orchestrationResult.primaryAgent),
            });
            send({ type: 'governance', governance: postGov });

            // Persist conversation turn
            await memoryManager.saveTurn(memory.sessionId, userId, {
              userMessage: message,
              assistantResponse: fullResponse.content,
              agentId: orchestrationResult.agentId,
              citations: fullResponse.citations,
              delegationLevel: govCheck.delegationLevel,
            });

            send({ type: 'done' });
            controller.close();
          },
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Stream error';
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', error: errorMessage })}\n\n`));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

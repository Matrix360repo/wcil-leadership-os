// ============================================================
// LEADERSHIP OS — SSE STREAMING INFRASTRUCTURE
// ============================================================

import type { AgentResponse, RichResponseBlock, GovernanceFlag } from '@/types';

export interface StreamChunk {
  type: 'token' | 'rich-block' | 'governance' | 'done' | 'error';
  content?: string;
  richBlock?: RichResponseBlock;
  governanceFlag?: GovernanceFlag;
  meta?: {
    agentId?: string;
    tokensUsed?: number;
    latencyMs?: number;
  };
}

// ─── OpenAI SSE stream parser ─────────────────────────────────

export async function* streamOpenAI(
  messages: Array<{ role: string; content: string }>,
  model: 'gpt-4o' | 'gpt-4o-mini' = 'gpt-4o-mini',
  temperature = 0.3,
  maxTokens = 2048
): AsyncGenerator<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI API error ${res.status}: ${err}`);
  }

  if (!res.body) throw new Error('No response body from OpenAI');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === 'data: [DONE]') continue;
        if (!trimmed.startsWith('data: ')) continue;

        try {
          const json = JSON.parse(trimmed.slice(6));
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // Malformed SSE line — skip
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ─── Next.js Response stream builder ─────────────────────────

export function createStreamResponse(
  generator: AsyncGenerator<StreamChunk>
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of generator) {
          const data = `data: ${JSON.stringify(chunk)}\n\n`;
          controller.enqueue(encoder.encode(data));
        }
        controller.close();
      } catch (err) {
        const errorChunk: StreamChunk = {
          type: 'error',
          content: err instanceof Error ? err.message : 'Stream error',
        };
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(errorChunk)}\n\n`)
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

// ─── Client-side SSE reader ───────────────────────────────────

export async function* readStream(
  url: string,
  body: Record<string, unknown>
): AsyncGenerator<StreamChunk> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Stream request failed: ${res.status}`);
  }

  if (!res.body) throw new Error('No response body');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;

        try {
          const chunk = JSON.parse(trimmed.slice(6)) as StreamChunk;
          yield chunk;
          if (chunk.type === 'done' || chunk.type === 'error') return;
        } catch {
          // Skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ─── Token counter (approximate) ─────────────────────────────

export function estimateTokens(text: string): number {
  // GPT-4 tokeniser approximation: ~4 chars per token
  return Math.ceil(text.length / 4);
}

// ─── Build full response from stream ─────────────────────────

export async function collectStream(
  generator: AsyncGenerator<StreamChunk>,
  onToken?: (token: string) => void
): Promise<{ text: string; richBlocks: RichResponseBlock[]; tokensUsed: number }> {
  let text = '';
  const richBlocks: RichResponseBlock[] = [];
  let tokensUsed = 0;

  for await (const chunk of generator) {
    if (chunk.type === 'token' && chunk.content) {
      text += chunk.content;
      onToken?.(chunk.content);
    } else if (chunk.type === 'rich-block' && chunk.richBlock) {
      richBlocks.push(chunk.richBlock);
    } else if (chunk.type === 'done' && chunk.meta?.tokensUsed) {
      tokensUsed = chunk.meta.tokensUsed;
    }
  }

  if (!tokensUsed) tokensUsed = estimateTokens(text);

  return { text, richBlocks, tokensUsed };
}

// ─── createStream shim ────────────────────────────────────────
// chat route imports { createStream } and calls:
//   await createStream({ orchestrationResult, apiKey, onChunk, onCitation, onDone })
//
// orchestrationResult shape (from orchestrator.route):
//   { agentId, messages, systemPrompt, evidence, citations, depthMode, ... }

export async function createStream(params: {
  orchestrationResult: {
    agentId: string;
    messages?: Array<{ role: string; content: string }>;
    systemPrompt?: string;
    evidence?: unknown[];
    citations?: Array<{ id: string; source: string; excerpt: string }>;
    depthMode?: string;
    query?: string;
    /** The agent's finished, governed answer from orchestrate() */
    content?: string;
  };
  apiKey: string;
  onChunk: (text: string) => void;
  onCitation: (citation: { id: string; source: string; excerpt: string }) => void;
  onDone: (fullResponse: { content: string; citations: unknown[] }) => Promise<void>;
}): Promise<void> {
  const { orchestrationResult, onChunk, onCitation, onDone } = params;

  // The orchestrator has already run the specialist agent(s) against the
  // Company Brain. Stream that answer rather than asking the model again.
  if (orchestrationResult.content && orchestrationResult.content.trim().length > 0) {
    const citations = orchestrationResult.citations ?? [];
    for (const citation of citations) onCitation(citation);

    const parts = orchestrationResult.content.match(/\S+\s*|\s+/g) ?? [orchestrationResult.content];
    for (const part of parts) onChunk(part);

    await onDone({ content: orchestrationResult.content, citations });
    return;
  }

  // Build the messages array for OpenAI
  const messages: Array<{ role: string; content: string }> = [];

  if (orchestrationResult.systemPrompt) {
    messages.push({ role: 'system', content: orchestrationResult.systemPrompt });
  }

  if (orchestrationResult.messages && orchestrationResult.messages.length > 0) {
    messages.push(...orchestrationResult.messages);
  } else if (orchestrationResult.query) {
    // Fallback: build a simple user message from the query
    messages.push({ role: 'user', content: orchestrationResult.query });
  }

  // Emit citations up-front (evidence already retrieved by orchestrator)
  const citations = orchestrationResult.citations ?? [];
  for (const citation of citations) {
    onCitation(citation);
  }

  // Stream tokens from OpenAI
  let fullContent = '';
  for await (const token of streamOpenAI(
    messages,
    'gpt-4o-mini',
    0.3,
    2048
  )) {
    fullContent += token;
    onChunk(token);
  }

  // Fire onDone with the complete response
  await onDone({ content: fullContent, citations });
}

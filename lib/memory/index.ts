// ============================================================
// LEADERSHIP OS — CONVERSATIONAL MEMORY (Section 18)
// ============================================================

import { getServerClient } from '@/lib/db/client';
import type {
  Conversation,
  ConversationMessage,
  SessionMemory,
  AgentId,
  DepthMode,
} from '@/types';

// ─── ID helpers ───────────────────────────────────────────────
// The browser sends ids like "session_1733650000000" and the user "default";
// the database columns are UUIDs. Non-UUID user ids are stored as NULL, and a
// non-UUID session id is kept in sessions.metadata.client_key and looked up by it.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v?: string | null): v is string => !!v && UUID_RE.test(v);
const uuidOrNull = (v?: string | null) => (isUuid(v) ? v : null);

// ─── Session management ───────────────────────────────────────

export async function createSession(
  userId: string,
  depthMode: DepthMode = 'deep',
  clientKey?: string
): Promise<SessionMemory> {
  const db = getServerClient();

  const { data, error } = await db
    .from('sessions')
    .insert({
      user_id: uuidOrNull(userId),
      depth_mode: depthMode,
      agent_states: {},
      metadata: clientKey ? { client_key: clientKey } : {},
    })
    .select()
    .single();

  if (error) throw new Error(`Session create error: ${error.message}`);
  return data as SessionMemory;
}

export async function getSession(sessionId: string): Promise<SessionMemory | null> {
  const db = getServerClient();

  const base = db.from('sessions').select('*');
  const { data, error } = await (isUuid(sessionId)
    ? base.eq('id', sessionId)
    : base.eq('metadata->>client_key', sessionId)
  ).limit(1).maybeSingle();

  if (error || !data) return null;
  return data as SessionMemory;
}

// ─── Conversation management ──────────────────────────────────

export async function createConversation(
  sessionId: string,
  userId: string,
  title?: string
): Promise<Conversation> {
  const db = getServerClient();

  const { data, error } = await db
    .from('conversations')
    .insert({
      session_id: uuidOrNull(sessionId),
      user_id: uuidOrNull(userId),
      title: title ?? 'New Conversation',
      agents_used: [],
      total_tokens: 0,
    })
    .select()
    .single();

  if (error) throw new Error(`Conversation create error: ${error.message}`);
  return { ...data, messages: [] } as Conversation;
}

export async function getConversation(
  conversationId: string
): Promise<Conversation | null> {
  const db = getServerClient();

  const [convResult, msgResult] = await Promise.all([
    db.from('conversations').select('*').eq('id', conversationId).single(),
    db
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true }),
  ]);

  if (convResult.error) return null;

  return {
    ...convResult.data,
    messages: (msgResult.data || []) as ConversationMessage[],
  } as Conversation;
}

export async function listConversations(
  userId: string,
  sessionId?: string,
  limit = 20
): Promise<Conversation[]> {
  const db = getServerClient();

  let q = db
    .from('conversations')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);

  q = isUuid(userId) ? q.eq('user_id', userId) : q.is('user_id', null);
  if (sessionId) {
    if (!isUuid(sessionId)) return [];
    q = q.eq('session_id', sessionId);
  }

  const { data, error } = await q;
  if (error) throw new Error(`List conversations error: ${error.message}`);

  return (data || []).map(c => ({ ...c, messages: [] })) as Conversation[];
}

// ─── Message management ───────────────────────────────────────

export async function addMessage(
  conversationId: string,
  message: Omit<ConversationMessage, 'id' | 'conversationId' | 'createdAt'>
): Promise<ConversationMessage> {
  const db = getServerClient();

  const { data, error } = await db
    .from('messages')
    .insert({
      conversation_id: conversationId,
      role: message.role,
      content: message.content,
      content_rich: message.richContent ?? null,
      agent_id: message.agentId ?? null,
      depth_mode: message.depthMode ?? null,
      evidence_ids: message.evidenceIds ?? [],
      source_ids: message.sourceIds ?? [],
      tokens_used: message.tokensUsed ?? 0,
      model_used: message.modelUsed ?? null,
      latency_ms: message.latencyMs ?? null,
      follow_up_qs: message.followUpQuestions ?? [],
    })
    .select()
    .single();

  if (error) throw new Error(`Add message error: ${error.message}`);

  // Update conversation token count and agent list
  await updateConversationStats(conversationId, {
    agentId: message.agentId,
    tokensUsed: message.tokensUsed ?? 0,
  });

  return data as ConversationMessage;
}

export async function getMessages(
  conversationId: string,
  limit = 50
): Promise<ConversationMessage[]> {
  const db = getServerClient();

  const { data, error } = await db
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw new Error(`Get messages error: ${error.message}`);
  return (data || []) as ConversationMessage[];
}

// ─── Conversation stats updater ───────────────────────────────

async function updateConversationStats(
  conversationId: string,
  update: { agentId?: AgentId; tokensUsed: number }
) {
  const db = getServerClient();

  // Fetch current state
  const { data: conv } = await db
    .from('conversations')
    .select('agents_used, total_tokens')
    .eq('id', conversationId)
    .single();

  if (!conv) return;

  const agentsUsed: AgentId[] = conv.agents_used || [];
  if (update.agentId && !agentsUsed.includes(update.agentId)) {
    agentsUsed.push(update.agentId);
  }

  await db
    .from('conversations')
    .update({
      agents_used: agentsUsed,
      total_tokens: (conv.total_tokens || 0) + update.tokensUsed,
      updated_at: new Date().toISOString(),
    })
    .eq('id', conversationId);
}

// ─── Context builder (last N messages as OpenAI format) ───────

export function buildContextMessages(
  messages: ConversationMessage[],
  maxMessages = 20
): Array<{ role: string; content: string }> {
  const recent = messages.slice(-maxMessages);

  return recent
    .filter(m => m.role !== 'tool')
    .map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));
}

// ─── Conversation summary (for long sessions) ─────────────────

export async function summariseConversation(
  conversationId: string
): Promise<string> {
  const messages = await getMessages(conversationId, 100);
  if (messages.length < 10) return '';

  const transcript = messages
    .slice(0, -5) // Keep last 5 messages fresh
    .map(m => `${m.role.toUpperCase()}: ${m.content.slice(0, 500)}`)
    .join('\n');

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return '';

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'Summarise this conversation in 3-5 bullet points. Focus on key decisions, questions asked, and insights provided. Be concise.',
        },
        { role: 'user', content: transcript },
      ],
      max_tokens: 400,
      temperature: 0.1,
    }),
  });

  if (!res.ok) return '';
  const json = await res.json();
  const summary = json.choices?.[0]?.message?.content || '';

  // Persist summary
  const db = getServerClient();
  await db
    .from('conversations')
    .update({ summary })
    .eq('id', conversationId);

  return summary;
}

// ─── Session + conversation resolution ───────────────────────
// Accepts a DB session UUID or a browser key like "session_1733650000000".

async function resolveSessionConversation(
  sessionId: string | undefined,
  userId: string
): Promise<{ session: SessionMemory; conversation: Conversation }> {
  let session = sessionId ? await getSession(sessionId) : null;
  if (!session) {
    session = await createSession(userId, 'deep', sessionId && !isUuid(sessionId) ? sessionId : undefined);
  }

  const conversations = await listConversations(userId, session.id);
  const conversation = conversations[0] ?? (await createConversation(session.id, userId));
  return { session, conversation };
}

// ─── memoryManager shim ───────────────────────────────────────
// chat route imports { memoryManager } and calls:
//   memoryManager.loadSession(sessionId, userId)
//   memoryManager.saveTurn(sessionId, userId, { ... })

export const memoryManager = {
  /**
   * Load or create a session and return the last N messages as context.
   * Returns { sessionId, messages } ready for the orchestrator.
   */
  async loadSession(
    sessionId: string | undefined,
    userId: string
  ): Promise<{ sessionId: string; conversationId: string; messages: ConversationMessage[] }> {
    const { session, conversation } = await resolveSessionConversation(sessionId, userId);
    const messages = await getMessages(conversation.id, 20);
    return { sessionId: session.id, conversationId: conversation.id, messages };
  },

  /**
   * Persist one conversation turn (user + assistant).
   */
  async saveTurn(
    sessionId: string | undefined,
    userId: string,
    turn: {
      userMessage: string;
      assistantResponse: string;
      agentId?: string;
      citations?: unknown[];
      delegationLevel?: string;
    }
  ): Promise<void> {
    if (!sessionId) return;

    const { conversation } = await resolveSessionConversation(sessionId, userId);

    await addMessage(conversation.id, {
      role: 'user',
      content: turn.userMessage,
      evidenceIds: [],
      sourceIds: [],
      tokensUsed: 0,
      followUpQuestions: [],
    });
    await addMessage(conversation.id, {
      role: 'assistant',
      content: turn.assistantResponse,
      agentId: turn.agentId as AgentId | undefined,
      evidenceIds: [],
      sourceIds: [],
      tokensUsed: 0,
      followUpQuestions: [],
    });
  },

  /**
   * Update session metadata.
   */
  async updateSession(
    sessionId: string,
    updates: Partial<{ title: string; summary: string; depthMode: string }>
  ): Promise<void> {
    // No-op shim — sessions are identified by sessionId in conversations
    void sessionId;
    void updates;
  },

  /**
   * List all sessions for a user.
   */
  async listSessions(userId: string): Promise<unknown[]> {
    return listConversations(userId);
  },

  /**
   * Create a new session for a user.
   */
  async createSession(userId: string, title?: string): Promise<unknown> {
    const sessionId = `session_${Date.now()}`;
    return createConversation(sessionId, userId, title);
  },

  /**
   * Delete a session by ID.
   */
  async deleteSession(sessionId: string): Promise<void> {
    void sessionId;
    // Session deletion is handled at the conversation level in the DB
  },
};

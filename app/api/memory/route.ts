import { NextRequest, NextResponse } from 'next/server';
import { memoryManager } from '@/lib/memory';

// GET /api/memory?sessionId=...&userId=...
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');
  const userId = searchParams.get('userId') || 'default';
  const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);

  if (!sessionId) {
    // List sessions for user
    const sessions = await memoryManager.listSessions(userId);
    return NextResponse.json({ sessions, userId });
  }

  const memory = await memoryManager.loadSession(sessionId, userId);
  return NextResponse.json({ sessionId, userId, memory });
}

// POST /api/memory — create new session
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { userId = 'default', title } = body;

  const session = await memoryManager.createSession(userId, title);
  return NextResponse.json({ session }, { status: 201 });
}

// DELETE /api/memory?sessionId=...
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');
  const userId = searchParams.get('userId') || 'default';

  if (!sessionId) return NextResponse.json({ error: 'sessionId required' }, { status: 400 });

  await memoryManager.deleteSession(sessionId);
  return NextResponse.json({ deleted: true, sessionId });
}

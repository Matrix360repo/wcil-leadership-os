import { NextRequest, NextResponse } from 'next/server';
import { memoryManager } from '@/lib/memory';

export async function GET(_req: NextRequest, { params }: { params: { sessionId: string } }) {
  const memory = await memoryManager.loadSession(params.sessionId, 'default');
  return NextResponse.json({ ...memory, sessionId: params.sessionId });
}

export async function PATCH(req: NextRequest, { params }: { params: { sessionId: string } }) {
  const body = await req.json();
  const { title } = body;
  await memoryManager.updateSession(params.sessionId, { title });
  return NextResponse.json({ updated: true, sessionId: params.sessionId });
}

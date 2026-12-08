import { NextResponse } from 'next/server';
import { getDepartments } from '@/lib/intel/departments';

export const dynamic = 'force-dynamic';

export async function GET() {
  const d = await getDepartments();
  return NextResponse.json({ departments: d.map(({ id, name, icon, focus, scope, missing }) => ({ id, name, icon, focus, scope, missing })) });
}

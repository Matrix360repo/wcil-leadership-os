import { NextResponse } from 'next/server';
import { PIN_COOKIE, PIN_MAX_AGE, pinToken, sameString } from '@/lib/pin';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const expected = process.env.DASHBOARD_PIN;
  if (!expected) return NextResponse.json({ ok: true });

  let pin = '';
  try {
    const body = await req.json();
    pin = String(body?.pin ?? '').replace(/\D/g, '').slice(0, 12);
  } catch {
    /* empty or bad body: treated as a wrong PIN */
  }

  if (!pin || !sameString(pin, expected)) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 1200));
    return NextResponse.json({ ok: false, error: 'Incorrect PIN. Try again.' }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(PIN_COOKIE, await pinToken(expected), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: PIN_MAX_AGE,
  });
  return res;
}

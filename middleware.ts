import { NextResponse, type NextRequest } from 'next/server';
import { PIN_COOKIE, pinToken, sameString } from '@/lib/pin';

// Every page and API call needs the PIN cookie, except the login screen itself,
// scheduled jobs and the admin upload (both check their own secrets).
// With DASHBOARD_PIN unset the gate is off (local development).
const OPEN: RegExp[] = [
  /^\/login\.html$/,
  /^\/api\/login$/,
  /^\/api\/cron\//,
  /^\/api\/admin\/upload$/,
];

export async function middleware(req: NextRequest) {
  const pin = process.env.DASHBOARD_PIN;
  if (!pin) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (OPEN.some((r) => r.test(pathname))) return NextResponse.next();
  // Integrations POST is authenticated with a Bearer secret by the route itself.
  if (pathname === '/api/integrations' && req.method === 'POST') return NextResponse.next();

  const cookie = req.cookies.get(PIN_COOKIE)?.value;
  if (cookie && sameString(cookie, await pinToken(pin))) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'PIN required' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login.html';
  url.search = '';
  // Send the visitor back to the deck after the PIN, if that is what they opened.
  if (pathname === '/deck' || pathname.startsWith('/deck/')) url.searchParams.set('next', '/deck');
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

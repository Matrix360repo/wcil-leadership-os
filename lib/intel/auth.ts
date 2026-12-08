import { NextRequest } from 'next/server';
/** Server-to-server auth for jobs and imports: Bearer CRON_SECRET or ADMIN_SECRET. */
export function isAuthorized(req: NextRequest): boolean {
  const h = req.headers.get('authorization') ?? '';
  return [process.env.CRON_SECRET, process.env.ADMIN_SECRET].some((s) => !!s && h === `Bearer ${s}`);
}

// PIN gate shared by middleware.ts (edge) and /api/login (node).
// The PIN lives only in the DASHBOARD_PIN environment variable; the cookie
// holds a SHA-256 of it, never the PIN itself. No Node-only imports here.
export const PIN_COOKIE = 'wcil_pin';
export const PIN_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function pinToken(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`wcil-leadership-os:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

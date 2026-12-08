// ============================================================
// LEADERSHIP OS — SUPABASE CLIENT
// With no SUPABASE_URL configured, getServerClient() returns the local
// preview database (lib/db/local-client.ts) seeded from brain-data/.
// ============================================================

import { createClient } from '@supabase/supabase-js';
import { createLocalClient } from './local-client';
import { hasDatabase } from '@/lib/brain/local';

// Server-side client (uses service_role for brain ingestion / admin ops)
export function createServerClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. ' +
      'Configure your environment variables as described in .env.example.'
    );
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    // Always read fresh rows: Next.js may otherwise reuse an identical earlier read
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

// Browser-side client (uses anon key — subject to RLS)
export function createBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }

  return createClient(url, key);
}

// Singleton pattern for server usage
let _serverClient: ReturnType<typeof createServerClient> | null = null;

export function getServerClient(): ReturnType<typeof createServerClient> {
  if (!_serverClient) {
    _serverClient = hasDatabase()
      ? createServerClient()
      : (createLocalClient() as unknown as ReturnType<typeof createServerClient>);
  }
  return _serverClient;
}

// Alias for backward compatibility
export const createSupabaseServerClient = createServerClient;

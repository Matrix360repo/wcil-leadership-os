// ============================================================
// ENTERPRISE INTELLIGENCE — shared helpers
// Company profile (multi-company config), LLM JSON calls, hashing,
// and the job runner (retries + execution log in audit_log).
// ============================================================
import { createHash } from 'crypto';
import { getServerClient } from '@/lib/db/client';
import { company, companyId as configCompanyId, companyName } from '@/lib/company';

export const db = () => getServerClient();

export function companyId(): string {
  return configCompanyId();
}

export interface CompanyProfile {
  id: string;
  name: string;
  industry: string;
  country: string;
  /** Search themes for the daily industry scan. */
  newsTopics: string[];
  /** How many competitors to track. */
  competitorCount: number;
}

/**
 * Company profile lives in system_config (key "company_profile:<id>") so a new
 * company can be onboarded by adding a row — nothing here is tied to one firm.
 * On first use a default profile is written from the environment.
 */
export async function getCompanyProfile(): Promise<CompanyProfile> {
  const id = companyId();
  const key = `company_profile:${id}`;
  const { data } = await db().from('system_config').select('value').eq('key', key).maybeSingle();
  if (data?.value) return { id, ...(data.value as Omit<CompanyProfile, 'id'>) };
  // Default profile comes from config/company.json (the single source of company identity)
  const profile: Omit<CompanyProfile, 'id'> = {
    name: companyName(),
    industry: company.industry,
    country: company.country,
    newsTopics: company.newsTopics,
    competitorCount: company.competitorCount,
  };
  await db().from('system_config').upsert({
    key, value: profile, description: 'Company profile used by the daily intelligence jobs', updated_at: new Date().toISOString(),
  });
  return { id, ...profile };
}

export function hash(s: string, len = 16): string {
  return createHash('sha256').update(s).digest('hex').slice(0, len);
}

export function normaliseTitle(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
}

/** Chat completion that must return JSON. */
export async function llmJSON<T = unknown>(system: string, user: string, opts: { model?: string; timeoutMs?: number } = {}): Promise<T | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60000);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: opts.model ?? process.env.OPENAI_MODEL_FAST ?? 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system + ' Respond with a single valid JSON object.' }, { role: 'user', content: user }],
      }),
    });
    if (!r.ok) {
      console.error('llmJSON failed', r.status, (await r.text()).slice(0, 200));
      return null;
    }
    const j = await r.json();
    return JSON.parse(j.choices?.[0]?.message?.content ?? 'null') as T;
  } catch (e) {
    console.error('llmJSON error', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse the first JSON object/array found in free text (web search answers). */
export function extractJSON<T = unknown>(text: string): T | null {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = m ? m[1] : text;
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  for (let end = body.length; end > start; end--) {
    const ch = body[end - 1];
    if (ch !== '}' && ch !== ']') continue;
    try { return JSON.parse(body.slice(start, end)) as T; } catch { /* keep shrinking */ }
  }
  return null;
}

export interface JobResult { [k: string]: unknown }

/**
 * Runs a job with retries and writes an execution record to audit_log
 * (action "job_run"), so every run, failure and retry is visible.
 */
export async function runJob(name: string, fn: () => Promise<JobResult>, retries = 1): Promise<JobResult & { status: string }> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  let attempt = 0;
  let lastErr = '';
  while (attempt <= retries) {
    attempt++;
    try {
      const result = await fn();
      const rec = { status: 'success', job: name, startedAt, finishedAt: new Date().toISOString(), durationMs: Date.now() - t0, attempts: attempt, result };
      await db().from('audit_log').insert({ action: 'job_run', resource_type: name, resource_id: companyId(), new_state: rec });
      return { status: 'success', ...result };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      console.error(`job ${name} attempt ${attempt} failed:`, lastErr);
    }
  }
  const rec = { status: 'failed', job: name, startedAt, finishedAt: new Date().toISOString(), durationMs: Date.now() - t0, attempts: attempt, error: lastErr };
  await db().from('audit_log').insert({ action: 'job_run', resource_type: name, resource_id: companyId(), new_state: rec });
  return { status: 'failed', error: lastErr };
}

/** Keep only items whose URL (or at least its host) was actually retrieved by the search. */
export function retrievedUrl(url: string | undefined, citations: { url: string }[]): string | null {
  if (!url) return null;
  const clean = url.replace(/[?#].*$/, '').replace(/\/$/, '');
  const exact = citations.find((c) => c.url.replace(/[?#].*$/, '').replace(/\/$/, '') === clean);
  if (exact) return exact.url;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const sameHost = citations.find((c) => { try { return new URL(c.url).hostname.replace(/^www\./, '') === host; } catch { return false; } });
    return sameHost ? url : null;
  } catch { return null; }
}

/**
 * Confirms a source link is real by opening it: 2xx/3xx only, and a deep link that
 * silently redirects to the site's home page (a common "not found" pattern) is rejected.
 */
export async function urlExists(url: string, timeoutMs = 8000): Promise<string | null> {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(u.toString(), {
      redirect: 'follow', signal: ctl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LeadershipOS-SourceCheck/1.0)', Accept: 'text/html,application/pdf,*/*' },
    });
    r.body?.cancel().catch(() => {});
    if (r.status >= 400) return null;
    const final = new URL(r.url || u.toString());
    if (u.pathname.length > 1 && (final.pathname === '/' || final.pathname === '')) return null;
    return u.toString();
  } catch { return null; } finally { clearTimeout(t); }
}

/** A source is accepted if the search tool retrieved it, or if the page is confirmed to exist. */
export async function verifiedSource(raw: string | undefined, citations: { url: string }[]): Promise<string | null> {
  // Models sometimes join several links in one field: keep the first well-formed URL only
  const url = raw?.match(/https?:\/\/[^\s"'<>,;]+/)?.[0]?.split(/%20/)[0]?.replace(/[).\]]+$/, '');
  return retrievedUrl(url, citations) ?? (url ? urlExists(url) : null);
}

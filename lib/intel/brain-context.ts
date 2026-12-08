// ============================================================
// ENTERPRISE BRAIN EXTENSIONS
// Adds stored market intelligence (daily news, competitor observations,
// latest briefing) and department scope to every agent's context.
// ============================================================
import { db, companyId } from './core';
import { getDepartments, allowedMetrics } from './departments';

import type { Citation } from '@/types';

const INTEL_TRIGGER = /\b(news|market|industry|sector|opportunit\w*|threat\w*|competit\w*|rival\w*|peer\w*|briefing|policy|regulat\w*|diesel|fuel|freight|toll|e-?way|gst|ev|electric|warehous\w*|cold chain|rail|contract\w*|deal\w*|expan\w*|launch\w*|partner\w*|trend\w*|what'?s new|today|this week|latest|recent)\b/i;

let compCache: { at: number; names: { id: string; name: string; short: string }[] } | null = null;
async function competitorNames() {
  if (compCache && Date.now() - compCache.at < 5 * 60e3) return compCache.names;
  const { data } = await db().from('entities').select('id,name').eq('entity_type', 'competitor').eq('company_id', companyId());
  const names = (data ?? []).map((c: { id: string; name: string }) => ({ ...c, short: c.name.replace(/\b(limited|ltd\.?|pvt\.?|private|india|logistics|corporation|corp\.?|of)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase() }));
  compCache = { at: Date.now(), names };
  return names;
}

export async function buildMarketIntel(query: string): Promise<{ context: string; citations: Citation[] }> {
  try {
    const q = query.toLowerCase();
    const comps = await competitorNames();
    const mentioned = comps.filter((c) => c.short.length > 2 && q.includes(c.short.split(' ')[0]));
    if (!INTEL_TRIGGER.test(query) && !mentioned.length) return { context: '', citations: [] };

    const since30 = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
    const since90 = new Date(Date.now() - 90 * 86400e3).toISOString().slice(0, 10);
    const words = q.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 4).slice(0, 6);

    const [newsRes, obsRes, briefRes] = await Promise.all([
      db().from('events').select('id,event_name,event_date,description,raw').eq('event_type', 'industry_news').eq('company_id', companyId()).is('raw->>duplicateOf', null).gte('event_date', since30).order('event_date', { ascending: false }).limit(150),
      db().from('events').select('id,event_name,event_date,description,raw').eq('event_type', 'competitor_observation').eq('company_id', companyId()).gte('event_date', since90).order('event_date', { ascending: false }).limit(200),
      db().from('events').select('event_date,event_name,description').eq('event_type', 'exec_summary').eq('company_id', companyId()).order('event_date', { ascending: false }).limit(1),
    ]);
    const score = (t: string) => words.reduce((s, w) => s + (t.toLowerCase().includes(w) ? 1 : 0), 0);
    const news = (newsRes.data ?? [])
      .map((n) => ({ n, s: score(n.event_name + ' ' + n.description) * 30 + (n.raw?.relevance ?? 0) }))
      .sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.n);
    const obs = (obsRes.data ?? [])
      .filter((o) => !mentioned.length || mentioned.some((m) => m.id === o.raw?.competitorId))
      .map((o) => ({ o, s: score(o.event_name + ' ' + o.description) }))
      .sort((a, b) => b.s - a.s || (a.o.event_date < b.o.event_date ? 1 : -1)).slice(0, 10).map((x) => x.o);

    const parts: string[] = [];
    const citations: Citation[] = [];
    if (comps.length) parts.push(`\n### Tracked competitors (auto-discovered)\n${comps.map((c) => c.name).join(', ')}`);
    if (news.length) {
      parts.push('\n### Stored industry news (daily scan, dated, AI-scored for relevance)');
      for (const n of news) {
        parts.push(`- ${n.event_date} · ${n.event_name} — ${n.description} | relevance ${n.raw?.relevance ?? '?'}/100; opportunity: ${n.raw?.opportunity ?? 'n/a'} [Source: ${n.raw?.url}]`);
        citations.push({ id: `web-${n.id}`, sourceId: n.raw?.url ?? n.id, sourceName: n.raw?.source ?? 'news', text: n.event_name });
      }
    }
    if (obs.length) {
      parts.push('\n### Competitor observations (dated history)');
      for (const o of obs) {
        parts.push(`- ${o.event_date} · ${o.raw?.competitor} · ${o.raw?.type}: ${o.event_name} — ${o.description} [Source: ${o.raw?.url}]`);
        citations.push({ id: `web-${o.id}`, sourceId: o.raw?.url ?? o.id, sourceName: o.raw?.source ?? 'competitor', text: o.event_name });
      }
    }
    const b = briefRes.data?.[0];
    if (b) parts.push(`\n### Latest executive briefing (${b.event_date})\n${b.event_name}: ${b.description}`);
    if (!parts.length) return { context: '', citations: [] };
    return {
      context: '\n\n## MARKET INTELLIGENCE (stored by the daily jobs; cite the URL, give the date)\n' + parts.join('\n'),
      citations,
    };
  } catch (e) {
    console.error('market intel context error', e);
    return { context: '', citations: [] };
  }
}

export async function departmentScope(deptId?: string): Promise<{ allowed: Set<string> | null; instruction: string }> {
  if (!deptId) return { allowed: null, instruction: '' };
  const dept = (await getDepartments()).find((d) => d.id === deptId);
  if (!dept) return { allowed: null, instruction: '' };
  const allowed = await allowedMetrics(deptId);
  const instruction = dept.scope === 'all'
    ? `## USER VIEW: ${dept.name} — organisation-wide access. Give a consolidated, cross-department answer.\n\n`
    : `## USER VIEW: ${dept.name} department (focus: ${dept.focus}).\n` +
      `ACCESS SCOPE: this user may only see ${dept.name} data. Company figures in the context below are already limited to this department. ` +
      `If asked for another department's internal figures, say they are outside this department's access and suggest asking the CEO view. ` +
      `Public market news and competitor information may be shared.` +
      (dept.missing.length ? ` Not yet connected for this department: ${dept.missing.map((m) => `${m.data} (${m.system})`).join('; ')} — say so if asked.` : '') + '\n\n';
  return { allowed, instruction };
}

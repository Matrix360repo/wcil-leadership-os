// ============================================================
// DEPARTMENT VIEWS + ACCESS SCOPE
// Which metrics belong to which function. Values always come live from
// the facts table; this file only maps metrics to departments.
// Override per company in system_config key "departments:<companyId>".
// ============================================================
import { db, companyId } from './core';
import { company, isShownFact } from '@/lib/company';

export interface DeptKpi { metric: string; label: string; format: 'inr' | 'cr' | 'pct' | 'int' | 'days' | 'sqft' | 'x' | 'tco2' | 'teu' | 'years' }
export interface Department {
  id: string; name: string; icon: string; focus: string;
  kpis: DeptKpi[];
  /** Data this function needs that is not yet connected, and the system it would come from. */
  missing: { data: string; system: string }[];
  /** CEO sees everything; other departments only their own metrics. */
  scope: 'all' | 'own';
}

/** Departments come from config/company.json; system_config can override per company. */
export const DEFAULT_DEPARTMENTS: Department[] = company.departments as Department[];

/** Metrics computed from others (not stored). Keyed by metric → (inputs, formula). */
const DERIVED: Record<string, { inputs: string[]; calc: (get: (m: string, p: string) => number | undefined, p: string) => number | undefined }> = {};

export async function getDepartments(): Promise<Department[]> {
  const { data } = await db().from('system_config').select('value').eq('key', `departments:${companyId()}`).maybeSingle();
  return (Array.isArray(data?.value) ? data!.value : DEFAULT_DEPARTMENTS) as Department[];
}

export function periodRank(p: string): number {
  // ISO dates (e.g. shareholding "2026-03-31") rank by the fiscal year they fall in
  const iso = p.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (iso) { const y = Number(iso[1]) + (Number(iso[2]) > 3 ? 1 : 0); return y * 10 + Math.ceil(((Number(iso[2]) + 8) % 12 + 1) / 3); }
  const fy = p.match(/FY(\d{4})/); if (!fy) return 0;
  const y = Number(fy[1]) * 10;
  const q = p.match(/Q([1-4])/); if (q) return y + Number(q[1]);
  const h = p.match(/H([12])/); if (h) return y + Number(h[1]) * 2;
  return y + 4.5;
}

export async function departmentView(id: string) {
  const depts = await getDepartments();
  const dept = depts.find((d) => d.id === id);
  if (!dept) return null;
  const base = dept.kpis.map((x) => x.metric).filter((m) => !DERIVED[m]);
  const needs = new Set(base);
  dept.kpis.forEach((x) => DERIVED[x.metric]?.inputs.forEach((m) => needs.add(m)));
  const { data } = await db().from('facts').select('id,metric,period,value,unit,source_id,source_ref,raw,verification_status').in('metric', Array.from(needs)).eq('company_id', companyId());
  const rows = (data ?? []).filter(isShownFact);
  const get = (m: string, p: string) => rows.find((r) => r.metric === m && r.period === p)?.value as number | undefined;
  const kpis = dept.kpis.map((kp) => {
    let series: { period: string; value: number; unit?: string; scope?: string; factId?: string; sourceId?: string; sourceRef?: string | null; url?: string | null; web?: boolean }[];
    const d = DERIVED[kp.metric];
    if (d) {
      const periods = Array.from(new Set(rows.filter((r) => r.metric === d.inputs[0]).map((r) => r.period)));
      series = periods.map((p) => ({ period: p, value: d.calc(get, p) })).filter((x): x is { period: string; value: number } => x.value != null);
    } else {
      series = rows.filter((r) => r.metric === kp.metric && r.value != null).map((r) => ({
        period: r.period, value: Number(r.value), unit: r.unit, factId: r.id, sourceId: r.source_id, sourceRef: r.source_ref,
        scope: (r.raw as { scope?: string } | null)?.scope,
        url: (r.raw as { url?: string } | null)?.url ?? null, web: r.verification_status === 'web-confirmed',
      }));
    }
    series.sort((a, b) => periodRank(a.period) - periodRank(b.period));
    const fy = series.filter((s) => /^FY\d{4}$/.test(s.period));
    const latest = series[series.length - 1] ?? null;
    const latestFY = fy[fy.length - 1] ?? null;
    // YoY only within the same reporting scope (never consolidated vs standalone)
    const prevFY = fy.filter((s) => s !== latestFY && s.scope === latestFY?.scope).pop() ?? null;
    const yoy = latestFY && prevFY && prevFY.value ? ((latestFY.value - prevFY.value) / Math.abs(prevFY.value)) * 100 : null;
    return { ...kp, latest, latestFY, prevFY, yoy, series, available: series.length > 0 };
  });
  return { department: dept, kpis, coverage: { available: kpis.filter((x) => x.available).length, total: kpis.length }, generatedAt: new Date().toISOString() };
}

/** Metrics a department may see (CEO: all). Used by the AI Brain to respect scope. */
export async function allowedMetrics(deptId?: string): Promise<Set<string> | null> {
  if (!deptId) return null;
  const dept = (await getDepartments()).find((d) => d.id === deptId);
  if (!dept || dept.scope === 'all') return null;
  const s = new Set(dept.kpis.map((x) => x.metric));
  dept.kpis.forEach((x) => DERIVED[x.metric]?.inputs.forEach((m) => s.add(m)));
  return s;
}

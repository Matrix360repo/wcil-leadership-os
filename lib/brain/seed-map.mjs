// ============================================================
// COMPANY BRAIN — mapping from the brain-data JSON package to the
// Supabase table rows (db/migrations/001_initial_schema.sql).
// Shared by scripts/load-brain.mjs (writes to Supabase) and
// lib/brain/local.ts (serves the same rows before Supabase is
// connected), so both always agree. No company is named here:
// identity comes from config/company.json.
// ============================================================

const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const clean = (v) => (v === '' || v === undefined ? null : v);

/** Split long text into passage-sized chunks on paragraph / bullet boundaries. */
export function chunk(text, max = 1800) {
  const paras = String(text).split(/\n\s*\n|\n(?=[A-Z0-9•\-])/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length + 1 > max) { chunks.push(cur); cur = ''; }
    cur = cur ? `${cur}\n${p}` : p;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/**
 * @param {object} pkg   raw arrays: sources, facts, passages, entities, events, gaps, scenarios,
 *                       insights, pdfPages, citations, revisions
 * @param {object} cfg   config/company.json
 * @returns rows per table
 */
export function buildBrainRows(pkg, cfg) {
  const COMPANY = cfg.id;
  const own = (r) => !r.company_id || r.company_id === COMPANY; // never load another company's records

  const sources = (pkg.sources || []).filter(own).map((s) => ({
    id: s.source_id,
    company_id: COMPANY,
    title: s.title,
    source_type: clean(s.category),
    period_covered: clean(s.period),
    filing_date: isoDate(s.period),
    url: clean(s.url),
    document_status: clean(s.original_state),
    raw: s,
  }));

  const facts = (pkg.facts || []).filter(own).map((f) => ({
    id: f.fact_id,
    company_id: COMPANY,
    metric: f.metric,
    value: typeof f.value === 'number' ? f.value : null,
    value_text: `${f.metric.replace(/_/g, ' ')}: ${f.value} ${f.unit ?? ''} (${f.period ?? ''}, ${f.scope ?? ''})`.trim(),
    unit: clean(f.unit),
    period: clean(f.period),
    period_end: isoDate(f.period_end),
    source_id: clean(f.source_id),
    source_ref: clean(f.evidence_locator) ?? (f.report_line ? `evidence/research_report.md:L${f.report_line}` : null),
    confidence: f.claim_type === 'calculated' ? 'estimated' : 'medium',
    verification_status: clean(f.verification),
    notes: clean(f.notes),
    tags: [f.claim_type, f.scope, f.metric, f.qualifier].filter(Boolean),
    raw: f,
  }));

  const passages = (pkg.passages || []).filter(own).map((p) => ({
    id: p.passage_id,
    company_id: COMPANY,
    source_id: p.source_id,
    content: p.text,
    passage_type: clean(p.claim_type),
    page_ref: clean(p.locator),
    section_ref: clean(p.section),
    tags: [p.access_class, p.verification].filter(Boolean),
    raw: p,
  }));

  // Structured insights (leadership signals, risks, commentary, assets…) are passages typed by kind
  for (const i of (pkg.insights || []).filter(own)) {
    passages.push({
      id: i.insight_id,
      company_id: COMPANY,
      source_id: i.source_id,
      content: `${i.title}: ${i.text}`,
      passage_type: i.kind,
      page_ref: clean(i.locator),
      section_ref: i.title,
      tags: ['insight', i.kind, i.claim_type].filter(Boolean),
      raw: i,
    });
  }

  // Executive research PDF pages → chunked passages under the research source
  const ex = cfg.executiveResearch;
  if (ex && Array.isArray(pkg.pdfPages)) {
    pkg.pdfPages.forEach((pageText, i) => {
      chunk(pageText).forEach((c, j) => {
        passages.push({
          id: `${ex.sourceId}-P${String(i + 1).padStart(2, '0')}-${j + 1}`,
          company_id: COMPANY,
          source_id: ex.sourceId,
          content: c,
          passage_type: 'executive_research',
          page_ref: `page=${i + 1}`,
          section_ref: null,
          tags: ex.tags || ['executive_research'],
          raw: { page: i + 1, chunk: j + 1, file: ex.file },
        });
      });
    });
  }

  const entities = (pkg.entities || []).filter(own).map((e) => ({
    id: e.entity_id,
    company_id: COMPANY,
    name: e.name,
    entity_type: e.entity_type ?? (e.profile?.role === 'leader' ? 'person' : null),
    description: clean(e.relationship),
    attributes: { source_id: e.source_id, verification: e.verification, ...(e.profile ? { profile: e.profile } : {}) },
    raw: e,
  }));

  const events = (pkg.events || []).filter(own).map((e) => ({
    id: e.event_id,
    company_id: COMPANY,
    event_name: e.event,
    event_date: isoDate(e.event_date),
    description: e.notes ? `${e.event}. ${e.notes}` : e.event,
    source_id: clean(e.source_id),
    raw: e,
  }));

  const gaps = (pkg.gaps || []).filter(own).map((g) => ({
    id: g.gap_id,
    company_id: COMPANY,
    gap_description: g.issue,
    domain: clean(g.proposed_owner),
    status: clean(g.status),
    recommended_action: clean(g.action),
    raw: g,
  }));

  const scenarios = (pkg.scenarios || []).filter(own).map((s) => ({
    id: s.scenario_id,
    company_id: COMPANY,
    scenario_name: s.label,
    scenario_type: clean(s.status),
    description: clean(s.trigger),
    assumptions: {
      base_fact_id: s.base_fact_id, base_metric: s.base_metric, base_period: s.base_period,
      horizon_years: s.horizon_years, annual_growth: s.annual_growth, ebitda_margin: s.ebitda_margin,
    },
    outputs: null, // computed from the base fact at read time — never stored
    raw: s,
  }));

  const citations = (pkg.citations || []).map((c) => ({
    passage_id: c.passage_id,
    citation_type: [c.status, c.source_id, c.url].filter(Boolean).join(' | '),
  }));

  const revisions = (pkg.revisions || []).filter(own).map((r) => ({
    company_id: COMPANY,
    entity_type: 'source',
    entity_id: r.prior_source_id,
    revision_type: 'restatement',
    old_value: { source_id: r.prior_source_id },
    new_value: { source_id: r.new_source_id, affected: r.affected, retained: r.retained },
    source_id: r.new_source_id,
    notes: [r.revision_id, r.status, r.locator].filter(Boolean).join(' | '),
  }));

  return { sources, facts, passages, entities, events, gaps, scenarios, citations, revisions };
}

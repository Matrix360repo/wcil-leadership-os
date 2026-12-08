// ============================================================
// LOCAL COMPANY BRAIN — the same rows scripts/load-brain.mjs writes
// to Supabase, built from brain-data/ in memory. Used only when no
// database is configured, so the dashboard works (read-only) before
// Supabase is connected. Once SUPABASE_URL is set, Supabase is the
// only source of truth.
// ============================================================
import { company } from '@/lib/company';
import { buildBrainRows } from './seed-map.mjs';
import sources from '@/brain-data/sources.json';
import facts from '@/brain-data/facts.json';
import passages from '@/brain-data/passages.json';
import entities from '@/brain-data/entities.json';
import events from '@/brain-data/events.json';
import gaps from '@/brain-data/gaps.json';
import scenarios from '@/brain-data/scenarios.json';
import insights from '@/brain-data/insights.json';
import pdfPages from '@/brain-data/executive_research_pdf_pages.json';

export type BrainTable = 'sources' | 'facts' | 'passages' | 'entities' | 'events' | 'gaps' | 'scenarios';
type Row = Record<string, unknown>;

let cache: Record<BrainTable, Row[]> | null = null;

export function localBrain(): Record<BrainTable, Row[]> {
  if (!cache) {
    cache = buildBrainRows({ sources, facts, passages, entities, events, gaps, scenarios, insights, pdfPages }, company) as Record<BrainTable, Row[]>;
  }
  return cache!;
}

/** True when a Supabase database is configured for this deployment. */
export function hasDatabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

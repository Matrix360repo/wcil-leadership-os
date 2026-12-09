/**
 * Company Intelligence Brain loader (no npm packages needed — Node 18+).
 *
 * Loads the company's brain-data/ package (sources, facts, passages,
 * insights, entities, events, gaps, scenarios and the executive research
 * PDF pages) into the Supabase tables created by db/migrations. The company
 * comes from config/company.json — this script names no company. Passages get
 * OpenAI text-embedding-3-small vectors for semantic search. Safe to re-run:
 * rows are upserted by id.
 *
 * Usage:
 *   node --env-file=.env scripts/load-brain.mjs [--source ./brain-data] [--no-embed] [--dry-run]
 *
 * Env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY
 *      (or SUPABASE_SERVICE_KEY), OPENAI_API_KEY
 */

import fs from 'node:fs';
import path from 'node:path';
import { buildBrainRows } from '../lib/brain/seed-map.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : dflt;
};
const SOURCE_DIR = arg('--source', './brain-data');
const DRY = process.argv.includes('--dry-run');
const EMBED = !process.argv.includes('--no-embed') && !DRY;

const cfg = JSON.parse(fs.readFileSync(new URL('../config/company.json', import.meta.url), 'utf-8'));
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
  .trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
const OPENAI_KEY = (process.env.OPENAI_API_KEY || '').trim();

if (!DRY && (!SUPABASE_URL || !SUPABASE_KEY)) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}
if (EMBED && !OPENAI_KEY) {
  console.error('Missing OPENAI_API_KEY (or pass --no-embed).');
  process.exit(1);
}

const load = (name) => {
  const p = path.join(SOURCE_DIR, name);
  if (!fs.existsSync(p)) { console.warn(`⚠ ${name} not found — skipped`); return []; }
  return JSON.parse(fs.readFileSync(p, 'utf-8'));
};

async function rest(method, table, body, query = '') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}${query}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${table} → ${res.status}: ${await res.text()}`);
}

async function upsert(table, rows, conflict = 'id') {
  if (DRY) { console.log(`(dry run) ${table}: ${rows.length} rows`); return; }
  for (let i = 0; i < rows.length; i += 200) {
    await rest('POST', table, rows.slice(i, i + 200), `?on_conflict=${conflict}`);
  }
  console.log(`✓ ${table}: ${rows.length} rows`);
}

async function embedAll(texts) {
  const out = [];
  const BATCH = 10;
  for (let i = 0; i < texts.length; i += BATCH) {
    let res;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        res = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'text-embedding-3-small', input: texts.slice(i, i + BATCH) }),
        });
      } catch (err) {
        if (attempt === 4) throw err; // network error: retry
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      if (res.ok || (res.status !== 429 && res.status < 500)) break;
      await new Promise((r) => setTimeout(r, 2000 * attempt)); // back off and retry
    }
    if (!res.ok) throw new Error(`OpenAI embeddings → ${res.status}: ${await res.text()}`);
    const json = await res.json();
    out.push(...json.data.map((d) => d.embedding));
  }
  return out;
}

const rows = buildBrainRows({
  sources: load('sources.json'),
  facts: load('facts.json'),
  passages: load('passages.json'),
  entities: load('entities.json'),
  events: load('events.json'),
  gaps: load('gaps.json'),
  scenarios: load('scenarios.json'),
  insights: load('insights.json'),
  pdfPages: cfg.executiveResearch ? load(cfg.executiveResearch.pagesFile) : [],
  citations: load('passage_citations.json'),
  revisions: load('revisions.json'),
}, cfg);

// Integrity checks before writing anything
const sourceIds = new Set(rows.sources.map((s) => s.id));
const dangling = [...rows.facts, ...rows.passages, ...rows.events]
  .filter((r) => r.source_id && !sourceIds.has(r.source_id))
  .map((r) => `${r.id} → ${r.source_id}`);
if (dangling.length) {
  console.error(`✗ ${dangling.length} record(s) cite a source that is not in sources.json:\n  ${dangling.join('\n  ')}`);
  process.exit(1);
}
const ids = new Set();
for (const t of ['facts', 'passages', 'entities', 'events', 'gaps', 'scenarios']) {
  for (const r of rows[t]) { const k = `${t}:${r.id}`; if (ids.has(k)) { console.error(`✗ duplicate id ${k}`); process.exit(1); } ids.add(k); }
}

console.log(`Company ${cfg.id} (${cfg.legalName}) — loading from ${SOURCE_DIR}${DRY ? ' [dry run]' : ` into ${SUPABASE_URL}`}`);

if (EMBED) {
  console.log(`Embedding ${rows.passages.length} passages...`);
  const vecs = await embedAll(rows.passages.map((p) => p.content));
  rows.passages.forEach((p, i) => { p.embedding = JSON.stringify(vecs[i]); });
}

await upsert('sources', rows.sources); // first: passages/events reference sources
await upsert('facts', rows.facts);
await upsert('passages', rows.passages);
await upsert('entities', rows.entities);
await upsert('events', rows.events);
await upsert('gaps', rows.gaps);
await upsert('scenarios', rows.scenarios);

if (!DRY) {
  // uuid-keyed tables: replace this company's contents so re-runs don't duplicate
  if (rows.citations.length) {
    await rest('DELETE', 'passage_citations', undefined, '?passage_id=not.is.null');
    await upsert('passage_citations', rows.citations, 'id');
  }
  await rest('DELETE', 'revisions', undefined, `?company_id=eq.${encodeURIComponent(cfg.id)}`);
  if (rows.revisions.length) await upsert('revisions', rows.revisions, 'id');
}

console.log('Done.');

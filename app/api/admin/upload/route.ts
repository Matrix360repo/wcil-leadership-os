/**
 * Leadership OS — Admin Document Upload Pipeline
 * Requirement 6: Future Data Management
 *
 * Accepts: PDF, Excel (.xlsx/.xls), CSV, DOCX, JSON, TXT
 * Pipeline: Authenticate → Parse → Extract text → Embed → Store in Supabase
 * Access: service_role key required (admin only)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerClient } from '@/lib/db/client';
import { companyId } from '@/lib/company';

export const runtime = 'nodejs';
export const maxDuration = 120; // document parsing can be slow

// ─── Types ────────────────────────────────────────────────────────────────────

interface UploadResult {
  success: boolean;
  filename: string;
  fileType: string;
  recordsIngested: {
    passages?: number;
    facts?: number;
    sources?: number;
  };
  errors: string[];
  warnings: string[];
}

interface ExtractedPassage {
  id: string;
  title: string;
  content: string;
  source: string;
  page?: number;
  date?: string;
  tags?: string[];
}

interface ExtractedFact {
  id: string;
  claim: string;
  category: string;
  subcategory?: string;
  source: string;
  confidence: number;
  date?: string;
}

// ─── Authentication ───────────────────────────────────────────────────────────

function checkAdminAuth(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return false;

  // Bearer token must match ADMIN_SECRET env var
  const token = authHeader.replace('Bearer ', '').trim();
  const adminSecret = process.env.ADMIN_SECRET;

  if (!adminSecret) {
    console.error('ADMIN_SECRET env var not set');
    return false;
  }

  return token === adminSecret;
}

// ─── Text extraction helpers ──────────────────────────────────────────────────

async function extractFromCSV(content: string, filename: string): Promise<ExtractedPassage[]> {
  const lines = content.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
  const passages: ExtractedPassage[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    if (values.length < 2) continue;

    const row: Record<string, string> = {};
    headers.forEach((h, idx) => { row[h] = values[idx] ?? ''; });

    // Build a readable passage from the row
    const rowText = Object.entries(row)
      .filter(([, v]) => v && v.trim())
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');

    if (rowText.trim().length < 20) continue;

    passages.push({
      id: `upload-${filename.replace(/\W/g, '-')}-row${i}`,
      title: `${filename} — Row ${i}`,
      content: rowText,
      source: filename,
      tags: ['uploaded', 'csv'],
    });
  }

  return passages;
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      inQuotes = !inQuotes;
    } else if (line[i] === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += line[i];
    }
  }
  result.push(current.trim());
  return result;
}

async function extractFromJSON(
  content: string,
  filename: string
): Promise<{ passages: ExtractedPassage[]; facts: ExtractedFact[] }> {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return { passages: [], facts: [] };
  }

  const passages: ExtractedPassage[] = [];
  const facts: ExtractedFact[] = [];

  // If it looks like a passages array
  if (Array.isArray(data)) {
    const arr = data as Record<string, unknown>[];
    for (const item of arr) {
      if (typeof item !== 'object' || !item) continue;

      if (item['content'] && typeof item['content'] === 'string') {
        passages.push({
          id: String(item['id'] ?? `upload-${filename}-${passages.length}`),
          title: String(item['title'] ?? filename),
          content: String(item['content']),
          source: String(item['source'] ?? filename),
          page: typeof item['page'] === 'number' ? item['page'] : undefined,
          date: typeof item['date'] === 'string' ? item['date'] : undefined,
          tags: Array.isArray(item['tags'])
            ? [...(item['tags'] as string[]), 'uploaded']
            : ['uploaded'],
        });
      } else if (item['claim'] && typeof item['claim'] === 'string') {
        facts.push({
          id: String(item['id'] ?? `fact-${filename}-${facts.length}`),
          claim: String(item['claim']),
          category: String(item['category'] ?? 'general'),
          subcategory: typeof item['subcategory'] === 'string' ? item['subcategory'] : undefined,
          source: String(item['source'] ?? filename),
          confidence: typeof item['confidence'] === 'number' ? item['confidence'] : 0.8,
          date: typeof item['date'] === 'string' ? item['date'] : undefined,
        });
      }
    }
  }

  return { passages, facts };
}

async function extractFromText(content: string, filename: string): Promise<ExtractedPassage[]> {
  // Split on paragraph breaks or section markers
  const sections = content
    .split(/\n{2,}|(?=^#{1,3}\s)/m)
    .map(s => s.trim())
    .filter(s => s.length > 50);

  return sections.map((section, i) => {
    const firstLine = section.split('\n')[0].replace(/^#+\s*/, '');
    return {
      id: `upload-${filename.replace(/\W/g, '-')}-sec${i}`,
      title: firstLine.length < 100 ? firstLine : `${filename} — Section ${i + 1}`,
      content: section,
      source: filename,
      tags: ['uploaded', 'text'],
    };
  });
}

// ─── OpenAI embedding ─────────────────────────────────────────────────────────

async function embedTexts(texts: string[]): Promise<number[][]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const BATCH_SIZE = 100;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: batch,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI embedding failed: ${err}`);
    }

    const json = await response.json() as { data: { embedding: number[] }[] };
    allEmbeddings.push(...json.data.map(d => d.embedding));
  }

  return allEmbeddings;
}

// ─── Supabase ingestion ───────────────────────────────────────────────────────

async function ingestPassages(
  passages: ExtractedPassage[],
  uploadedBy: string
): Promise<{ count: number; errors: string[] }> {
  if (passages.length === 0) return { count: 0, errors: [] };

  const supabase = getServerClient();
  const errors: string[] = [];

  // Embed all passage content
  const texts = passages.map(p => `Title: ${p.title}\n\n${p.content}`);
  let embeddings: number[][];
  try {
    embeddings = await embedTexts(texts);
  } catch (err) {
    return {
      count: 0,
      errors: [`Embedding failed: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  // Record the source document first (passages reference it)
  const sourceId = `src-upload-${Date.now()}`;
  const { error: srcErr } = await supabase.from('sources').upsert([{
    id: sourceId,
    company_id: companyId(),
    title: passages[0].source,
    source_type: 'uploaded_document',
    filing_date: new Date().toISOString().split('T')[0],
    document_status: 'uploaded_pending_review',
    raw: { uploaded_by: uploadedBy, passage_count: passages.length },
  }], { onConflict: 'id' });
  if (srcErr) return { count: 0, errors: [`Source upsert failed: ${srcErr.message}`] };

  const rows = passages.map((p, i) => ({
    id: p.id,
    company_id: companyId(),
    source_id: sourceId,
    content: p.content,
    passage_type: 'uploaded',
    page_ref: p.page != null ? `page=${p.page}` : null,
    section_ref: p.title,
    tags: [...(p.tags ?? []), `uploaded_by:${uploadedBy}`],
    embedding: JSON.stringify(embeddings[i]),
    raw: { title: p.title, source: p.source, date: p.date ?? null },
  }));

  const { error } = await supabase
    .from('passages')
    .upsert(rows, { onConflict: 'id' });

  if (error) errors.push(`Passages upsert failed: ${error.message}`);

  return { count: errors.length === 0 ? rows.length : 0, errors };
}

async function ingestFacts(
  facts: ExtractedFact[],
  uploadedBy: string
): Promise<{ count: number; errors: string[] }> {
  if (facts.length === 0) return { count: 0, errors: [] };

  const supabase = getServerClient();
  const errors: string[] = [];

  // Uploaded claims are stored as text facts pending review: they carry no
  // numeric value until a reviewer confirms metric, period, unit and scope.
  const rows = facts.map((f) => ({
    id: f.id,
    company_id: companyId(),
    metric: [f.category, f.subcategory].filter(Boolean).join('_').toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    value: null,
    value_text: f.claim,
    period: f.date ?? null,
    source_ref: f.source,
    confidence: f.confidence >= 0.8 ? 'high' : f.confidence >= 0.5 ? 'medium' : 'low',
    verification_status: 'uploaded_pending_review',
    tags: ['uploaded', `uploaded_by:${uploadedBy}`],
    raw: { ...f, uploaded_by: uploadedBy },
  }));

  const { error } = await supabase
    .from('facts')
    .upsert(rows, { onConflict: 'id' });

  if (error) errors.push(`Facts upsert failed: ${error.message}`);

  return { count: errors.length === 0 ? rows.length : 0, errors };
}

// ─── POST handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse> {
  // 1. Admin authentication
  if (!checkAdminAuth(req)) {
    return NextResponse.json(
      { error: 'Unauthorized — provide Authorization: Bearer <ADMIN_SECRET> header' },
      { status: 401 }
    );
  }

  // 2. Parse multipart form data
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Failed to parse form data' }, { status: 400 });
  }

  const file = formData.get('file') as File | null;
  const uploadedBy = (formData.get('uploadedBy') as string | null) ?? 'admin';
  const targetTable = (formData.get('targetTable') as string | null) ?? 'auto';

  if (!file) {
    return NextResponse.json({ error: 'No file provided — use field name "file"' }, { status: 400 });
  }

  const filename = file.name;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const allowedExtensions = ['pdf', 'xlsx', 'xls', 'csv', 'docx', 'json', 'txt', 'md'];

  if (!allowedExtensions.includes(ext)) {
    return NextResponse.json(
      { error: `File type .${ext} not supported. Allowed: ${allowedExtensions.join(', ')}` },
      { status: 415 }
    );
  }

  const MAX_SIZE_MB = 25;
  if (file.size > MAX_SIZE_MB * 1024 * 1024) {
    return NextResponse.json(
      { error: `File too large. Maximum size: ${MAX_SIZE_MB}MB` },
      { status: 413 }
    );
  }

  const result: UploadResult = {
    success: false,
    filename,
    fileType: ext,
    recordsIngested: {},
    errors: [],
    warnings: [],
  };

  // 3. Read file content
  const buffer = await file.arrayBuffer();
  const content = new TextDecoder('utf-8', { fatal: false }).decode(buffer);

  // 4. Extract based on file type
  let passages: ExtractedPassage[] = [];
  let facts: ExtractedFact[] = [];

  try {
    switch (ext) {
      case 'csv':
        passages = await extractFromCSV(content, filename);
        break;

      case 'json':
        ({ passages, facts } = await extractFromJSON(content, filename));
        break;

      case 'txt':
      case 'md':
        passages = await extractFromText(content, filename);
        break;

      case 'xlsx':
      case 'xls':
        // Excel: treat as CSV-like (basic extraction)
        // For full Excel parsing, install xlsx package: npm install xlsx
        result.warnings.push(
          'Excel files are parsed as plain text. For full fidelity, convert to CSV first.'
        );
        passages = await extractFromText(content, filename);
        break;

      case 'pdf':
      case 'docx':
        // Binary formats: treat the decoded text as best-effort
        // For full support, add: pdf-parse (PDF) or mammoth (DOCX) packages
        result.warnings.push(
          `${ext.toUpperCase()} binary parsing is limited. For best results, convert to TXT or JSON first.`
        );
        passages = await extractFromText(content, filename);
        break;

      default:
        result.errors.push(`Unhandled extension: ${ext}`);
    }
  } catch (err) {
    result.errors.push(`Extraction error: ${err instanceof Error ? err.message : String(err)}`);
    return NextResponse.json(result, { status: 422 });
  }

  if (passages.length === 0 && facts.length === 0) {
    result.errors.push('No extractable content found in document');
    return NextResponse.json(result, { status: 422 });
  }

  // 5. Ingest passages
  if (passages.length > 0 && targetTable !== 'facts') {
    const { count, errors } = await ingestPassages(passages, uploadedBy);
    result.recordsIngested.passages = count;
    result.errors.push(...errors);
  }

  // 6. Ingest facts (only from JSON uploads with claim fields)
  if (facts.length > 0 && targetTable !== 'passages') {
    const { count, errors } = await ingestFacts(facts, uploadedBy);
    result.recordsIngested.facts = count;
    result.errors.push(...errors);
  }

  // 7. Log to system_config for audit trail
  try {
    const supabase = getServerClient();
    await supabase.from('system_config').upsert([{
      key: `upload_log_${Date.now()}`,
      value: {
        filename,
        fileType: ext,
        uploadedBy,
        passagesIngested: result.recordsIngested.passages ?? 0,
        factsIngested: result.recordsIngested.facts ?? 0,
        errors: result.errors,
        timestamp: new Date().toISOString(),
      },
      description: `Admin document upload: ${filename}`,
    }], { onConflict: 'key' });
  } catch {
    // Audit log failure is non-fatal
    result.warnings.push('Audit log entry could not be written');
  }

  result.success = result.errors.length === 0;

  return NextResponse.json(result, {
    status: result.success ? 200 : 207, // 207 Multi-Status for partial success
  });
}

// ─── GET — health check / usage info ─────────────────────────────────────────

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!checkAdminAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({
    status: 'ready',
    endpoint: 'POST /api/admin/upload',
    authentication: 'Authorization: Bearer <ADMIN_SECRET>',
    supportedFormats: ['pdf', 'xlsx', 'xls', 'csv', 'docx', 'json', 'txt', 'md'],
    maxFileSizeMB: 25,
    formFields: {
      file: 'required — the document file',
      uploadedBy: 'optional — admin username for audit trail',
      targetTable: 'optional — "passages" | "facts" | "auto" (default: auto)',
    },
    jsonFormat: {
      passages: '[{ id, title, content, source, page?, date?, tags? }]',
      facts: '[{ id, claim, category, subcategory?, source, confidence, date? }]',
    },
    pipeline: [
      '1. Admin auth check (ADMIN_SECRET)',
      '2. File type + size validation',
      '3. Text extraction by file type',
      '4. OpenAI text-embedding-3-small embeddings',
      '5. Upsert to Supabase passages / facts tables',
      '6. Source record creation',
      '7. Audit log entry in system_config',
    ],
  });
}

// ============================================================
// LOCAL PREVIEW DATABASE — an in-memory stand-in for the Supabase
// client, used ONLY when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are
// not set. It is seeded with exactly the rows scripts/load-brain.mjs
// would load, so every page shows the same evidence it will show once
// Supabase is connected. Writes (notes, news, competitor scans) live in
// memory only and are lost on restart. Semantic (vector) search is not
// available here; callers fall back to keyword search.
// ============================================================
import { localBrain } from '@/lib/brain/local';

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null; count?: number | null };

const tables: Record<string, Row[]> = {};
let seeded = false;

function table(name: string): Row[] {
  if (!seeded) {
    const brain = localBrain() as unknown as Record<string, Row[]>;
    for (const [k, rows] of Object.entries(brain)) tables[k] = rows.map((r) => ({ ...r }));
    seeded = true;
  }
  return (tables[name] ||= []);
}

// Reads a column, including PostgREST JSON paths such as raw->>duplicateOf
function get(row: Row, col: string): unknown {
  const parts = col.trim().split(/->>|->/);
  let v: unknown = row[parts[0]];
  for (const p of parts.slice(1)) v = v && typeof v === 'object' ? (v as Row)[p] : undefined;
  return v;
}

const likeToRegex = (pattern: string, ci: boolean) =>
  new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*') + '$', ci ? 'i' : '');

function cmp(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function test(row: Row, col: string, op: string, val: unknown): boolean {
  const v = get(row, col);
  switch (op) {
    case 'eq': return v === val || (v != null && val != null && String(v) === String(val));
    case 'neq': return !test(row, col, 'eq', val);
    case 'gt': return v != null && cmp(v, val) > 0;
    case 'gte': return v != null && cmp(v, val) >= 0;
    case 'lt': return v != null && cmp(v, val) < 0;
    case 'lte': return v != null && cmp(v, val) <= 0;
    case 'is': return val === null ? v == null : v === val;
    case 'in': return (val as unknown[]).some((x) => String(x) === String(v));
    case 'like': return v != null && likeToRegex(String(val), false).test(String(v));
    case 'ilike': return v != null && likeToRegex(String(val), true).test(String(v));
    default: return true;
  }
}

// Parses an or() expression such as "metric.ilike.*cash*,value_text.eq.x"
function orTest(row: Row, expr: string): boolean {
  return expr.split(',').some((part) => {
    const m = part.match(/^([^.]+)\.(eq|neq|gt|gte|lt|lte|like|ilike|is)\.(.*)$/);
    if (!m) return false;
    const val = m[2] === 'is' && m[3] === 'null' ? null : m[3];
    return test(row, m[1], m[2], val);
  });
}

class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private orders: { col: string; asc: boolean; nullsFirst: boolean }[] = [];
  private max?: number;
  private from = 0;
  private cols = '*';
  private mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  private payload: Row[] = [];
  private conflict = 'id';
  private one: 'single' | 'maybe' | null = null;
  private countOnly = false;
  private returning = false;

  constructor(private name: string) {}

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    this.cols = cols;
    this.countOnly = Boolean(opts?.head);
    if (this.mode !== 'select') this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) { this.mode = 'insert'; this.payload = ([] as Row[]).concat(rows); return this; }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.mode = 'upsert'; this.payload = ([] as Row[]).concat(rows); this.conflict = opts?.onConflict || 'id'; return this;
  }
  update(values: Row) { this.mode = 'update'; this.payload = [values]; return this; }
  delete() { this.mode = 'delete'; return this; }

  eq(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'eq', v)); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'neq', v)); return this; }
  gt(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'gt', v)); return this; }
  gte(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'gte', v)); return this; }
  lt(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'lt', v)); return this; }
  lte(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'lte', v)); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => test(r, c, 'is', v)); return this; }
  in(c: string, v: unknown[]) { this.filters.push((r) => test(r, c, 'in', v)); return this; }
  like(c: string, v: string) { this.filters.push((r) => test(r, c, 'like', v)); return this; }
  ilike(c: string, v: string) { this.filters.push((r) => test(r, c, 'ilike', v)); return this; }
  or(expr: string) { this.filters.push((r) => orTest(r, expr)); return this; }
  not(c: string, op: string, v: unknown) { this.filters.push((r) => !test(r, c, op, v)); return this; }
  filter(c: string, op: string, v: unknown) { this.filters.push((r) => test(r, c, op, v)); return this; }
  match(obj: Row) { for (const [k, v] of Object.entries(obj)) this.eq(k, v); return this; }
  // Postgres default: NULLs sort first in descending order, last in ascending order
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const asc = opts?.ascending !== false;
    this.orders.push({ col, asc, nullsFirst: opts?.nullsFirst ?? !asc });
    return this;
  }
  limit(n: number) { this.max = n; return this; }
  range(a: number, b: number) { this.from = a; this.max = b - a + 1; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }

  private project(r: Row): Row {
    if (this.cols.trim() === '*' || !this.cols.trim()) return { ...r };
    const out: Row = {};
    for (const c of this.cols.split(',').map((s) => s.trim()).filter(Boolean)) out[c] = r[c];
    return out;
  }

  private run(): Result {
    const rows = table(this.name);
    const now = new Date().toISOString();
    if (this.mode === 'insert' || this.mode === 'upsert') {
      const keys = this.conflict.split(',').map((s) => s.trim());
      const written: Row[] = [];
      for (const p of this.payload) {
        const row: Row = { created_at: now, ...p, updated_at: now };
        if (row.id == null && keys[0] === 'id') row.id = crypto.randomUUID();
        const at = this.mode === 'upsert' ? rows.findIndex((r) => keys.every((k) => r[k] != null && r[k] === row[k])) : -1;
        if (at >= 0) rows[at] = { ...rows[at], ...row, created_at: rows[at].created_at };
        else rows.push(row);
        written.push(at >= 0 ? rows[at] : row);
      }
      return this.finish(this.returning ? written : null);
    }
    const matched = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.mode === 'update') {
      matched.forEach((r) => Object.assign(r, this.payload[0], { updated_at: now }));
      return this.finish(this.returning ? matched : null);
    }
    if (this.mode === 'delete') {
      tables[this.name] = rows.filter((r) => !matched.includes(r));
      return this.finish(this.returning ? matched : null);
    }
    let out = matched;
    for (const o of [...this.orders].reverse()) {
      out = [...out].sort((a, b) => {
        const x = get(a, o.col), y = get(b, o.col);
        if (x == null || y == null) return x == null && y == null ? 0 : (x == null) === o.nullsFirst ? -1 : 1;
        return (o.asc ? 1 : -1) * cmp(x, y);
      });
    }
    const total = out.length;
    out = out.slice(this.from, this.max != null ? this.from + this.max : undefined);
    if (this.countOnly) return { data: null, error: null, count: total };
    return { ...this.finish(out.map((r) => this.project(r))), count: total };
  }

  private finish(data: Row[] | null): Result {
    if (!this.one || data == null) return { data, error: null };
    if (data.length === 1) return { data: data[0], error: null };
    if (data.length === 0 && this.one === 'maybe') return { data: null, error: null };
    return { data: null, error: { message: `Expected one row, found ${data.length}` } };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, fail);
  }
}

export function createLocalClient() {
  return {
    local: true as const,
    from: (name: string) => new Query(name),
    rpc: async (fn: string) => ({
      data: null,
      error: { message: `${fn} needs the Supabase database (vector search is not available in local preview mode)` },
    }),
  };
}

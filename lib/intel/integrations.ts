// ============================================================
// ENTERPRISE INTEGRATIONS
// Connector registry (SAP, Tally, HRMS, CRM, TMS/ERP), per-connector
// config + health in system_config ("integration:<company>:<id>"), and a
// validated import path that writes facts with full data lineage.
// Connectors stay "not connected" until real credentials/endpoints exist.
// ============================================================
import { db, companyId, hash } from './core';

export interface ConnectorDef { id: string; name: string; covers: string; departments: string[]; mode: string }

export const CONNECTORS: ConnectorDef[] = [
  { id: 'sap', name: 'SAP (ERP)', covers: 'Enterprise operations, finance (FI/CO), assets, procurement', departments: ['finance', 'admin', 'operations'], mode: 'OData / RFC API, or scheduled export' },
  { id: 'tally', name: 'Tally', covers: 'Accounting ledgers, P&L, expenses, receivables', departments: ['finance', 'admin'], mode: 'Tally XML/HTTP API (port 9000) or scheduled export' },
  { id: 'hrms', name: 'HRMS', covers: 'Headcount, hiring, attrition, attendance, payroll cost', departments: ['hr'], mode: 'REST API or scheduled CSV' },
  { id: 'crm', name: 'CRM', covers: 'Customers, pipeline, opportunities, contracts, win rate', departments: ['sales'], mode: 'REST API (e.g. Salesforce, Zoho, HubSpot)' },
  { id: 'tms', name: 'TMS / Fleet telematics', covers: 'Trips, on-time delivery, utilisation, fuel, POD', departments: ['operations'], mode: 'REST API / webhook, or scheduled CSV' },
];

export interface ConnectorState {
  configured: boolean; endpoint?: string | null; lastSyncAt?: string | null; lastStatus?: string | null;
  lastRecords?: number; lastError?: string | null; checkedAt?: string | null;
}

const key = (id: string) => `integration:${companyId()}:${id}`;

export async function listIntegrations() {
  const { data } = await db().from('system_config').select('key,value').like('key', `integration:${companyId()}:%`);
  const states = new Map((data ?? []).map((r: { key: string; value: ConnectorState }) => [r.key, r.value]));
  return CONNECTORS.map((c) => {
    const s = (states.get(key(c.id)) ?? { configured: false }) as ConnectorState;
    const status = !s.configured ? 'not_connected' : s.lastStatus === 'error' ? 'error' : s.lastSyncAt ? 'healthy' : 'configured';
    return { ...c, status, ...s };
  });
}

async function saveState(id: string, patch: Partial<ConnectorState>) {
  const { data } = await db().from('system_config').select('value').eq('key', key(id)).maybeSingle();
  const value = { configured: false, ...(data?.value ?? {}), ...patch };
  await db().from('system_config').upsert({ key: key(id), value, description: `Integration state: ${id}`, updated_at: new Date().toISOString() });
  return value;
}

/** Health check: a configured endpoint must answer; unconfigured connectors report not_connected. */
export async function healthCheck() {
  const out = [];
  for (const c of await listIntegrations()) {
    if (!c.configured || !c.endpoint) { out.push({ id: c.id, status: c.configured ? 'configured_no_endpoint' : 'not_connected' }); continue; }
    try {
      const r = await fetch(c.endpoint, { method: 'GET', signal: AbortSignal.timeout(8000) });
      await saveState(c.id, { checkedAt: new Date().toISOString(), lastStatus: r.ok ? 'ok' : 'error', lastError: r.ok ? null : `HTTP ${r.status}` });
      out.push({ id: c.id, status: r.ok ? 'healthy' : 'error', http: r.status });
    } catch (e) {
      await saveState(c.id, { checkedAt: new Date().toISOString(), lastStatus: 'error', lastError: String(e) });
      out.push({ id: c.id, status: 'error', error: String(e) });
    }
  }
  return out;
}

export interface ImportRecord { metric: string; period: string; value: number; unit: string; notes?: string }

const PERIOD_RE = /^(FY\d{4}|Q[1-4] FY\d{4}|H[12] FY\d{4}|M(0[1-9]|1[0-2]) FY\d{4})$/;

/** Validates and stores records from a connector, with lineage (source row + raw.connector/batch). */
export async function importRecords(connectorId: string, records: ImportRecord[]) {
  const conn = CONNECTORS.find((c) => c.id === connectorId);
  if (!conn) throw new Error(`unknown connector "${connectorId}"`);
  const errors: string[] = [];
  const valid = records.filter((r, i) => {
    const bad = !r || typeof r.metric !== 'string' || !/^[a-z0-9_]{2,60}$/.test(r.metric) ? 'metric must be snake_case'
      : typeof r.value !== 'number' || !Number.isFinite(r.value) ? 'value must be a number'
      : typeof r.period !== 'string' || !PERIOD_RE.test(r.period) ? 'period must look like FY2026, Q1 FY2027, H1 FY2027 or M04 FY2027'
      : typeof r.unit !== 'string' || !r.unit ? 'unit required' : null;
    if (bad) errors.push(`record ${i}: ${bad}`);
    return !bad;
  });
  const batchId = `INT-${connectorId}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`;
  if (valid.length) {
    const { error: sErr } = await db().from('sources').upsert({
      id: batchId, company_id: companyId(), title: `${conn.name} sync ${new Date().toISOString().slice(0, 10)}`, source_type: 'integration',
      trust_level: 'system_of_record', raw: { connector: connectorId, records: valid.length, importedAt: new Date().toISOString() },
    });
    if (sErr) throw new Error('lineage source write failed: ' + sErr.message);
    const rows = valid.map((r) => ({
      id: `I-${connectorId}-${hash(r.metric + r.period, 10)}`, company_id: companyId(), metric: r.metric, value: r.value, unit: r.unit, period: r.period,
      source_id: batchId, verification_status: `system:${connectorId}`, confidence: 1, notes: r.notes ?? null, tags: ['integration', connectorId],
      raw: { connector: connectorId, batchId, importedAt: new Date().toISOString() }, updated_at: new Date().toISOString(),
    }));
    const { error } = await db().from('facts').upsert(rows);
    if (error) throw new Error('fact write failed: ' + error.message);
  }
  await saveState(connectorId, { configured: true, lastSyncAt: new Date().toISOString(), lastStatus: errors.length && !valid.length ? 'error' : 'ok', lastRecords: valid.length, lastError: errors.slice(0, 5).join('; ') || null });
  return { connector: connectorId, batchId, accepted: valid.length, rejected: records.length - valid.length, errors: errors.slice(0, 20) };
}

export async function configureConnector(id: string, cfg: { endpoint?: string | null }) {
  if (!CONNECTORS.find((c) => c.id === id)) throw new Error('unknown connector');
  return saveState(id, { configured: true, endpoint: cfg.endpoint ?? null });
}

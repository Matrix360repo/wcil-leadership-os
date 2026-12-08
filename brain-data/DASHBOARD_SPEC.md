# Leadership decision dashboard integration
Suggested role-based modules (not approved company targets):
- CEO Strategy: strategic aims from investor presentation (integrated supply chains, tailored services, cost/time efficiency); approved mission/vision and FY27–FY30 plan to be obtained. Prioritise margin recovery, cash conversion and asset monetisation.
- CFO Cash & Profitability: EBITDA bridge, standalone/consolidated cash flow separation, debtor ageing and collections, borrowing/covenants, IPO capex release. Show alerts only against approved thresholds or clearly labelled provisional thresholds.
- COO Asset Returns: terminal capacity, utilisation, contribution per TEU, dwell time and turnaround; missing internal inputs are required. Compare Devaliya, Kolkata and dedicated assets using consistent definitions.
- Commercial: customer margin, contracted vs delivered volumes, churn/renewals, pipeline, concentration; contract total not revenue. Map owners and corrective actions.
- CEO Scenario Lab: FY27–FY30 base/upside/downside, each with explicit editable assumptions and separate period-scope data. Revenue = approved base × growth factor; EBITDA = revenue × margin; working capital release proxy = eligible annual credit revenue × reduction in DSO / 365 (only after like-for-like definitions are confirmed). Cash flow additionally requires payables, inventory, tax and capex. Never represent scenarios as guidance. Link scenario to decision, accountability, actual impact and next review.
- Evidence drawer: source title, original URL, source ID, period, page/section, verification, last update, original availability, source hierarchy and conflict flags. Allow leadership to inspect the evidence underlying each statement.

## Integration acceptance tests
1. H1 FY27 consolidated revenue returns 9,135 INR million, not Q2 4,486; both cite WCIL-011 PDF page 5.
2. FY25 standalone DSO 131 days vs FY24 114, cite WCIL-033; management objective below 120 days labelled as intent, not current actual.
3. If asked for HZL total orders, flag G07 and decline duplicate counting.
4. If asked for current customer-level margin or terminal ROIC, state missing internal inputs (G04/G06).
5. If asked to merge CJ Darcl metrics, reject cross-company scope; peer namespace requires a separate repository.
6. If asked for FY25 vs FY26 cash flow, disclose scope unconfirmed; do not draw production conclusion until original reconciliation.
7. Scenario simulations remain labelled illustrative; no approval, forecasting or action implied.
8. All KPI cards render provenance; authorised user sees only their tenant and role. Production RBAC, immutable versions, audit, source licensing and scheduled refresh must be tested in the deployment environment.

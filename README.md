# Western Carriers (India) Limited — Leadership OS

Executive dashboard and AI "Company Brain" for the leadership of Western Carriers (India) Limited (WCIL).
Built by Matrix360 on Next.js 14 · TypeScript · Supabase (PostgreSQL + pgvector) · OpenAI.

## Nothing is hardcoded

| What | Where it lives |
|---|---|
| Company identity, leader, listing, tiles, charts, departments, news topics, tracked metrics | `config/company.json` |
| Every number, source, event, gap, scenario and insight | `brain-data/*.json` → loaded into Supabase |
| Research rules the AI must follow | `brain-data/AI_POLICY.md`, `brain-data/context/*.md` |

The dashboard (`public/os.html`, served at `/`) reads everything from `GET /api/dashboard`.
Each figure shows its fact ID, period, reporting scope (consolidated / standalone / unconfirmed),
basis (reported vs management intent) and source. Growth is only computed between figures with the
same scope. Half-year figures are never doubled and order values are never treated as revenue.

## Two modes

- **Local preview (no database yet).** With no `SUPABASE_URL` set, the server builds the Company Brain
  in memory from `brain-data/`, so every page works read-only. AI chat and the daily web jobs need
  Supabase + OpenAI, so they stay off. The top bar shows **● Local preview**.
- **Live.** With Supabase configured, Supabase is the only source of truth. The top bar shows
  **● Live · Supabase**.

## Run locally

```powershell
npm ci
npm run dev
```

Open http://localhost:3000.

## Connect Supabase (later)

1. Create a Supabase project named `wcil-leadership-os` in region South Asia (Mumbai). Keep the
   database password in a password manager and never paste it into chat or code.
2. In the SQL editor, run `db/migrations/001_initial_schema.sql`, then `002_apply_missing_addendum.sql`.
3. Copy `.env.example` to `.env` and fill in `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, `CRON_SECRET`
   and `ADMIN_SECRET`. **Never commit `.env`.** Never reuse another company's keys.
4. Check the data, then load it (this also creates the embeddings):

```powershell
npm run brain:check
```

```powershell
npm run brain:load
```

5. Restart the app. The mode badge should read **Live · Supabase**.

## Deploy (GitHub + Vercel)

1. Push this folder to a **new** GitHub repository (for example `wcil-leadership-os`). Keep it
   separate from any other company's repository.
2. Import the repository in Vercel and add the same environment variables there.
3. `vercel.json` schedules the daily jobs:
   - competitor and news scans: `/api/cron/intel`
   - web stats refresh: `/api/cron/refresh-stats`

## Updating the data

- Edit `brain-data/*.json`, run `npm run brain:check`, then `npm run brain:load`.
- Change tiles, charts, departments or labels in `config/company.json`. No code change is needed.
- The figures are research-derived and marked *pending primary-document review*. Close the gaps on
  the **Risk & Governance → Open data gaps** page before the board relies on them.

## Tests

```powershell
npm run type-check
```

```powershell
npm run test:eval
```

`test:eval` and `test:stress` call a running app with Supabase and OpenAI configured. The expected
values in the tests are read from `brain-data/`, never typed in.

---
*Matrix360 · Leadership OS*

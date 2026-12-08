-- 002: The part of 001_initial_schema.sql that was not applied to Supabase.
-- Paste into Supabase Dashboard -> SQL Editor -> Run. Creates agents, governance_policies,
-- source_priorities, system_config and the match_passages search function.

-- ============================================================
-- MIGRATION ADDENDUM: Tables required by seed-db.ts
-- (agents, governance_policies, source_priorities, system_config)
-- and match_passages pgvector RPC required by lib/brain/index.ts
-- ============================================================

-- ── Agents registry ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agents (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  description       TEXT NOT NULL,
  capabilities      JSONB NOT NULL DEFAULT '[]',
  model             TEXT NOT NULL DEFAULT 'gpt-4o',
  temperature       FLOAT NOT NULL DEFAULT 0.3,
  governance_domain TEXT NOT NULL DEFAULT 'general',
  priority          INTEGER NOT NULL DEFAULT 5,
  intent_patterns   JSONB NOT NULL DEFAULT '[]',
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agents_service_all" ON public.agents;
CREATE POLICY "agents_service_all" ON public.agents
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS "agents_anon_read" ON public.agents;
CREATE POLICY "agents_anon_read" ON public.agents
  FOR SELECT TO anon USING (is_active = TRUE);

-- ── Governance policies ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.governance_policies (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  policy_type TEXT NOT NULL,
  rules       JSONB NOT NULL DEFAULT '{}',
  baselines   JSONB NOT NULL DEFAULT '{}',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.governance_policies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "governance_policies_service_all" ON public.governance_policies;
CREATE POLICY "governance_policies_service_all" ON public.governance_policies
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS "governance_policies_anon_read" ON public.governance_policies;
CREATE POLICY "governance_policies_anon_read" ON public.governance_policies
  FOR SELECT TO anon USING (is_active = TRUE);

-- ── Source priorities ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.source_priorities (
  id             TEXT PRIMARY KEY,
  source_name    TEXT NOT NULL,
  priority_level INTEGER NOT NULL,
  description    TEXT,
  filing_date    DATE,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.source_priorities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "source_priorities_service_all" ON public.source_priorities;
CREATE POLICY "source_priorities_service_all" ON public.source_priorities
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS "source_priorities_anon_read" ON public.source_priorities;
CREATE POLICY "source_priorities_anon_read" ON public.source_priorities
  FOR SELECT TO anon USING (is_active = TRUE);

-- ── System configuration ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.system_config (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  description TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "system_config_service_all" ON public.system_config;
CREATE POLICY "system_config_service_all" ON public.system_config
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS "system_config_anon_read" ON public.system_config;
CREATE POLICY "system_config_anon_read" ON public.system_config
  FOR SELECT TO anon USING (TRUE);

-- ── match_passages pgvector RPC ──────────────────────────────
-- Called by lib/brain/index.ts searchPassages()
-- Columns match the real public.passages table (no title/source/page/date columns).
DROP FUNCTION IF EXISTS public.match_passages(VECTOR(1536), FLOAT, INT);
CREATE OR REPLACE FUNCTION public.match_passages(
  query_embedding VECTOR(1536),
  match_threshold FLOAT DEFAULT 0.75,
  match_count     INT   DEFAULT 10
)
RETURNS TABLE (
  id           TEXT,
  content      TEXT,
  source_id    TEXT,
  "sourceId"   TEXT,
  passage_type TEXT,
  page_ref     TEXT,
  section_ref  TEXT,
  tags         TEXT[],
  similarity   FLOAT
)
LANGUAGE sql STABLE
AS $$
  SELECT
    p.id,
    p.content,
    p.source_id,
    p.source_id,
    p.passage_type,
    p.page_ref,
    p.section_ref,
    p.tags,
    (1 - (p.embedding <=> query_embedding))::FLOAT AS similarity
  FROM public.passages p
  WHERE p.embedding IS NOT NULL
    AND 1 - (p.embedding <=> query_embedding) > match_threshold
  ORDER BY p.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- Grant execute to anon and authenticated
GRANT EXECUTE ON FUNCTION public.match_passages(VECTOR(1536), FLOAT, INT)
  TO anon, authenticated, service_role;

-- ── Updated_at triggers for new tables ───────────────────────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['agents','governance_policies']
  LOOP
    EXECUTE format('
      DROP TRIGGER IF EXISTS trigger_update_%I_updated_at ON public.%I;
      CREATE TRIGGER trigger_update_%I_updated_at
        BEFORE UPDATE ON public.%I
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
    ', t, t, t, t);
  END LOOP;
END;
$$;

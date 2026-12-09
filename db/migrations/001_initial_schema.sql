-- ============================================================
-- LEADERSHIP OS — SUPABASE SCHEMA (one Supabase project per company;
-- company_id has no default so every row must state which company it belongs to)
-- Migration 001: Initial schema with all 25+ tables
-- Run via: Supabase Dashboard → SQL Editor, or via CLI
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================================
-- SECTION 1: AUTH & USER MANAGEMENT
-- ============================================================

CREATE TABLE IF NOT EXISTS public.users (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email           TEXT UNIQUE,
  display_name    TEXT,
  role            TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin','analyst','viewer')),
  company_id      TEXT NOT NULL,
  preferences     JSONB DEFAULT '{}',
  last_active_at  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 2: CONVERSATIONAL MEMORY (Section 18)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.sessions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id) ON DELETE CASCADE,
  session_name    TEXT,
  depth_mode      TEXT NOT NULL DEFAULT 'deep' CHECK (depth_mode IN ('executive','deep','strategic')),
  context_summary TEXT,
  agent_states    JSONB DEFAULT '{}',
  metadata        JSONB DEFAULT '{}',
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id      UUID REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES public.users(id) ON DELETE SET NULL,
  title           TEXT,
  summary         TEXT,
  primary_agent   TEXT,
  agents_used     TEXT[] DEFAULT '{}',
  total_tokens    INTEGER DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user','assistant','system','tool')),
  content         TEXT NOT NULL,
  content_rich    JSONB,          -- structured rich response (charts, tables, etc.)
  agent_id        TEXT,           -- which specialist responded
  depth_mode      TEXT,
  evidence_ids    TEXT[] DEFAULT '{}',
  source_ids      TEXT[] DEFAULT '{}',
  tokens_used     INTEGER DEFAULT 0,
  model_used      TEXT,
  latency_ms      INTEGER,
  follow_up_qs    TEXT[] DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.message_embeddings (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id      UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  embedding       vector(1536),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 3: COMPANY INTELLIGENCE BRAIN
-- ============================================================

CREATE TABLE IF NOT EXISTS public.facts (
  id              TEXT PRIMARY KEY,              -- e.g. F001
  company_id      TEXT NOT NULL,
  metric          TEXT NOT NULL,
  value           NUMERIC,
  value_text      TEXT,
  unit            TEXT,
  period          TEXT,
  period_start    DATE,
  period_end      DATE,
  source_id       TEXT,
  source_ref      TEXT,
  confidence      TEXT CHECK (confidence IN ('high','medium','low','estimated')),
  verification_status TEXT,
  notes           TEXT,
  tags            TEXT[] DEFAULT '{}',
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sources (
  id              TEXT PRIMARY KEY,              -- e.g. S001
  company_id      TEXT NOT NULL,
  title           TEXT NOT NULL,
  source_type     TEXT,
  filing_date     DATE,
  period_covered  TEXT,
  url             TEXT,
  trust_level     TEXT CHECK (trust_level IN ('primary','secondary','tertiary')),
  document_status TEXT,
  revision_ref    TEXT,
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.passages (
  id              TEXT PRIMARY KEY,              -- e.g. P001
  company_id      TEXT NOT NULL,
  source_id       TEXT REFERENCES public.sources(id),
  content         TEXT NOT NULL,
  passage_type    TEXT,
  page_ref        TEXT,
  section_ref     TEXT,
  tags            TEXT[] DEFAULT '{}',
  embedding       vector(1536),
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.passage_citations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  passage_id      TEXT REFERENCES public.passages(id),
  fact_id         TEXT REFERENCES public.facts(id),
  citation_type   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.entities (
  id              TEXT PRIMARY KEY,              -- e.g. E001
  company_id      TEXT NOT NULL,
  name            TEXT NOT NULL,
  entity_type     TEXT,
  description     TEXT,
  attributes      JSONB DEFAULT '{}',
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.events (
  id              TEXT PRIMARY KEY,              -- e.g. EV001
  company_id      TEXT NOT NULL,
  event_name      TEXT NOT NULL,
  event_type      TEXT,
  event_date      DATE,
  description     TEXT,
  impact          TEXT,
  source_id       TEXT REFERENCES public.sources(id),
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.gaps (
  id              TEXT PRIMARY KEY,              -- e.g. G01
  company_id      TEXT NOT NULL,
  gap_description TEXT NOT NULL,
  domain          TEXT,
  priority        TEXT CHECK (priority IN ('critical','high','medium','low')),
  status          TEXT DEFAULT 'open',
  recommended_action TEXT,
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scenarios (
  id              TEXT PRIMARY KEY,              -- e.g. SC001
  company_id      TEXT NOT NULL,
  scenario_name   TEXT NOT NULL,
  scenario_type   TEXT,
  description     TEXT,
  assumptions     JSONB DEFAULT '{}',
  outputs         JSONB DEFAULT '{}',
  raw             JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.revisions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id      TEXT NOT NULL,
  entity_type     TEXT NOT NULL,   -- 'fact','source','passage'
  entity_id       TEXT NOT NULL,
  revision_type   TEXT NOT NULL,   -- 'restatement','update','correction'
  old_value       JSONB,
  new_value       JSONB,
  source_id       TEXT,
  filing_date     DATE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 4: DECISION INTELLIGENCE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.decisions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  conversation_id UUID REFERENCES public.conversations(id),
  title           TEXT NOT NULL,
  domain          TEXT,
  status          TEXT DEFAULT 'pending' CHECK (status IN ('pending','in_progress','made','deferred','cancelled')),
  priority        TEXT CHECK (priority IN ('critical','high','medium','low')),
  decision_text   TEXT,
  rationale       TEXT,
  alternatives    JSONB DEFAULT '[]',
  tags            TEXT[] DEFAULT '{}',
  due_by          TIMESTAMPTZ,
  decided_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.decision_evidence (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  decision_id     UUID NOT NULL REFERENCES public.decisions(id) ON DELETE CASCADE,
  fact_id         TEXT REFERENCES public.facts(id),
  passage_id      TEXT REFERENCES public.passages(id),
  source_id       TEXT REFERENCES public.sources(id),
  relevance_note  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.decision_outcomes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  decision_id     UUID NOT NULL REFERENCES public.decisions(id) ON DELETE CASCADE,
  outcome_text    TEXT,
  measured_at     TIMESTAMPTZ,
  outcome_metrics JSONB DEFAULT '{}',
  accuracy_score  NUMERIC CHECK (accuracy_score >= 0 AND accuracy_score <= 100),
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 5: NOTES & LEARNING PODS (Section 19)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  title           TEXT,
  content         TEXT NOT NULL,
  tags            TEXT[] DEFAULT '{}',
  linked_decision UUID REFERENCES public.decisions(id),
  linked_message  UUID REFERENCES public.messages(id),
  pinned          BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.learning_pods (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  pod_name        TEXT NOT NULL,
  domain          TEXT,
  description     TEXT,
  pattern_insights JSONB DEFAULT '[]',
  calibration_pct NUMERIC DEFAULT 0,
  gap_narrowing   NUMERIC DEFAULT 0,
  total_decisions INTEGER DEFAULT 0,
  accurate_decisions INTEGER DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pod_messages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  pod_id          UUID NOT NULL REFERENCES public.learning_pods(id) ON DELETE CASCADE,
  message_id      UUID REFERENCES public.messages(id),
  insight         TEXT,
  pattern_type    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 6: RESEARCH & EXTERNAL INTELLIGENCE (Section 20)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.research_topics (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  topic           TEXT NOT NULL,
  domain          TEXT,
  status          TEXT DEFAULT 'pending' CHECK (status IN ('pending','in_progress','complete','archived')),
  priority        TEXT DEFAULT 'medium',
  summary         TEXT,
  key_findings    JSONB DEFAULT '[]',
  tags            TEXT[] DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.topic_threads (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  topic_id        UUID NOT NULL REFERENCES public.research_topics(id) ON DELETE CASCADE,
  source_url      TEXT,
  source_title    TEXT,
  source_date     DATE,
  content_summary TEXT,
  relevance_score NUMERIC,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 7: USER PREFERENCES & FEEDBACK
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_preferences (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  depth_mode      TEXT DEFAULT 'deep',
  preferred_agent TEXT,
  dashboard_layout JSONB DEFAULT '{}',
  notification_settings JSONB DEFAULT '{}',
  scenario_defaults JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.feedback (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  message_id      UUID REFERENCES public.messages(id),
  rating          INTEGER CHECK (rating >= 1 AND rating <= 5),
  feedback_text   TEXT,
  feedback_type   TEXT CHECK (feedback_type IN ('accuracy','relevance','clarity','completeness','other')),
  agent_id        TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SECTION 8: AUDIT LOG (Section 28 — HIOF Governance)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.audit_log (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES public.users(id),
  action          TEXT NOT NULL,
  resource_type   TEXT NOT NULL,
  resource_id     TEXT,
  old_state       JSONB,
  new_state       JSONB,
  ip_address      INET,
  user_agent      TEXT,
  hiof_component  TEXT,  -- which HIOF patent component triggered this
  governance_check JSONB, -- results of GVM 700 checks
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES for performance
-- ============================================================

-- Facts
CREATE INDEX IF NOT EXISTS idx_facts_company ON public.facts(company_id);
CREATE INDEX IF NOT EXISTS idx_facts_metric ON public.facts(metric);
CREATE INDEX IF NOT EXISTS idx_facts_period ON public.facts(period);
CREATE INDEX IF NOT EXISTS idx_facts_source ON public.facts(source_id);

-- Passages (vector search)
CREATE INDEX IF NOT EXISTS idx_passages_embedding ON public.passages
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX IF NOT EXISTS idx_passages_company ON public.passages(company_id);

-- Messages
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_created ON public.messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_msg_embeddings_msg ON public.message_embeddings(message_id);
CREATE INDEX IF NOT EXISTS idx_msg_embeddings_vec ON public.message_embeddings
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Sessions & Conversations
CREATE INDEX IF NOT EXISTS idx_sessions_user ON public.sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_session ON public.conversations(session_id);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON public.conversations(user_id);

-- Decisions
CREATE INDEX IF NOT EXISTS idx_decisions_user ON public.decisions(user_id);
CREATE INDEX IF NOT EXISTS idx_decisions_status ON public.decisions(status);

-- Audit
CREATE INDEX IF NOT EXISTS idx_audit_user ON public.audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_log(created_at DESC);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) — Section 27
-- ============================================================

-- Enable RLS on all user-facing tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_pods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pod_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- Company Brain tables: readable by all authenticated users of same company
ALTER TABLE public.facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.passage_citations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revisions ENABLE ROW LEVEL SECURITY;

-- RLS Policies: users can see their own data
CREATE POLICY "users_own_data" ON public.users
  FOR ALL USING (auth.uid() = id);

CREATE POLICY "sessions_own" ON public.sessions
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "conversations_own" ON public.conversations
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "messages_via_conversation" ON public.messages
  FOR ALL USING (
    conversation_id IN (
      SELECT id FROM public.conversations WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "message_embeddings_via_message" ON public.message_embeddings
  FOR ALL USING (
    message_id IN (
      SELECT m.id FROM public.messages m
      JOIN public.conversations c ON m.conversation_id = c.id
      WHERE c.user_id = auth.uid()
    )
  );

CREATE POLICY "decisions_own" ON public.decisions
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "decision_evidence_via_decision" ON public.decision_evidence
  FOR ALL USING (
    decision_id IN (SELECT id FROM public.decisions WHERE user_id = auth.uid())
  );

CREATE POLICY "decision_outcomes_via_decision" ON public.decision_outcomes
  FOR ALL USING (
    decision_id IN (SELECT id FROM public.decisions WHERE user_id = auth.uid())
  );

CREATE POLICY "notes_own" ON public.notes
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "learning_pods_own" ON public.learning_pods
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "pod_messages_via_pod" ON public.pod_messages
  FOR ALL USING (
    pod_id IN (SELECT id FROM public.learning_pods WHERE user_id = auth.uid())
  );

CREATE POLICY "research_topics_own" ON public.research_topics
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "topic_threads_via_topic" ON public.topic_threads
  FOR ALL USING (
    topic_id IN (SELECT id FROM public.research_topics WHERE user_id = auth.uid())
  );

CREATE POLICY "user_preferences_own" ON public.user_preferences
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "feedback_own" ON public.feedback
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "audit_log_own" ON public.audit_log
  FOR SELECT USING (auth.uid() = user_id);

-- Company Brain: readable by authenticated users (company isolation enforced in app layer)
CREATE POLICY "facts_authenticated_read" ON public.facts
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "sources_authenticated_read" ON public.sources
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "passages_authenticated_read" ON public.passages
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "passage_citations_authenticated_read" ON public.passage_citations
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "entities_authenticated_read" ON public.entities
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "events_authenticated_read" ON public.events
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "gaps_authenticated_read" ON public.gaps
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "scenarios_authenticated_read" ON public.scenarios
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "revisions_authenticated_read" ON public.revisions
  FOR SELECT USING (auth.role() = 'authenticated');

-- Service role bypass (for brain ingestion scripts)
CREATE POLICY "facts_service_write" ON public.facts
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "sources_service_write" ON public.sources
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "passages_service_write" ON public.passages
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "entities_service_write" ON public.entities
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "events_service_write" ON public.events
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "gaps_service_write" ON public.gaps
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "scenarios_service_write" ON public.scenarios
  FOR ALL USING (auth.role() = 'service_role');

-- ============================================================
-- TRIGGERS: updated_at auto-maintenance
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','sessions','conversations','facts','gaps','scenarios',
    'decisions','notes','learning_pods','research_topics','user_preferences','revisions'
  ]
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
CREATE POLICY "agents_service_all" ON public.agents
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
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
CREATE POLICY "governance_policies_service_all" ON public.governance_policies
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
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
CREATE POLICY "source_priorities_service_all" ON public.source_priorities
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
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
CREATE POLICY "system_config_service_all" ON public.system_config
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "system_config_anon_read" ON public.system_config
  FOR SELECT TO anon USING (TRUE);

-- ── match_passages pgvector RPC ──────────────────────────────
-- Called by lib/brain/index.ts searchPassages()
CREATE OR REPLACE FUNCTION public.match_passages(
  query_embedding VECTOR(1536),
  match_threshold FLOAT DEFAULT 0.75,
  match_count     INT   DEFAULT 10
)
RETURNS TABLE (
  id           TEXT,
  company_id   TEXT,
  source_id    TEXT,
  content      TEXT,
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
    p.company_id,
    p.source_id,
    p.content,
    p.passage_type,
    p.page_ref,
    p.section_ref,
    p.tags,
    1 - (p.embedding <=> query_embedding) AS similarity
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

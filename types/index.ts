// ============================================================
// LEADERSHIP OS — CORE TYPE DEFINITIONS
// ============================================================

// ─── Agent Types ────────────────────────────────────────────

export type AgentId =
  | 'financial-intelligence'
  | 'strategy-navigator'
  | 'operations-optimizer'
  | 'commercial-intelligence'
  | 'risk-sentinel'
  | 'execution-tracker'
  | 'evidence-curator'
  | 'scenario-architect'
  | 'research-coordinator'
  | 'decision-advisor'
  | 'governance-guardian'
  | 'learning-curator'
  | 'synthesis-director';

export interface AgentConfig {
  id: AgentId;
  name: string;
  domain?: string; // optional to allow agent configs without it
  description: string;
  model: 'gpt-4o' | 'gpt-4o-mini';
  temperature: number;
  maxTokens: number;
  capabilities: string[];
  requiredTools?: string[]; // optional to allow agent configs without it
  governanceLevel?: 'standard' | 'elevated' | 'critical'; // optional to allow agent configs without it
  hiofComponents?: string[]; // optional to allow agent configs without it
  // Extended fields used by agent directories and API routes
  tools?: readonly unknown[] | string[];
  governanceDomain?: string;
  priority?: number;
  systemPrompt?: string;
  skills?: string[];
  systemPromptFile?: string;
  systemPromptPath?: string;
  buildSystemPrompt?: (context: Record<string, unknown>) => string;
}

export interface AgentResponse {
  agentId: AgentId;
  content: string;
  richContent?: RichResponseBlock[];
  evidenceIds?: string[];
  sourceIds?: string[];
  followUpQuestions?: string[];
  tokensUsed?: number;
  modelUsed?: string;
  latencyMs?: number;
  depthMode?: DepthMode;
  governanceFlags?: GovernanceFlag[] | string[];
  // Extended fields used by agent governance modules and streaming
  delegationLevel?: string;
  citations?: Citation[];
  richBlocks?: RichResponseBlock[];
  confidence?: number;
  gaps?: string[];
  governanceNotes?: string;
}

// ─── Depth Mode ─────────────────────────────────────────────

export type DepthMode = 'executive' | 'deep' | 'strategic';

export interface DepthModeConfig {
  mode: DepthMode;
  label: string;
  description: string;
  maxTokens: number;
  temperature: number;
  includeEvidence: boolean;
  includeSources: boolean;
  includeScenarios: boolean;
}

// ─── Company Brain ───────────────────────────────────────────

export interface BrainFact {
  id: string;             // F001, F002, ...
  companyId: string;
  metric: string;
  value?: number;
  valueText?: string;
  unit?: string;
  period?: string;
  periodStart?: string;
  periodEnd?: string;
  sourceId?: string;
  sourceRef?: string;
  confidence: 'high' | 'medium' | 'low' | 'estimated';
  verificationStatus?: string;
  notes?: string;
  tags: string[];
  raw: Record<string, unknown>;
}

export interface BrainSource {
  id: string;             // S001, S002, ...
  companyId: string;
  title: string;
  sourceType?: string;
  filingDate?: string;
  periodCovered?: string;
  url?: string;
  trustLevel: 'primary' | 'secondary' | 'tertiary';
  documentStatus?: string;
  revisionRef?: string;
  raw: Record<string, unknown>;
}

export interface BrainPassage {
  id: string;             // P001, P002, ...
  companyId: string;
  sourceId?: string;
  content: string;
  passageType?: string;
  pageRef?: string;
  sectionRef?: string;
  tags: string[];
  embedding?: number[];
  raw: Record<string, unknown>;
}

export interface BrainEntity {
  id: string;             // E001, E002, ...
  companyId: string;
  name: string;
  entityType?: string;
  description?: string;
  attributes: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface BrainEvent {
  id: string;             // EV001, EV002, ...
  companyId: string;
  eventName: string;
  eventType?: string;
  eventDate?: string;
  description?: string;
  impact?: string;
  sourceId?: string;
  raw: Record<string, unknown>;
}

export interface BrainGap {
  id: string;             // G01, G02, ...
  companyId: string;
  gapDescription: string;
  domain?: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: string;
  recommendedAction?: string;
  raw: Record<string, unknown>;
}

export interface BrainScenario {
  id: string;             // SC001, SC002, ...
  companyId: string;
  scenarioName: string;
  scenarioType?: string;
  description?: string;
  assumptions: Record<string, unknown>;
  outputs: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface BrainQueryResult {
  facts: BrainFact[];
  passages: BrainPassage[];
  sources: BrainSource[];
  entities: BrainEntity[];
  events: BrainEvent[];
  gaps: BrainGap[];
  scenarios: BrainScenario[];
  totalMatches: number;
  queryTime: number;
}

// ─── Conversational Memory ───────────────────────────────────

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  richContent?: RichResponseBlock[];
  agentId?: AgentId;
  depthMode?: DepthMode;
  evidenceIds: string[];
  sourceIds: string[];
  tokensUsed: number;
  modelUsed?: string;
  latencyMs?: number;
  followUpQuestions: string[];
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface Conversation {
  id: string;
  sessionId: string;
  userId: string;
  title?: string;
  summary?: string;
  primaryAgent?: AgentId;
  agentsUsed: AgentId[];
  totalTokens: number;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface SessionMemory {
  id: string;
  userId: string;
  sessionName?: string;
  depthMode: DepthMode;
  contextSummary?: string;
  agentStates: Record<AgentId, AgentStateMemory>;
  metadata: Record<string, unknown>;
  startedAt: string;
  endedAt?: string;
}

export interface AgentStateMemory {
  lastQueried?: string;
  keyInsights: string[];
  pendingFollowUps: string[];
  contextSnippets: string[];
}

// ─── HIOF Governance (Section 28) ────────────────────────────

export interface GovernanceFlag {
  component: string;      // OCP 201, GVM 700, etc.
  flagType: 'info' | 'warning' | 'critical';
  message: string;
  recommendation?: string;
  // Extended fields used by GVM 700 validation module
  type?: string;          // alias for component in GVM flags
  severity?: 'low' | 'medium' | 'high' | 'critical'; // GVM severity level
  agentId?: string;       // agent that raised the flag
  timestamp?: string;     // when the flag was raised
}

export interface GovernanceCheck {
  passed: boolean;
  flags?: GovernanceFlag[];
  checkedAt?: string;
  components?: {
    ocp201?: boolean;
    cgce206?: boolean;
    cre302a?: boolean;
    agr401?: boolean;
    gvm700?: boolean;
    poim300?: boolean;
  };
  // Extended fields used by GVM 700 validation module
  id?: string;            // check identifier (e.g. 'source-attribution')
  name?: string;          // human-readable check name
  severity?: 'info' | 'warning' | 'critical'; // check severity level
  description?: string;   // what the check validates
  delegationLevel?: string; // used by some governance modules
}

export interface HIOfComponents {
  ocp: OCPProfile;        // Operator Cognitive Profile 201
  cgce: CGCEState;        // Capability Gap Computation Engine 206
  cre: CREConfig;         // Contextual Reframing Engine 302A
  agr: AGRConfig;         // Autonomy Gradient Regulator 401
  gvm: GVMConfig;         // Governance Validation Module 700
  poim: POIMState;        // Pattern and Outcome Intelligence Module 300-307
}

export interface OCPProfile {
  userId: string;
  operatorId?: string;       // alias for userId (backward compat)
  companyName?: string;      // extended field used in governance module
  calibrationScore?: number | null; // alias for calibrationPct (backward compat)
  strengths: Array<{ domain: string; score: number | null; evidence: string }>;
  gaps: Array<{ domain: string; score: number | null; reason: string; rationale?: string }>;
  /** null unless the leader supplies a self-assessment — never inferred */
  calibrationPct: number | null;
  lastUpdated: string;
}

export interface CGCEState {
  activeGaps: string[];
  compensationActive: boolean;
  translationRules: Array<{ from: string; to: string }>;
}

export interface CREConfig {
  reframingEnabled: boolean;
  strengthDomain: string;
  translationPairs: Array<{ technical: string; translated: string }>;
}

export interface AGRConfig {
  level: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  humanCriticalThresholds: Record<string, number>;
  aiAgentivePermissions: string[];
}

export interface GVMConfig {
  policies: GovernancePolicy[];
  auditLevel: 'standard' | 'elevated' | 'critical';
}

export interface GovernancePolicy {
  id: string;
  name: string;
  rule: string;
  enforcement: 'advisory' | 'blocking';
}

export interface POIMState {
  decisionCount: number;
  accurateDecisions: number;
  patternInsights: string[];
  gapNarrowingRate: number;
  phase: 'observation' | 'pattern-emergence' | 'gap-narrowing' | 'cognitive-partnership';
}

// ─── Rich Response Rendering (Section 23) ────────────────────

export type RichBlockType =
  | 'metric-card'
  | 'comparison-table'
  | 'trend-chart'
  | 'bar-chart'
  | 'scenario-matrix'
  | 'evidence-citation'
  | 'decision-framework'
  | 'gap-analysis'
  | 'risk-heatmap'
  | 'kpi-grid'
  | 'timeline'
  | 'action-items'
  | 'source-list';

export interface RichResponseBlock {
  type: RichBlockType;
  id: string;
  title?: string;
  data: unknown;
  sourceIds?: string[];
  confidence?: 'high' | 'medium' | 'low';
}

export interface MetricCardData {
  label: string;
  value: string | number;
  unit?: string;
  period?: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
  sourceId?: string;
  confidence?: string;
}

export interface ComparisonTableData {
  headers: string[];
  rows: Array<{ label: string; values: (string | number)[] }>;
  highlights?: Record<string, 'positive' | 'negative' | 'neutral'>;
}

export interface TrendChartData {
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    color?: string;
  }>;
  yAxisLabel?: string;
  yAxisUnit?: string;
}

export interface ScenarioMatrixData {
  scenarios: Array<{
    id: string;
    name: string;
    probability: number;
    impact: 'high' | 'medium' | 'low';
    description: string;
    assumptions: string[];
    outcomes: Record<string, number | string>;
  }>;
}

export interface EvidenceCitationData {
  factId?: string;
  passageId?: string;
  sourceId?: string;
  quote?: string;
  context?: string;
  sourceTitle?: string;
  filingDate?: string;
  page?: string;
}

// ─── Scenario Controls (Section 21) ─────────────────────────

export interface ScenarioControlConfig {
  id: string;
  name: string;
  variable: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
  description: string;
  affectsMetrics: string[];
}

export interface ScenarioComputation {
  scenarioId: string;
  inputs: Record<string, number>;
  outputs: Record<string, number | string>;
  baselineComparison: Record<string, { base: number; scenario: number; delta: number; deltaPercent: number }>;
  computedAt: string;
}

// ─── Financial Tools (Section 15 callable tools) ─────────────

export interface FinancialMetricQuery {
  metric: string;
  period?: string;
  unit?: string;
}

export interface FinancialMetricResult {
  metric: string;
  value: number;
  unit: string;
  period: string;
  sourceId: string;
  sourceTitle: string;
  confidence: string;
  notes?: string;
}

export interface FinancialPeriodComparison {
  metric: string;
  periodA: { label: string; value: number };
  periodB: { label: string; value: number };
  delta: number;
  deltaPercent: number;
  unit: string;
  sourceId: string;
}

// ─── Multi-Agent Orchestration (Section 15) ──────────────────

export interface OrchestrationRequest {
  query: string;
  depthMode: DepthMode;
  sessionId: string;
  conversationId: string;
  userId: string;
  previousMessages?: ConversationMessage[];
  brainContext?: BrainQueryResult;
  // Extended fields used by agent directories
  preferredAgent?: string;
  onChunk?: (chunk: StreamChunk) => void;
  /** false = caller saves the turn itself (chat route); default true */
  persist?: boolean;
  /** Department view the user is in (ceo, finance, hr...) — scopes what the Brain may disclose */
  department?: string;
}

export interface OrchestrationResult {
  primaryAgent: AgentId;
  assistingAgents: AgentId[];
  responses: AgentResponse[];
  synthesizedResponse: string;
  richContent: RichResponseBlock[];
  evidenceIds: string[];
  sourceIds: string[];
  followUpQuestions: string[];
  governanceCheck: GovernanceCheck;
  tokensUsed: number;
  latencyMs: number;
  // Extended fields accessed by chat route and streaming
  agentId?: AgentId;
  content?: string;
  citations?: unknown[];
  governance?: unknown;
  delegation?: string;
  processingTime?: number;
}

export interface IntentClassification {
  domain: AgentId;
  confidence: number;
  subDomain?: string;
  requiresMultiAgent: boolean;
  assistingDomains?: AgentId[];
  reasoning: string;
}

// ─── Source Transparency (Section 29) ────────────────────────

export interface CitationLink {
  id: string;
  sourceId?: string;
  sourceTitle?: string;
  sourceType?: string;
  filingDate?: string;
  pageRef?: string;
  excerpt?: string;
  url?: string;
  trustLevel?: 'primary' | 'secondary' | 'tertiary';
}

// Citation — lightweight internal citation used by orchestrator/brain
export interface Citation {
  id: string;
  sourceId: string;
  sourceName: string;
  text: string;
  confidence?: 'high' | 'medium' | 'low' | 'estimated';
}

export interface SourcePanel {
  citations: CitationLink[];
  totalSources: number;
  primarySources: number;
  lastUpdated?: string;
}

// ─── API Request/Response Types ───────────────────────────────

export interface ChatRequest {
  query: string;
  conversationId?: string;
  sessionId?: string;
  depthMode?: DepthMode;
  agentHint?: AgentId;
  stream?: boolean;
  // Extended fields accessed by chat route
  message?: string;
  userId?: string;
}

export interface ChatResponse {
  messageId: string;
  conversationId: string;
  content: string;
  richContent?: RichResponseBlock[];
  agentId: AgentId;
  evidenceIds: string[];
  sourceIds: string[];
  followUpQuestions: string[];
  governanceFlags?: GovernanceFlag[];
  tokensUsed: number;
  latencyMs: number;
}

export interface BrainQueryRequest {
  query: string;
  domains?: string[];
  limit?: number;
  includeEmbeddings?: boolean;
}

export interface ScenarioComputeRequest {
  scenarioId?: string;
  variables: Record<string, number>;
  baselinePeriod?: string;
}

// ─── UI State Types ───────────────────────────────────────────

export type NavSection =
  | 'home'
  | 'strategy'
  | 'finance'
  | 'operations'
  | 'commercial'
  | 'risk'
  | 'execution'
  | 'evidence'
  | 'decisions'
  | 'research'
  | 'notes'
  | 'learning';

export interface UIState {
  activeSection: NavSection;
  depthMode: DepthMode;
  sidebarOpen: boolean;
  sourcePanelOpen: boolean;
  currentConversationId?: string;
  pendingDecisions: number;
  notifications: UINotification[];
}

export interface UINotification {
  id: string;
  type: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionUrl?: string;
}

// ─── Stress Test Types (Section 31) ──────────────────────────

export interface StressTestCase {
  id: string;
  category: string;
  question: string;
  expectedFactId?: string;
  expectedValue?: string | number;
  acceptanceBaseline?: string;
  validationRule: (response: string) => boolean;
}

export interface StressTestResult {
  testId: string;
  passed: boolean;
  response: string;
  actualValue?: string | number;
  expectedValue?: string | number;
  latencyMs: number;
  tokensUsed: number;
  notes?: string;
}

export interface StressTestSuite {
  suiteId: string;
  runAt: string;
  totalTests: number;
  passed: number;
  failed: number;
  passRate: number;
  results: StressTestResult[];
  summary: string;
}

// ─── Missing Types Required by Agent Modules ─────────────────

// Used by agent evaluation test files (agents/*/evaluation.test.ts)
export interface EvaluationTest {
  id: string;
  name?: string;
  description?: string;
  query?: string;
  question?: string;         // alias for query used in some agent test files
  expectedAgentId?: AgentId;
  expectedTopics?: string[];
  expectedContains?: string | string[]; // used in some agent test files
  expectedNotContains?: string | string[]; // used in some agent test files
  mustNotContain?: string | string[];   // used in some agent test files
  citationRequired?: boolean;// used in some agent test files
  delegationExpected?: string; // used in some agent test files
  validationFn?: (response: string) => boolean;
  tags?: string[];
  category?: string;
}

// Used by agent governance modules (agents/*/governance.ts)
export interface GovernanceValidation {
  passed: boolean;
  flags: GovernanceFlag[] | string[];
  delegationLevel: string;
  checkedAt?: string;
  agentId?: AgentId;
  warnings?: string[];
  sourceCount?: number;      // used in some governance modules
  speculationLabelled?: boolean; // used in some governance modules
}

// Used by financial-intelligence/tools.ts
export interface FinancialToolCall {
  toolName: string;
  parameters: Record<string, unknown>;
  calledAt: string;
  agentId?: AgentId;
}

export interface FinancialToolResult {
  toolName: string;
  result: unknown;
  success: boolean;
  error?: string;
  latencyMs: number;
  calledAt: string;
}

// Used by app/api/chat/route.ts for SSE streaming
export interface StreamChunk {
  type: 'content' | 'citation' | 'done' | 'error' | 'meta' | 'text' | 'governance';
  content?: string;
  text?: string;
  citation?: CitationLink;
  agentId?: AgentId;
  delegationLevel?: DelegationLevel | string;
  governance?: unknown;
  error?: string;
  tokensUsed?: number;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
}

// Delegation level type used by governance modules
export type DelegationLevel = 'HUMAN_CRITICAL' | 'HUMAN_SUPERVISED' | 'AI_AGENTIVE' | 'L0' | 'L1' | 'L2' | 'L3' | 'L4';

// ResponseDepthMode — alias for DepthMode used by orchestrator
export type ResponseDepthMode = DepthMode;

// RichBlock — alias for RichResponseBlock used by orchestrator
export type RichBlock = RichResponseBlock;

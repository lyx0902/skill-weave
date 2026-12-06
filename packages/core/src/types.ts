export type SkillRole =
  | 'macro-pipeline'
  | 'workflow'
  | 'router'
  | 'shared-utility'
  | 'atomic'
  | 'ghost-missing';

export type SkillScope =
  | 'workspace'
  | 'user-agents'
  | 'user-gemini'
  | 'plugin'
  | 'builtin'
  | 'catalog'
  | 'missing';

export type EdgeLayer = 'order' | 'data' | 'state' | 'relation';

export type EdgeKind =
  | 'sequence'
  | 'branch'
  | 'route'
  | 'requires'
  | 'calls'
  | 'artifact_flow'
  | 'supersedes'
  | 'conflicts_with'
  | 'similar_to'
  | 'manual';

export type EdgeOrigin =
  | 'flow-chain'
  | 'stage-calls'
  | 'routing-table'
  | 'declared-deps'
  | 'path-and-ghost'
  | 'params-and-artifacts'
  | 'manual';

export type SkillParameterType = 'boolean' | 'enum' | 'number' | 'string' | 'path';

export interface SkillParameterSpec {
  name: string;
  type: SkillParameterType;
  defaultValue?: string | number | boolean | null;
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
  description: string;
  source: 'constants' | 'argument-hint';
}

export interface ArtifactContract {
  path: string;
  direction: 'input' | 'output';
  stage?: string;
  optional?: boolean;
}

export interface InternalRouteItem {
  label: string;
  targetPath: string;
  kind: 'reference' | 'script' | 'template' | 'step';
  exists: boolean;
}

export interface SkillAssetInventory {
  references: string[];
  scripts: string[];
  templates: string[];
  data: string[];
  docs: string[];
}

export interface SkillTokenFootprint {
  promptTokens: number;
  bodyTokens: number;
}

export interface SkillStage {
  id: string;
  order: number;
  title: string;
  skills: string[];
  outputs: string[];
}

export interface SkillHeading {
  depth: number;
  text: string;
}

export interface SkillNode {
  id: string;
  name: string;
  description: string;
  role: SkillRole;
  scope: SkillScope;
  sourceLabel: string;
  packId: string;
  filePath?: string;
  dirPath?: string;
  author?: string;
  version?: string;
  license?: string;
  argumentHint?: string;
  compatibility?: string;
  deprecated?: boolean;
  supersededBy?: string;
  inDegree: number;
  outDegree: number;
  stages: SkillStage[];
  parameters: SkillParameterSpec[];
  artifacts: ArtifactContract[];
  internalRoutes: InternalRouteItem[];
  assets: SkillAssetInventory;
  headings: SkillHeading[];
  sharedRefs: string[];
  tokens: SkillTokenFootprint;
  readOnly: boolean;
  vaulted?: boolean;
  originalDirPath?: string;
}

export interface SkillEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  layer: EdgeLayer;
  label?: string;
  order?: number;
  artifact?: string;
  confidence: 'high' | 'medium' | 'inferred';
  origin: EdgeOrigin;
}

export type PackClusterStrategy =
  | 'override'
  | 'plugin'
  | 'builtin'
  | 'author'
  | 'shared-ref'
  | 'component'
  | 'standalone';

export interface SkillPack {
  id: string;
  name: string;
  strategy: PackClusterStrategy;
  skillCount: number;
  pipelineCount: number;
  missingCount: number;
  issueCount: number;
  promptTokens: number;
  bodyTokens: number;
}

export type HealthIssueCode =
  | 'missing-skill'
  | 'missing-asset'
  | 'cycle'
  | 'deprecated'
  | 'conflict'
  | 'compatibility'
  | 'high-token-cost';

export interface SkillHealthIssue {
  severity: 'error' | 'warning' | 'info';
  code: HealthIssueCode;
  skillId: string;
  message: string;
  target?: string;
}

export interface SkillHealthSummary {
  totalIssues: number;
  errors: number;
  warnings: number;
  missingSkills: number;
  missingAssets: number;
  cycles: string[][];
  deprecatedSkills: string[];
  totalPromptTokens: number;
  totalBodyTokens: number;
  issues: SkillHealthIssue[];
}

export interface SkillGraphSnapshot {
  version: string;
  generatedAt: string;
  scanDurationMs: number;
  packs: SkillPack[];
  nodes: SkillNode[];
  edges: SkillEdge[];
  health: SkillHealthSummary;
}

export interface GraphQueryMatch {
  skillId: string;
  name: string;
  role: SkillRole;
  packId: string;
  score: number;
  description: string;
  filePath?: string;
  deprecated?: boolean;
  supersededBy?: string;
  vaulted?: boolean;
  matchedBy?: Array<'bm25' | 'alias' | 'bilingual' | 'vector'>;
}

export interface GraphQueryPrerequisite {
  from: string;
  requires: string;
  kind: EdgeKind;
  layer: EdgeLayer;
  filePath?: string;
  missing: boolean;
}

export interface GraphQueryStageContext {
  skillId: string;
  parentPipelines: Array<{
    pipelineId: string;
    stageTitle?: string;
    order?: number;
  }>;
}

export interface GraphQueryConflict {
  source: string;
  target: string;
  kind: 'supersedes' | 'conflicts_with' | 'similar_to';
  message: string;
}

export interface GraphQueryResult {
  query: string;
  matches: GraphQueryMatch[];
  prerequisites: GraphQueryPrerequisite[];
  stageContext: GraphQueryStageContext[];
  conflicts: GraphQueryConflict[];
}

export interface ScanSourceConfig {
  workspaceRoot?: string;
  homeDir?: string;
  extraRoots?: Array<{
    path: string;
    scope: SkillScope;
    sourceLabel: string;
    readOnly?: boolean;
  }>;
  includeDefaults?: boolean;
  forceRefresh?: boolean;
  packOverrides?: Record<string, string>;
  vaultDir?: string;
}

// --- Milestone 4: Overlay, Weave Templates, Run Presets & Runtime State ---

export interface OverlayEdgeSpec {
  source: string;
  target: string;
  kind: EdgeKind;
  label?: string;
  provenance?: 'manual' | 'llm-inferred';
}

export interface WeaveStepSpec {
  id: string;
  skillId: string;
  order: number;
  parallelGroup?: string;
  artifactOutput?: string;
  checkpoint?: boolean;
  instructions?: string;
  paramOverrides?: Record<string, string | number | boolean | null>;
}

export interface WeaveTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  steps: WeaveStepSpec[];
  createdAt: string;
  updatedAt: string;
}

export interface RunPreset {
  id: string;
  name: string;
  skillId: string;
  taskInput?: string;
  startStageId?: string;
  stageGated: boolean;
  paramValues: Record<string, string | number | boolean | null>;
  createdAt: string;
  updatedAt: string;
}

export type OverlayOperationType =
  | 'set-pack-overrides'
  | 'add-edge'
  | 'remove-edge'
  | 'set-hidden-skills'
  | 'upsert-weave'
  | 'delete-weave'
  | 'upsert-preset'
  | 'delete-preset'
  | 'import-manifest'
  | 'reset';

export interface OverlayOperation {
  id: string;
  timestamp: string;
  type: OverlayOperationType;
  payload: Record<string, unknown>;
  provenance?: 'manual' | 'llm-inferred';
  note?: string;
}

export interface SkillOverlayDocument {
  version: 2;
  updatedAt: string;
  packOverrides: Record<string, string>;
  addedEdges: OverlayEdgeSpec[];
  removedEdgeIds: string[];
  hiddenSkills: string[];
  weaveTemplates: WeaveTemplate[];
  presets: RunPreset[];
  operations: OverlayOperation[];
}

export type NodeRunStatus = 'done' | 'running' | 'provisional' | 'blocked' | 'skipped' | 'artifact-ready';

export interface SkillRunNodeState {
  skillId: string;
  status: NodeRunStatus;
  sourceAdapter: string;
  runId?: string;
  artifactPath?: string;
  updatedAt?: string;
  note?: string;
}

export interface WorkspaceRunState {
  workspaceRoot: string;
  detectedAt: string;
  adaptersMatched: string[];
  activeRunId?: string;
  nodeStates: Record<string, SkillRunNodeState>;
  verifiedArtifacts: string[];
}

export interface AffectedSubgraphPlan {
  rootSkillId: string;
  resumeFromSkillId: string;
  affectedNodes: string[];
  lockedUpstreamNodes: string[];
  verifiedUpstreamArtifacts: string[];
  missingUpstreamArtifacts: string[];
  blastRadiusRatio: number;
}

// --- Milestone 5: Context Slimming, Manifest IO & AI Assist ---

export interface SkillPackManifest {
  schemaVersion: '1.0';
  exportedAt: string;
  pack: {
    id: string;
    name: string;
    description?: string;
  };
  skills: Array<{
    id: string;
    name: string;
    role: SkillRole;
    description: string;
    artifacts: ArtifactContract[];
  }>;
  edges: Array<{
    source: string;
    target: string;
    kind: EdgeKind;
    label?: string;
  }>;
  weaveTemplates: WeaveTemplate[];
}

export interface ContextSlimmingPreview {
  totalSkills: number;
  exposedSkills: string[];
  hiddenSkills: string[];
  beforePromptTokens: number;
  afterPromptTokens: number;
  savedTokens: number;
  reductionPercent: number;
}

// --- v0.2: Hybrid Semantic Search, Physical Vault Isolation & Pending Edge Proposals ---

export interface SkillAliasesDocument {
  version: 1;
  updatedAt: string;
  aliases: Record<string, string[]>;
}

export interface BgeM3EmbeddingConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface VaultSkillRecord {
  skillId: string;
  packId: string;
  originalDirPath: string;
  vaultDirPath: string;
  movedAt: string;
}

export interface VaultManifest {
  version: 1;
  updatedAt: string;
  entries: Record<string, VaultSkillRecord>;
}

export interface PendingEdgeProposal {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  label?: string;
  artifact?: string;
  reason: string;
  proposedAt: string;
  proposedBy: 'agent' | 'ai-assist';
}

export interface PipelineWorkspaceArtifactCheck {
  path: string;
  stageTitle?: string;
  stageOrder?: number;
  exists: boolean;
  resolvedPath?: string;
}

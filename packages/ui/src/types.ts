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

export interface UiSkillParameterSpec {
  name: string;
  type: 'boolean' | 'enum' | 'number' | 'string' | 'path';
  defaultValue?: string | number | boolean | null;
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
  description: string;
  source: 'constants' | 'argument-hint';
}

export interface UiArtifactContract {
  path: string;
  direction: 'input' | 'output';
  stage?: string;
  optional?: boolean;
}

export interface UiInternalRoute {
  label: string;
  targetPath: string;
  kind: 'reference' | 'script' | 'template' | 'step';
  exists: boolean;
  fileUri?: string;
}

export interface UiSkillStage {
  id: string;
  order: number;
  title: string;
  skills: string[];
  outputs: string[];
}

export interface UiSkillNode {
  id: string;
  name: string;
  description: string;
  role: SkillRole;
  scope: SkillScope;
  sourceLabel: string;
  packId: string;
  filePath?: string;
  fileUri?: string;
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
  stages: UiSkillStage[];
  parameters: UiSkillParameterSpec[];
  artifacts: UiArtifactContract[];
  internalRoutes: UiInternalRoute[];
  assets: {
    references: string[];
    scripts: string[];
    templates: string[];
    data: string[];
    docs: string[];
  };
  tokens: {
    promptTokens: number;
    bodyTokens: number;
  };
  readOnly: boolean;
  vaulted?: boolean;
  originalDirPath?: string;
  headingCount?: number;
}

export interface UiSkillEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  layer: EdgeLayer;
  label?: string;
  order?: number;
  artifact?: string;
  confidence: 'high' | 'medium' | 'inferred';
  origin: string;
}

export interface UiSkillPack {
  id: string;
  name: string;
  strategy: string;
  skillCount: number;
  pipelineCount: number;
  missingCount: number;
  issueCount: number;
  promptTokens: number;
  bodyTokens: number;
}

export interface UiHealthIssue {
  severity: 'error' | 'warning' | 'info';
  code:
    | 'missing-skill'
    | 'missing-asset'
    | 'cycle'
    | 'deprecated'
    | 'conflict'
    | 'compatibility'
    | 'high-token-cost';
  skillId: string;
  message: string;
  target?: string;
}

export interface UiHealthSummary {
  totalIssues: number;
  errors: number;
  warnings: number;
  missingSkills: number;
  missingAssets: number;
  cycles: string[][];
  deprecatedSkills: string[];
  totalPromptTokens: number;
  totalBodyTokens: number;
  issues: UiHealthIssue[];
}

export type NodeRunStatus = 'done' | 'running' | 'provisional' | 'blocked' | 'skipped' | 'artifact-ready';

export interface UiSkillRunNodeState {
  skillId: string;
  status: NodeRunStatus;
  sourceAdapter: string;
  runId?: string;
  artifactPath?: string;
  updatedAt?: string;
  note?: string;
}

export interface UiWorkspaceRunState {
  workspaceRoot: string;
  detectedAt: string;
  adaptersMatched: string[];
  activeRunId?: string;
  nodeStates: Record<string, UiSkillRunNodeState>;
  verifiedArtifacts: string[];
}

export interface UiWeaveStep {
  id: string;
  skillId: string;
  order: number;
  parallelGroup?: string;
  artifactOutput?: string;
  checkpoint?: boolean;
  instructions?: string;
}

export interface UiWeaveTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  steps: UiWeaveStep[];
  createdAt: string;
  updatedAt: string;
}

export interface UiRunPreset {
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

export interface UiContextSlimPreview {
  totalSkills: number;
  exposedSkills: string[];
  hiddenSkills: string[];
  beforePromptTokens: number;
  afterPromptTokens: number;
  savedTokens: number;
  reductionPercent: number;
}

export interface UiPendingProposal {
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

export interface GraphPayload {
  version: string;
  generatedAt: string;
  scanDurationMs: number;
  workspaceRoot: string | null;
  packs: UiSkillPack[];
  nodes: UiSkillNode[];
  edges: UiSkillEdge[];
  health: UiHealthSummary;
  overlay?: {
    packOverrides: Record<string, string>;
    addedEdges: Array<{ source: string; target: string; kind: EdgeKind; label?: string }>;
    removedEdgeIds: string[];
    hiddenSkills: string[];
    weaveTemplates: UiWeaveTemplate[];
    presets: UiRunPreset[];
    operationCount: number;
    updatedAt: string;
  };
  runState?: UiWorkspaceRunState | null;
  vaultedCount?: number;
  pendingProposals?: UiPendingProposal[];
}

export interface UiSkillDetail {
  skillId: string;
  name: string;
  description: string;
  role: SkillRole;
  scope: SkillScope;
  sourceLabel: string;
  packId: string;
  filePath?: string;
  fileUri?: string;
  dirPath?: string;
  author?: string;
  version?: string;
  license?: string;
  argumentHint?: string;
  compatibility?: string;
  deprecated?: boolean;
  supersededBy?: string;
  tokens: { promptTokens: number; bodyTokens: number };
  stages: UiSkillStage[];
  parameters: UiSkillParameterSpec[];
  artifacts: UiArtifactContract[];
  headings: Array<{ depth: number; text: string }>;
  internalRoutes: UiInternalRoute[];
  assets: Array<{
    category: 'references' | 'scripts' | 'templates' | 'data' | 'docs';
    relativePath: string;
    filePath: string;
    fileUri: string;
    exists: boolean;
  }>;
  healthIssues: UiHealthIssue[];
  markdown: string;
  markdownTruncated: boolean;
}

export interface UiBuiltInvocation {
  skillId: string;
  valid: boolean;
  errors: Array<{ name: string; message: string }>;
  command: string;
  prompt: string;
  contextSummary: string;
  selectedStageTitle?: string;
  upstreamArtifacts: string[];
  activeSubSkills: Array<{ id: string; filePath?: string; missing: boolean }>;
  fileUri?: string;
  subgraphPlan?: {
    rootSkillId: string;
    resumeFromSkillId: string;
    affectedNodes: string[];
    lockedUpstreamNodes: string[];
    verifiedUpstreamArtifacts: string[];
    missingUpstreamArtifacts: string[];
    blastRadiusRatio: number;
  };
}

export type SurfaceMode = 'aux_pane' | 'global' | 'standalone';
export type FilterMode = 'all' | 'pipelines' | 'workspace' | 'alerts';
export type ViewMode = 'graph' | 'list';
export type InspectorTab = 'details' | 'structure' | 'run' | 'edit';
export type StudioPanel = 'none' | 'weave' | 'vault';
export type MobilePane = 'tree' | 'canvas' | 'inspector';

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}k`;
  }
  return String(tokens);
}

export function roleDisplayLabel(role: SkillRole): string {
  switch (role) {
    case 'macro-pipeline':
      return 'L0 Pipeline';
    case 'workflow':
      return 'L1 Workflow';
    case 'router':
      return 'L1 Router';
    case 'shared-utility':
      return 'Shared';
    case 'atomic':
      return 'Atomic';
    case 'ghost-missing':
      return 'Missing';
  }
}

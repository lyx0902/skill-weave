import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
  AffectedSubgraphPlan,
  NodeRunStatus,
  SkillGraphSnapshot,
  SkillNode,
  SkillRunNodeState,
  WorkspaceRunState,
} from './types.js';

export interface RuntimeStateAdapter {
  name: string;
  read(workspaceRoot: string, snapshot: SkillGraphSnapshot): {
    matched: boolean;
    activeRunId?: string;
    nodeStates: Record<string, SkillRunNodeState>;
  };
}

function mapRawStatus(raw: unknown): NodeRunStatus | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s === 'done' || s === 'accepted' || s === 'completed' || s === 'pass' || s === 'passed') return 'done';
  if (s === 'running' || s === 'in_progress' || s === 'active') return 'running';
  if (s === 'provisional' || s === 'warn') return 'provisional';
  if (s === 'blocked' || s === 'failed' || s === 'error' || s === 'fail') return 'blocked';
  if (s === 'skipped') return 'skipped';
  return null;
}

/**
 * Adapter 1: ARIS `.aris/runs/*.json`
 */
const arisRunsAdapter: RuntimeStateAdapter = {
  name: 'aris-runs',
  read(workspaceRoot) {
    const runsDir = join(workspaceRoot, '.aris', 'runs');
    const nodeStates: Record<string, SkillRunNodeState> = {};
    if (!existsSync(runsDir)) return { matched: false, nodeStates };

    let files: Array<{ name: string; full: string; mtimeMs: number }> = [];
    try {
      files = readdirSync(runsDir)
        .filter((f) => f.endsWith('.json'))
        .map((name) => {
          const full = join(runsDir, name);
          return { name, full, mtimeMs: statSync(full).mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
    } catch {
      return { matched: false, nodeStates };
    }

    if (files.length === 0) return { matched: false, nodeStates };

    const latest = files[0];
    try {
      const data = JSON.parse(readFileSync(latest.full, 'utf8')) as Record<string, unknown>;
      const runId = typeof data.run_id === 'string' ? data.run_id : latest.name.replace(/\.json$/, '');
      const phases = data.phases;

      if (phases && typeof phases === 'object' && !Array.isArray(phases)) {
        for (const [phaseKey, val] of Object.entries(phases as Record<string, unknown>)) {
          const obj = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
          const mapped = mapRawStatus(obj.status ?? val);
          if (!mapped) continue;
          const skillId = phaseKey.trim().toLowerCase();
          nodeStates[skillId] = {
            skillId,
            status: mapped,
            sourceAdapter: 'aris-runs',
            runId,
            artifactPath: typeof obj.artifact === 'string' ? obj.artifact : undefined,
            updatedAt: typeof obj.updated_at === 'string' ? obj.updated_at : undefined,
            note: typeof obj.note === 'string' ? obj.note : undefined,
          };
        }
      } else if (Array.isArray(phases)) {
        for (const item of phases) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const skillId = String(obj.name ?? obj.phase ?? obj.skill ?? '').trim().toLowerCase();
          const mapped = mapRawStatus(obj.status);
          if (!skillId || !mapped) continue;
          nodeStates[skillId] = {
            skillId,
            status: mapped,
            sourceAdapter: 'aris-runs',
            runId,
            artifactPath: typeof obj.artifact === 'string' ? obj.artifact : undefined,
          };
        }
      }

      return { matched: true, activeRunId: runId, nodeStates };
    } catch {
      return { matched: false, nodeStates };
    }
  },
};

/**
 * Adapter 2: Patent Pipeline `patent/PATENT_STATE.json`
 */
const patentStateAdapter: RuntimeStateAdapter = {
  name: 'patent-state',
  read(workspaceRoot) {
    const stateFile = join(workspaceRoot, 'patent', 'PATENT_STATE.json');
    const nodeStates: Record<string, SkillRunNodeState> = {};
    if (!existsSync(stateFile)) return { matched: false, nodeStates };

    try {
      const data = JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
      const stages = (data.stages ?? data.phases) as Record<string, unknown> | undefined;
      if (stages && typeof stages === 'object') {
        for (const [key, val] of Object.entries(stages)) {
          const obj = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
          const mapped = mapRawStatus(obj.status ?? val);
          if (!mapped) continue;
          const skillId = key.trim().toLowerCase();
          nodeStates[skillId] = {
            skillId,
            status: mapped,
            sourceAdapter: 'patent-state',
            artifactPath: typeof obj.artifact === 'string' ? obj.artifact : undefined,
          };
        }
      }
      return { matched: true, activeRunId: 'patent-pipeline', nodeStates };
    } catch {
      return { matched: false, nodeStates };
    }
  },
};

/**
 * Adapter 3: Paper Talk `.aris/paper-talk/PIPELINE_STATE.json`
 */
const paperTalkAdapter: RuntimeStateAdapter = {
  name: 'paper-talk-state',
  read(workspaceRoot) {
    const stateFile = join(workspaceRoot, '.aris', 'paper-talk', 'PIPELINE_STATE.json');
    const nodeStates: Record<string, SkillRunNodeState> = {};
    if (!existsSync(stateFile)) return { matched: false, nodeStates };

    try {
      const data = JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
      const phases = (data.phases ?? data.stages) as Record<string, unknown> | undefined;
      if (phases && typeof phases === 'object') {
        for (const [key, val] of Object.entries(phases)) {
          const obj = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
          const mapped = mapRawStatus(obj.status ?? val);
          if (!mapped) continue;
          const skillId = key.trim().toLowerCase();
          nodeStates[skillId] = {
            skillId,
            status: mapped,
            sourceAdapter: 'paper-talk-state',
            artifactPath: typeof obj.artifact === 'string' ? obj.artifact : undefined,
          };
        }
      }
      return { matched: true, activeRunId: 'paper-talk', nodeStates };
    } catch {
      return { matched: false, nodeStates };
    }
  },
};

export const BUILTIN_RUNTIME_ADAPTERS: RuntimeStateAdapter[] = [
  arisRunsAdapter,
  patentStateAdapter,
  paperTalkAdapter,
];

/**
 * Inspect workspace runtime state files and verify declared output artifacts on disk.
 */
export function readWorkspaceRunState(
  workspaceRoot: string,
  snapshot: SkillGraphSnapshot,
  adapters: RuntimeStateAdapter[] = BUILTIN_RUNTIME_ADAPTERS,
): WorkspaceRunState {
  const absRoot = resolve(workspaceRoot);
  const adaptersMatched: string[] = [];
  const nodeStates: Record<string, SkillRunNodeState> = {};
  let activeRunId: string | undefined;

  for (const adapter of adapters) {
    const res = adapter.read(absRoot, snapshot);
    if (res.matched) {
      adaptersMatched.push(adapter.name);
      if (!activeRunId && res.activeRunId) activeRunId = res.activeRunId;
      Object.assign(nodeStates, res.nodeStates);
    }
  }

  // Verify declared output artifacts on disk for GraSP precondition/artifact contract checking
  const verifiedArtifacts = new Set<string>();
  for (const node of snapshot.nodes) {
    for (const art of node.artifacts) {
      if (!art.path || art.path.includes('*') || art.path.includes('<')) continue;
      const candidate = resolve(absRoot, art.path);
      if (existsSync(candidate)) {
        verifiedArtifacts.add(art.path);
        if (art.direction === 'output' && !nodeStates[node.id]) {
          nodeStates[node.id] = {
            skillId: node.id,
            status: 'artifact-ready',
            sourceAdapter: 'disk-artifacts',
            artifactPath: art.path,
            note: `Output artifact found on disk: ${art.path}`,
          };
        }
      }
    }
  }

  return {
    workspaceRoot: absRoot,
    detectedAt: new Date().toISOString(),
    adaptersMatched,
    activeRunId,
    nodeStates,
    verifiedArtifacts: Array.from(verifiedArtifacts).sort(),
  };
}

/**
 * GraSP Subgraph-Local Resume:
 * Given a pipeline root and a blocked/target stage node, compute the affected downstream subgraph O(d^h)
 * while locking already-completed upstream stages and verifying which precondition artifacts exist on disk.
 */
export function computeAffectedSubgraph(
  snapshot: SkillGraphSnapshot,
  rootSkillId: string,
  resumeFromSkillId: string,
  runState?: WorkspaceRunState,
): AffectedSubgraphPlan {
  const nodeById = new Map<string, SkillNode>();
  for (const n of snapshot.nodes) nodeById.set(n.id, n);

  const root = nodeById.get(rootSkillId);
  const orderedSubSkills: string[] = [];

  if (root) {
    const outFlow = snapshot.edges
      .filter(
        (e) =>
          e.source === root.id &&
          (e.kind === 'sequence' || e.kind === 'branch' || e.kind === 'route' || e.kind === 'calls'),
      )
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    for (const e of outFlow) {
      if (!orderedSubSkills.includes(e.target)) orderedSubSkills.push(e.target);
    }
  }

  // Forward BFS from resumeFromSkillId along pipeline order + artifact_flow edges
  const affectedSet = new Set<string>([resumeFromSkillId]);
  const queue = [resumeFromSkillId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const e of snapshot.edges) {
      if (e.source !== cur) continue;
      if (e.kind !== 'sequence' && e.kind !== 'branch' && e.kind !== 'artifact_flow') continue;
      if (!affectedSet.has(e.target)) {
        affectedSet.add(e.target);
        queue.push(e.target);
      }
    }
  }

  // Also include sequential siblings in root's ordered pipeline AFTER resumeFromSkillId
  const resumeIdx = orderedSubSkills.indexOf(resumeFromSkillId);
  if (resumeIdx >= 0) {
    for (let i = resumeIdx; i < orderedSubSkills.length; i += 1) {
      affectedSet.add(orderedSubSkills[i]);
    }
  }

  const lockedUpstreamNodes: string[] = [];
  if (resumeIdx > 0) {
    for (let i = 0; i < resumeIdx; i += 1) {
      const sid = orderedSubSkills[i];
      if (!affectedSet.has(sid)) {
        lockedUpstreamNodes.push(sid);
      }
    }
  }

  const verifiedSet = new Set(runState?.verifiedArtifacts ?? []);
  const verifiedUpstreamArtifacts: string[] = [];
  const missingUpstreamArtifacts: string[] = [];

  // Check artifacts produced by locked upstream nodes or required by resumeFromSkillId
  const candidateArtifacts = new Set<string>();
  for (const uid of lockedUpstreamNodes) {
    const uNode = nodeById.get(uid);
    for (const a of uNode?.artifacts ?? []) {
      if (a.direction === 'output') candidateArtifacts.add(a.path);
    }
    const stateArt = runState?.nodeStates[uid]?.artifactPath;
    if (stateArt) candidateArtifacts.add(stateArt);
  }
  const resumeNode = nodeById.get(resumeFromSkillId);
  for (const a of resumeNode?.artifacts ?? []) {
    if (a.direction === 'input') candidateArtifacts.add(a.path);
  }

  for (const art of candidateArtifacts) {
    if (verifiedSet.has(art)) {
      verifiedUpstreamArtifacts.push(art);
    } else {
      missingUpstreamArtifacts.push(art);
    }
  }

  const totalScope = Math.max(1, orderedSubSkills.length || affectedSet.size);
  const affectedNodes = Array.from(affectedSet);
  const blastRadiusRatio = Number(Math.min(1, affectedNodes.length / totalScope).toFixed(2));

  return {
    rootSkillId,
    resumeFromSkillId,
    affectedNodes,
    lockedUpstreamNodes,
    verifiedUpstreamArtifacts: verifiedUpstreamArtifacts.sort(),
    missingUpstreamArtifacts: missingUpstreamArtifacts.sort(),
    blastRadiusRatio,
  };
}

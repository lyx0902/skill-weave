import { extractDeclaredDeps } from './extractors/declared-deps.js';
import { extractFlowChainEdges } from './extractors/flow-chain.js';
import { buildArtifactFlowEdges, extractParamsAndArtifacts } from './extractors/params-and-artifacts.js';
import { extractPathsAndGhosts } from './extractors/path-and-ghost.js';
import { extractRoutingTable } from './extractors/routing-table.js';
import { extractStageCalls } from './extractors/stage-calls.js';
import { analyzeGraphHealth } from './health-checker.js';
import { clusterSkillPacks } from './pack-clusterer.js';
import { classifyNodeRoles } from './role-classifier.js';
import { defaultSkillParseCache, scanSkillSources, SkillParseCache, type DiscoveredSkill } from './scanner.js';
import type {
  ArtifactContract,
  EdgeKind,
  ScanSourceConfig,
  SkillEdge,
  SkillGraphSnapshot,
  SkillNode,
} from './types.js';

export const SKILL_WEAVE_VERSION = '0.2.1';

const STRUCTURAL_EDGE_PRIORITY: Record<EdgeKind, number> = {
  sequence: 100,
  branch: 90,
  route: 85,
  calls: 70,
  requires: 60,
  manual: 110,
  artifact_flow: 50,
  supersedes: 95,
  conflicts_with: 95,
  similar_to: 40,
};

function deduplicateEdges(rawEdges: SkillEdge[]): SkillEdge[] {
  // Keep artifact_flow and relation edges distinct per (source, target, kind, artifact);
  // for structural execution edges (sequence/branch/route/calls/requires), keep highest-priority kind per (source, target).
  const structuralByPair = new Map<string, SkillEdge>();
  const nonStructuralByKey = new Map<string, SkillEdge>();

  for (const edge of rawEdges) {
    if (edge.source === edge.target) continue;

    if (edge.layer === 'data' || edge.layer === 'relation') {
      if (!nonStructuralByKey.has(edge.id)) {
        nonStructuralByKey.set(edge.id, edge);
      }
      continue;
    }

    const pairKey = `${edge.source}::${edge.target}`;
    const existing = structuralByPair.get(pairKey);
    if (!existing) {
      structuralByPair.set(pairKey, edge);
      continue;
    }

    const existingPriority = STRUCTURAL_EDGE_PRIORITY[existing.kind];
    const nextPriority = STRUCTURAL_EDGE_PRIORITY[edge.kind];
    if (nextPriority > existingPriority) {
      structuralByPair.set(pairKey, {
        ...edge,
        order: edge.order ?? existing.order,
        label: edge.label ?? existing.label,
      });
    } else if (existing.order === undefined && edge.order !== undefined) {
      existing.order = edge.order;
    }
  }

  return [...structuralByPair.values(), ...nonStructuralByKey.values()].sort(
    (a, b) => a.source.localeCompare(b.source) || (a.order ?? 999) - (b.order ?? 999) || a.target.localeCompare(b.target),
  );
}

export function buildGraphFromDiscovered(
  discovered: DiscoveredSkill[],
  packOverrides?: Record<string, string>,
): SkillGraphSnapshot {
  const started = performance.now();
  const knownIds = new Set(discovered.map((s) => s.id));
  const nodes: SkillNode[] = [];
  const rawEdges: SkillEdge[] = [];
  const artifactsBySkill = new Map<string, ArtifactContract[]>();
  const pluginNamesBySkillId = new Map<string, string>();
  const bodyTextBySkillId = new Map<string, string>();
  const referencedAssetsBySkillId = new Map<string, string[]>();

  for (const item of discovered) {
    const { parsed } = item;
    if (item.pluginName) pluginNamesBySkillId.set(item.id, item.pluginName);
    bodyTextBySkillId.set(item.id, parsed.body);

    // Run all 6 deterministic extractors
    const flowEdges = extractFlowChainEdges(item.id, parsed, knownIds);
    const { stages, edges: stageEdges } = extractStageCalls(item.id, parsed, knownIds);
    const { edges: routeEdges, internalRoutes } = extractRoutingTable(item.id, item.dirPath, parsed, knownIds);
    const { edges: depEdges, deprecated, supersededBy } = extractDeclaredDeps(item.id, parsed, knownIds);
    const { edges: pathEdges, sharedRefs, referencedAssets } = extractPathsAndGhosts(item.id, parsed, knownIds);
    const { parameters, artifacts } = extractParamsAndArtifacts(parsed);

    rawEdges.push(...flowEdges, ...stageEdges, ...routeEdges, ...depEdges, ...pathEdges);
    artifactsBySkill.set(item.id, artifacts);
    referencedAssetsBySkillId.set(item.id, referencedAssets);

    nodes.push({
      id: item.id,
      name: parsed.frontmatter.name || item.dirName,
      description: parsed.frontmatter.description,
      role: 'atomic',
      scope: item.scope,
      sourceLabel: item.sourceLabel,
      packId: 'standalone',
      filePath: item.filePath,
      dirPath: item.dirPath,
      author: parsed.frontmatter.author,
      version: parsed.frontmatter.version,
      license: parsed.frontmatter.license,
      argumentHint: parsed.frontmatter.argumentHint,
      compatibility: parsed.frontmatter.compatibility,
      deprecated: deprecated || undefined,
      supersededBy,
      inDegree: 0,
      outDegree: 0,
      stages,
      parameters,
      artifacts,
      internalRoutes,
      assets: item.assets,
      headings: parsed.headings,
      sharedRefs,
      tokens: parsed.tokens,
      readOnly: item.readOnly,
      vaulted: item.vaulted,
      originalDirPath: item.originalDirPath,
    });
  }

  // Build cross-skill artifact_flow edges
  const artifactEdges = buildArtifactFlowEdges(artifactsBySkill);
  rawEdges.push(...artifactEdges);

  const edges = deduplicateEdges(rawEdges);

  // Materialize ghost-missing nodes for referenced but uninstalled skills
  const ghostIds = new Set<string>();
  for (const edge of edges) {
    if (!knownIds.has(edge.target) && !ghostIds.has(edge.target)) {
      ghostIds.add(edge.target);
      nodes.push({
        id: edge.target,
        name: edge.target,
        description: `Missing skill referenced by installed skill(s).`,
        role: 'ghost-missing',
        scope: 'missing',
        sourceLabel: 'missing',
        packId: 'standalone',
        inDegree: 0,
        outDegree: 0,
        stages: [],
        parameters: [],
        artifacts: [],
        internalRoutes: [],
        assets: { references: [], scripts: [], templates: [], data: [], docs: [] },
        headings: [],
        sharedRefs: [],
        tokens: { promptTokens: 0, bodyTokens: 0 },
        readOnly: true,
      });
    }
  }

  // Classify roles (L0/L1/Router/Shared/L2/Ghost)
  classifyNodeRoles(nodes, edges);

  // Cluster into 4-tier Packs
  const packs = clusterSkillPacks({
    nodes,
    edges,
    pluginNamesBySkillId,
    bodyTextBySkillId,
    packOverrides,
  });

  // Run 5-dimension deterministic health analysis
  const health = analyzeGraphHealth({
    nodes,
    edges,
    packs,
    referencedAssetsBySkillId,
  });

  nodes.sort((a, b) => a.id.localeCompare(b.id));

  return {
    version: SKILL_WEAVE_VERSION,
    generatedAt: new Date().toISOString(),
    scanDurationMs: Number((performance.now() - started).toFixed(2)),
    packs,
    nodes,
    edges,
    health,
  };
}

function computeDiscoveredFingerprint(
  discovered: DiscoveredSkill[],
  packOverrides?: Record<string, string>,
): string {
  const fileSig = discovered.map((d) => `${d.filePath}|${d.mtimeMs}|${d.size}`).join('\n');
  const overrideSig = packOverrides ? JSON.stringify(packOverrides) : '';
  return `${fileSig}::${overrideSig}`;
}

export function buildSkillGraph(
  config: ScanSourceConfig = {},
  cache: SkillParseCache = defaultSkillParseCache,
): SkillGraphSnapshot {
  const started = performance.now();
  const discovered = scanSkillSources(config, cache);
  const fingerprint = computeDiscoveredFingerprint(discovered, config.packOverrides);

  if (!config.forceRefresh) {
    const cachedSnapshot = cache.getSnapshot(fingerprint);
    if (cachedSnapshot) {
      return {
        ...cachedSnapshot,
        scanDurationMs: Number((performance.now() - started).toFixed(2)),
      };
    }
  }

  const snapshot = buildGraphFromDiscovered(discovered, config.packOverrides);
  snapshot.scanDurationMs = Number((performance.now() - started).toFixed(2));
  cache.setSnapshot(fingerprint, snapshot);
  return snapshot;
}

export function createEmptyGraphSnapshot(): SkillGraphSnapshot {
  return {
    version: SKILL_WEAVE_VERSION,
    generatedAt: new Date().toISOString(),
    scanDurationMs: 0,
    packs: [],
    nodes: [],
    edges: [],
    health: {
      totalIssues: 0,
      errors: 0,
      warnings: 0,
      missingSkills: 0,
      missingAssets: 0,
      cycles: [],
      deprecatedSkills: [],
      totalPromptTokens: 0,
      totalBodyTokens: 0,
      issues: [],
    },
  };
}

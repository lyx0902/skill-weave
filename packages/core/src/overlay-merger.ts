import { createEdge } from './extractors/common.js';
import { analyzeGraphHealth, detectDependencyCycles } from './health-checker.js';
import { clusterSkillPacks } from './pack-clusterer.js';
import { classifyNodeRoles } from './role-classifier.js';
import type {
  EdgeKind,
  OverlayEdgeSpec,
  OverlayOperation,
  RunPreset,
  SkillEdge,
  SkillGraphSnapshot,
  SkillOverlayDocument,
  WeaveTemplate,
} from './types.js';

const HARD_DEPENDENCY_KINDS = new Set<EdgeKind>(['sequence', 'branch', 'requires', 'calls', 'manual']);

export interface OverlayValidationResult {
  valid: boolean;
  errors: string[];
}

export function createEmptyOverlayDocument(): SkillOverlayDocument {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    packOverrides: {},
    addedEdges: [],
    removedEdgeIds: [],
    hiddenSkills: [],
    weaveTemplates: [],
    presets: [],
    operations: [],
  };
}

/**
 * Migrate legacy v1 overlay documents safely to v2.
 */
export function normalizeOverlayDocument(raw: Partial<SkillOverlayDocument> | null | undefined): SkillOverlayDocument {
  if (!raw || typeof raw !== 'object') return createEmptyOverlayDocument();
  return {
    version: 2,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    packOverrides:
      raw.packOverrides && typeof raw.packOverrides === 'object' ? { ...raw.packOverrides } : {},
    addedEdges: Array.isArray(raw.addedEdges)
      ? raw.addedEdges.filter(
          (e): e is OverlayEdgeSpec =>
            Boolean(e && typeof e.source === 'string' && typeof e.target === 'string' && typeof e.kind === 'string'),
        )
      : [],
    removedEdgeIds: Array.isArray(raw.removedEdgeIds)
      ? raw.removedEdgeIds.filter((x): x is string => typeof x === 'string')
      : [],
    hiddenSkills: Array.isArray(raw.hiddenSkills)
      ? raw.hiddenSkills.filter((x): x is string => typeof x === 'string')
      : [],
    weaveTemplates: Array.isArray(raw.weaveTemplates) ? raw.weaveTemplates : [],
    presets: Array.isArray(raw.presets) ? raw.presets : [],
    operations: Array.isArray(raw.operations) ? raw.operations : [],
  };
}

/**
 * SkillDAG Propose-then-Commit invariant check:
 * 1. Rejects self-loops
 * 2. Rejects hard-dependency cycles (sequence/branch/requires/calls/manual)
 * 3. Rejects contradictions (conflicts_with vs hard dependency on same pair)
 */
export function validateProposedEdge(
  snapshot: SkillGraphSnapshot,
  proposed: OverlayEdgeSpec,
): OverlayValidationResult {
  const errors: string[] = [];

  if (!proposed.source || !proposed.target) {
    return { valid: false, errors: ['Both source and target skill IDs are required.'] };
  }
  if (proposed.source === proposed.target) {
    return { valid: false, errors: [`Self-loop rejected: "${proposed.source}" cannot connect to itself.`] };
  }

  const nodeIds = new Set(snapshot.nodes.map((n) => n.id));
  if (!nodeIds.has(proposed.source)) {
    errors.push(`Source skill "${proposed.source}" does not exist in current graph.`);
  }
  if (!nodeIds.has(proposed.target)) {
    errors.push(`Target skill "${proposed.target}" does not exist in current graph.`);
  }
  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Non-contradiction check against existing edges
  for (const edge of snapshot.edges) {
    const samePair =
      (edge.source === proposed.source && edge.target === proposed.target) ||
      (edge.source === proposed.target && edge.target === proposed.source);
    if (!samePair) continue;

    if (proposed.kind === 'conflicts_with' && HARD_DEPENDENCY_KINDS.has(edge.kind)) {
      errors.push(
        `Contradiction rejected: "${edge.source}" already has a "${edge.kind}" dependency on "${edge.target}", so they cannot conflict.`,
      );
    } else if (HARD_DEPENDENCY_KINDS.has(proposed.kind) && edge.kind === 'conflicts_with') {
      errors.push(
        `Contradiction rejected: "${edge.source}" conflicts with "${edge.target}", so a "${proposed.kind}" edge cannot be added.`,
      );
    }
  }

  // Acyclicity check for hard dependency edges (ensure proposed edge does not introduce any new cycle)
  if (HARD_DEPENDENCY_KINDS.has(proposed.kind)) {
    const existingCycles = new Set(
      detectDependencyCycles(snapshot.nodes, snapshot.edges).map((c) => [...c].sort().join(',')),
    );
    const candidateEdge = createEdge({
      source: proposed.source,
      target: proposed.target,
      kind: proposed.kind,
      origin: 'manual',
      label: proposed.label,
    });
    const nextCycles = detectDependencyCycles(snapshot.nodes, [...snapshot.edges, candidateEdge]);
    for (const cycle of nextCycles) {
      const key = [...cycle].sort().join(',');
      if (!existingCycles.has(key)) {
        errors.push(
          `Cycle rejected: adding "${proposed.source} -> ${proposed.target}" creates dependency cycle (${[...cycle, cycle[0]].join(' -> ')}).`,
        );
        break;
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Rebuild materialized overlay state by replaying append-only operations log (supports instant Undo!).
 */
export function replayOverlayOperations(operations: OverlayOperation[]): SkillOverlayDocument {
  const doc = createEmptyOverlayDocument();
  doc.operations = [...operations];

  for (const op of operations) {
    doc.updatedAt = op.timestamp;
    switch (op.type) {
      case 'reset':
        doc.packOverrides = {};
        doc.addedEdges = [];
        doc.removedEdgeIds = [];
        doc.hiddenSkills = [];
        break;

      case 'set-pack-overrides': {
        const overrides = (op.payload.packOverrides ?? {}) as Record<string, string>;
        for (const [skillId, packName] of Object.entries(overrides)) {
          const trimmed = typeof packName === 'string' ? packName.trim() : '';
          if (!trimmed) {
            delete doc.packOverrides[skillId];
          } else {
            doc.packOverrides[skillId] = trimmed;
          }
        }
        break;
      }

      case 'add-edge': {
        const edge = op.payload.edge as OverlayEdgeSpec | undefined;
        if (!edge) break;
        const exists = doc.addedEdges.some(
          (e) => e.source === edge.source && e.target === edge.target && e.kind === edge.kind,
        );
        if (!exists) doc.addedEdges.push(edge);
        const edgeId = `${edge.source}::${edge.kind}::${edge.target}`;
        doc.removedEdgeIds = doc.removedEdgeIds.filter((id) => id !== edgeId);
        break;
      }

      case 'remove-edge': {
        const edgeId = typeof op.payload.edgeId === 'string' ? op.payload.edgeId : '';
        if (!edgeId) break;
        doc.addedEdges = doc.addedEdges.filter((e) => `${e.source}::${e.kind}::${e.target}` !== edgeId);
        if (!doc.removedEdgeIds.includes(edgeId)) {
          doc.removedEdgeIds.push(edgeId);
        }
        break;
      }

      case 'set-hidden-skills': {
        const list = Array.isArray(op.payload.hiddenSkills)
          ? op.payload.hiddenSkills.filter((x): x is string => typeof x === 'string')
          : [];
        doc.hiddenSkills = Array.from(new Set(list));
        break;
      }

      case 'upsert-weave': {
        const tpl = op.payload.template as WeaveTemplate | undefined;
        if (!tpl?.id) break;
        doc.weaveTemplates = [...doc.weaveTemplates.filter((t) => t.id !== tpl.id), tpl];
        break;
      }

      case 'delete-weave': {
        const id = typeof op.payload.templateId === 'string' ? op.payload.templateId : '';
        if (id) doc.weaveTemplates = doc.weaveTemplates.filter((t) => t.id !== id);
        break;
      }

      case 'upsert-preset': {
        const preset = op.payload.preset as RunPreset | undefined;
        if (!preset?.id) break;
        doc.presets = [...doc.presets.filter((p) => p.id !== preset.id), preset];
        break;
      }

      case 'delete-preset': {
        const id = typeof op.payload.presetId === 'string' ? op.payload.presetId : '';
        if (id) doc.presets = doc.presets.filter((p) => p.id !== id);
        break;
      }

      case 'import-manifest': {
        const packOverrides = (op.payload.packOverrides ?? {}) as Record<string, string>;
        Object.assign(doc.packOverrides, packOverrides);
        const edges = Array.isArray(op.payload.addedEdges)
          ? (op.payload.addedEdges as OverlayEdgeSpec[])
          : [];
        for (const edge of edges) {
          if (!doc.addedEdges.some((e) => e.source === edge.source && e.target === edge.target && e.kind === edge.kind)) {
            doc.addedEdges.push(edge);
          }
        }
        const templates = Array.isArray(op.payload.weaveTemplates)
          ? (op.payload.weaveTemplates as WeaveTemplate[])
          : [];
        for (const tpl of templates) {
          doc.weaveTemplates = [...doc.weaveTemplates.filter((t) => t.id !== tpl.id), tpl];
        }
        break;
      }
    }
  }

  return doc;
}

/**
 * Undo the last operation in the append-only overlay log.
 */
export function undoLastOverlayOperation(current: SkillOverlayDocument): SkillOverlayDocument {
  if (current.operations.length === 0) return current;
  return replayOverlayOperations(current.operations.slice(0, -1));
}

/**
 * Apply manual edge overrides & hidden skill filters onto a scanned SkillGraphSnapshot.
 */
export function applyOverlayToGraph(
  base: SkillGraphSnapshot,
  overlay: SkillOverlayDocument,
): SkillGraphSnapshot {
  const hasEdgeChanges = overlay.addedEdges.length > 0 || overlay.removedEdgeIds.length > 0;
  const hasHiddenChanges = overlay.hiddenSkills.length > 0;
  const hasPackChanges = Object.keys(overlay.packOverrides).length > 0;

  if (!hasEdgeChanges && !hasHiddenChanges && !hasPackChanges) {
    return base;
  }

  const hiddenSet = new Set(overlay.hiddenSkills);
  const removedSet = new Set(overlay.removedEdgeIds);

  const nodes = base.nodes
    .filter((n) => !hiddenSet.has(n.id))
    .map((n) => ({ ...n }));
  const nodeIds = new Set(nodes.map((n) => n.id));

  const edges: SkillEdge[] = base.edges.filter(
    (e) => !removedSet.has(e.id) && nodeIds.has(e.source) && nodeIds.has(e.target),
  );
  const existingEdgeIds = new Set(edges.map((e) => e.id));

  for (const spec of overlay.addedEdges) {
    if (!nodeIds.has(spec.source) || !nodeIds.has(spec.target)) continue;
    const edge = createEdge({
      source: spec.source,
      target: spec.target,
      kind: spec.kind,
      origin: 'manual',
      confidence: spec.provenance === 'llm-inferred' ? 'inferred' : 'high',
      label: spec.label,
    });
    if (!existingEdgeIds.has(edge.id)) {
      existingEdgeIds.add(edge.id);
      edges.push(edge);
    }
  }

  classifyNodeRoles(nodes, edges);

  const pluginNames = new Map<string, string>();
  const bodyStub = new Map<string, string>();
  for (const n of nodes) {
    if (n.scope === 'plugin') {
      pluginNames.set(n.id, n.sourceLabel.replace(/^plugin:/, ''));
    }
    if (n.packId === 'aris') {
      bodyStub.set(n.id, 'ARIS');
    }
  }

  const packs = clusterSkillPacks({
    nodes,
    edges,
    pluginNamesBySkillId: pluginNames,
    bodyTextBySkillId: bodyStub,
    packOverrides: overlay.packOverrides,
  });

  const health = analyzeGraphHealth({
    nodes,
    edges,
    packs,
    referencedAssetsBySkillId: new Map(),
  });

  return {
    ...base,
    packs,
    nodes,
    edges,
    health,
  };
}

import { z } from 'zod';
import type {
  OverlayEdgeSpec,
  SkillGraphSnapshot,
  SkillPackManifest,
  WeaveTemplate,
} from './types.js';

const manifestSchema = z.object({
  schemaVersion: z.literal('1.0'),
  exportedAt: z.string(),
  pack: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().optional(),
  }),
  skills: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      role: z.enum(['macro-pipeline', 'workflow', 'router', 'shared-utility', 'atomic', 'ghost-missing']),
      description: z.string(),
      artifacts: z
        .array(
          z.object({
            path: z.string(),
            direction: z.enum(['input', 'output']),
            stage: z.string().optional(),
            optional: z.boolean().optional(),
          }),
        )
        .default([]),
    }),
  ),
  edges: z.array(
    z.object({
      source: z.string().min(1),
      target: z.string().min(1),
      kind: z.enum([
        'sequence',
        'branch',
        'route',
        'requires',
        'calls',
        'artifact_flow',
        'supersedes',
        'conflicts_with',
        'similar_to',
        'manual',
      ]),
      label: z.string().optional(),
    }),
  ),
  weaveTemplates: z.array(z.any()).default([]),
});

export function exportSkillPackManifest(
  snapshot: SkillGraphSnapshot,
  packId: string,
  weaveTemplates: WeaveTemplate[] = [],
): SkillPackManifest {
  const pack = snapshot.packs.find((p) => p.id === packId);
  const packName = pack?.name ?? packId;
  const packNodes = snapshot.nodes.filter((n) => n.packId === packId && n.role !== 'ghost-missing');
  const nodeIds = new Set(packNodes.map((n) => n.id));

  const packEdges = snapshot.edges
    .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
    .map((e) => ({
      source: e.source,
      target: e.target,
      kind: e.kind,
      label: e.label,
    }));

  const relevantTemplates = weaveTemplates.filter((tpl) =>
    tpl.steps.some((step) => nodeIds.has(step.skillId)),
  );

  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    pack: {
      id: packId,
      name: packName,
    },
    skills: packNodes.map((n) => ({
      id: n.id,
      name: n.name,
      role: n.role,
      description: n.description,
      artifacts: n.artifacts,
    })),
    edges: packEdges,
    weaveTemplates: relevantTemplates,
  };
}

export interface ImportedManifestPlan {
  manifest: SkillPackManifest;
  packOverrides: Record<string, string>;
  addedEdges: OverlayEdgeSpec[];
  weaveTemplates: WeaveTemplate[];
}

export function parseSkillPackManifest(rawJson: string): ImportedManifestPlan {
  const parsedJson = JSON.parse(rawJson) as unknown;
  const validated = manifestSchema.parse(parsedJson) as SkillPackManifest;

  const packOverrides: Record<string, string> = {};
  for (const skill of validated.skills) {
    packOverrides[skill.id] = validated.pack.name;
  }

  const addedEdges: OverlayEdgeSpec[] = validated.edges.map((e) => ({
    source: e.source,
    target: e.target,
    kind: e.kind,
    label: e.label,
    provenance: 'manual',
  }));

  return {
    manifest: validated,
    packOverrides,
    addedEdges,
    weaveTemplates: validated.weaveTemplates ?? [],
  };
}

import { validateProposedEdge } from './overlay-merger.js';
import type { OverlayEdgeSpec, SkillGraphSnapshot } from './types.js';

export interface AiProposalBundle {
  packOverrides: Record<string, string>;
  addedEdges: OverlayEdgeSpec[];
}

export interface ValidatedAiProposals {
  packOverrides: Record<string, string>;
  acceptedEdges: OverlayEdgeSpec[];
  rejectedEdges: Array<{ edge: OverlayEdgeSpec; reasons: string[] }>;
}

/**
 * Build an on-demand semantic clustering & relation proposal prompt for unlinked Standalone skills.
 */
export function buildSemanticClusteringPrompt(
  snapshot: SkillGraphSnapshot,
  options: { packId?: string; maxSkills?: number } = {},
): { prompt: string; targetSkillIds: string[] } {
  const targetPack = options.packId ?? 'standalone';
  const maxSkills = options.maxSkills ?? 30;

  const candidates = snapshot.nodes
    .filter((n) => n.role !== 'ghost-missing' && n.packId === targetPack)
    .slice(0, maxSkills);

  const compactSkills = candidates.map((n) => ({
    id: n.id,
    description: n.description.slice(0, 180),
    role: n.role,
  }));

  const existingPacks = snapshot.packs.map((p) => p.name);

  const prompt = [
    'Analyze the following unclustered Agent Skills and propose semantic Pack groupings and typed dependency/alternative edges.',
    `Existing packs: ${existingPacks.join(', ')}.`,
    '',
    'Return ONLY a valid JSON object matching this exact schema:',
    '```json',
    '{',
    '  "packOverrides": { "<skillId>": "<Suggested Pack Name>" },',
    '  "addedEdges": [',
    '    { "source": "<skillId>", "target": "<skillId>", "kind": "sequence | requires | similar_to | conflicts_with", "label": "short reason" }',
    '  ]',
    '}',
    '```',
    '',
    'Rules:',
    '- Only reference skill IDs from the list below.',
    '- Do NOT create circular dependencies.',
    '- Use `similar_to` for alternative tools and `sequence`/`requires` only for clear workflow order.',
    '',
    'Skills:',
    '```json',
    JSON.stringify(compactSkills, null, 2),
    '```',
  ].join('\n');

  return {
    prompt,
    targetSkillIds: candidates.map((n) => n.id),
  };
}

/**
 * Parse raw LLM JSON (tolerating ```json fences) and validate every proposed edge via SkillDAG invariants.
 */
export function parseAndValidateAiProposals(
  rawText: string,
  snapshot: SkillGraphSnapshot,
): ValidatedAiProposals {
  const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = (fenceMatch ? fenceMatch[1] : rawText).trim();
  const parsed = JSON.parse(jsonText) as Partial<AiProposalBundle>;

  const knownIds = new Set(snapshot.nodes.map((n) => n.id));
  const packOverrides: Record<string, string> = {};
  if (parsed.packOverrides && typeof parsed.packOverrides === 'object') {
    for (const [skillId, packName] of Object.entries(parsed.packOverrides)) {
      if (knownIds.has(skillId) && typeof packName === 'string' && packName.trim()) {
        packOverrides[skillId] = packName.trim();
      }
    }
  }

  const acceptedEdges: OverlayEdgeSpec[] = [];
  const rejectedEdges: Array<{ edge: OverlayEdgeSpec; reasons: string[] }> = [];

  if (Array.isArray(parsed.addedEdges)) {
    for (const rawEdge of parsed.addedEdges) {
      if (!rawEdge || typeof rawEdge.source !== 'string' || typeof rawEdge.target !== 'string') continue;
      const spec: OverlayEdgeSpec = {
        source: rawEdge.source.trim(),
        target: rawEdge.target.trim(),
        kind: rawEdge.kind ?? 'requires',
        label: typeof rawEdge.label === 'string' ? rawEdge.label.trim() : undefined,
        provenance: 'llm-inferred',
      };
      const check = validateProposedEdge(snapshot, spec);
      if (check.valid) {
        acceptedEdges.push(spec);
      } else {
        rejectedEdges.push({ edge: spec, reasons: check.errors });
      }
    }
  }

  return {
    packOverrides,
    acceptedEdges,
    rejectedEdges,
  };
}

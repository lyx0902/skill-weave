import type {
  GraphQueryConflict,
  GraphQueryMatch,
  GraphQueryPrerequisite,
  GraphQueryResult,
  GraphQueryStageContext,
  SkillGraphSnapshot,
  SkillNode,
} from './types.js';

export interface QueryGraphOptions {
  packId?: string;
  limit?: number;
  includeDeprecated?: boolean;
}

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const latin = lower.match(/[a-z0-9]+/g) ?? [];
  // Also extract CJK bigrams & single characters for Chinese queries (e.g. "做海报", "写论文")
  const cjkChars = lower.match(/[\u4e00-\u9fff]/g) ?? [];
  const cjkBigrams: string[] = [];
  for (let i = 0; i < cjkChars.length - 1; i += 1) {
    cjkBigrams.push(cjkChars[i] + cjkChars[i + 1]);
  }
  return Array.from(new Set([...latin, ...cjkBigrams, ...cjkChars]));
}

function scoreNode(node: SkillNode, queryLower: string, queryTokens: string[]): number {
  if (node.role === 'ghost-missing') return 0;

  const idLower = node.id.toLowerCase();
  const nameLower = node.name.toLowerCase();
  const descLower = node.description.toLowerCase();
  const headingsLower = node.headings.map((h) => h.text.toLowerCase()).join(' ');
  const packLower = node.packId.toLowerCase();

  let score = 0;

  if (idLower === queryLower || nameLower === queryLower) {
    score += 30;
  } else if (idLower.includes(queryLower) || nameLower.includes(queryLower)) {
    score += 14;
  }

  if (descLower.includes(queryLower) && queryLower.length >= 2) {
    score += 8;
  }

  for (const token of queryTokens) {
    if (token.length === 1 && !/[\u4e00-\u9fff]/.test(token)) continue;
    if (idLower.includes(token) || nameLower.includes(token)) {
      score += 5;
    }
    if (descLower.includes(token)) {
      score += 2.5;
    }
    if (headingsLower.includes(token)) {
      score += 1.5;
    }
    if (packLower.includes(token)) {
      score += 1;
    }
  }

  if (score > 0 && node.deprecated) {
    // Slightly demote deprecated skills so their active replacements rank first while still surfacing warnings
    score *= 0.65;
  }

  return Number(score.toFixed(2));
}

export function querySkillGraph(
  snapshot: SkillGraphSnapshot,
  query: string,
  options: QueryGraphOptions = {},
): GraphQueryResult {
  const trimmed = query.trim();
  const limit = Math.max(1, Math.min(options.limit ?? 5, 25));
  const includeDeprecated = options.includeDeprecated ?? true;

  const nodeById = new Map<string, SkillNode>();
  for (const node of snapshot.nodes) nodeById.set(node.id, node);

  const queryLower = trimmed.toLowerCase();
  const queryTokens = tokenize(trimmed);

  const scored: GraphQueryMatch[] = [];
  for (const node of snapshot.nodes) {
    if (node.role === 'ghost-missing') continue;
    if (options.packId && node.packId !== options.packId) continue;
    if (!includeDeprecated && node.deprecated) continue;

    const score = trimmed ? scoreNode(node, queryLower, queryTokens) : node.outDegree + 1;
    if (score <= 0) continue;

    scored.push({
      skillId: node.id,
      name: node.name,
      role: node.role,
      packId: node.packId,
      score,
      description: node.description,
      filePath: node.filePath,
      deprecated: node.deprecated,
      supersededBy: node.supersededBy,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.skillId.localeCompare(b.skillId));
  const matches = scored.slice(0, limit);
  const matchedIds = new Set(matches.map((m) => m.skillId));

  // Expand 1-hop typed prerequisites / dependencies for matched skills
  const prerequisites: GraphQueryPrerequisite[] = [];
  const seenPrereq = new Set<string>();
  const stageContextMap = new Map<string, GraphQueryStageContext['parentPipelines']>();
  const conflicts: GraphQueryConflict[] = [];
  const seenConflict = new Set<string>();

  for (const edge of snapshot.edges) {
    // 1. Outgoing prerequisites/calls/routes from matched skills
    if (
      matchedIds.has(edge.source) &&
      (edge.kind === 'requires' || edge.kind === 'calls' || edge.kind === 'sequence' || edge.kind === 'route')
    ) {
      const key = `${edge.source}::${edge.target}::${edge.kind}`;
      if (!seenPrereq.has(key)) {
        seenPrereq.add(key);
        const targetNode = nodeById.get(edge.target);
        prerequisites.push({
          from: edge.source,
          requires: edge.target,
          kind: edge.kind,
          layer: edge.layer,
          filePath: targetNode?.filePath,
          missing: targetNode?.role === 'ghost-missing',
        });
      }
    }

    // 2. Incoming parent pipelines / routers (stageContext)
    if (
      matchedIds.has(edge.target) &&
      (edge.kind === 'sequence' || edge.kind === 'branch' || edge.kind === 'route')
    ) {
      if (!stageContextMap.has(edge.target)) stageContextMap.set(edge.target, []);
      stageContextMap.get(edge.target)!.push({
        pipelineId: edge.source,
        stageTitle: edge.label,
        order: edge.order,
      });
    }

    // 3. Conflict / Supersedes / Alternative signals (SkillDAG)
    if (
      (matchedIds.has(edge.source) || matchedIds.has(edge.target)) &&
      (edge.kind === 'supersedes' || edge.kind === 'conflicts_with' || edge.kind === 'similar_to')
    ) {
      const key = `${edge.source}::${edge.kind}::${edge.target}`;
      if (!seenConflict.has(key)) {
        seenConflict.add(key);
        const message =
          edge.kind === 'supersedes'
            ? `"${edge.source}" supersedes deprecated "${edge.target}".`
            : edge.kind === 'conflicts_with'
              ? `"${edge.source}" conflicts with "${edge.target}".`
              : `"${edge.source}" is an alternative/similar variant to "${edge.target}".`;
        conflicts.push({
          source: edge.source,
          target: edge.target,
          kind: edge.kind,
          message,
        });
      }
    }
  }

  const stageContext: GraphQueryStageContext[] = Array.from(stageContextMap.entries()).map(
    ([skillId, parentPipelines]) => ({
      skillId,
      parentPipelines: parentPipelines.sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    }),
  );

  return {
    query: trimmed,
    matches,
    prerequisites,
    stageContext,
    conflicts,
  };
}

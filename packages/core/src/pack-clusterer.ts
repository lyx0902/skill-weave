import type { PackClusterStrategy, SkillEdge, SkillNode, SkillPack } from './types.js';

export interface PackClusterInput {
  nodes: SkillNode[];
  edges: SkillEdge[];
  pluginNamesBySkillId: Map<string, string>;
  bodyTextBySkillId: Map<string, string>;
  packOverrides?: Record<string, string>;
}

interface AssignedPack {
  packId: string;
  packName: string;
  strategy: PackClusterStrategy;
}

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'pack';
}

function prettifyAuthorPack(author: string): string {
  if (/^claudekit$/i.test(author)) return 'ClaudeKit';
  return author
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function clusterSkillPacks(input: PackClusterInput): SkillPack[] {
  const { nodes, edges, pluginNamesBySkillId, bodyTextBySkillId, packOverrides } = input;
  const assignments = new Map<string, AssignedPack>();
  const nodeById = new Map<string, SkillNode>();
  for (const node of nodes) nodeById.set(node.id, node);

  // Tier 1: Explicit user overrides
  if (packOverrides) {
    for (const [skillId, packName] of Object.entries(packOverrides)) {
      if (!nodeById.has(skillId) || !packName.trim()) continue;
      assignments.set(skillId, {
        packId: slugify(packName),
        packName: packName.trim(),
        strategy: 'override',
      });
    }
  }

  // Tier 2: Plugin & Builtin scopes
  for (const node of nodes) {
    if (assignments.has(node.id) || node.scope === 'missing') continue;
    if (node.scope === 'builtin') {
      assignments.set(node.id, {
        packId: 'builtin',
        packName: 'Antigravity Builtin',
        strategy: 'builtin',
      });
    } else if (node.scope === 'plugin') {
      const pluginName = pluginNamesBySkillId.get(node.id) || node.sourceLabel.replace(/^plugin:/, '');
      assignments.set(node.id, {
        packId: `plugin-${slugify(pluginName)}`,
        packName: pluginName,
        strategy: 'plugin',
      });
    }
  }

  // Tier 3: Frontmatter metadata.author
  for (const node of nodes) {
    if (assignments.has(node.id) || node.scope === 'missing') continue;
    if (node.author) {
      const packName = prettifyAuthorPack(node.author);
      assignments.set(node.id, {
        packId: slugify(packName),
        packName,
        strategy: 'author',
      });
    }
  }

  // Tier 4: Shared external reference fingerprints (e.g. ../shared-references/reviewer-backends.md -> ARIS)
  const refToSkillIds = new Map<string, Set<string>>();
  for (const node of nodes) {
    if (assignments.has(node.id) || node.scope === 'missing') continue;
    for (const ref of node.sharedRefs) {
      const normalized = ref.toLowerCase();
      if (!refToSkillIds.has(normalized)) refToSkillIds.set(normalized, new Set());
      refToSkillIds.get(normalized)!.add(node.id);
    }
  }

  // Group skills that share any common reference fingerprint with >= 2 other skills
  const sharedRefAdjacency = new Map<string, Set<string>>();
  for (const skillSet of refToSkillIds.values()) {
    if (skillSet.size < 3) continue;
    const ids = Array.from(skillSet);
    for (const a of ids) {
      if (!sharedRefAdjacency.has(a)) sharedRefAdjacency.set(a, new Set());
      for (const b of ids) {
        if (a !== b) sharedRefAdjacency.get(a)!.add(b);
      }
    }
  }

  const visitedShared = new Set<string>();
  let sharedClusterIdx = 1;
  for (const startId of sharedRefAdjacency.keys()) {
    if (visitedShared.has(startId)) continue;
    const component: string[] = [];
    const queue = [startId];
    visitedShared.add(startId);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      component.push(cur);
      for (const next of sharedRefAdjacency.get(cur) ?? []) {
        if (!visitedShared.has(next)) {
          visitedShared.add(next);
          queue.push(next);
        }
      }
    }

    const mentionsAris = component.some((id) => {
      const body = bodyTextBySkillId.get(id) ?? '';
      return /\.aris\/|\bARIS\b/.test(body);
    });
    const packName = mentionsAris ? 'ARIS' : `Shared Pack ${sharedClusterIdx++}`;
    const packId = slugify(packName);
    for (const id of component) {
      assignments.set(id, { packId, packName, strategy: 'shared-ref' });
    }
  }

  // Tier 5: Propagate pack membership across connected edges to absorb unassigned satellites (e.g. ARIS atomic skills)
  const neighbors = new Map<string, Set<string>>();
  const addUndirected = (a: string, b: string) => {
    if (!nodeById.has(a) || !nodeById.has(b) || a === b) return;
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    if (!neighbors.has(b)) neighbors.set(b, new Set());
    neighbors.get(a)!.add(b);
    neighbors.get(b)!.add(a);
  };
  for (const edge of edges) {
    addUndirected(edge.source, edge.target);
  }

  // Iterative BFS propagation from already-assigned non-builtin packs to unassigned real skills
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    for (const node of nodes) {
      if (assignments.has(node.id) || node.scope === 'missing') continue;
      const neighborPacks = new Map<string, { pack: AssignedPack; count: number }>();
      for (const nbId of neighbors.get(node.id) ?? []) {
        const nbPack = assignments.get(nbId);
        if (!nbPack || nbPack.strategy === 'builtin') continue;
        const prev = neighborPacks.get(nbPack.packId);
        if (prev) {
          prev.count += 1;
        } else {
          neighborPacks.set(nbPack.packId, { pack: nbPack, count: 1 });
        }
      }
      if (neighborPacks.size > 0) {
        const winner = Array.from(neighborPacks.values()).sort((a, b) => b.count - a.count)[0].pack;
        assignments.set(node.id, winner);
        changed = true;
      }
    }
  }

  // Tier 5b: Remaining unassigned weakly connected components of size >= 2
  const visitedComp = new Set<string>();
  for (const node of nodes) {
    if (assignments.has(node.id) || node.scope === 'missing' || visitedComp.has(node.id)) continue;
    const component: SkillNode[] = [];
    const queue = [node.id];
    visitedComp.add(node.id);
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const curNode = nodeById.get(curId);
      if (curNode && curNode.scope !== 'missing') component.push(curNode);
      for (const nbId of neighbors.get(curId) ?? []) {
        if (!visitedComp.has(nbId) && !assignments.has(nbId)) {
          const nbNode = nodeById.get(nbId);
          if (nbNode && nbNode.scope !== 'missing') {
            visitedComp.add(nbId);
            queue.push(nbId);
          }
        }
      }
    }

    if (component.length >= 2) {
      const root = [...component].sort((a, b) => b.outDegree - a.outDegree || a.id.localeCompare(b.id))[0];
      const packName = `${root.name} Group`;
      const packId = `group-${slugify(root.id)}`;
      for (const member of component) {
        assignments.set(member.id, { packId, packName, strategy: 'component' });
      }
    }
  }

  // Tier 6: Assign ghost-missing nodes to their primary referencing pack, and remaining isolates to Standalone
  for (const node of nodes) {
    if (assignments.has(node.id)) continue;
    if (node.scope === 'missing') {
      const referrers = edges
        .filter((e) => e.target === node.id)
        .map((e) => assignments.get(e.source))
        .filter((p): p is AssignedPack => Boolean(p));
      if (referrers.length > 0) {
        assignments.set(node.id, referrers[0]);
        continue;
      }
    }
    assignments.set(node.id, {
      packId: 'standalone',
      packName: 'Standalone',
      strategy: 'standalone',
    });
  }

  // Apply packId to nodes and aggregate SkillPack summaries
  const packMap = new Map<string, SkillPack>();
  for (const node of nodes) {
    const assigned = assignments.get(node.id)!;
    node.packId = assigned.packId;

    let pack = packMap.get(assigned.packId);
    if (!pack) {
      pack = {
        id: assigned.packId,
        name: assigned.packName,
        strategy: assigned.strategy,
        skillCount: 0,
        pipelineCount: 0,
        missingCount: 0,
        issueCount: 0,
        promptTokens: 0,
        bodyTokens: 0,
      };
      packMap.set(assigned.packId, pack);
    }

    if (node.role === 'ghost-missing') {
      pack.missingCount += 1;
    } else {
      pack.skillCount += 1;
      pack.promptTokens += node.tokens.promptTokens;
      pack.bodyTokens += node.tokens.bodyTokens;
      if (node.role === 'macro-pipeline' || node.role === 'workflow' || node.role === 'router') {
        pack.pipelineCount += 1;
      }
    }
  }

  return Array.from(packMap.values()).sort(
    (a, b) => b.skillCount - a.skillCount || a.name.localeCompare(b.name),
  );
}

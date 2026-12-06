import type { SkillEdge, SkillNode } from './types.js';

const STRUCTURAL_KINDS = new Set<SkillEdge['kind']>([
  'sequence',
  'branch',
  'route',
  'calls',
  'requires',
]);

export function classifyNodeRoles(nodes: SkillNode[], edges: SkillEdge[]): void {
  const nodeById = new Map<string, SkillNode>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
    node.inDegree = 0;
    node.outDegree = 0;
  }

  const outStructural = new Map<string, SkillEdge[]>();
  const outRoutes = new Map<string, number>();
  const outFlow = new Map<string, number>();

  for (const edge of edges) {
    if (!STRUCTURAL_KINDS.has(edge.kind)) continue;
    const src = nodeById.get(edge.source);
    const dst = nodeById.get(edge.target);
    if (!src || !dst) continue;

    src.outDegree += 1;
    dst.inDegree += 1;

    if (!outStructural.has(edge.source)) outStructural.set(edge.source, []);
    outStructural.get(edge.source)!.push(edge);

    if (edge.kind === 'route') {
      outRoutes.set(edge.source, (outRoutes.get(edge.source) ?? 0) + 1);
    }
    if (edge.kind === 'sequence' || edge.kind === 'branch') {
      outFlow.set(edge.source, (outFlow.get(edge.source) ?? 0) + 1);
    }
  }

  // Pass 1: Identify ghost-missing, router, workflow candidates, and atomic nodes
  const isWorkflowCandidate = new Set<string>();
  const isRouterNode = new Set<string>();

  for (const node of nodes) {
    if (node.scope === 'missing') {
      node.role = 'ghost-missing';
      continue;
    }

    const routeCount = outRoutes.get(node.id) ?? 0;
    const flowCount = outFlow.get(node.id) ?? 0;
    const hasRoutingHeading = node.headings.some((h) => /sub-?skill routing|router|dispatch/i.test(h.text));

    if (routeCount >= 2 || (routeCount >= 1 && hasRoutingHeading)) {
      node.role = 'router';
      isRouterNode.add(node.id);
      continue;
    }

    if (flowCount >= 2 || (node.stages.length >= 2 && flowCount >= 1)) {
      node.role = 'workflow';
      isWorkflowCandidate.add(node.id);
      continue;
    }

    node.role = 'atomic';
  }

  // Pass 2: Promote L0 macro-pipelines (workflows that orchestrate >= 2 child workflows/routers via flow edges)
  for (const node of nodes) {
    if (!isWorkflowCandidate.has(node.id)) continue;
    const outgoing = outStructural.get(node.id) ?? [];
    const childOrchestrators = new Set<string>();
    for (const edge of outgoing) {
      if (
        (edge.kind === 'sequence' || edge.kind === 'branch' || edge.kind === 'route') &&
        (isWorkflowCandidate.has(edge.target) || isRouterNode.has(edge.target))
      ) {
        childOrchestrators.add(edge.target);
      }
    }
    if (childOrchestrators.size >= 2) {
      node.role = 'macro-pipeline';
    }
  }

  // Pass 3: Mark shared-utility (inDegree >= 3 and not already a pipeline/workflow/router/ghost)
  for (const node of nodes) {
    if (node.role === 'atomic' && node.inDegree >= 3) {
      node.role = 'shared-utility';
    }
  }
}

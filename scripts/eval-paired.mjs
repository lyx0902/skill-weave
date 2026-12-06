import {
  buildSkillGraph,
  computeAffectedSubgraph,
  previewContextSlimming,
  querySkillGraph,
  SkillParseCache,
} from '../packages/core/dist/index.js';

function main() {
  const graph = buildSkillGraph({ workspaceRoot: process.cwd(), includeDefaults: true }, new SkillParseCache());

  // 1. Paired Context Slimming Evaluation (Flat Full Injection vs Tiered Exposure)
  const allSlim = previewContextSlimming(graph, { keepRoles: ['macro-pipeline', 'router'] });
  const arisSlim = previewContextSlimming(graph, { packIds: ['aris'], keepRoles: ['macro-pipeline', 'router'] });

  // 2. Routing Hit Rate & Conflict Detection Eval on Representative Queries
  const evalQueries = [
    { query: 'poster', expectTop: 'paper-poster-html', expectConflict: true },
    { query: 'paper writing', expectTop: 'paper-writing', expectConflict: false },
    { query: 'banner design', expectTop: 'banner-design', expectConflict: false },
    { query: 'patent pipeline', expectTop: 'patent-pipeline', expectConflict: false },
    { query: 'design system', expectTop: 'design-system', expectConflict: false },
  ];

  let hits = 0;
  let totalQueryMs = 0;
  const queryResults = [];

  for (const tc of evalQueries) {
    const t0 = performance.now();
    const res = querySkillGraph(graph, tc.query, { limit: 5 });
    const ms = Number((performance.now() - t0).toFixed(2));
    totalQueryMs += ms;
    const topIds = res.matches.map((m) => m.skillId);
    const hit = topIds.includes(tc.expectTop);
    const top1 = topIds[0] === tc.expectTop;
    const conflictOk = !tc.expectConflict || res.conflicts.length > 0;
    if (hit && conflictOk) hits += 1;
    queryResults.push({
      query: tc.query,
      top1: topIds[0] ?? null,
      expected: tc.expectTop,
      hitAt5: hit,
      top1Exact: top1,
      conflictSignals: res.conflicts.length,
      latencyMs: ms,
    });
  }

  // 3. GraSP Subgraph-Local Resume Blast-Radius Evaluation
  const resumePlan = computeAffectedSubgraph(graph, 'research-pipeline', 'paper-writing');

  console.log('=== SkillWeave Paired Evaluation (SkillsBench / GraSP / SkillDAG) ===');
  console.log(`Cold graph scan : ${graph.scanDurationMs} ms (${graph.nodes.length} nodes, ${graph.edges.length} edges)`);
  console.log('');
  console.log('[1] First-Turn System Prompt Token Reduction (Flat vs Tiered Exposure):');
  console.log(
    `  All Packs : ${allSlim.totalSkills} -> ${allSlim.exposedSkills.length} skills | ${allSlim.beforePromptTokens} -> ${allSlim.afterPromptTokens} tokens (-${allSlim.reductionPercent}%)`,
  );
  console.log(
    `  ARIS Pack : ${arisSlim.totalSkills} -> ${arisSlim.exposedSkills.length} skills | ${arisSlim.beforePromptTokens} -> ${arisSlim.afterPromptTokens} tokens (-${arisSlim.reductionPercent}%)`,
  );
  console.log('');
  console.log('[2] Typed Graph Routing Accuracy (search_skill_graph):');
  console.log(
    `  Ret@5 + Conflict Pass : ${hits}/${evalQueries.length} (${((hits / evalQueries.length) * 100).toFixed(0)}%) | avg latency ${(totalQueryMs / evalQueries.length).toFixed(2)} ms`,
  );
  for (const r of queryResults) {
    console.log(
      `  - "${r.query}" -> top1=${r.top1} (expected=${r.expected}, hit=${r.hitAt5}, conflicts=${r.conflictSignals}, ${r.latencyMs}ms)`,
    );
  }
  console.log('');
  console.log('[3] Subgraph-Local Resume Blast Radius (research-pipeline from paper-writing):');
  console.log(
    `  Affected: ${resumePlan.affectedNodes.length} nodes | Locked upstream: ${resumePlan.lockedUpstreamNodes.length} nodes | Blast ratio: ${Math.round(resumePlan.blastRadiusRatio * 100)}%`,
  );
}

main();

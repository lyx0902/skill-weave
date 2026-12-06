import { buildSkillGraph, querySkillGraph, SkillParseCache } from '../packages/core/dist/index.js';

function main() {
  const cache = new SkillParseCache();

  // Cold scan
  const cold = buildSkillGraph({ workspaceRoot: process.cwd(), includeDefaults: true }, cache);
  // Hot scan (cache warm)
  const hot = buildSkillGraph({ workspaceRoot: process.cwd(), includeDefaults: true }, cache);

  console.log('=== Scan Benchmark ===');
  console.log(`Cold scan : ${cold.scanDurationMs} ms`);
  console.log(`Hot scan  : ${hot.scanDurationMs} ms`);
  console.log(`Nodes     : ${cold.nodes.length} (real: ${cold.nodes.filter((n) => n.role !== 'ghost-missing').length}, ghost: ${cold.health.missingSkills})`);
  console.log(`Edges     : ${cold.edges.length}`);
  console.log(`Tokens    : prompt ~${cold.health.totalPromptTokens} tok | body ~${cold.health.totalBodyTokens} tok`);
  console.log(`Health    : ${cold.health.errors} errors, ${cold.health.warnings} warnings, ${cold.health.missingAssets} missing assets, ${cold.health.cycles.length} cycles, ${cold.health.deprecatedSkills.length} deprecated`);

  console.log('\n=== Packs ===');
  for (const p of cold.packs) {
    console.log(
      `  - ${p.name} [${p.id}] (${p.strategy}): ${p.skillCount} skills, ${p.pipelineCount} pipelines/routers, ${p.missingCount} missing, ${p.issueCount} issues, ~${p.promptTokens} prompt tok`,
    );
  }

  console.log('\n=== Roles Summary ===');
  const byRole = new Map();
  for (const n of cold.nodes) {
    if (!byRole.has(n.role)) byRole.set(n.role, []);
    byRole.get(n.role).push(n.id);
  }
  for (const [role, ids] of byRole.entries()) {
    console.log(`  - ${role} (${ids.length}): ${ids.slice(0, 20).join(', ')}${ids.length > 20 ? ' ...' : ''}`);
  }

  console.log('\n=== Key Skill Spot Checks ===');
  const spotIds = [
    'research-pipeline',
    'idea-discovery',
    'experiment-bridge',
    'auto-review-loop',
    'paper-writing',
    'patent-pipeline',
    'paper-talk',
    'design',
    'banner-design',
    'paper-poster',
    'ui-ux-pro-max',
  ];
  for (const id of spotIds) {
    const node = cold.nodes.find((n) => n.id === id);
    if (!node) {
      console.log(`  [MISS] ${id}`);
      continue;
    }
    const out = cold.edges
      .filter((e) => e.source === id)
      .map((e) => `${e.kind}(${e.layer})->${e.target}`);
    const inc = cold.edges
      .filter((e) => e.target === id && e.kind === 'supersedes')
      .map((e) => `${e.source}->${e.kind}`);
    console.log(
      `  * ${id}: role=${node.role}, pack=${node.packId}, params=${node.parameters.length}, stages=${node.stages.length}, artifacts=${node.artifacts.length}, internalRoutes=${node.internalRoutes.length}, deprecated=${Boolean(node.deprecated)}`,
    );
    if (out.length) console.log(`      out: ${out.join(', ')}`);
    if (inc.length) console.log(`      sup: ${inc.join(', ')}`);
  }

  console.log('\n=== Ghost Missing Nodes ===');
  for (const n of cold.nodes.filter((x) => x.role === 'ghost-missing')) {
    const refs = cold.edges.filter((e) => e.target === n.id).map((e) => `${e.source}(${e.origin})`);
    console.log(`  - ${n.id} [pack=${n.packId}] <- ${refs.join(', ')}`);
  }

  console.log('\n=== Missing Local Assets (top 15) ===');
  for (const issue of cold.health.issues.filter((i) => i.code === 'missing-asset').slice(0, 15)) {
    console.log(`  - ${issue.skillId}: ${issue.target}`);
  }

  console.log('\n=== Cycles ===');
  for (const c of cold.health.cycles) {
    console.log(`  - ${[...c, c[0]].join(' -> ')}`);
  }

  console.log('\n=== Query Spot Check: "poster" ===');
  const qPoster = querySkillGraph(cold, 'poster', { limit: 4 });
  console.log(JSON.stringify(qPoster, null, 2));
}

main();

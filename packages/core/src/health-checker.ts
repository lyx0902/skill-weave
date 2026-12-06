import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SkillEdge, SkillHealthIssue, SkillHealthSummary, SkillNode, SkillPack } from './types.js';

const HARD_CYCLE_EDGE_KINDS = new Set<SkillEdge['kind']>([
  'sequence',
  'branch',
  'requires',
  'calls',
]);

function canonicalCycleKey(cycle: string[]): string {
  if (cycle.length === 0) return '';
  let minIdx = 0;
  for (let i = 1; i < cycle.length; i += 1) {
    if (cycle[i] < cycle[minIdx]) minIdx = i;
  }
  return [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)].join('->');
}

export function detectDependencyCycles(nodes: SkillNode[], edges: SkillEdge[]): string[][] {
  const adj = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.scope !== 'missing') adj.set(node.id, []);
  }
  for (const edge of edges) {
    if (!HARD_CYCLE_EDGE_KINDS.has(edge.kind)) continue;
    if (!adj.has(edge.source) || !adj.has(edge.target)) continue;
    adj.get(edge.source)!.push(edge.target);
  }

  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  const seenKeys = new Set<string>();
  const cycles: string[][] = [];

  const dfs = (u: string) => {
    visited.add(u);
    inStack.add(u);
    stack.push(u);

    for (const v of adj.get(u) ?? []) {
      if (!visited.has(v)) {
        dfs(v);
      } else if (inStack.has(v)) {
        const idx = stack.indexOf(v);
        if (idx >= 0) {
          const cycle = stack.slice(idx);
          const key = canonicalCycleKey(cycle);
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(u);
  };

  for (const id of adj.keys()) {
    if (!visited.has(id)) dfs(id);
  }

  return cycles;
}

export interface HealthAnalysisInput {
  nodes: SkillNode[];
  edges: SkillEdge[];
  packs: SkillPack[];
  referencedAssetsBySkillId: Map<string, string[]>;
}

export function analyzeGraphHealth(input: HealthAnalysisInput): SkillHealthSummary {
  const { nodes, edges, packs, referencedAssetsBySkillId } = input;
  const issues: SkillHealthIssue[] = [];
  const nodeById = new Map<string, SkillNode>();
  for (const node of nodes) nodeById.set(node.id, node);

  let missingSkills = 0;
  let missingAssets = 0;
  let totalPromptTokens = 0;
  let totalBodyTokens = 0;
  const deprecatedSkills: string[] = [];

  // 1. Missing skill nodes & incoming referrers
  for (const node of nodes) {
    if (node.role === 'ghost-missing') {
      missingSkills += 1;
      const referrers = edges
        .filter((e) => e.target === node.id)
        .map((e) => e.source);
      const uniqueReferrers = Array.from(new Set(referrers));
      for (const refSkill of uniqueReferrers) {
        issues.push({
          severity: 'error',
          code: 'missing-skill',
          skillId: refSkill,
          target: node.id,
          message: `Skill "${refSkill}" references uninstalled skill "${node.id}".`,
        });
      }
      continue;
    }

    totalPromptTokens += node.tokens.promptTokens;
    totalBodyTokens += node.tokens.bodyTokens;

    // 2. Asset drift check (SkillScriptBench): verify local references/scripts/templates exist on disk
    if (node.dirPath) {
      const checked = new Set<string>();
      const candidateAssets = [
        ...(referencedAssetsBySkillId.get(node.id) ?? []),
        ...node.internalRoutes.map((r) => r.targetPath),
      ];
      for (const relPath of candidateAssets) {
        if (checked.has(relPath)) continue;
        checked.add(relPath);
        const absPath = resolve(node.dirPath, relPath);
        if (!existsSync(absPath)) {
          missingAssets += 1;
          issues.push({
            severity: 'warning',
            code: 'missing-asset',
            skillId: node.id,
            target: relPath,
            message: `Skill "${node.id}" references missing local asset "${relPath}".`,
          });
        }
      }
    }

    // 3. Deprecated skills (SkillDAG)
    if (node.deprecated) {
      deprecatedSkills.push(node.id);
      issues.push({
        severity: 'warning',
        code: 'deprecated',
        skillId: node.id,
        target: node.supersededBy,
        message: node.supersededBy
          ? `Skill "${node.id}" is deprecated and superseded by "${node.supersededBy}".`
          : `Skill "${node.id}" is marked deprecated.`,
      });
    }

    // 4. Compatibility notices (Agent Skills spec / SkillNet)
    if (node.compatibility) {
      issues.push({
        severity: 'info',
        code: 'compatibility',
        skillId: node.id,
        message: `Requires compatibility: ${node.compatibility}`,
      });
    }

    // 5. High token cost alert (SkillsBench / SkillNet Cost-Awareness)
    if (node.tokens.promptTokens > 180) {
      issues.push({
        severity: 'info',
        code: 'high-token-cost',
        skillId: node.id,
        message: `High system-prompt injection footprint (~${node.tokens.promptTokens} tokens per turn).`,
      });
    }
  }

  // 6. Explicit conflict edges (SkillDAG)
  for (const edge of edges) {
    if (edge.kind === 'conflicts_with') {
      issues.push({
        severity: 'warning',
        code: 'conflict',
        skillId: edge.source,
        target: edge.target,
        message: `Skill "${edge.source}" declares a conflict with "${edge.target}".`,
      });
    }
  }

  // 7. Hard dependency cycles
  const cycles = detectDependencyCycles(nodes, edges);
  for (const cycle of cycles) {
    issues.push({
      severity: 'warning',
      code: 'cycle',
      skillId: cycle[0],
      target: cycle[cycle.length - 1],
      message: `Dependency cycle detected: ${[...cycle, cycle[0]].join(' -> ')}.`,
    });
  }

  // Update per-pack issue counts (errors + warnings)
  const packById = new Map<string, SkillPack>();
  for (const pack of packs) {
    pack.issueCount = 0;
    packById.set(pack.id, pack);
  }
  for (const issue of issues) {
    if (issue.severity === 'info') continue;
    const node = nodeById.get(issue.skillId);
    if (!node) continue;
    const pack = packById.get(node.packId);
    if (pack) pack.issueCount += 1;
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  return {
    totalIssues: errors + warnings,
    errors,
    warnings,
    missingSkills,
    missingAssets,
    cycles,
    deprecatedSkills,
    totalPromptTokens,
    totalBodyTokens,
    issues,
  };
}

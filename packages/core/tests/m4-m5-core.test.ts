import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyOverlayToGraph,
  applyWorkspaceSlimmingPreset,
  buildAersRootRouterBundle,
  buildSemanticClusteringPrompt,
  buildSkillGraph,
  buildSubgraphResumeInvocation,
  buildWeaveInvocation,
  computeAffectedSubgraph,
  createEmptyOverlayDocument,
  exportSkillPackManifest,
  parseAndValidateAiProposals,
  parseSkillPackManifest,
  previewContextSlimming,
  readWorkspaceRunState,
  replayOverlayOperations,
  restoreWorkspaceFullMode,
  SkillParseCache,
  undoLastOverlayOperation,
  validateProposedEdge,
  writeAersRootRouterBundle,
} from '../src/index.js';

function createM4M5Fixture(root: string): string {
  const skillsDir = join(root, 'skills');
  mkdirSync(skillsDir, { recursive: true });
  const write = (name: string, md: string) => {
    const dir = join(skillsDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), md, 'utf8');
  };

  write(
    'research-pipeline',
    `---
name: research-pipeline
description: End-to-end research pipeline orchestrating discovery, experiments, and writing.
---
> Uses [Reviewers](../shared-references/reviewer-backends.md). Uses .aris/runs/.
## Overview
\`\`\`
/idea-discovery → /experiment-bridge → /paper-writing
\`\`\`
`,
  );
  write(
    'idea-discovery',
    `---
name: idea-discovery
description: Discover and validate research ideas.
---
> Uses [Reviewers](../shared-references/reviewer-backends.md).
### Stage 1: Survey
**Output:** \`idea-stage/IDEA_REPORT.md\`
`,
  );
  write(
    'experiment-bridge',
    `---
name: experiment-bridge
description: Implement and run experiments from IDEA_REPORT.md.
---
> Uses [Reviewers](../shared-references/reviewer-backends.md).
## Inputs
- \`idea-stage/IDEA_REPORT.md\`
### Stage 1: Execute
**Output:** \`NARRATIVE_REPORT.md\`
`,
  );
  write(
    'paper-writing',
    `---
name: paper-writing
description: Write LaTeX paper from NARRATIVE_REPORT.md.
---
> Uses [Reviewers](../shared-references/reviewer-backends.md).
## Inputs
- \`NARRATIVE_REPORT.md\`
### Stage 1: Compile
**Output:** \`paper/main.pdf\`
`,
  );

  // Add 8 atomic skills to verify >=70% context slimming reduction
  for (let i = 1; i <= 8; i += 1) {
    write(
      `atomic-helper-${i}`,
      `---
name: atomic-helper-${i}
description: Specialized atomic helper number ${i} for low-level processing and formatting tasks inside the research suite.
---
> Uses [Reviewers](../shared-references/reviewer-backends.md).
Helper ${i}.
`,
    );
  }

  write(
    'landing-page',
    `---
name: landing-page
description: Build a polished landing page.
---
Standalone skill for landing pages.
`,
  );
  write(
    'social-banner',
    `---
name: social-banner
description: Generate social media banners.
---
Standalone skill for social banners.
`,
  );

  return skillsDir;
}

describe('M4 & M5 Core Engines', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces acyclicity & non-contradiction invariants and supports append-only replay & undo', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-m4-overlay-'));
    tempDirs.push(root);
    const skillsDir = createM4M5Fixture(root);

    const base = buildSkillGraph(
      { includeDefaults: false, extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'test' }] },
      new SkillParseCache(),
    );

    // 1. Rejects self-loop
    expect(
      validateProposedEdge(base, { source: 'idea-discovery', target: 'idea-discovery', kind: 'sequence' }).valid,
    ).toBe(false);

    // 2. Rejects cycle (paper-writing -> research-pipeline would close research-pipeline -> paper-writing -> research-pipeline)
    const cycleCheck = validateProposedEdge(base, {
      source: 'paper-writing',
      target: 'research-pipeline',
      kind: 'sequence',
    });
    expect(cycleCheck.valid).toBe(false);
    expect(cycleCheck.errors[0]).toContain('Cycle rejected');

    // 3. Rejects contradiction (conflicts_with on existing sequence edge)
    const conflictCheck = validateProposedEdge(base, {
      source: 'research-pipeline',
      target: 'idea-discovery',
      kind: 'conflicts_with',
    });
    expect(conflictCheck.valid).toBe(false);
    expect(conflictCheck.errors[0]).toContain('Contradiction rejected');

    // 4. Accepts valid cross-pack manual edge and supports Undo via replay
    const validCheck = validateProposedEdge(base, {
      source: 'paper-writing',
      target: 'landing-page',
      kind: 'sequence',
      label: 'publish site',
    });
    expect(validCheck.valid).toBe(true);

    const ops = [
      {
        id: 'op-1',
        timestamp: '2026-12-06T00:00:00Z',
        type: 'set-pack-overrides' as const,
        payload: { packOverrides: { 'landing-page': 'Launch Kit' } },
      },
      {
        id: 'op-2',
        timestamp: '2026-12-06T00:01:00Z',
        type: 'add-edge' as const,
        payload: {
          edge: { source: 'paper-writing', target: 'landing-page', kind: 'sequence', label: 'publish site' },
        },
      },
    ];
    const overlay = replayOverlayOperations(ops);
    const merged = applyOverlayToGraph(base, overlay);
    expect(merged.edges.some((e) => e.source === 'paper-writing' && e.target === 'landing-page')).toBe(true);
    expect(merged.nodes.find((n) => n.id === 'landing-page')?.packId).toBe('launch-kit');

    const undone = undoLastOverlayOperation(overlay);
    expect(undone.addedEdges).toHaveLength(0);
    expect(undone.packOverrides['landing-page']).toBe('Launch Kit');
    expect(createEmptyOverlayDocument().version).toBe(2);
  });

  it('reads workspace ARIS runtime states & disk artifacts and computes GraSP subgraph-local resume', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-m4-state-'));
    tempDirs.push(root);
    const skillsDir = createM4M5Fixture(root);

    // Simulate ARIS run state + IDEA_REPORT.md on disk
    mkdirSync(join(root, '.aris', 'runs'), { recursive: true });
    mkdirSync(join(root, 'idea-stage'), { recursive: true });
    writeFileSync(join(root, 'idea-stage', 'IDEA_REPORT.md'), '# Ranked Ideas', 'utf8');
    writeFileSync(
      join(root, '.aris', 'runs', 'run-01.json'),
      JSON.stringify({
        run_id: 'run-01',
        phases: {
          'idea-discovery': { status: 'done', artifact: 'idea-stage/IDEA_REPORT.md' },
          'experiment-bridge': { status: 'blocked', note: 'GPU OOM' },
          'paper-writing': { status: 'skipped' },
        },
      }),
      'utf8',
    );

    const graph = buildSkillGraph(
      { includeDefaults: false, extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'test' }] },
      new SkillParseCache(),
    );

    const runState = readWorkspaceRunState(root, graph);
    expect(runState.adaptersMatched).toContain('aris-runs');
    expect(runState.nodeStates['idea-discovery']?.status).toBe('done');
    expect(runState.nodeStates['experiment-bridge']?.status).toBe('blocked');
    expect(runState.verifiedArtifacts).toContain('idea-stage/IDEA_REPORT.md');

    const plan = computeAffectedSubgraph(graph, 'research-pipeline', 'experiment-bridge', runState);
    expect(plan.lockedUpstreamNodes).toEqual(['idea-discovery']);
    expect(plan.affectedNodes).toEqual(expect.arrayContaining(['experiment-bridge', 'paper-writing']));
    expect(plan.verifiedUpstreamArtifacts).toContain('idea-stage/IDEA_REPORT.md');
    expect(plan.blastRadiusRatio).toBeLessThan(1);

    const resumePrompt = buildSubgraphResumeInvocation(graph, plan, 'retry with batch=16');
    expect(resumePrompt.prompt).toContain('Skip completed upstream stages');
    expect(resumePrompt.prompt).toContain('idea-stage/IDEA_REPORT.md');
  });

  it('compiles cross-pack Weave Templates into stage-gated orchestration prompts', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-m4-weave-'));
    tempDirs.push(root);
    const skillsDir = createM4M5Fixture(root);
    const graph = buildSkillGraph(
      { includeDefaults: false, extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'test' }] },
      new SkillParseCache(),
    );

    const built = buildWeaveInvocation(
      graph,
      {
        id: 'weave-launch',
        name: 'Paper to Launch Kit',
        description: 'Turn a paper into a landing page and social banner.',
        version: '1.0.0',
        createdAt: '2026-12-06T00:00:00Z',
        updatedAt: '2026-12-06T00:00:00Z',
        steps: [
          { id: 's1', skillId: 'paper-writing', order: 1, artifactOutput: 'paper/main.pdf', checkpoint: true },
          { id: 's2', skillId: 'landing-page', order: 2, parallelGroup: 'marketing' },
          { id: 's3', skillId: 'social-banner', order: 3, parallelGroup: 'marketing' },
        ],
      },
      'SkillWeave v1',
    );

    expect(built.missingSkills).toEqual([]);
    expect(built.command).toBe('/paper-writing → /landing-page → /social-banner');
    expect(built.prompt).toContain('HUMAN CHECKPOINT');
    expect(built.prompt).toContain('paper/main.pdf');
    expect(built.prompt).toContain('parallel group: marketing');
  });

  it('computes >=70% context slimming, backs up/restores skills.json, exports AERS router, manifest IO & AI proposals', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-m5-'));
    tempDirs.push(root);
    const skillsDir = createM4M5Fixture(root);
    const graph = buildSkillGraph(
      { includeDefaults: false, extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'test' }] },
      new SkillParseCache(),
    );

    // 1. Context slimming preview + apply + lossless restore
    const preview = previewContextSlimming(graph, { packIds: ['aris'] });
    expect(preview.exposedSkills).toContain('research-pipeline');
    expect(preview.reductionPercent).toBeGreaterThanOrEqual(70);

    mkdirSync(join(root, '.agents'), { recursive: true });
    writeFileSync(join(root, '.agents', 'skills.json'), JSON.stringify({ entries: ['./custom'] }), 'utf8');

    const applied = applyWorkspaceSlimmingPreset(root, preview);
    expect(existsSync(applied.backupPath)).toBe(true);
    const written = JSON.parse(readFileSync(applied.skillsJsonPath, 'utf8'));
    expect(written.entries[0].path).toBe('.agents/skills');
    expect(written.entries[0].include_only).toContain('research-pipeline');

    const restored = restoreWorkspaceFullMode(root);
    expect(restored.restored).toBe(true);
    expect(restored.mode).toBe('backup-restored');
    expect(JSON.parse(readFileSync(applied.skillsJsonPath, 'utf8'))).toEqual({ entries: ['./custom'] });

    // 2. AERS Root Router export
    const aers = buildAersRootRouterBundle(graph, { packId: 'aris' });
    const routerOut = join(root, 'aers-export');
    const writtenRouter = writeAersRootRouterBundle(routerOut, aers);
    expect(existsSync(writtenRouter.skillMdPath)).toBe(true);
    expect(existsSync(writtenRouter.catalogPath)).toBe(true);
    expect(readFileSync(writtenRouter.skillMdPath, 'utf8')).toContain('Progressive Loading Protocol');

    // 3. Manifest export & import round-trip
    const manifest = exportSkillPackManifest(graph, 'aris');
    const imported = parseSkillPackManifest(JSON.stringify(manifest));
    expect(imported.packOverrides['research-pipeline']).toBe('ARIS');
    expect(imported.addedEdges.length).toBeGreaterThan(0);

    // 4. AI Semantic Clustering prompt & validated proposal import
    const aiPrompt = buildSemanticClusteringPrompt(graph, { packId: 'standalone' });
    expect(aiPrompt.targetSkillIds).toEqual(expect.arrayContaining(['landing-page', 'social-banner']));

    const fakeLlmResponse = `\`\`\`json
{
  "packOverrides": { "landing-page": "Marketing Kit", "social-banner": "Marketing Kit" },
  "addedEdges": [
    { "source": "landing-page", "target": "social-banner", "kind": "similar_to", "label": "marketing visuals" },
    { "source": "paper-writing", "target": "research-pipeline", "kind": "sequence", "label": "bad cycle" }
  ]
}
\`\`\``;
    const validated = parseAndValidateAiProposals(fakeLlmResponse, graph);
    expect(validated.packOverrides['landing-page']).toBe('Marketing Kit');
    expect(validated.acceptedEdges).toHaveLength(1);
    expect(validated.rejectedEdges).toHaveLength(1);
    expect(validated.rejectedEdges[0].reasons[0]).toContain('Cycle rejected');
  });
});

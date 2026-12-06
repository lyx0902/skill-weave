import { describe, expect, it } from 'vitest';
import {
  buildArtifactFlowEdges,
  extractDeclaredDeps,
  extractFlowChainEdges,
  extractParamsAndArtifacts,
  extractPathsAndGhosts,
  extractRoutingTable,
  extractStageCalls,
  parseMarkdownAstWithRemark,
  parseSkillMarkdown,
} from '../src/index.js';

describe('AST parser and 6 deterministic extractors', () => {
  const knownIds = new Set([
    'research-pipeline',
    'idea-discovery',
    'experiment-bridge',
    'auto-review-loop',
    'paper-writing',
    'paper-poster',
    'paper-poster-html',
    'paper-illustration',
    'paper-illustration-image2',
    'design',
    'brand',
    'design-system',
    'ui-styling',
    'ui-ux-pro-max',
    'arxiv',
    'deepxiv',
    'alphaxiv',
  ]);

  it('extracts flow-chain sequence and optional branch edges without URL/flag false positives', () => {
    const md = `---
name: research-pipeline
description: Full pipeline. Visit https://example.com/idea-discovery and run --auto-review-loop.
---
## Overview
\`\`\`
/idea-discovery → /experiment-bridge → /auto-review-loop → /paper-writing (optional)
\`\`\`
`;
    const doc = parseSkillMarkdown(md, 'research-pipeline');
    const edges = extractFlowChainEdges('research-pipeline', doc, knownIds);
    expect(edges.map((e) => [e.target, e.kind, e.layer, e.order])).toEqual([
      ['idea-discovery', 'sequence', 'order', 1],
      ['experiment-bridge', 'sequence', 'order', 2],
      ['auto-review-loop', 'sequence', 'order', 3],
      ['paper-writing', 'branch', 'order', 4],
    ]);
  });

  it('extracts stage calls and outputs while ignoring reverse/contextual mentions', () => {
    const md = `---
name: research-pipeline
description: Pipeline
---
## Pipeline
### Stage 1: Idea Discovery
Invoke \`/idea-discovery\` to start.
\`\`\`
/idea-discovery "$ARGUMENTS"
\`\`\`
**Output:** \`idea-stage/IDEA_REPORT.md\`

### Stage 2: Notes
Do not use /paper-poster instead of /paper-poster-html. Same pattern as /research-pipeline.
`;
    const doc = parseSkillMarkdown(md, 'research-pipeline');
    const { stages, edges } = extractStageCalls('research-pipeline', doc, knownIds);

    expect(stages).toHaveLength(2);
    expect(stages[0].skills).toEqual(['idea-discovery']);
    expect(stages[0].outputs).toEqual(['idea-stage/IDEA_REPORT.md']);
    expect(stages[1].skills).toEqual([]);
    expect(edges.map((e) => e.target)).toEqual(['idea-discovery']);
  });

  it('distinguishes routing tables (route) from comparison tables (similar_to)', () => {
    const routerMd = `---
name: design
description: Design router
---
## Sub-skill Routing

| Task | Sub-skill | Details |
|------|-----------|---------|
| Brand identity | \`brand\` | External skill |
| Tokens | \`design-system\` | External skill |
| UI code | \`ui-styling\` | External skill |
| Logo | Logo (built-in) | \`references/logo-design.md\` |
`;
    const routerDoc = parseSkillMarkdown(routerMd, 'design');
    const routerRes = extractRoutingTable('design', process.cwd(), routerDoc, knownIds);
    expect(routerRes.edges.map((e) => [e.target, e.kind, e.layer])).toEqual([
      ['brand', 'route', 'order'],
      ['design-system', 'route', 'order'],
      ['ui-styling', 'route', 'order'],
    ]);
    expect(routerRes.internalRoutes).toHaveLength(1);
    expect(routerRes.internalRoutes[0].targetPath).toBe('references/logo-design.md');

    const compareMd = `---
name: alphaxiv
description: Single paper lookup
---
## Role & Positioning

| Skill | Source | Best for |
|-------|--------|----------|
| \`/arxiv\` | arXiv API | Batch search |
| \`/deepxiv\` | DeepXiv | Section reading |
| **\`/alphaxiv\`** | AlphaXiv | Quick summary |
`;
    const compareDoc = parseSkillMarkdown(compareMd, 'alphaxiv');
    const compareRes = extractRoutingTable('alphaxiv', process.cwd(), compareDoc, knownIds);
    expect(compareRes.edges.map((e) => [e.target, e.kind, e.layer])).toEqual([
      ['arxiv', 'similar_to', 'relation'],
      ['deepxiv', 'similar_to', 'relation'],
    ]);
  });

  it('extracts declared dependencies, ghost candidates, supersedes, conflicts_with, and similar_to', () => {
    const bannerMd = `---
name: banner-design
description: "Uses ui-ux-pro-max, frontend-design, ai-artist, ai-multimodal skills."
---
1. Activate \`ui-ux-pro-max\` skill
2. Create banner using \`frontend-design\` skill
3. Export via \`chrome-devtools\` skill
`;
    const bannerDoc = parseSkillMarkdown(bannerMd, 'banner-design');
    const bannerDeps = extractDeclaredDeps('banner-design', bannerDoc, knownIds);
    const targets = new Set(bannerDeps.edges.map((e) => e.target));
    expect(targets.has('ui-ux-pro-max')).toBe(true);
    expect(targets.has('frontend-design')).toBe(true);
    expect(targets.has('ai-artist')).toBe(true);
    expect(targets.has('ai-multimodal')).toBe(true);
    expect(targets.has('chrome-devtools')).toBe(true);

    const deprecatedMd = `---
name: paper-poster
description: "DEPRECATED — superseded by /paper-poster-html."
---
# Paper Poster (DEPRECATED → /paper-poster-html)
`;
    const depDoc = parseSkillMarkdown(deprecatedMd, 'paper-poster');
    const depRes = extractDeclaredDeps('paper-poster', depDoc, knownIds);
    expect(depRes.deprecated).toBe(true);
    expect(depRes.supersededBy).toBe('paper-poster-html');
    expect(depRes.edges).toContainEqual(
      expect.objectContaining({
        source: 'paper-poster-html',
        target: 'paper-poster',
        kind: 'supersedes',
        layer: 'relation',
      }),
    );

    const altMd = `---
name: paper-illustration-image2
description: "Separate experimental alternative to \`paper-illustration\`. Conflicts with \`paper-poster\`."
---
`;
    const altRes = extractDeclaredDeps(
      'paper-illustration-image2',
      parseSkillMarkdown(altMd, 'paper-illustration-image2'),
      knownIds,
    );
    expect(altRes.edges).toContainEqual(
      expect.objectContaining({ target: 'paper-illustration', kind: 'similar_to' }),
    );
    expect(altRes.edges).toContainEqual(
      expect.objectContaining({ target: 'paper-poster', kind: 'conflicts_with' }),
    );
  });

  it('extracts cross-skill paths, shared-references fingerprints, and local assets without e.g. noise', () => {
    const md = `---
name: demo
description: Demo
---
Follow [Selectable Reviewers](../shared-references/reviewer-backends.md) and [Lean](../lean-formalize/SKILL.md).
Run \`python3 .claude/skills/ai-artist/scripts/search.py\`.
On Windows use python (e.g., \`python scripts/search.py\`).
Read \`references/guide.md\` for rules.
`;
    const res = extractPathsAndGhosts('demo', parseSkillMarkdown(md, 'demo'), knownIds);
    expect(res.sharedRefs).toEqual(['../shared-references/reviewer-backends.md']);
    expect(res.edges.map((e) => e.target).sort()).toEqual(['ai-artist', 'lean-formalize']);
    expect(res.referencedAssets).toEqual(['references/guide.md']);
  });

  it('extracts typed Constants parameters with domain constraints and builds artifact_flow edges', () => {
    const producerMd = `---
name: idea-discovery
description: Idea pipeline
---
## Constants
- **AUTO_PROCEED = true** — Continue automatically.
- **MAX_ROUNDS = 3** — Number of rounds (1-5).
- **VENUE = \`ICLR\`** — Target venue. Options: \`ICLR\`, \`NeurIPS\`, \`ICML\`.
- **OUTPUT_DIR = \`idea-stage/\`** — Output path.

### Stage 1: Ideas
**Output:** \`idea-stage/IDEA_REPORT.md\`
`;
    const consumerMd = `---
name: experiment-bridge
description: Experiment pipeline
argument-hint: "[idea-report-path] <gpu-host>"
---
## Inputs
1. \`IDEA_REPORT.md\` — Ranked ideas.
`;
    const pRes = extractParamsAndArtifacts(parseSkillMarkdown(producerMd, 'idea-discovery'));
    const cRes = extractParamsAndArtifacts(parseSkillMarkdown(consumerMd, 'experiment-bridge'));

    expect(pRes.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'AUTO_PROCEED', type: 'boolean', defaultValue: true }),
        expect.objectContaining({ name: 'MAX_ROUNDS', type: 'number', defaultValue: 3, min: 1, max: 5 }),
        expect.objectContaining({
          name: 'VENUE',
          type: 'enum',
          defaultValue: 'ICLR',
          options: ['ICLR', 'NeurIPS', 'ICML'],
        }),
        expect.objectContaining({ name: 'OUTPUT_DIR', type: 'path', defaultValue: 'idea-stage/' }),
      ]),
    );
    expect(cRes.parameters).toEqual([
      expect.objectContaining({ name: 'idea-report-path', type: 'path', required: false, source: 'argument-hint' }),
      expect.objectContaining({ name: 'gpu-host', type: 'string', required: true, source: 'argument-hint' }),
    ]);

    const flowEdges = buildArtifactFlowEdges(
      new Map([
        ['idea-discovery', pRes.artifacts],
        ['experiment-bridge', cRes.artifacts],
      ]),
    );
    expect(flowEdges).toContainEqual(
      expect.objectContaining({
        source: 'idea-discovery',
        target: 'experiment-bridge',
        kind: 'artifact_flow',
        layer: 'data',
        artifact: 'IDEA_REPORT.md',
      }),
    );
  });

  it('exposes remark MDAST helper for deep AST inspection', () => {
    const ast = parseMarkdownAstWithRemark('# Title\n\n| A | B |\n|---|---|\n| 1 | 2 |\n');
    expect(ast.type).toBe('root');
    expect(ast.children.some((n) => n.type === 'table')).toBe(true);
  });
});

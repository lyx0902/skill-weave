import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSkillGraph, querySkillGraph, SkillParseCache } from '../src/index.js';

function writeSkill(baseDir: string, name: string, markdown: string, extraFiles?: Record<string, string>) {
  const dir = join(baseDir, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), markdown, 'utf8');
  if (extraFiles) {
    for (const [rel, content] of Object.entries(extraFiles)) {
      const full = join(dir, rel);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, content, 'utf8');
    }
  }
}

describe('Golden Skill Graph Regression Suite', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) rmSync(d, { recursive: true, force: true });
    }
  });

  it('accurately reconstructs ARIS, ClaudeKit, monolithic, AERS catalog, builtin, deprecations, and health diagnostics', () => {
    const root = mkdtempSync(join(tmpdir(), 'skill-weave-golden-'));
    tempDirs.push(root);

    const userSkills = join(root, 'user-skills');
    const builtinSkills = join(root, 'builtin-skills');
    mkdirSync(userSkills, { recursive: true });
    mkdirSync(builtinSkills, { recursive: true });

    // 1. ARIS pack (shared-references fingerprint + multi-level L0 -> L1 -> L2 + artifact_flow + deprecation)
    writeSkill(
      userSkills,
      'research-pipeline',
      `---
name: research-pipeline
description: Full end-to-end ARIS research pipeline.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md). Uses .aris/runs/ for state.
## Constants
- **AUTO_PROCEED = true** — Non-blocking checkpoints.
- **VENUE = (unset)** — Options: \`ICLR\`, \`NeurIPS\`, \`ICML\`.
## Overview
\`\`\`
/idea-discovery → /experiment-bridge → /paper-writing (optional)
\`\`\`
### Stage 1: Ideas
\`\`\`
/idea-discovery "$ARGUMENTS"
\`\`\`
**Output:** \`idea-stage/IDEA_REPORT.md\`
`,
    );

    writeSkill(
      userSkills,
      'idea-discovery',
      `---
name: idea-discovery
description: Workflow 1 idea discovery pipeline.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
## Overview
\`\`\`
/research-lit → /idea-creator → /research-review
\`\`\`
### Stage 1: Survey
Invoke \`/research-lit\`
**Output:** \`idea-stage/IDEA_REPORT.md\`
`,
    );

    writeSkill(
      userSkills,
      'experiment-bridge',
      `---
name: experiment-bridge
description: Workflow 1.5 experiment bridge.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
## Inputs
1. \`IDEA_REPORT.md\`
## Overview
\`\`\`
/research-review → /run-experiment
\`\`\`
### Stage 1: Run
Invoke \`/run-experiment\`
**Output:** \`NARRATIVE_REPORT.md\`
`,
    );

    writeSkill(
      userSkills,
      'paper-writing',
      `---
name: paper-writing
description: Workflow 3 paper writing pipeline.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
## Inputs
1. \`NARRATIVE_REPORT.md\`
## Overview
\`\`\`
/research-review → /paper-compile
\`\`\`
`,
    );

    writeSkill(
      userSkills,
      'research-lit',
      `---
name: research-lit
description: Literature survey.
---
Survey papers.
`,
    );

    writeSkill(
      userSkills,
      'idea-creator',
      `---
name: idea-creator
description: Brainstorm ideas.
---
Generate ideas.
`,
    );

    writeSkill(
      userSkills,
      'research-review',
      `---
name: research-review
description: Shared external critical reviewer.
---
Review artifacts.
`,
    );

    writeSkill(
      userSkills,
      'run-experiment',
      `---
name: run-experiment
description: Launch GPU training jobs.
---
Run experiments.
`,
    );

    writeSkill(
      userSkills,
      'paper-compile',
      `---
name: paper-compile
description: Compile LaTeX to PDF.
compatibility: Requires pdflatex and bibtex
---
Compile PDF.
`,
    );

    writeSkill(
      userSkills,
      'paper-poster-html',
      `---
name: paper-poster-html
description: DEFAULT conference poster pipeline in HTML/CSS.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
Build poster.
`,
    );

    writeSkill(
      userSkills,
      'paper-poster',
      `---
name: paper-poster
description: "DEPRECATED — superseded by /paper-poster-html."
---
# Paper Poster (DEPRECATED → /paper-poster-html)
Proceed with \`/paper-poster-html\`.
`,
    );

    // 2. ClaudeKit Design pack (star router + 4 missing deps in banner-design + asset drift check)
    writeSkill(
      userSkills,
      'design',
      `---
name: design
description: Comprehensive design router skill.
metadata:
  author: claudekit
  version: "2.1.0"
---
## Sub-skill Routing
| Task | Sub-skill | Details |
|------|-----------|---------|
| Brand | \`brand\` | External skill |
| Tokens | \`design-system\` | External skill |
| UI | \`ui-styling\` | External skill |
| Logo | Logo (built-in) | \`references/logo-design.md\` |
| Broken | Missing (built-in) | \`references/missing-doc.md\` |
`,
      {
        'references/logo-design.md': '# Logo Guide',
      },
    );

    writeSkill(
      userSkills,
      'brand',
      `---
name: brand
description: Brand voice and guidelines.
metadata:
  author: claudekit
---
Brand guidelines.
`,
    );

    writeSkill(
      userSkills,
      'design-system',
      `---
name: design-system
description: Design tokens.
metadata:
  author: claudekit
---
Tokens.
`,
    );

    writeSkill(
      userSkills,
      'ui-styling',
      `---
name: ui-styling
description: Tailwind and shadcn UI.
metadata:
  author: claudekit
---
Styling.
`,
    );

    writeSkill(
      userSkills,
      'banner-design',
      `---
name: banner-design
description: "Banner design. Uses ui-ux-pro-max, frontend-design, ai-artist, ai-multimodal skills."
metadata:
  author: claudekit
---
### Step 1: Research
Activate \`ui-ux-pro-max\` skill.
### Step 2: Build
Using \`frontend-design\` skill and \`ai-artist\` + \`ai-multimodal\` skills.
### Step 3: Export
Export using \`chrome-devtools\` skill.
`,
    );

    // 3. Monolithic skill with bundled scripts/data
    writeSkill(
      userSkills,
      'ui-ux-pro-max',
      `---
name: ui-ux-pro-max
description: Monolithic UI/UX design intelligence.
---
### Step 1: Analyze
Analyze product.
### Step 2: Search
Run \`scripts/search.py\`.
`,
      {
        'scripts/search.py': 'print("ok")',
        'data/styles.csv': 'name\nminimal\n',
      },
    );

    // 4. AERS-style root router with catalog/skills.json
    writeSkill(
      userSkills,
      'empirical-research-router',
      `---
name: empirical-research-router
description: Root router over empirical research catalog.
---
Read catalog/skills.json to select a domain skill.
`,
      {
        'catalog/skills.json': JSON.stringify({ skills: [{ name: 'did' }, { name: 'iv' }, { name: 'rdd' }] }),
      },
    );

    // 5. Builtin read-only skill
    writeSkill(
      builtinSkills,
      'plugin',
      `---
name: plugin
description: Manage Antigravity plugins.
---
Manage plugins.
`,
    );

    const cache = new SkillParseCache();
    const graph = buildSkillGraph(
      {
        includeDefaults: false,
        extraRoots: [
          { path: userSkills, scope: 'user-agents', sourceLabel: 'user-agents', readOnly: false },
          { path: builtinSkills, scope: 'builtin', sourceLabel: 'builtin', readOnly: true },
        ],
      },
      cache,
    );

    // Pack clustering assertions
    const arisPack = graph.packs.find((p) => p.id === 'aris');
    const claudeKitPack = graph.packs.find((p) => p.id === 'claudekit');
    const builtinPack = graph.packs.find((p) => p.id === 'builtin');
    expect(arisPack).toBeDefined();
    expect(arisPack!.skillCount).toBe(11);
    expect(claudeKitPack).toBeDefined();
    expect(claudeKitPack!.missingCount).toBe(4);
    expect(builtinPack).toBeDefined();
    expect(builtinPack!.skillCount).toBe(1);

    // Role assertions
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get('research-pipeline')?.role).toBe('macro-pipeline');
    expect(byId.get('idea-discovery')?.role).toBe('workflow');
    expect(byId.get('design')?.role).toBe('router');
    expect(byId.get('research-review')?.role).toBe('shared-utility');
    expect(byId.get('frontend-design')?.role).toBe('ghost-missing');
    expect(byId.get('ai-artist')?.role).toBe('ghost-missing');
    expect(byId.get('ai-multimodal')?.role).toBe('ghost-missing');
    expect(byId.get('chrome-devtools')?.role).toBe('ghost-missing');

    // Monolithic asset inventory
    expect(byId.get('ui-ux-pro-max')?.assets.scripts).toEqual(['scripts/search.py']);
    expect(byId.get('ui-ux-pro-max')?.assets.data).toEqual(['data/styles.csv']);

    // Health checks: 4 missing skills + 1 missing asset (references/missing-doc.md) + 1 deprecated + 1 compatibility
    expect(graph.health.missingSkills).toBe(4);
    expect(graph.health.missingAssets).toBe(1);
    expect(graph.health.deprecatedSkills).toEqual(['paper-poster']);
    expect(graph.health.issues).toContainEqual(
      expect.objectContaining({
        code: 'missing-asset',
        skillId: 'design',
        target: 'references/missing-doc.md',
      }),
    );
    expect(graph.health.issues).toContainEqual(
      expect.objectContaining({
        code: 'compatibility',
        skillId: 'paper-compile',
      }),
    );

    // Artifact flow edges
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        source: 'idea-discovery',
        target: 'experiment-bridge',
        kind: 'artifact_flow',
        artifact: 'IDEA_REPORT.md',
      }),
    );
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        source: 'experiment-bridge',
        target: 'paper-writing',
        kind: 'artifact_flow',
        artifact: 'NARRATIVE_REPORT.md',
      }),
    );

    // Typed graph query (SkillDAG): searching "poster" returns paper-poster-html #1 with supersedes conflict signal
    const posterQuery = querySkillGraph(graph, 'poster', { limit: 3 });
    expect(posterQuery.matches[0].skillId).toBe('paper-poster-html');
    expect(posterQuery.conflicts).toContainEqual(
      expect.objectContaining({
        source: 'paper-poster-html',
        target: 'paper-poster',
        kind: 'supersedes',
      }),
    );

    // Searching "banner" surfaces missing prerequisites
    const bannerQuery = querySkillGraph(graph, 'banner', { limit: 2 });
    expect(bannerQuery.matches[0].skillId).toBe('banner-design');
    const missingPrereqs = bannerQuery.prerequisites.filter((p) => p.missing).map((p) => p.requires).sort();
    expect(missingPrereqs).toEqual(['ai-artist', 'ai-multimodal', 'chrome-devtools', 'frontend-design']);

    // Hot cache hit verification
    const hotGraph = buildSkillGraph(
      {
        includeDefaults: false,
        extraRoots: [
          { path: userSkills, scope: 'user-agents', sourceLabel: 'user-agents', readOnly: false },
          { path: builtinSkills, scope: 'builtin', sourceLabel: 'builtin', readOnly: true },
        ],
      },
      cache,
    );
    expect(hotGraph.nodes.length).toBe(graph.nodes.length);
    expect(hotGraph.scanDurationMs).toBeLessThan(30);
  });

  it('respects workspace skills.json include_only and exclude filters and detects hard cycles', () => {
    const ws = mkdtempSync(join(tmpdir(), 'skill-weave-ws-'));
    tempDirs.push(ws);

    const skillsDir = join(ws, '.agents', 'skills');
    mkdirSync(skillsDir, { recursive: true });

    writeSkill(
      skillsDir,
      'alpha',
      `---
name: alpha
description: Alpha skill
dependencies: [beta]
---
Calls beta.
`,
    );
    writeSkill(
      skillsDir,
      'beta',
      `---
name: beta
description: Beta skill
dependencies: [alpha]
---
Calls alpha.
`,
    );
    writeSkill(
      skillsDir,
      'gamma',
      `---
name: gamma
description: Excluded skill
---
Hidden.
`,
    );

    writeFileSync(
      join(ws, '.agents', 'skills.json'),
      JSON.stringify({ include_only: ['alpha', 'beta', 'gamma'], exclude: ['gamma'] }),
      'utf8',
    );

    const graph = buildSkillGraph({ workspaceRoot: ws, includeDefaults: false }, new SkillParseCache());
    const ids = graph.nodes.map((n) => n.id);
    expect(ids).toEqual(['alpha', 'beta']);
    expect(graph.health.cycles.length).toBe(1);
    expect(graph.health.cycles[0].sort()).toEqual(['alpha', 'beta']);
  });
});

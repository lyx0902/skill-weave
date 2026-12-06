import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyVaultIsolation,
  applyWorkspaceSlimmingPreset,
  buildSkillGraph,
  parseDotEnvContent,
  previewContextSlimming,
  querySkillGraph,
  querySkillGraphHybrid,
  readAliasesDocument,
  readVaultManifest,
  resolveBgeM3Config,
  restoreVaultSkills,
  SkillParseCache,
  writeAliasesDocument,
} from '../src/index.js';

function createSkill(root: string, name: string, md: string) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), md, 'utf8');
  return dir;
}

describe('SkillWeave v0.2 Improvements (Wave 1-3 Core)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) rmSync(d, { recursive: true, force: true });
    }
  });

  it('retrieves English-only skills from colloquial Chinese queries via BM25 + bilingual bridge + aliases', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-v02-search-'));
    tempDirs.push(root);
    const skillsDir = join(root, 'skills');
    const dataDir = join(root, 'data');

    createSkill(
      skillsDir,
      'paper-poster-html',
      `---
name: paper-poster-html
description: Build academic conference posters as single-file HTML/CSS print-ready PDFs.
---
# Conference Poster
`,
    );
    createSkill(
      skillsDir,
      'ui-styling',
      `---
name: ui-styling
description: Create accessible user interfaces with shadcn/ui, Radix, Tailwind CSS, dark mode and responsive layouts.
---
# UI Styling
`,
    );
    createSkill(
      skillsDir,
      'custom-tool',
      `---
name: custom-tool
description: Internal telemetry inspector for cluster traces.
---
# Custom Tool
`,
    );

    const graph = buildSkillGraph(
      {
        includeDefaults: false,
        extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'user' }],
      },
      new SkillParseCache(),
    );

    const zhPoster = querySkillGraph(graph, '帮我把论文做成学术会议海报', { limit: 3 });
    expect(zhPoster.matches[0]?.skillId).toBe('paper-poster-html');
    expect(zhPoster.matches[0]?.matchedBy).toContain('bilingual');

    const zhDashboard = querySkillGraph(graph, '写一个暗黑模式无障碍后台界面', { limit: 3 });
    expect(zhDashboard.matches[0]?.skillId).toBe('ui-styling');

    // Offline aliases.json enrichment
    writeAliasesDocument(dataDir, {
      'custom-tool': ['链路追踪', '集群遥测诊断'],
    });
    const aliases = readAliasesDocument(dataDir).aliases;
    const zhAlias = querySkillGraph(graph, '链路追踪诊断', { aliases, limit: 3 });
    expect(zhAlias.matches[0]?.skillId).toBe('custom-tool');
    expect(zhAlias.matches[0]?.matchedBy).toContain('alias');
  });

  it('parses .env BGE-M3 config, caches embeddings, fuses RRF hybrid results, and degrades cleanly on error', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-v02-bge-'));
    tempDirs.push(root);
    const skillsDir = join(root, 'skills');
    const dataDir = join(root, 'data');

    createSkill(
      skillsDir,
      'alpha-skill',
      `---
name: alpha-skill
description: General helper A.
---
Body A.
`,
    );
    createSkill(
      skillsDir,
      'beta-skill',
      `---
name: beta-skill
description: Specialized financial ledger reconciler.
---
Body B.
`,
    );

    const parsedEnv = parseDotEnvContent(`
# comment
SKILL_WEAVE_EMBEDDING_BASE_URL="https://api.mock.local/v1"
SKILL_WEAVE_EMBEDDING_API_KEY=sk-test-123
SKILL_WEAVE_EMBEDDING_MODEL=BAAI/bge-m3
`);
    expect(parsedEnv.SKILL_WEAVE_EMBEDDING_MODEL).toBe('BAAI/bge-m3');

    writeFileSync(
      join(root, '.env'),
      'SKILL_WEAVE_EMBEDDING_BASE_URL=https://api.mock.local/v1\nSKILL_WEAVE_EMBEDDING_API_KEY=sk-test\n',
      'utf8',
    );
    const cfg = resolveBgeM3Config({ workspaceRoot: root, env: {} });
    expect(cfg?.baseUrl).toBe('https://api.mock.local/v1');
    expect(cfg?.model).toBe('BAAI/bge-m3');

    const graph = buildSkillGraph(
      {
        includeDefaults: false,
        extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'user' }],
      },
      new SkillParseCache(),
    );

    let callCount = 0;
    const mockFetch: typeof fetch = async (_url, init) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as { input: string[] };
      const data = body.input.map((text, index) => ({
        index,
        embedding: text.includes('beta') || text.includes('账本对账') ? [0, 1] : [1, 0],
      }));
      return new Response(JSON.stringify({ data }), { status: 200 });
    };

    const hybrid = await querySkillGraphHybrid(graph, '账本对账', {
      dataDir,
      embeddingConfig: cfg,
      fetchFn: mockFetch,
    });
    expect(hybrid.hybridMode).toBe('bm25+bge-m3');
    expect(hybrid.matches[0]?.skillId).toBe('beta-skill');
    expect(hybrid.matches[0]?.matchedBy).toContain('vector');
    expect(existsSync(join(dataDir, 'embeddings-cache.json'))).toBe(true);
    expect(callCount).toBe(2); // 1 batch for skills + 1 for query

    // Second query reuses cached skill vectors (only 1 fetch for the query)
    const hybrid2 = await querySkillGraphHybrid(graph, '账本对账', {
      dataDir,
      embeddingConfig: cfg,
      fetchFn: mockFetch,
    });
    expect(hybrid2.matches[0]?.skillId).toBe('beta-skill');
    expect(callCount).toBe(3);

    // Graceful degradation when API fails
    const failingFetch: typeof fetch = async () => {
      throw new Error('network down');
    };
    const degraded = await querySkillGraphHybrid(graph, 'financial ledger', {
      dataDir,
      embeddingConfig: cfg,
      fetchFn: failingFetch,
    });
    expect(degraded.hybridMode).toBe('bm25-local');
    expect(degraded.matches[0]?.skillId).toBe('beta-skill');
  });

  it('writes official skills.json entries[] schema and executes lossless physical Vault isolation & restore', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-v02-vault-'));
    tempDirs.push(root);
    const wsDir = join(root, 'workspace');
    const userSkills = join(root, 'user-skills');
    const dataDir = join(root, 'plugin-data');
    mkdirSync(wsDir, { recursive: true });

    createSkill(
      userSkills,
      'top-router',
      `---
name: top-router
description: Master router.
metadata:
  author: demo
---
| Intent | Skill |
| --- | --- |
| A | /leaf-a |
| B | /leaf-b |
`,
    );
    createSkill(
      userSkills,
      'leaf-a',
      `---
name: leaf-a
description: Atomic leaf A.
metadata:
  author: demo
---
Leaf A instructions.
`,
    );
    createSkill(
      userSkills,
      'leaf-b',
      `---
name: leaf-b
description: Atomic leaf B.
metadata:
  author: demo
---
Leaf B instructions.
`,
    );

    const cache = new SkillParseCache();
    const graph = buildSkillGraph(
      {
        includeDefaults: false,
        extraRoots: [{ path: userSkills, scope: 'user-agents', sourceLabel: 'user' }],
        vaultDir: join(dataDir, 'vault'),
      },
      cache,
    );

    const preview = previewContextSlimming(graph, { keepRoles: ['macro-pipeline', 'router'] });
    expect(preview.exposedSkills).toContain('top-router');
    expect(preview.hiddenSkills).toEqual(expect.arrayContaining(['leaf-a', 'leaf-b']));

    // 1. Official workspace skills.json entries[] schema
    const applied = applyWorkspaceSlimmingPreset(wsDir, preview);
    const writtenJson = JSON.parse(readFileSync(applied.skillsJsonPath, 'utf8')) as {
      entries: Array<{ path: string; include_only: string[]; exclude: string[] }>;
    };
    expect(Array.isArray(writtenJson.entries)).toBe(true);
    expect(writtenJson.entries[0]?.path).toBe('.agents/skills');
    expect(writtenJson.entries[0]?.include_only).toContain('top-router');

    // 2. Physical Vault Isolation moves leaf-a & leaf-b out of userSkills
    const iso = applyVaultIsolation(dataDir, graph, preview);
    expect(iso.movedCount).toBe(2);
    expect(existsSync(join(userSkills, 'leaf-a'))).toBe(false);
    expect(existsSync(join(userSkills, 'top-router'))).toBe(true);
    expect(Object.keys(readVaultManifest(dataDir).entries)).toHaveLength(2);

    // 3. Re-scanning with vaultDir keeps leaf-a & leaf-b visible in graph as vaulted=true
    const afterGraph = buildSkillGraph(
      {
        includeDefaults: false,
        forceRefresh: true,
        extraRoots: [{ path: userSkills, scope: 'user-agents', sourceLabel: 'user' }],
        vaultDir: join(dataDir, 'vault'),
      },
      cache,
    );
    const leafA = afterGraph.nodes.find((n) => n.id === 'leaf-a');
    expect(leafA?.vaulted).toBe(true);
    expect(leafA?.originalDirPath).toBe(join(userSkills, 'leaf-a'));

    // 4. Lossless 1-click Restore returns files back to original paths
    const restored = restoreVaultSkills(dataDir);
    expect(restored.restoredCount).toBe(2);
    expect(restored.remainingVaultedCount).toBe(0);
    expect(existsSync(join(userSkills, 'leaf-a', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(userSkills, 'leaf-b', 'SKILL.md'))).toBe(true);
  });

  it('discovers Claude Code, Codex, and Cursor skill directories with priority deduplication', () => {
    const root = mkdtempSync(join(tmpdir(), 'sw-v021-cross-harness-'));
    tempDirs.push(root);
    const fakeHome = join(root, 'home');
    const fakeWs = join(root, 'workspace');

    // Workspace skills: .agents takes priority over .claude for same skill ID
    createSkill(
      join(fakeWs, '.agents', 'skills'),
      'shared-skill',
      `---
name: shared-skill
description: Primary copy from workspace .agents/skills
---
Primary.
`,
    );
    createSkill(
      join(fakeWs, '.claude', 'skills'),
      'shared-skill',
      `---
name: shared-skill
description: Duplicate copy in workspace .claude/skills
---
Duplicate.
`,
    );
    createSkill(
      join(fakeWs, '.cursor', 'skills'),
      'cursor-ws-tool',
      `---
name: cursor-ws-tool
description: Workspace Cursor skill
---
Cursor ws.
`,
    );

    // User-global skills across Claude Code / Codex / Cursor
    createSkill(
      join(fakeHome, '.claude', 'skills'),
      'claude-global-tool',
      `---
name: claude-global-tool
description: Global Claude Code skill
---
Claude global.
`,
    );
    createSkill(
      join(fakeHome, '.codex', 'skills'),
      'codex-global-tool',
      `---
name: codex-global-tool
description: Global Codex CLI skill
---
Codex global.
`,
    );
    createSkill(
      join(fakeHome, '.cursor', 'skills'),
      'cursor-global-tool',
      `---
name: cursor-global-tool
description: Global Cursor skill
---
Cursor global.
`,
    );

    const graph = buildSkillGraph(
      {
        homeDir: fakeHome,
        workspaceRoot: fakeWs,
        includeDefaults: true,
      },
      new SkillParseCache(),
    );

    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get('shared-skill')?.sourceLabel).toBe('workspace');
    expect(byId.get('shared-skill')?.description).toContain('Primary copy');
    expect(byId.get('cursor-ws-tool')?.scope).toBe('workspace');
    expect(byId.get('cursor-ws-tool')?.sourceLabel).toBe('workspace:cursor');
    expect(byId.get('claude-global-tool')?.sourceLabel).toBe('user-claude');
    expect(byId.get('codex-global-tool')?.sourceLabel).toBe('user-codex');
    expect(byId.get('cursor-global-tool')?.sourceLabel).toBe('user-cursor');
  });
});

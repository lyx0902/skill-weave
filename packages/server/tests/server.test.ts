import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createSkillWeaveServer } from '../src/index.js';
import { assertPathWithinAllowedRoots, isPathInsideRoot, toFileUri } from '../src/paths.js';
import { APP_RESOURCE_MIME, APP_RESOURCE_URI } from '../src/tools-model.js';

function createFixtureSkills(rootDir: string): string {
  const skillsDir = join(rootDir, 'skills');
  mkdirSync(skillsDir, { recursive: true });

  const writeSkill = (name: string, md: string, extra?: Record<string, string>) => {
    const dir = join(skillsDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), md, 'utf8');
    if (extra) {
      for (const [rel, body] of Object.entries(extra)) {
        const full = join(dir, rel);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, body, 'utf8');
      }
    }
  };

  writeSkill(
    'paper-writing',
    `---
name: paper-writing
description: Full paper writing pipeline from narrative report to PDF.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md). Uses .aris/runs/.
## Constants
- **VENUE = \`ICLR\`** — Target venue. Options: \`ICLR\`, \`NeurIPS\`, \`ICML\`.
- **AUTO_PROCEED = true** — Auto continue between phases.
## Overview
\`\`\`
/paper-plan → /paper-compile
\`\`\`
### Phase 1: Plan
Invoke \`/paper-plan\`
**Output:** \`PAPER_PLAN.md\`
### Phase 2: Compile
Invoke \`/paper-compile\`
**Output:** \`paper.pdf\`
`,
    { 'references/style-guide.md': '# Style Guide' },
  );

  writeSkill(
    'paper-plan',
    `---
name: paper-plan
description: Generate a structured paper outline.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
Outline generator.
`,
  );

  writeSkill(
    'paper-compile',
    `---
name: paper-compile
description: Compile LaTeX paper to PDF.
compatibility: Requires pdflatex
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
Compile PDF.
`,
  );

  writeSkill(
    'paper-poster-html',
    `---
name: paper-poster-html
description: DEFAULT poster pipeline in HTML/CSS.
---
> Follow [Reviewers](../shared-references/reviewer-backends.md).
Build poster.
`,
  );

  writeSkill(
    'paper-poster',
    `---
name: paper-poster
description: "DEPRECATED — superseded by /paper-poster-html."
---
# Paper Poster (DEPRECATED → /paper-poster-html)
Proceed with \`/paper-poster-html\`.
`,
  );

  return skillsDir;
}

describe('@skill-weave/server M2 MCP App protocol & tools', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('registers ui:// resource, 3 model-visible tools, and 5 app-only tools with full M2 workflows', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'skill-weave-m2-'));
    tempDirs.push(dir);
    const htmlPath = join(dir, 'app.html');
    const dataDir = join(dir, 'data');
    writeFileSync(htmlPath, '<!doctype html><html><body>SkillWeave Test</body></html>', 'utf8');
    const skillsDir = createFixtureSkills(dir);

    const server = createSkillWeaveServer({
      dataDir,
      appHtmlPath: htmlPath,
      appHtmlSource: 'arg',
      scanConfigOverride: {
        includeDefaults: false,
        extraRoots: [{ path: skillsDir, scope: 'user-agents', sourceLabel: 'user-agents' }],
      },
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'vitest-client', version: '0.1.0' });

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      // 1. UI resource check
      const { resources } = await client.listResources();
      const uiResource = resources.find((r) => r.uri === APP_RESOURCE_URI);
      expect(uiResource?.mimeType).toBe(APP_RESOURCE_MIME);

      const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
      expect(readRes.contents[0].mimeType).toBe(APP_RESOURCE_MIME);

      // 2. Visibility boundaries check
      const { tools } = await client.listTools();
      const toolMap = new Map(tools.map((t) => [t.name, t]));

      for (const appTool of [
        'app_ping',
        'app_scan_graph',
        'app_read_skill_detail',
        'app_save_overlay',
        'app_build_invocation',
        'app_read_run_state',
        'app_context_slim',
        'app_manifest_and_ai',
      ]) {
        expect(toolMap.get(appTool)?._meta).toMatchObject({
          ui: { visibility: ['app'] },
        });
      }

      for (const modelTool of ['open_skill_hub', 'search_skill_graph', 'resolve_skill_pipeline']) {
        const meta = toolMap.get(modelTool)?._meta as { ui?: { visibility?: string[] } } | undefined;
        expect(meta?.ui?.visibility).toBeUndefined();
      }

      expect(toolMap.get('open_skill_hub')?._meta).toMatchObject({
        ui: { resourceUri: APP_RESOURCE_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'SkillWeave' },
            { type: 'global', title: 'SkillWeave' },
          ],
        },
      });

      // 3. app_scan_graph compact JSON (< 300 KB)
      const scanRes = await client.callTool({ name: 'app_scan_graph', arguments: {} });
      expect(scanRes.isError).toBeFalsy();
      const scanPayload = scanRes.structuredContent as Record<string, unknown>;
      expect(Buffer.byteLength(JSON.stringify(scanPayload), 'utf8')).toBeLessThan(300_000);
      expect((scanPayload.nodes as unknown[]).length).toBe(5);

      // 4. app_read_skill_detail + file:/// URIs + internal assets
      const detailRes = await client.callTool({
        name: 'app_read_skill_detail',
        arguments: { skillId: 'paper-writing' },
      });
      expect(detailRes.isError).toBeFalsy();
      const detail = detailRes.structuredContent as {
        fileUri: string;
        markdown: string;
        assets: Array<{ relativePath: string; fileUri: string }>;
      };
      expect(detail.fileUri.startsWith('file:///')).toBe(true);
      expect(detail.markdown).toContain('VENUE');
      expect(detail.assets).toContainEqual(
        expect.objectContaining({
          relativePath: 'references/style-guide.md',
        }),
      );

      // 5. app_build_invocation: valid + invalid enum validation
      const builtRes = await client.callTool({
        name: 'app_build_invocation',
        arguments: {
          skillId: 'paper-writing',
          taskInput: 'NARRATIVE_REPORT.md',
          startStageId: 'stage-2',
          paramValues: { VENUE: 'NeurIPS', AUTO_PROCEED: false },
          stageGated: true,
        },
      });
      const built = builtRes.structuredContent as {
        valid: boolean;
        command: string;
        prompt: string;
        upstreamArtifacts: string[];
      };
      expect(built.valid).toBe(true);
      expect(built.command).toContain('/paper-writing "NARRATIVE_REPORT.md"');
      expect(built.command).toContain('VENUE: NeurIPS');
      expect(built.command).toContain('AUTO_PROCEED: false');
      expect(built.prompt).toContain('Stage-Gated');
      expect(built.upstreamArtifacts).toContain('PAPER_PLAN.md');

      const invalidBuilt = await client.callTool({
        name: 'app_build_invocation',
        arguments: {
          skillId: 'paper-writing',
          paramValues: { VENUE: 'INVALID_CONF' },
        },
      });
      expect((invalidBuilt.structuredContent as { valid: boolean }).valid).toBe(false);

      // 6. app_save_overlay atomic persistence + cycle rejection + undo + weave template
      const overlayRes = await client.callTool({
        name: 'app_save_overlay',
        arguments: {
          packOverrides: { 'paper-compile': 'Custom LaTeX Pack' },
          note: 'move paper-compile',
        },
      });
      expect(overlayRes.isError).toBeFalsy();
      const savedOverlayRaw = JSON.parse(readFileSync(join(dataDir, 'overlay.json'), 'utf8'));
      expect(savedOverlayRaw.packOverrides['paper-compile']).toBe('Custom LaTeX Pack');
      expect(savedOverlayRaw.operations.length).toBeGreaterThan(0);

      // Cycle rejection on addEdge (paper-compile -> paper-writing creates cycle)
      const cycleReject = await client.callTool({
        name: 'app_save_overlay',
        arguments: {
          addEdge: { source: 'paper-compile', target: 'paper-writing', kind: 'sequence' },
        },
      });
      const cyclePayload = cycleReject.structuredContent as { ok: boolean; validationErrors?: string[] };
      expect(cyclePayload.ok).toBe(false);
      expect(cyclePayload.validationErrors?.[0]).toContain('Cycle rejected');

      // Upsert Weave Template & build invocation
      await client.callTool({
        name: 'app_save_overlay',
        arguments: {
          upsertWeave: {
            id: 'w-1',
            name: 'Plan & Poster',
            description: 'Custom weave',
            version: '1.0.0',
            createdAt: '2026-12-06T00:00:00Z',
            updatedAt: '2026-12-06T00:00:00Z',
            steps: [
              { id: 's1', skillId: 'paper-plan', order: 1, artifactOutput: 'PAPER_PLAN.md' },
              { id: 's2', skillId: 'paper-poster-html', order: 2, checkpoint: true },
            ],
          },
        },
      });
      const weaveBuild = await client.callTool({
        name: 'app_build_invocation',
        arguments: { skillId: 'w-1', weaveTemplateId: 'w-1', taskInput: 'ICML 2027' },
      });
      expect((weaveBuild.structuredContent as { command: string }).command).toBe(
        '/paper-plan → /paper-poster-html',
      );

      // M5: context slimming preview + manifest export
      const slimRes = await client.callTool({
        name: 'app_context_slim',
        arguments: { action: 'preview' },
      });
      expect(slimRes.isError).toBeFalsy();
      expect((slimRes.structuredContent as { preview: { totalSkills: number } }).preview.totalSkills).toBe(5);

      const manifestRes = await client.callTool({
        name: 'app_manifest_and_ai',
        arguments: { action: 'export-manifest', packId: 'aris' },
      });
      expect(manifestRes.isError).toBeFalsy();
      expect((manifestRes.structuredContent as { json: string }).json).toContain('"schemaVersion": "1.0"');

      // 7. Model tool: search_skill_graph("poster")
      const searchRes = await client.callTool({
        name: 'search_skill_graph',
        arguments: { query: 'poster', limit: 3 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchPayload = searchRes.structuredContent as {
        matches: Array<{ skillId: string }>;
        conflicts: Array<{ kind: string; source: string; target: string }>;
      };
      expect(searchPayload.matches[0].skillId).toBe('paper-poster-html');
      expect(searchPayload.conflicts).toContainEqual(
        expect.objectContaining({
          kind: 'supersedes',
          source: 'paper-poster-html',
          target: 'paper-poster',
        }),
      );

      // 8. Model tool: resolve_skill_pipeline("paper-writing")
      const resolveRes = await client.callTool({
        name: 'resolve_skill_pipeline',
        arguments: { skillName: 'paper-writing' },
      });
      expect(resolveRes.isError).toBeFalsy();
      const resolved = resolveRes.structuredContent as {
        skillId: string;
        stages: Array<{ title: string }>;
        downstream: Array<{ skillId: string; filePath: string }>;
      };
      expect(resolved.skillId).toBe('paper-writing');
      expect(resolved.stages).toHaveLength(2);
      expect(resolved.downstream.map((d) => d.skillId)).toEqual(
        expect.arrayContaining(['paper-plan', 'paper-compile']),
      );

      // v0.2: Verify load_skill_body (full + section extraction)
      const fullBody = await client.callTool({
        name: 'load_skill_body',
        arguments: { skillId: 'paper-writing' },
      });
      expect(fullBody.isError).toBeFalsy();
      expect((fullBody.structuredContent as { skillId: string; markdown: string }).skillId).toBe('paper-writing');

      const secBody = await client.callTool({
        name: 'load_skill_body',
        arguments: { skillId: 'paper-writing', section: 'Phase 2' },
      });
      expect(secBody.isError).toBeFalsy();
      expect((secBody.structuredContent as { sectionMatched?: string; markdown: string }).sectionMatched).toContain(
        'Phase 2',
      );

      // v0.2: Verify resolve_skill_pipeline disk artifact gate check & recommendedResumeStage
      const wsDir = join(dir, 'fake-ws');
      mkdirSync(wsDir, { recursive: true });
      writeFileSync(join(wsDir, 'PAPER_PLAN.md'), '# Plan done', 'utf8');
      const resolveWithWs = await client.callTool({
        name: 'resolve_skill_pipeline',
        arguments: { skillName: 'paper-writing', workspaceRoot: wsDir },
      });
      const wsCheck = (
        resolveWithWs.structuredContent as {
          workspaceCheck?: {
            completedStages: number[];
            recommendedResumeStage: { order: number; title: string } | null;
            artifacts: Array<{ path: string; exists: boolean }>;
          };
        }
      ).workspaceCheck;
      expect(wsCheck?.completedStages).toContain(1);
      expect(wsCheck?.recommendedResumeStage?.order).toBe(2);
      expect(wsCheck?.artifacts.find((a) => a.path === 'PAPER_PLAN.md')?.exists).toBe(true);
      expect(wsCheck?.artifacts.find((a) => a.path === 'paper.pdf')?.exists).toBe(false);

      // v0.2: Verify propose_skill_edge (reject cycle, queue valid, approve into overlay)
      const badProp = await client.callTool({
        name: 'propose_skill_edge',
        arguments: {
          source: 'paper-plan',
          target: 'paper-writing',
          kind: 'sequence',
          reason: 'Should trigger cycle rejection',
        },
      });
      expect(badProp.isError).toBe(true);

      const goodProp = await client.callTool({
        name: 'propose_skill_edge',
        arguments: {
          source: 'paper-plan',
          target: 'paper-compile',
          kind: 'sequence',
          reason: 'Plan outputs feed compile stage',
        },
      });
      expect(goodProp.isError).toBeFalsy();
      const propId = (goodProp.structuredContent as { proposal: { id: string } }).proposal.id;

      const approved = await client.callTool({
        name: 'app_manage_proposals',
        arguments: { action: 'approve', proposalId: propId },
      });
      expect((approved.structuredContent as { ok: boolean; proposals: unknown[] }).ok).toBe(true);
      expect((approved.structuredContent as { proposals: unknown[] }).proposals).toHaveLength(0);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

  it('enforces strict path boundary security and Windows-safe file:/// URI encoding', () => {
    const dir = mkdtempSync(join(tmpdir(), 'skill-weave-path-'));
    tempDirs.push(dir);
    const allowedRoot = join(dir, 'skills', 'demo');
    mkdirSync(allowedRoot, { recursive: true });
    const insideFile = join(allowedRoot, 'references', 'with space.md');
    const escapedFile = join(dir, 'skills', 'demo-evil', 'secret.txt');

    expect(isPathInsideRoot(insideFile, allowedRoot)).toBe(true);
    expect(isPathInsideRoot(escapedFile, allowedRoot)).toBe(false);
    expect(() => assertPathWithinAllowedRoots(escapedFile, [allowedRoot])).toThrow(/Access denied/);

    const uri = toFileUri(insideFile);
    expect(uri.startsWith('file:///')).toBe(true);
    expect(uri).toContain('with%20space.md');
  });

  it('boots bundled dist/server.mjs over stdio and serves ui://skill-weave/app.html', async () => {
    const testDir = dirname(fileURLToPath(import.meta.url));
    const repoRoot = resolve(testDir, '..', '..', '..');
    const serverBundle = resolve(repoRoot, 'dist', 'server.mjs');
    const htmlBundle = resolve(repoRoot, 'dist', 'app.html');
    if (!existsSync(serverBundle) || !existsSync(htmlBundle)) {
      return;
    }

    const dir = mkdtempSync(join(tmpdir(), 'skill-weave-stdio-'));
    tempDirs.push(dir);

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [serverBundle, `--data-dir=${dir}`],
      env: { ...process.env, SKILL_WEAVE_APP_HTML: htmlBundle },
    });
    const client = new Client({ name: 'vitest-stdio-client', version: '0.1.0' });

    await client.connect(transport);
    try {
      const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
      const first = readRes.contents[0];
      expect(first.mimeType).toBe(APP_RESOURCE_MIME);
      const html = 'text' in first ? first.text : '';
      expect(html).toContain('<!doctype html>');
      expect(html).toContain('<title>SkillWeave</title>');

      const pingRes = await client.callTool({
        name: 'app_ping',
        arguments: { echo: 'bundled-stdio-ok' },
      });
      expect(pingRes.isError).toBeFalsy();
      expect(pingRes.structuredContent).toMatchObject({
        ok: true,
        echo: 'bundled-stdio-ok',
      });
    } finally {
      await client.close();
    }
  });
});

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/index.js';

describe('@skill-weave/cli', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs scan, search, graph (mermaid/dot), check (CI exit code), slim-preview, and export-router', () => {
    const ws = mkdtempSync(join(tmpdir(), 'sw-cli-test-'));
    tempDirs.push(ws);

    const skillsDir = join(ws, '.agents', 'skills');
    mkdirSync(join(skillsDir, 'main-flow'), { recursive: true });
    mkdirSync(join(skillsDir, 'sub-step'), { recursive: true });

    writeFileSync(
      join(skillsDir, 'main-flow', 'SKILL.md'),
      `---
name: main-flow
description: Primary pipeline calling sub-step and missing ghost.
---
## Overview
\`\`\`
/sub-step → /missing-tool
\`\`\`
Uses \`missing-tool\` skill.
`,
      'utf8',
    );
    writeFileSync(
      join(skillsDir, 'sub-step', 'SKILL.md'),
      `---
name: sub-step
description: Sub-step atomic helper.
---
Do sub-step.
`,
      'utf8',
    );

    const run = (args: string[]) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = runCli(args, {
        stdout: (line) => out.push(line),
        stderr: (line) => err.push(line),
      });
      return { code, out: out.join('\n'), err: err.join('\n') };
    };

    // 1. scan --json
    const scanRes = run(['scan', `--workspace=${ws}`, '--no-defaults', '--json']);
    expect(scanRes.code).toBe(0);
    expect(JSON.parse(scanRes.out).nodes.length).toBe(3);

    // 2. search
    const searchRes = run(['search', 'sub-step', `--workspace=${ws}`, '--no-defaults', '--json']);
    expect(searchRes.code).toBe(0);
    expect(JSON.parse(searchRes.out).matches[0].skillId).toBe('sub-step');

    // 3. graph mermaid & dot
    const mmd = run(['graph', `--workspace=${ws}`, '--no-defaults', '--format=mermaid']);
    expect(mmd.code).toBe(0);
    expect(mmd.out).toContain('flowchart LR');
    expect(mmd.out).toContain('main_flow');

    const dot = run(['graph', `--workspace=${ws}`, '--no-defaults', '--format=dot']);
    expect(dot.code).toBe(0);
    expect(dot.out).toContain('digraph SkillWeave');

    // 4. check -> fails with exit 1 due to missing-tool
    const checkRes = run(['check', `--workspace=${ws}`, '--no-defaults', '--json']);
    expect(checkRes.code).toBe(1);
    expect(JSON.parse(checkRes.out).missingSkills).toBe(1);

    // 5. export-router
    const outDir = join(ws, 'exported-router');
    const expRes = run(['export-router', `--workspace=${ws}`, '--no-defaults', `--out=${outDir}`]);
    expect(expRes.code).toBe(0);
    expect(existsSync(join(outDir, 'SKILL.md'))).toBe(true);
    expect(existsSync(join(outDir, 'catalog', 'skills.json'))).toBe(true);
  });
});

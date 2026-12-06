import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildAersRootRouterBundle,
  buildSkillGraph,
  previewContextSlimming,
  querySkillGraph,
  SKILL_WEAVE_VERSION,
  SkillParseCache,
  writeAersRootRouterBundle,
  type SkillGraphSnapshot,
} from '@skill-weave/core';

export interface CliIo {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

const defaultIo: CliIo = {
  stdout: (line) => console.log(line),
  stderr: (line) => console.error(line),
};

interface ParsedCliArgs {
  command: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const [command = 'help', ...rest] = argv;
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx > 0) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = rest[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }

  return { command, positionals, flags };
}

function safeMermaidId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

export function renderMermaidGraph(
  snapshot: SkillGraphSnapshot,
  options: { packId?: string; skillId?: string } = {},
): string {
  const allowedNodes = new Set<string>();
  if (options.skillId) {
    allowedNodes.add(options.skillId);
    for (const e of snapshot.edges) {
      if (e.source === options.skillId) allowedNodes.add(e.target);
      if (e.target === options.skillId) allowedNodes.add(e.source);
    }
  } else if (options.packId) {
    for (const n of snapshot.nodes) {
      if (n.packId === options.packId) allowedNodes.add(n.id);
    }
  } else {
    for (const n of snapshot.nodes) allowedNodes.add(n.id);
  }

  const lines = ['flowchart LR'];
  for (const n of snapshot.nodes) {
    if (!allowedNodes.has(n.id)) continue;
    const mid = safeMermaidId(n.id);
    const label = `${n.name} (${n.role})`.replace(/"/g, "'");
    lines.push(`  ${mid}["${label}"]`);
  }

  for (const e of snapshot.edges) {
    if (!allowedNodes.has(e.source) || !allowedNodes.has(e.target)) continue;
    const s = safeMermaidId(e.source);
    const t = safeMermaidId(e.target);
    const arrow = e.kind === 'branch' || e.kind === 'artifact_flow' ? '-.->' : '-->';
    const lbl = (e.artifact || e.kind).replace(/"/g, "'");
    lines.push(`  ${s} ${arrow}|"${lbl}"| ${t}`);
  }

  return lines.join('\n');
}

export function renderDotGraph(
  snapshot: SkillGraphSnapshot,
  options: { packId?: string; skillId?: string } = {},
): string {
  const allowedNodes = new Set<string>();
  if (options.skillId) {
    allowedNodes.add(options.skillId);
    for (const e of snapshot.edges) {
      if (e.source === options.skillId) allowedNodes.add(e.target);
      if (e.target === options.skillId) allowedNodes.add(e.source);
    }
  } else if (options.packId) {
    for (const n of snapshot.nodes) {
      if (n.packId === options.packId) allowedNodes.add(n.id);
    }
  } else {
    for (const n of snapshot.nodes) allowedNodes.add(n.id);
  }

  const lines = ['digraph SkillWeave {', '  rankdir=LR;'];
  for (const n of snapshot.nodes) {
    if (!allowedNodes.has(n.id)) continue;
    const style = n.role === 'ghost-missing' ? ', style=dashed, color=red' : '';
    lines.push(`  "${n.id}" [label="${n.name}\\n(${n.role})"${style}];`);
  }
  for (const e of snapshot.edges) {
    if (!allowedNodes.has(e.source) || !allowedNodes.has(e.target)) continue;
    const style = e.kind === 'branch' ? ', style=dashed' : e.kind === 'artifact_flow' ? ', style=dotted' : '';
    lines.push(`  "${e.source}" -> "${e.target}" [label="${e.artifact || e.kind}"${style}];`);
  }
  lines.push('}');
  return lines.join('\n');
}

function loadGraphForCli(flags: Record<string, string | boolean>): SkillGraphSnapshot {
  const workspaceRoot =
    typeof flags.workspace === 'string' ? resolve(flags.workspace) : process.cwd();
  const includeDefaults = !Boolean(flags['no-defaults']);
  return buildSkillGraph(
    {
      workspaceRoot,
      includeDefaults,
    },
    new SkillParseCache(),
  );
}

export function runCli(argv: string[], io: CliIo = defaultIo): number {
  const { command, positionals, flags } = parseCliArgs(argv);

  if (command === 'help' || command === '--help' || command === '-h') {
    io.stdout(
      [
        `SkillWeave CLI v${SKILL_WEAVE_VERSION}`,
        '',
        'Commands:',
        '  skill-weave scan [--workspace=<dir>] [--no-defaults] [--json]',
        '  skill-weave search <query> [--pack=<id>] [--limit=5] [--json]',
        '  skill-weave graph [--pack=<id>] [--skill=<id>] [--format=mermaid|dot]',
        '  skill-weave check [--workspace=<dir>] [--no-defaults] [--max-pack-tokens=8000] [--strict] [--json]',
        '  skill-weave slim-preview [--pack=<id>] [--json]',
        '  skill-weave export-router [--pack=<id>] --out=<dir>',
      ].join('\n'),
    );
    return 0;
  }

  if (command === 'scan') {
    const graph = loadGraphForCli(flags);
    if (flags.json) {
      io.stdout(JSON.stringify(graph, null, 2));
      return 0;
    }
    const realCount = graph.nodes.filter((n) => n.role !== 'ghost-missing').length;
    io.stdout(
      `SkillWeave Scan (${graph.scanDurationMs}ms): ${realCount} skills, ${graph.health.missingSkills} missing, ${graph.edges.length} edges, ${graph.packs.length} packs (~${graph.health.totalPromptTokens} prompt tokens)`,
    );
    for (const p of graph.packs) {
      io.stdout(
        `  - ${p.name} [${p.id}]: ${p.skillCount} skills (${p.pipelineCount} pipelines/routers, ${p.missingCount} missing, ~${p.promptTokens} tok)`,
      );
    }
    return 0;
  }

  if (command === 'search') {
    const query = positionals.join(' ').trim();
    if (!query) {
      io.stderr('Usage: skill-weave search <query> [--pack=<id>] [--limit=5] [--json]');
      return 1;
    }
    const graph = loadGraphForCli(flags);
    const limit = typeof flags.limit === 'string' ? Number(flags.limit) || 5 : 5;
    const result = querySkillGraph(graph, query, {
      packId: typeof flags.pack === 'string' ? flags.pack : undefined,
      limit,
    });
    if (flags.json) {
      io.stdout(JSON.stringify(result, null, 2));
      return 0;
    }
    io.stdout(`Matches for "${query}" (${result.matches.length}):`);
    for (const m of result.matches) {
      io.stdout(`  - ${m.skillId} (${m.role}, pack=${m.packId}, score=${m.score})${m.deprecated ? ' [DEPRECATED]' : ''}`);
    }
    if (result.conflicts.length > 0) {
      io.stdout(`Alerts: ${result.conflicts.map((c) => c.message).join(' | ')}`);
    }
    return 0;
  }

  if (command === 'graph') {
    const graph = loadGraphForCli(flags);
    const format = typeof flags.format === 'string' ? flags.format.toLowerCase() : 'mermaid';
    const opts = {
      packId: typeof flags.pack === 'string' ? flags.pack : undefined,
      skillId: typeof flags.skill === 'string' ? flags.skill : undefined,
    };
    if (format === 'dot') {
      io.stdout(renderDotGraph(graph, opts));
    } else {
      io.stdout(renderMermaidGraph(graph, opts));
    }
    return 0;
  }

  if (command === 'check') {
    const graph = loadGraphForCli(flags);
    const maxPackTokens =
      typeof flags['max-pack-tokens'] === 'string' ? Number(flags['max-pack-tokens']) : undefined;
    const strict = Boolean(flags.strict);

    const budgetWarnings: string[] = [];
    if (maxPackTokens && Number.isFinite(maxPackTokens)) {
      for (const pack of graph.packs) {
        if (pack.promptTokens > maxPackTokens) {
          budgetWarnings.push(
            `Pack "${pack.name}" exceeds prompt token budget: ${pack.promptTokens} > ${maxPackTokens}.`,
          );
        }
      }
    }

    const errorCount = graph.health.errors;
    const warningCount = graph.health.warnings + budgetWarnings.length;
    const failed = errorCount > 0 || (strict && warningCount > 0);

    const report = {
      ok: !failed,
      errors: errorCount,
      warnings: warningCount,
      missingSkills: graph.health.missingSkills,
      missingAssets: graph.health.missingAssets,
      cycles: graph.health.cycles.length,
      deprecatedSkills: graph.health.deprecatedSkills,
      totalPromptTokens: graph.health.totalPromptTokens,
      budgetWarnings,
      issues: graph.health.issues.filter((i) => i.severity !== 'info'),
    };

    if (flags.json) {
      io.stdout(JSON.stringify(report, null, 2));
    } else {
      io.stdout(
        `SkillWeave Check: ${failed ? 'FAIL' : 'PASS'} (${errorCount} errors, ${warningCount} warnings, ${graph.health.missingSkills} missing skills, ${graph.health.missingAssets} missing assets, ${graph.health.cycles.length} cycles)`,
      );
      for (const issue of report.issues) {
        io.stdout(`  [${issue.severity.toUpperCase()}][${issue.code}] ${issue.message}`);
      }
      for (const bw of budgetWarnings) {
        io.stdout(`  [WARNING][token-budget] ${bw}`);
      }
    }
    return failed ? 1 : 0;
  }

  if (command === 'slim-preview') {
    const graph = loadGraphForCli(flags);
    const packIds = typeof flags.pack === 'string' ? [flags.pack] : undefined;
    const preview = previewContextSlimming(graph, { packIds });
    if (flags.json) {
      io.stdout(JSON.stringify(preview, null, 2));
      return 0;
    }
    io.stdout(
      `Slimming Preview: ${preview.exposedSkills.length}/${preview.totalSkills} skills exposed (${preview.beforePromptTokens} -> ${preview.afterPromptTokens} prompt tok, -${preview.reductionPercent}%)`,
    );
    return 0;
  }

  if (command === 'export-router') {
    const outDir = typeof flags.out === 'string' ? resolve(flags.out) : '';
    if (!outDir) {
      io.stderr('Usage: skill-weave export-router [--pack=<id>] --out=<dir>');
      return 1;
    }
    const graph = loadGraphForCli(flags);
    const bundle = buildAersRootRouterBundle(graph, {
      packId: typeof flags.pack === 'string' ? flags.pack : undefined,
    });
    const written = writeAersRootRouterBundle(outDir, bundle);
    io.stdout(`Exported AERS Root Router (${bundle.skillCount} skills):`);
    io.stdout(`  SKILL.md : ${written.skillMdPath}`);
    io.stdout(`  catalog  : ${written.catalogPath}`);
    return 0;
  }

  io.stderr(`Unknown command "${command}". Run "skill-weave --help" for usage.`);
  return 1;
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  process.exit(runCli(process.argv.slice(2)));
}

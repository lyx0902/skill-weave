import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SKILL_WEAVE_VERSION } from '@skill-weave/core';
import { z } from 'zod';
import type { SkillGraphService } from './graph-service.js';
import type { ServerRuntimeConfig } from './paths.js';

export const APP_RESOURCE_URI = 'ui://skill-weave/app.html';
export const APP_RESOURCE_MIME = 'text/html;profile=mcp-app';

export function registerModelTools(
  server: McpServer,
  config: ServerRuntimeConfig,
  graphService: SkillGraphService,
): void {
  // 1. Dual-entrypoint interactive workbench
  server.registerTool(
    'open_skill_hub',
    {
      title: 'SkillWeave',
      description:
        'Open the SkillWeave interactive Skill graph workbench to browse Skill packs, inspect Pipeline hierarchies and dependencies, diagnose missing assets, and launch parameterized workflows.',
      inputSchema: {
        packId: z.string().optional().describe('Optional Skill pack ID to focus when opening SkillWeave.'),
        skillName: z.string().optional().describe('Optional Skill name/ID to focus when opening SkillWeave.'),
      },
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
        },
        'ui/resourceUri': APP_RESOURCE_URI,
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'SkillWeave' },
            { type: 'global', title: 'SkillWeave' },
          ],
        },
      },
    },
    async (args) => {
      const packId = args?.packId ?? null;
      const skillName = args?.skillName ?? null;
      const openedAt = new Date().toISOString();

      const structuredContent = {
        status: 'ready',
        version: SKILL_WEAVE_VERSION,
        openedAt,
        focus: {
          packId,
          skillName,
        },
        runtime: {
          platform: process.platform,
          nodeVersion: process.version,
          appHtmlSource: config.appHtmlSource,
        },
      };

      const focusLabel = skillName
        ? ` focusing on skill "${skillName}"`
        : packId
          ? ` focusing on pack "${packId}"`
          : '';

      return {
        content: [
          {
            type: 'text',
            text: `Opened SkillWeave workbench (v${SKILL_WEAVE_VERSION})${focusLabel}.`,
          },
        ],
        structuredContent,
      };
    },
  );

  // 2. Typed Skill Graph Search (SkillDAG: matches + prerequisites + stageContext + conflicts)
  server.registerTool(
    'search_skill_graph',
    {
      title: 'Search Skill Graph',
      description:
        'Search installed Skills via the typed SkillWeave graph. Returns ranked matches with file paths, prerequisite dependencies, parent pipeline stage context, and deprecation/conflict alerts so you can load only 1–2 relevant SKILL.md files on demand.',
      inputSchema: {
        query: z.string().min(1).describe('Task keywords, domain, or skill name (English or Chinese).'),
        packId: z.string().optional().describe('Optional pack ID filter (e.g. "aris", "claudekit", "builtin").'),
        limit: z.number().int().min(1).max(20).optional().describe('Maximum matches to return (default 5).'),
      },
    },
    async (args) => {
      const result = await graphService.searchGraphHybrid(args.query, {
        packId: args.packId,
        limit: args.limit ?? 5,
      });

      const lines: string[] = [];
      if (result.matches.length === 0) {
        lines.push(`No matching skills found for "${args.query}".`);
      } else {
        lines.push(
          `Top ${result.matches.length} SkillGraph match(es) for "${args.query}" (${result.hybridMode}):`,
        );
        for (const m of result.matches) {
          const depFlag = m.deprecated
            ? ` [DEPRECATED${m.supersededBy ? ` -> /${m.supersededBy}` : ''}]`
            : '';
          const vaultFlag = m.vaulted ? ' [VAULTED — use load_skill_body]' : '';
          lines.push(
            `- ${m.skillId} (${m.role}, pack=${m.packId}, score=${m.score})${depFlag}${vaultFlag}: ${m.filePath ?? 'no path'}`,
          );
        }
      }
      if (result.prerequisites.length > 0) {
        const missingCount = result.prerequisites.filter((p) => p.missing).length;
        lines.push(
          `Prerequisites (${result.prerequisites.length}, ${missingCount} missing): ` +
            result.prerequisites
              .slice(0, 10)
              .map((p) => `${p.from}->${p.requires}${p.missing ? '[MISSING]' : ''}`)
              .join(', '),
        );
      }
      if (result.conflicts.length > 0) {
        lines.push(`Alerts/Conflicts: ${result.conflicts.map((c) => c.message).join(' | ')}`);
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    },
  );

  // 3. Structured Pipeline Topology Resolver + Workspace Artifact Gate Check
  server.registerTool(
    'resolve_skill_pipeline',
    {
      title: 'Resolve Skill Pipeline',
      description:
        'Resolve a Skill or multi-stage Pipeline into ordered stages, upstream/downstream dependencies, artifact contracts, parameters, and live disk artifact status (identifying which stage to resume from when workspaceRoot is available).',
      inputSchema: {
        skillName: z.string().min(1).describe('Skill or Pipeline name/ID (e.g. "paper-writing", "design").'),
        workspaceRoot: z
          .string()
          .optional()
          .describe('Optional project root path to check disk artifacts and recommend a resume stage.'),
      },
    },
    async (args) => {
      const resolved = graphService.resolvePipeline(args.skillName, args.workspaceRoot);
      if (!resolved) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Skill "${args.skillName}" was not found in the local Skill graph.` }],
        };
      }

      const lines = [
        `Skill: ${resolved.skillId} (${resolved.role}, pack=${resolved.packId})${resolved.vaulted ? ' [VAULTED]' : ''}`,
        `Path: ${resolved.filePath ?? 'N/A'}`,
      ];
      if (resolved.deprecated) {
        lines.push(
          `Warning: DEPRECATED${resolved.supersededBy ? ` — superseded by /${resolved.supersededBy}` : ''}`,
        );
      }
      if (resolved.stages.length > 0) {
        lines.push(
          `Stages (${resolved.stages.length}): ` +
            resolved.stages
              .map((s) => `${s.order}. ${s.title}${s.skills.length ? ` [${s.skills.join(', ')}]` : ''}`)
              .join(' ; '),
        );
      }
      if (resolved.downstream.length > 0) {
        lines.push(
          `Downstream (${resolved.downstream.length}): ` +
            resolved.downstream
              .slice(0, 15)
              .map((d) => `${d.kind}->${d.skillId}${d.missing ? '[MISSING]' : d.vaulted ? '[VAULTED]' : ''}`)
              .join(', '),
        );
      }
      if (resolved.missingDependencies.length > 0) {
        lines.push(`Missing dependencies: ${resolved.missingDependencies.join(', ')}`);
      }
      if (resolved.workspaceCheck) {
        const wc = resolved.workspaceCheck;
        if (wc.artifacts.length > 0) {
          lines.push(
            `Disk Artifacts (${wc.workspaceRoot}): ` +
              wc.artifacts.map((a) => `${a.path}[${a.exists ? 'EXISTS' : 'MISSING'}]`).join(', '),
          );
        }
        if (wc.recommendedResumeStage) {
          lines.push(
            `Recommended Resume Stage: #${wc.recommendedResumeStage.order} ${wc.recommendedResumeStage.title}` +
              (wc.completedStages.length > 0 ? ` (skip completed stages: ${wc.completedStages.join(', ')})` : ''),
          );
        }
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: resolved as unknown as Record<string, unknown>,
      };
    },
  );

  // 4. On-Demand Skill Body Loader (works seamlessly for both active and physically Vaulted skills)
  server.registerTool(
    'load_skill_body',
    {
      title: 'Load Skill Body',
      description:
        'Load the SKILL.md instructions of a specific Skill (including skills physically isolated inside SkillWeave Vault). Pass optional `section` heading keyword to load only that section and save context tokens.',
      inputSchema: {
        skillId: z.string().min(1).describe('Skill ID or name (e.g. "paper-poster-html", "ui-styling").'),
        section: z
          .string()
          .optional()
          .describe('Optional Markdown heading keyword to extract only a specific section.'),
      },
    },
    async (args) => {
      try {
        const loaded = graphService.loadSkillBody(args.skillId, args.section);
        const header = [
          `# Loaded Skill: ${loaded.skillId} (pack=${loaded.packId}${loaded.vaulted ? ', vaulted=true' : ''})`,
          `Path: ${loaded.filePath}`,
          loaded.sectionMatched ? `Section: ${loaded.sectionMatched}` : undefined,
          '',
        ]
          .filter((x) => x !== undefined)
          .join('\n');

        return {
          content: [{ type: 'text', text: `${header}${loaded.markdown}` }],
          structuredContent: loaded as unknown as Record<string, unknown>,
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    },
  );

  // 5. Semi-Automatic SkillDAG Edge Proposal Queue (validated against cycles/contradictions; awaits human approval)
  server.registerTool(
    'propose_skill_edge',
    {
      title: 'Propose Skill Edge',
      description:
        'Propose a newly discovered dependency, sequence, or conflict edge between two Skills during execution. Proposals are validated against cycles/contradictions and queued for human approval in SkillWeave without modifying overlay.json directly.',
      inputSchema: {
        source: z.string().min(1).describe('Source skill ID.'),
        target: z.string().min(1).describe('Target skill ID.'),
        kind: z
          .enum(['sequence', 'branch', 'route', 'requires', 'calls', 'artifact_flow', 'supersedes', 'conflicts_with', 'similar_to'])
          .describe('Typed edge kind.'),
        reason: z.string().min(3).describe('Concise explanation of why this relationship was discovered.'),
        label: z.string().optional().describe('Optional short edge label.'),
        artifact: z.string().optional().describe('Optional handoff artifact filename (e.g. "MASTER.md").'),
      },
    },
    async (args) => {
      const res = graphService.proposeEdge({
        source: args.source,
        target: args.target,
        kind: args.kind,
        reason: args.reason,
        label: args.label,
        artifact: args.artifact,
      });

      if (!res.ok) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Edge proposal rejected by SkillDAG invariant check: ${(res.validationErrors ?? []).join('; ')}`,
            },
          ],
          structuredContent: res as unknown as Record<string, unknown>,
        };
      }

      const msg = res.duplicate
        ? `Proposal ${args.source} --${args.kind}--> ${args.target} is already pending user approval (${res.pendingCount} pending).`
        : `Queued edge proposal "${args.source} --${args.kind}--> ${args.target}" for user approval in SkillWeave (${res.pendingCount} pending).`;

      return {
        content: [{ type: 'text', text: msg }],
        structuredContent: res as unknown as Record<string, unknown>,
      };
    },
  );
}

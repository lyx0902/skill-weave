import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SKILL_WEAVE_VERSION } from '@skill-weave/core';
import { z } from 'zod';
import type { SkillGraphService } from './graph-service.js';
import type { ServerRuntimeConfig } from './paths.js';

const APP_ONLY_META = {
  ui: {
    visibility: ['app'],
  },
};

const edgeKindEnum = z.enum([
  'sequence',
  'branch',
  'route',
  'requires',
  'calls',
  'artifact_flow',
  'supersedes',
  'conflicts_with',
  'similar_to',
  'manual',
]);

export function registerAppTools(
  server: McpServer,
  config: ServerRuntimeConfig,
  graphService: SkillGraphService,
): void {
  // 1. Connectivity diagnostic
  server.registerTool(
    'app_ping',
    {
      title: 'SkillWeave App Ping',
      description: 'App-only diagnostic round-trip tool for verifying MCP App ↔ Server connectivity.',
      inputSchema: {
        echo: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const structuredContent = {
        ok: true,
        echo: args?.echo ?? 'pong',
        serverVersion: SKILL_WEAVE_VERSION,
        timestamp: new Date().toISOString(),
        platform: process.platform,
        nodeVersion: process.version,
        appHtmlSource: config.appHtmlSource,
        appHtmlPath: config.appHtmlPath,
        dataDir: config.dataDir,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
        structuredContent,
      };
    },
  );

  // 2. Full compact graph scan (with merged overlay + workspace runtime state)
  server.registerTool(
    'app_scan_graph',
    {
      title: 'Scan Skill Graph',
      description: 'App-only tool: scan local Skill sources and return compact Pack/Node/Edge/Health/Overlay/RunState JSON.',
      inputSchema: {
        workspaceRoot: z.string().optional(),
        forceRefresh: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const compact = graphService.getCompactGraph({
        workspaceRoot: args?.workspaceRoot,
        forceRefresh: args?.forceRefresh,
      });
      return {
        content: [
          {
            type: 'text',
            text: `Scanned ${compact.nodes.length} nodes across ${compact.packs.length} packs in ${compact.scanDurationMs}ms.`,
          },
        ],
        structuredContent: compact as unknown as Record<string, unknown>,
      };
    },
  );

  // 3. On-demand Skill detail & internal assets with validated file:/// URIs
  server.registerTool(
    'app_read_skill_detail',
    {
      title: 'Read Skill Detail',
      description: 'App-only tool: read SKILL.md content, internal assets, health issues, and file:/// URIs.',
      inputSchema: {
        skillId: z.string().min(1),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const detail = graphService.readSkillDetail(args.skillId);
      return {
        content: [{ type: 'text', text: `Loaded detail for skill "${detail.skillId}".` }],
        structuredContent: detail as unknown as Record<string, unknown>,
      };
    },
  );

  // 4. Validated Append-Only Overlay, Weave Templates, and Presets persistence
  server.registerTool(
    'app_save_overlay',
    {
      title: 'Save Skill Overlay',
      description:
        'App-only tool: persist validated pack overrides, typed edges (with acyclicity & non-contradiction checks), hidden skills, Weave templates, run presets, undo, or reset into PLUGIN_DATA.',
      inputSchema: {
        packOverrides: z.record(z.string(), z.string()).optional(),
        addEdge: z
          .object({
            source: z.string().min(1),
            target: z.string().min(1),
            kind: edgeKindEnum,
            label: z.string().optional(),
            provenance: z.enum(['manual', 'llm-inferred']).optional(),
          })
          .optional(),
        removeEdgeId: z.string().optional(),
        hiddenSkills: z.array(z.string()).optional(),
        upsertWeave: z
          .object({
            id: z.string().min(1),
            name: z.string().min(1),
            description: z.string().default(''),
            version: z.string().default('1.0.0'),
            createdAt: z.string(),
            updatedAt: z.string(),
            steps: z.array(
              z.object({
                id: z.string().min(1),
                skillId: z.string().min(1),
                order: z.number(),
                parallelGroup: z.string().optional(),
                artifactOutput: z.string().optional(),
                checkpoint: z.boolean().optional(),
                instructions: z.string().optional(),
                paramOverrides: z
                  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
                  .optional(),
              }),
            ),
          })
          .optional(),
        deleteWeaveId: z.string().optional(),
        upsertPreset: z
          .object({
            id: z.string().min(1),
            name: z.string().min(1),
            skillId: z.string().min(1),
            taskInput: z.string().optional(),
            startStageId: z.string().optional(),
            stageGated: z.boolean().default(true),
            paramValues: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
            createdAt: z.string(),
            updatedAt: z.string(),
          })
          .optional(),
        deletePresetId: z.string().optional(),
        undo: z.boolean().optional(),
        reset: z.boolean().optional(),
        note: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const result = graphService.saveOverlay({
        packOverrides: args?.packOverrides,
        addEdge: args?.addEdge,
        removeEdgeId: args?.removeEdgeId,
        hiddenSkills: args?.hiddenSkills,
        upsertWeave: args?.upsertWeave,
        deleteWeaveId: args?.deleteWeaveId,
        upsertPreset: args?.upsertPreset,
        deletePresetId: args?.deletePresetId,
        undo: args?.undo,
        reset: args?.reset,
        note: args?.note,
      });

      return {
        content: [
          {
            type: 'text',
            text: result.ok
              ? `Saved overlay (${result.overlay.operations.length} ops in log).`
              : `Overlay rejected: ${(result.validationErrors ?? []).join('; ')}`,
          },
        ],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    },
  );

  // 5. Stage-gated invocation, Weave Template launch, & Subgraph-Local Resume builder
  server.registerTool(
    'app_build_invocation',
    {
      title: 'Build Skill Invocation',
      description:
        'App-only tool: validate parameters and build stage-gated command, Weave template orchestration prompt, or GraSP subgraph-local resume prompt.',
      inputSchema: {
        skillId: z.string().min(1),
        taskInput: z.string().optional(),
        startStageId: z.string().optional(),
        resumeFromSkillId: z.string().optional(),
        weaveTemplateId: z.string().optional(),
        paramValues: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
          .optional(),
        stageGated: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const built = graphService.buildInvocation({
        skillId: args.skillId,
        taskInput: args.taskInput,
        startStageId: args.startStageId,
        resumeFromSkillId: args.resumeFromSkillId,
        weaveTemplateId: args.weaveTemplateId,
        paramValues: args.paramValues,
        stageGated: args.stageGated,
      });

      return {
        content: [{ type: 'text', text: built.command }],
        structuredContent: built as unknown as Record<string, unknown>,
      };
    },
  );

  // 6. Workspace runtime state reader (M4 T4.3)
  server.registerTool(
    'app_read_run_state',
    {
      title: 'Read Workspace Run State',
      description: 'App-only tool: inspect workspace ARIS/Patent/Paper-Talk run state files and disk artifacts.',
      inputSchema: {
        workspaceRoot: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const state = graphService.readRunState(args?.workspaceRoot);
      return {
        content: [
          {
            type: 'text',
            text: state
              ? `Detected ${Object.keys(state.nodeStates).length} stage states via [${state.adaptersMatched.join(', ')}].`
              : 'No workspace run state detected.',
          },
        ],
        structuredContent: (state ?? { nodeStates: {}, adaptersMatched: [], verifiedArtifacts: [] }) as unknown as Record<
          string,
          unknown
        >,
      };
    },
  );

  // 7. Dual-mode Context Slimming, Physical Vault Isolation & AERS Root Router export
  server.registerTool(
    'app_context_slim',
    {
      title: 'Context Slimming & Vault Isolation',
      description:
        'App-only tool: preview/apply/restore workspace skills.json, physically isolate/restore global L2 skills in SkillWeave Vault, or export an AERS-style Root Router bundle.',
      inputSchema: {
        action: z.enum([
          'preview',
          'apply',
          'restore',
          'export-router',
          'vault-isolate',
          'vault-restore',
          'vault-status',
        ]),
        packIds: z.array(z.string()).optional(),
        workspaceRoot: z.string().optional(),
        keepWorkflows: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const res = graphService.contextSlimming({
        action: args.action,
        packIds: args.packIds,
        workspaceRoot: args.workspaceRoot,
        keepWorkflows: args.keepWorkflows,
      });
      return {
        content: [{ type: 'text', text: `Context slimming action "${args.action}" completed.` }],
        structuredContent: res as unknown as Record<string, unknown>,
      };
    },
  );

  // 8. Standardized Manifest IO & On-demand AI Semantic Proposals
  server.registerTool(
    'app_manifest_and_ai',
    {
      title: 'Manifest IO & AI Clustering',
      description:
        'App-only tool: export/import skill-pack.json manifests, generate Standalone AI clustering prompt, or import validated AI proposals.',
      inputSchema: {
        action: z.enum(['export-manifest', 'import-manifest', 'ai-prompt', 'import-ai-proposals']),
        packId: z.string().optional(),
        payloadJson: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const res = graphService.manifestAndAi({
        action: args.action,
        packId: args.packId,
        payloadJson: args.payloadJson,
      });
      return {
        content: [{ type: 'text', text: `Action "${args.action}" completed.` }],
        structuredContent: res as unknown as Record<string, unknown>,
      };
    },
  );

  // 9. Human-in-the-loop Pending Edge Proposals Queue
  server.registerTool(
    'app_manage_proposals',
    {
      title: 'Manage Pending Edge Proposals',
      description:
        'App-only tool: list, approve (commit into overlay.json), or reject agent-proposed Skill edges.',
      inputSchema: {
        action: z.enum(['list', 'approve', 'reject']),
        proposalId: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const res = graphService.manageProposals({
        action: args.action,
        proposalId: args.proposalId,
      });
      return {
        content: [{ type: 'text', text: `Proposal action "${args.action}" completed.` }],
        structuredContent: res as unknown as Record<string, unknown>,
      };
    },
  );
}

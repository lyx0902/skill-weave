import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  applyOverlayToGraph,
  applyVaultIsolation,
  applyWorkspaceSlimmingPreset,
  buildAersRootRouterBundle,
  buildPipelineInvocation,
  buildSemanticClusteringPrompt,
  buildSkillGraph,
  buildSubgraphResumeInvocation,
  buildWeaveInvocation,
  computeAffectedSubgraph,
  exportSkillPackManifest,
  parseAndValidateAiProposals,
  parseSkillPackManifest,
  previewContextSlimming,
  querySkillGraph,
  querySkillGraphHybrid,
  readAliasesDocument,
  readVaultManifest,
  readWorkspaceRunState,
  restoreVaultSkills,
  restoreWorkspaceFullMode,
  SkillParseCache,
  validateProposedEdge,
  type BuildInvocationInput,
  type BuiltInvocation,
  type EdgeKind,
  type GraphQueryResult,
  type PendingEdgeProposal,
  type PipelineWorkspaceArtifactCheck,
  type QueryGraphOptions,
  type RunPreset,
  type SkillGraphSnapshot,
  type SkillHealthIssue,
  type SkillNode,
  type SkillOverlayDocument,
  type WeaveTemplate,
  type WorkspaceRunState,
} from '@skill-weave/core';
import { assertPathWithinAllowedRoots, toFileUri, type ServerRuntimeConfig } from './paths.js';
import {
  addPendingProposal,
  commitOverlayMutation,
  readOverlay,
  readPendingProposals,
  removePendingProposal,
  type OverlayMutationRequest,
} from './store.js';

export interface CompactGraphPayload {
  version: string;
  generatedAt: string;
  scanDurationMs: number;
  workspaceRoot: string | null;
  packs: SkillGraphSnapshot['packs'];
  nodes: Array<
    Omit<SkillNode, 'sharedRefs' | 'headings'> & {
      fileUri?: string;
      headingCount: number;
    }
  >;
  edges: SkillGraphSnapshot['edges'];
  health: SkillGraphSnapshot['health'];
  overlay: {
    packOverrides: Record<string, string>;
    addedEdges: SkillOverlayDocument['addedEdges'];
    removedEdgeIds: string[];
    hiddenSkills: string[];
    weaveTemplates: WeaveTemplate[];
    presets: RunPreset[];
    operationCount: number;
    updatedAt: string;
  };
  runState: WorkspaceRunState | null;
  vaultedCount: number;
  pendingProposals: PendingEdgeProposal[];
}

export interface SkillDetailPayload {
  skillId: string;
  name: string;
  description: string;
  role: SkillNode['role'];
  scope: SkillNode['scope'];
  sourceLabel: string;
  packId: string;
  filePath?: string;
  fileUri?: string;
  dirPath?: string;
  author?: string;
  version?: string;
  license?: string;
  argumentHint?: string;
  compatibility?: string;
  deprecated?: boolean;
  supersededBy?: string;
  tokens: SkillNode['tokens'];
  stages: SkillNode['stages'];
  parameters: SkillNode['parameters'];
  artifacts: SkillNode['artifacts'];
  headings: SkillNode['headings'];
  internalRoutes: Array<
    SkillNode['internalRoutes'][number] & {
      fileUri?: string;
    }
  >;
  assets: Array<{
    category: 'references' | 'scripts' | 'templates' | 'data' | 'docs';
    relativePath: string;
    filePath: string;
    fileUri: string;
    exists: boolean;
  }>;
  healthIssues: SkillHealthIssue[];
  markdown: string;
  markdownTruncated: boolean;
}

const MAX_MARKDOWN_BYTES = 180_000;

export class SkillGraphService {
  private readonly cache = new SkillParseCache();
  private lastSnapshot: SkillGraphSnapshot | null = null;
  private lastWorkspaceRoot: string | undefined;
  private allowedRoots = new Set<string>();

  constructor(private readonly config: ServerRuntimeConfig) {
    this.lastWorkspaceRoot = config.defaultWorkspaceRoot;
  }

  getGraph(options?: { workspaceRoot?: string; forceRefresh?: boolean }): SkillGraphSnapshot {
    const workspaceRoot = options?.workspaceRoot ?? this.lastWorkspaceRoot;
    if (options?.workspaceRoot) {
      this.lastWorkspaceRoot = options.workspaceRoot;
    }

    const overlay = readOverlay(this.config.dataDir);
    const baseConfig = this.config.scanConfigOverride ?? {
      workspaceRoot,
      includeDefaults: true,
    };

    const vaultDir = this.config.scanConfigOverride?.vaultDir ?? join(this.config.dataDir, 'vault');
    const baseSnapshot = buildSkillGraph(
      {
        ...baseConfig,
        workspaceRoot: options?.workspaceRoot ?? baseConfig.workspaceRoot,
        forceRefresh: options?.forceRefresh ?? false,
        vaultDir,
        packOverrides: {
          ...(baseConfig.packOverrides ?? {}),
          ...overlay.packOverrides,
        },
      },
      this.cache,
    );

    const snapshot = applyOverlayToGraph(baseSnapshot, overlay);

    this.lastSnapshot = snapshot;
    this.allowedRoots = new Set<string>();
    this.allowedRoots.add(resolve(vaultDir));
    for (const node of snapshot.nodes) {
      if (node.dirPath) {
        this.allowedRoots.add(resolve(node.dirPath));
      } else if (node.filePath) {
        this.allowedRoots.add(resolve(dirname(node.filePath)));
      }
    }

    return snapshot;
  }

  private ensureSnapshot(): SkillGraphSnapshot {
    return this.lastSnapshot ?? this.getGraph();
  }

  readRunState(workspaceRoot?: string): WorkspaceRunState | null {
    const targetRoot = workspaceRoot ?? this.lastWorkspaceRoot ?? process.cwd();
    if (!targetRoot || !existsSync(targetRoot)) return null;
    const snapshot = this.ensureSnapshot();
    return readWorkspaceRunState(targetRoot, snapshot);
  }

  getCompactGraph(options?: { workspaceRoot?: string; forceRefresh?: boolean }): CompactGraphPayload {
    const snapshot = this.getGraph(options);
    const overlay = readOverlay(this.config.dataDir);
    const runState = this.readRunState(options?.workspaceRoot);

    const nodes = snapshot.nodes.map((node) => {
      const { sharedRefs: _sharedRefs, headings, ...rest } = node;
      return {
        ...rest,
        description:
          rest.description.length > 240 ? `${rest.description.slice(0, 237)}...` : rest.description,
        parameters: rest.parameters.map((p) => ({
          ...p,
          description:
            p.description.length > 120 ? `${p.description.slice(0, 117)}...` : p.description,
        })),
        assets: {
          references: rest.assets.references.slice(0, 12),
          scripts: rest.assets.scripts.slice(0, 12),
          templates: rest.assets.templates.slice(0, 12),
          data: rest.assets.data.slice(0, 8),
          docs: rest.assets.docs.slice(0, 8),
        },
        fileUri: rest.filePath ? toFileUri(rest.filePath) : undefined,
        headingCount: headings.length,
      };
    });

    return {
      version: snapshot.version,
      generatedAt: snapshot.generatedAt,
      scanDurationMs: snapshot.scanDurationMs,
      workspaceRoot: this.lastWorkspaceRoot ?? process.cwd(),
      packs: snapshot.packs,
      nodes,
      edges: snapshot.edges,
      health: snapshot.health,
      overlay: {
        packOverrides: overlay.packOverrides,
        addedEdges: overlay.addedEdges,
        removedEdgeIds: overlay.removedEdgeIds,
        hiddenSkills: overlay.hiddenSkills,
        weaveTemplates: overlay.weaveTemplates,
        presets: overlay.presets,
        operationCount: overlay.operations.length,
        updatedAt: overlay.updatedAt,
      },
      runState,
      vaultedCount: Object.keys(readVaultManifest(this.config.dataDir).entries).length,
      pendingProposals: readPendingProposals(this.config.dataDir),
    };
  }

  readSkillDetail(skillId: string): SkillDetailPayload {
    const snapshot = this.ensureSnapshot();
    const node = snapshot.nodes.find((n) => n.id === skillId || n.name === skillId);
    if (!node) {
      throw new Error(`Skill "${skillId}" not found in current graph.`);
    }

    let markdown = '';
    let markdownTruncated = false;
    let fileUri: string | undefined;

    if (node.filePath) {
      const safePath = assertPathWithinAllowedRoots(node.filePath, this.allowedRoots);
      fileUri = toFileUri(safePath);
      if (existsSync(safePath)) {
        const raw = readFileSync(safePath, 'utf8');
        if (Buffer.byteLength(raw, 'utf8') > MAX_MARKDOWN_BYTES) {
          markdown = `${raw.slice(0, MAX_MARKDOWN_BYTES)}\n\n<!-- Truncated by SkillWeave -->`;
          markdownTruncated = true;
        } else {
          markdown = raw;
        }
      }
    }

    const internalRoutes = node.internalRoutes.map((route) => {
      let routeUri: string | undefined;
      if (node.dirPath && route.exists) {
        try {
          const safe = assertPathWithinAllowedRoots(
            resolve(node.dirPath, route.targetPath),
            this.allowedRoots,
          );
          routeUri = toFileUri(safe);
        } catch {
          routeUri = undefined;
        }
      }
      return { ...route, fileUri: routeUri };
    });

    const assets: SkillDetailPayload['assets'] = [];
    if (node.dirPath) {
      const categories: Array<'references' | 'scripts' | 'templates' | 'data' | 'docs'> = [
        'references',
        'scripts',
        'templates',
        'data',
        'docs',
      ];
      for (const category of categories) {
        for (const relPath of node.assets[category]) {
          try {
            const safe = assertPathWithinAllowedRoots(resolve(node.dirPath, relPath), this.allowedRoots);
            assets.push({
              category,
              relativePath: relPath,
              filePath: safe,
              fileUri: toFileUri(safe),
              exists: existsSync(safe),
            });
          } catch {
            // Skip any path escaping skill root
          }
        }
      }
    }

    const healthIssues = snapshot.health.issues.filter(
      (issue) => issue.skillId === node.id || issue.target === node.id,
    );

    return {
      skillId: node.id,
      name: node.name,
      description: node.description,
      role: node.role,
      scope: node.scope,
      sourceLabel: node.sourceLabel,
      packId: node.packId,
      filePath: node.filePath,
      fileUri,
      dirPath: node.dirPath,
      author: node.author,
      version: node.version,
      license: node.license,
      argumentHint: node.argumentHint,
      compatibility: node.compatibility,
      deprecated: node.deprecated,
      supersededBy: node.supersededBy,
      tokens: node.tokens,
      stages: node.stages,
      parameters: node.parameters,
      artifacts: node.artifacts,
      headings: node.headings,
      internalRoutes,
      assets,
      healthIssues,
      markdown,
      markdownTruncated,
    };
  }

  saveOverlay(req: OverlayMutationRequest): {
    ok: boolean;
    validationErrors?: string[];
    overlay: SkillOverlayDocument;
    graph: CompactGraphPayload;
  } {
    const snapshot = this.ensureSnapshot();

    // SkillDAG Propose-then-Commit invariant check before writing any new edge
    if (req.addEdge) {
      const check = validateProposedEdge(snapshot, req.addEdge);
      if (!check.valid) {
        return {
          ok: false,
          validationErrors: check.errors,
          overlay: readOverlay(this.config.dataDir),
          graph: this.getCompactGraph({ forceRefresh: false }),
        };
      }
    }

    const overlay = commitOverlayMutation(this.config.dataDir, req);
    const graph = this.getCompactGraph({ forceRefresh: false });
    return { ok: true, overlay, graph };
  }

  buildInvocation(
    input: BuildInvocationInput & { weaveTemplateId?: string; resumeFromSkillId?: string },
  ): (BuiltInvocation & { fileUri?: string; subgraphPlan?: ReturnType<typeof computeAffectedSubgraph> }) {
    const snapshot = this.ensureSnapshot();

    // 1. Custom Weave Template launch
    if (input.weaveTemplateId) {
      const overlay = readOverlay(this.config.dataDir);
      const tpl = overlay.weaveTemplates.find((t) => t.id === input.weaveTemplateId);
      if (!tpl) {
        return {
          skillId: input.weaveTemplateId,
          valid: false,
          errors: [{ name: 'weaveTemplateId', message: `Weave template "${input.weaveTemplateId}" not found.` }],
          command: '',
          prompt: '',
          contextSummary: '',
          upstreamArtifacts: [],
          activeSubSkills: [],
        };
      }
      const builtWeave = buildWeaveInvocation(snapshot, tpl, input.taskInput);
      return {
        skillId: tpl.id,
        valid: builtWeave.missingSkills.length === 0,
        errors: builtWeave.missingSkills.map((id) => ({
          name: id,
          message: `Weave step skill "${id}" is not installed.`,
        })),
        command: builtWeave.command,
        prompt: builtWeave.prompt,
        contextSummary: builtWeave.contextSummary,
        upstreamArtifacts: [],
        activeSubSkills: tpl.steps.map((s) => ({
          id: s.skillId,
          missing: builtWeave.missingSkills.includes(s.skillId),
        })),
      };
    }

    // 2. GraSP Subgraph-Local Resume
    if (input.resumeFromSkillId) {
      const runState = this.readRunState() ?? undefined;
      const plan = computeAffectedSubgraph(snapshot, input.skillId, input.resumeFromSkillId, runState);
      const resumeBuilt = buildSubgraphResumeInvocation(snapshot, plan, input.taskInput);
      return {
        skillId: input.skillId,
        valid: true,
        errors: [],
        command: resumeBuilt.command,
        prompt: resumeBuilt.prompt,
        contextSummary: resumeBuilt.contextSummary,
        selectedStageTitle: `Subgraph Resume from /${input.resumeFromSkillId}`,
        upstreamArtifacts: [...plan.verifiedUpstreamArtifacts, ...plan.missingUpstreamArtifacts],
        activeSubSkills: plan.affectedNodes.map((id) => ({
          id,
          filePath: snapshot.nodes.find((n) => n.id === id)?.filePath,
          missing: false,
        })),
        subgraphPlan: plan,
      };
    }

    // 3. Standard stage-gated pipeline launch
    const built = buildPipelineInvocation(snapshot, input);
    const node = snapshot.nodes.find((n) => n.id === input.skillId);
    return {
      ...built,
      fileUri: node?.filePath ? toFileUri(node.filePath) : undefined,
    };
  }

  contextSlimming(params: {
    action: 'preview' | 'apply' | 'restore' | 'export-router' | 'vault-isolate' | 'vault-restore' | 'vault-status';
    packIds?: string[];
    workspaceRoot?: string;
    keepWorkflows?: boolean;
  }) {
    const snapshot = this.ensureSnapshot();
    const targetWs = params.workspaceRoot ?? this.lastWorkspaceRoot ?? process.cwd();
    const keepRoles: Array<SkillNode['role']> = params.keepWorkflows
      ? ['macro-pipeline', 'router', 'workflow']
      : ['macro-pipeline', 'router'];

    if (params.action === 'preview') {
      const vaultManifest = readVaultManifest(this.config.dataDir);
      return {
        action: 'preview',
        workspaceRoot: targetWs,
        preview: previewContextSlimming(snapshot, { packIds: params.packIds, keepRoles }),
        vaultedCount: Object.keys(vaultManifest.entries).length,
      };
    }
    if (params.action === 'apply') {
      const preview = previewContextSlimming(snapshot, { packIds: params.packIds, keepRoles });
      const applied = applyWorkspaceSlimmingPreset(targetWs, preview);
      return { action: 'apply', ...applied };
    }
    if (params.action === 'restore') {
      const restored = restoreWorkspaceFullMode(targetWs);
      return { action: 'restore', ...restored };
    }
    if (params.action === 'vault-status') {
      const manifest = readVaultManifest(this.config.dataDir);
      return {
        action: 'vault-status',
        vaultedCount: Object.keys(manifest.entries).length,
        entries: Object.values(manifest.entries),
      };
    }
    if (params.action === 'vault-isolate') {
      const preview = previewContextSlimming(snapshot, { packIds: params.packIds, keepRoles });
      const result = applyVaultIsolation(this.config.dataDir, snapshot, preview);
      const graph = this.getCompactGraph({ forceRefresh: true });
      return { action: 'vault-isolate', ...result, graph };
    }
    if (params.action === 'vault-restore') {
      const packId = params.packIds && params.packIds.length === 1 ? params.packIds[0] : undefined;
      const result = restoreVaultSkills(this.config.dataDir, packId ? { packId } : undefined);
      const graph = this.getCompactGraph({ forceRefresh: true });
      return { action: 'vault-restore', ...result, graph };
    }
    const packId = params.packIds?.[0];
    const bundle = buildAersRootRouterBundle(snapshot, { packId });
    return { action: 'export-router', bundle };
  }

  manifestAndAi(params: {
    action: 'export-manifest' | 'import-manifest' | 'ai-prompt' | 'import-ai-proposals';
    packId?: string;
    payloadJson?: string;
  }) {
    const snapshot = this.ensureSnapshot();
    const overlay = readOverlay(this.config.dataDir);

    if (params.action === 'export-manifest') {
      const packId = params.packId || snapshot.packs[0]?.id || 'standalone';
      const manifest = exportSkillPackManifest(snapshot, packId, overlay.weaveTemplates);
      return { action: 'export-manifest', manifest, json: JSON.stringify(manifest, null, 2) };
    }

    if (params.action === 'import-manifest') {
      if (!params.payloadJson) throw new Error('payloadJson is required for import-manifest.');
      const plan = parseSkillPackManifest(params.payloadJson);
      const validEdges = plan.addedEdges.filter((e) => validateProposedEdge(snapshot, e).valid);
      const saved = this.saveOverlay({
        importManifest: {
          packOverrides: plan.packOverrides,
          addedEdges: validEdges,
          weaveTemplates: plan.weaveTemplates,
        },
        note: `Imported pack manifest "${plan.manifest.pack.name}"`,
      });
      return {
        action: 'import-manifest',
        importedPack: plan.manifest.pack.name,
        importedSkills: Object.keys(plan.packOverrides).length,
        importedEdges: validEdges.length,
        graph: saved.graph,
      };
    }

    if (params.action === 'ai-prompt') {
      const promptBundle = buildSemanticClusteringPrompt(snapshot, {
        packId: params.packId ?? 'standalone',
      });
      return { action: 'ai-prompt', ...promptBundle };
    }

    if (!params.payloadJson) throw new Error('payloadJson is required for import-ai-proposals.');
    const validated = parseAndValidateAiProposals(params.payloadJson, snapshot);
    const saved = this.saveOverlay({
      importManifest: {
        packOverrides: validated.packOverrides,
        addedEdges: validated.acceptedEdges,
        weaveTemplates: [],
      },
      provenance: 'llm-inferred',
      note: 'Imported validated AI semantic proposals',
    });
    return {
      action: 'import-ai-proposals',
      acceptedPackOverrides: Object.keys(validated.packOverrides).length,
      acceptedEdges: validated.acceptedEdges.length,
      rejectedEdges: validated.rejectedEdges,
      graph: saved.graph,
    };
  }

  searchGraph(query: string, options?: QueryGraphOptions): GraphQueryResult {
    const snapshot = this.ensureSnapshot();
    const aliases = readAliasesDocument(this.config.dataDir).aliases;
    return querySkillGraph(snapshot, query, { aliases, ...options });
  }

  async searchGraphHybrid(query: string, options?: QueryGraphOptions) {
    const snapshot = this.ensureSnapshot();
    const aliases = readAliasesDocument(this.config.dataDir).aliases;
    return querySkillGraphHybrid(snapshot, query, {
      aliases,
      dataDir: this.config.dataDir,
      workspaceRoot: this.lastWorkspaceRoot,
      ...options,
    });
  }

  /**
   * Load full SKILL.md body (or a specific Markdown heading section) from active or vaulted skill roots.
   */
  loadSkillBody(skillId: string, section?: string): {
    skillId: string;
    name: string;
    packId: string;
    vaulted: boolean;
    filePath: string;
    sectionMatched?: string;
    markdown: string;
    truncated: boolean;
  } {
    const snapshot = this.ensureSnapshot();
    const normalized = skillId.trim().toLowerCase().replace(/^\/+/, '');
    const node = snapshot.nodes.find((n) => n.id === normalized || n.name.toLowerCase() === normalized);
    if (!node || !node.filePath || node.role === 'ghost-missing') {
      throw new Error(`Skill "${skillId}" not found or has no local SKILL.md.`);
    }

    const safePath = assertPathWithinAllowedRoots(node.filePath, this.allowedRoots);
    if (!existsSync(safePath)) {
      throw new Error(`SKILL.md file does not exist on disk: ${safePath}`);
    }

    let raw = readFileSync(safePath, 'utf8');
    let sectionMatched: string | undefined;

    if (section?.trim()) {
      const needle = section.trim().toLowerCase();
      const lines = raw.split(/\r?\n/);
      let startIdx = -1;
      let startDepth = 0;
      for (let i = 0; i < lines.length; i += 1) {
        const m = lines[i].match(/^(#{1,6})\s+(.+)$/);
        if (!m) continue;
        const headingText = m[2].trim();
        if (headingText.toLowerCase().includes(needle)) {
          startIdx = i;
          startDepth = m[1].length;
          sectionMatched = headingText;
          break;
        }
      }
      if (startIdx >= 0) {
        let endIdx = lines.length;
        for (let i = startIdx + 1; i < lines.length; i += 1) {
          const m = lines[i].match(/^(#{1,6})\s+/);
          if (m && m[1].length <= startDepth) {
            endIdx = i;
            break;
          }
        }
        raw = lines.slice(startIdx, endIdx).join('\n').trim();
      }
    }

    let truncated = false;
    if (Buffer.byteLength(raw, 'utf8') > MAX_MARKDOWN_BYTES) {
      raw = `${raw.slice(0, MAX_MARKDOWN_BYTES)}\n\n<!-- Truncated by SkillWeave -->`;
      truncated = true;
    }

    return {
      skillId: node.id,
      name: node.name,
      packId: node.packId,
      vaulted: Boolean(node.vaulted),
      filePath: safePath,
      sectionMatched,
      markdown: raw,
      truncated,
    };
  }

  proposeEdge(input: {
    source: string;
    target: string;
    kind: EdgeKind;
    reason: string;
    label?: string;
    artifact?: string;
  }) {
    const snapshot = this.ensureSnapshot();
    const spec = {
      source: input.source.trim().toLowerCase().replace(/^\/+/, ''),
      target: input.target.trim().toLowerCase().replace(/^\/+/, ''),
      kind: input.kind,
      label: input.label,
      provenance: 'llm-inferred' as const,
    };
    const check = validateProposedEdge(snapshot, spec);
    if (!check.valid) {
      return {
        ok: false,
        validationErrors: check.errors,
        pendingCount: readPendingProposals(this.config.dataDir).length,
      };
    }

    const { proposal, all, duplicate } = addPendingProposal(this.config.dataDir, {
      source: spec.source,
      target: spec.target,
      kind: spec.kind,
      label: input.label,
      artifact: input.artifact,
      reason: input.reason.trim(),
      proposedBy: 'agent',
    });

    return {
      ok: true,
      duplicate,
      proposal,
      pendingCount: all.length,
    };
  }

  manageProposals(params: { action: 'list' | 'approve' | 'reject'; proposalId?: string }) {
    if (params.action === 'list') {
      return {
        action: 'list',
        proposals: readPendingProposals(this.config.dataDir),
      };
    }

    if (!params.proposalId) {
      throw new Error('proposalId is required for approve/reject.');
    }

    const all = readPendingProposals(this.config.dataDir);
    const target = all.find((p) => p.id === params.proposalId);
    if (!target) {
      return {
        action: params.action,
        ok: false,
        error: `Proposal "${params.proposalId}" not found.`,
        proposals: all,
      };
    }

    if (params.action === 'reject') {
      const { remaining } = removePendingProposal(this.config.dataDir, params.proposalId);
      return {
        action: 'reject',
        ok: true,
        proposals: remaining,
        graph: this.getCompactGraph({ forceRefresh: false }),
      };
    }

    const saved = this.saveOverlay({
      addEdge: {
        source: target.source,
        target: target.target,
        kind: target.kind,
        label: target.label || target.artifact,
        provenance: 'llm-inferred',
      },
      provenance: 'llm-inferred',
      note: `Approved agent proposal: ${target.reason}`,
    });

    if (!saved.ok) {
      return {
        action: 'approve',
        ok: false,
        validationErrors: saved.validationErrors,
        proposals: all,
        graph: saved.graph,
      };
    }

    const { remaining } = removePendingProposal(this.config.dataDir, params.proposalId);
    return {
      action: 'approve',
      ok: true,
      approved: target,
      proposals: remaining,
      graph: this.getCompactGraph({ forceRefresh: false }),
    };
  }

  resolvePipeline(skillName: string, workspaceRoot?: string) {
    const snapshot = this.ensureSnapshot();
    const normalized = skillName.trim().toLowerCase().replace(/^\/+/, '');
    const node = snapshot.nodes.find((n) => n.id === normalized || n.name.toLowerCase() === normalized);
    if (!node) return null;

    const nodeById = new Map(snapshot.nodes.map((n) => [n.id, n]));
    const downstream = snapshot.edges
      .filter((e) => e.source === node.id)
      .map((e) => {
        const target = nodeById.get(e.target);
        return {
          skillId: e.target,
          kind: e.kind,
          layer: e.layer,
          order: e.order,
          label: e.label,
          artifact: e.artifact,
          role: target?.role ?? 'ghost-missing',
          filePath: target?.filePath,
          vaulted: Boolean(target?.vaulted),
          missing: !target || target.role === 'ghost-missing',
        };
      });

    const upstream = snapshot.edges
      .filter((e) => e.target === node.id)
      .map((e) => {
        const source = nodeById.get(e.source);
        return {
          skillId: e.source,
          kind: e.kind,
          layer: e.layer,
          order: e.order,
          label: e.label,
          artifact: e.artifact,
          role: source?.role ?? 'atomic',
          filePath: source?.filePath,
          vaulted: Boolean(source?.vaulted),
        };
      });

    const stages = node.stages.map((st) => ({
      ...st,
      skillDetails: st.skills.map((sid) => {
        const target = nodeById.get(sid);
        return {
          skillId: sid,
          role: target?.role ?? 'ghost-missing',
          filePath: target?.filePath,
          vaulted: Boolean(target?.vaulted),
          missing: !target || target.role === 'ghost-missing',
        };
      }),
    }));

    // Real-time workspace disk artifact & run-state check (GraSP automatic resume sensing)
    let workspaceCheck:
      | {
          workspaceRoot: string;
          artifacts: PipelineWorkspaceArtifactCheck[];
          completedStages: number[];
          recommendedResumeStage: { order: number; title: string; skills: string[] } | null;
          runStateAdapters: string[];
        }
      | undefined;

    const targetWs = workspaceRoot || this.lastWorkspaceRoot;
    if (targetWs && existsSync(targetWs)) {
      const runState = readWorkspaceRunState(targetWs, snapshot);
      const seenPaths = new Set<string>();
      const artifactChecks: PipelineWorkspaceArtifactCheck[] = [];

      const checkArtifactPath = (relPath: string, stageTitle?: string, stageOrder?: number) => {
        const cleaned = relPath.trim();
        if (!cleaned || seenPaths.has(cleaned)) return;
        seenPaths.add(cleaned);
        const abs = resolve(targetWs, cleaned);
        const exists = existsSync(abs);
        artifactChecks.push({
          path: cleaned,
          stageTitle,
          stageOrder,
          exists,
          resolvedPath: exists ? abs : undefined,
        });
      };

      const completedStages: number[] = [];
      let recommendedResumeStage: { order: number; title: string; skills: string[] } | null = null;

      for (const st of [...stages].sort((a, b) => a.order - b.order)) {
        let stageHasOutputs = false;
        let allOutputsExist = true;
        for (const out of st.outputs) {
          stageHasOutputs = true;
          checkArtifactPath(out, st.title, st.order);
          if (!existsSync(resolve(targetWs, out.trim()))) {
            allOutputsExist = false;
          }
        }
        const stageDoneByAdapter =
          st.skills.length > 0 &&
          st.skills.every((sid) => runState.nodeStates[sid]?.status === 'done');

        const isDone = stageDoneByAdapter || (stageHasOutputs && allOutputsExist);
        if (isDone) {
          completedStages.push(st.order);
        } else if (!recommendedResumeStage) {
          recommendedResumeStage = {
            order: st.order,
            title: st.title,
            skills: st.skills,
          };
        }
      }

      for (const art of node.artifacts) {
        checkArtifactPath(art.path, art.stage);
      }

      workspaceCheck = {
        workspaceRoot: targetWs,
        artifacts: artifactChecks,
        completedStages,
        recommendedResumeStage,
        runStateAdapters: runState.adaptersMatched,
      };
    }

    return {
      skillId: node.id,
      name: node.name,
      role: node.role,
      packId: node.packId,
      scope: node.scope,
      filePath: node.filePath,
      vaulted: Boolean(node.vaulted),
      deprecated: Boolean(node.deprecated),
      supersededBy: node.supersededBy ?? null,
      description: node.description,
      parameters: node.parameters,
      artifacts: node.artifacts,
      stages,
      upstream,
      downstream,
      missingDependencies: downstream.filter((d) => d.missing).map((d) => d.skillId),
      workspaceCheck,
    };
  }
}

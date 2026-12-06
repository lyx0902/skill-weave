import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type {
  ContextSlimmingPreview,
  SkillGraphSnapshot,
  SkillNode,
  VaultManifest,
  VaultSkillRecord,
} from './types.js';

export interface SlimmingOptions {
  packIds?: string[];
  keepRoles?: Array<SkillNode['role']>;
  pinSkills?: string[];
}

const DEFAULT_KEEP_ROLES: Array<SkillNode['role']> = ['macro-pipeline', 'router'];

/**
 * Compute exact before/after prompt-token bill for tiered exposure (keeping top-level entrypoints only).
 */
export function previewContextSlimming(
  snapshot: SkillGraphSnapshot,
  options: SlimmingOptions = {},
): ContextSlimmingPreview {
  const packFilter = options.packIds && options.packIds.length > 0 ? new Set(options.packIds) : null;
  const keepRoles = new Set(options.keepRoles ?? DEFAULT_KEEP_ROLES);
  const pinned = new Set([...(options.pinSkills ?? []), 'skill-weave']);

  const candidateNodes = snapshot.nodes.filter(
    (n) => n.role !== 'ghost-missing' && (!packFilter || packFilter.has(n.packId)),
  );

  const exposedSkills: string[] = [];
  const hiddenSkills: string[] = [];
  let beforePromptTokens = 0;
  let afterPromptTokens = 0;

  const hasTopMacroOrRouter = candidateNodes.some(
    (n) => !n.deprecated && keepRoles.has(n.role),
  );

  for (const node of candidateNodes) {
    beforePromptTokens += node.tokens.promptTokens;
    const isRootWorkflowFallback = !hasTopMacroOrRouter && node.role === 'workflow' && node.inDegree === 0;
    const shouldExpose =
      !node.deprecated && (keepRoles.has(node.role) || isRootWorkflowFallback || pinned.has(node.id));
    if (shouldExpose) {
      exposedSkills.push(node.id);
      afterPromptTokens += node.tokens.promptTokens;
    } else {
      hiddenSkills.push(node.id);
    }
  }

  const savedTokens = Math.max(0, beforePromptTokens - afterPromptTokens);
  const reductionPercent =
    beforePromptTokens > 0 ? Number(((savedTokens / beforePromptTokens) * 100).toFixed(1)) : 0;

  return {
    totalSkills: candidateNodes.length,
    exposedSkills: exposedSkills.sort(),
    hiddenSkills: hiddenSkills.sort(),
    beforePromptTokens,
    afterPromptTokens,
    savedTokens,
    reductionPercent,
  };
}

export interface WorkspaceSlimApplyResult {
  skillsJsonPath: string;
  backupPath: string;
  hadPreviousConfig: boolean;
  preview: ContextSlimmingPreview;
}

/**
 * Apply slimming preset to `<workspaceRoot>/.agents/skills.json` with automatic lossless backup.
 */
export function applyWorkspaceSlimmingPreset(
  workspaceRoot: string,
  preview: ContextSlimmingPreview,
): WorkspaceSlimApplyResult {
  const agentsDir = join(workspaceRoot, '.agents');
  const skillsJsonPath = join(agentsDir, 'skills.json');
  const backupPath = join(agentsDir, 'skills.json.skill-weave.bak');

  mkdirSync(agentsDir, { recursive: true });
  const hadPreviousConfig = existsSync(skillsJsonPath);

  if (hadPreviousConfig && !existsSync(backupPath)) {
    copyFileSync(skillsJsonPath, backupPath);
  }

  let existing: Record<string, unknown> = {};
  if (hadPreviousConfig) {
    try {
      existing = JSON.parse(readFileSync(skillsJsonPath, 'utf8')) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }

  const existingEntries = Array.isArray(existing.entries)
    ? existing.entries.filter(
        (e): e is Record<string, unknown> =>
          Boolean(e && typeof e === 'object' && (e as { path?: unknown }).path !== '.agents/skills'),
      )
    : [];

  // Emit official Antigravity skills.json `entries[]` schema
  const managedEntry: Record<string, unknown> = {
    path: '.agents/skills',
    include_only: preview.exposedSkills,
    exclude: preview.hiddenSkills,
  };

  const nextConfig = {
    ...existing,
    _managedBy: 'skill-weave',
    _managedAt: new Date().toISOString(),
    entries: [managedEntry, ...existingEntries],
  };
  delete (nextConfig as Record<string, unknown>).include_only;
  delete (nextConfig as Record<string, unknown>).exclude;

  writeFileSync(skillsJsonPath, `${JSON.stringify(nextConfig, null, 2)}\n`, 'utf8');

  return {
    skillsJsonPath,
    backupPath,
    hadPreviousConfig,
    preview,
  };
}

/**
 * Losslessly restore `<workspaceRoot>/.agents/skills.json` back to full mode.
 */
export function restoreWorkspaceFullMode(workspaceRoot: string): {
  restored: boolean;
  mode: 'backup-restored' | 'removed-managed-file' | 'nothing-to-restore';
  skillsJsonPath: string;
} {
  const agentsDir = join(workspaceRoot, '.agents');
  const skillsJsonPath = join(agentsDir, 'skills.json');
  const backupPath = join(agentsDir, 'skills.json.skill-weave.bak');

  if (existsSync(backupPath)) {
    copyFileSync(backupPath, skillsJsonPath);
    unlinkSync(backupPath);
    return { restored: true, mode: 'backup-restored', skillsJsonPath };
  }

  if (existsSync(skillsJsonPath)) {
    try {
      const current = JSON.parse(readFileSync(skillsJsonPath, 'utf8')) as Record<string, unknown>;
      if (current._managedBy === 'skill-weave') {
        unlinkSync(skillsJsonPath);
        return { restored: true, mode: 'removed-managed-file', skillsJsonPath };
      }
    } catch {
      // leave untouched if unreadable
    }
  }

  return { restored: false, mode: 'nothing-to-restore', skillsJsonPath };
}

export interface AersRouterBundle {
  rootSkillMd: string;
  catalogJson: string;
  skillCount: number;
  packName: string;
}

/**
 * Generate an AERS-style Root Router `SKILL.md` + `catalog/skills.json` for external agent harnesses.
 */
export function buildAersRootRouterBundle(
  snapshot: SkillGraphSnapshot,
  options: { packId?: string; routerName?: string } = {},
): AersRouterBundle {
  const pack = options.packId ? snapshot.packs.find((p) => p.id === options.packId) : undefined;
  const targetNodes = snapshot.nodes.filter(
    (n) => n.role !== 'ghost-missing' && (!options.packId || n.packId === options.packId),
  );

  const packName = pack?.name ?? options.routerName ?? 'SkillWeave Catalog';
  const routerId =
    options.routerName ??
    `${(pack?.id ?? 'skill-weave').replace(/[^a-z0-9-]/gi, '-').toLowerCase()}-router`;

  const entrypoints = targetNodes.filter(
    (n) => n.role === 'macro-pipeline' || n.role === 'router' || n.role === 'workflow',
  );

  const catalogEntries = targetNodes.map((n) => ({
    id: n.id,
    name: n.name,
    role: n.role,
    packId: n.packId,
    description: n.description,
    filePath: n.filePath,
    deprecated: Boolean(n.deprecated),
    supersededBy: n.supersededBy ?? null,
    promptTokens: n.tokens.promptTokens,
    dependencies: snapshot.edges
      .filter((e) => e.source === n.id && (e.kind === 'sequence' || e.kind === 'requires' || e.kind === 'route'))
      .map((e) => ({ target: e.target, kind: e.kind, order: e.order })),
  }));

  const mdLines = [
    '---',
    `name: ${routerId}`,
    `description: "Progressive-disclosure root router for ${packName} (${targetNodes.length} skills). Read catalog/skills.json and load only 1-2 relevant sub-skills per stage."`,
    '---',
    '',
    `# ${packName} — Root Skill Router`,
    '',
    `This root router indexes **${targetNodes.length}** skills via \`catalog/skills.json\` to avoid flat system-prompt bloat.`,
    '',
    '## Progressive Loading Protocol',
    '',
    '1. Do **not** read all sub-skills upfront.',
    '2. Search `catalog/skills.json` (or call `search_skill_graph`) for the active user goal.',
    '3. Load only the **1–2 target `SKILL.md` files** needed for the current stage and verify stage output artifacts before moving on.',
    '',
  ];

  if (entrypoints.length > 0) {
    mdLines.push('## Primary Pipelines & Routers', '');
    mdLines.push('| Skill | Role | Stages | File |');
    mdLines.push('| :--- | :--- | :---: | :--- |');
    for (const ep of entrypoints.slice(0, 30)) {
      mdLines.push(
        `| \`${ep.id}\` | ${ep.role} | ${ep.stages.length} | \`${ep.filePath ?? ''}\` |`,
      );
    }
    mdLines.push('');
  }

  return {
    rootSkillMd: mdLines.join('\n'),
    catalogJson: `${JSON.stringify({ schemaVersion: '1.0', generatedAt: new Date().toISOString(), packName, skills: catalogEntries }, null, 2)}\n`,
    skillCount: targetNodes.length,
    packName,
  };
}

export function writeAersRootRouterBundle(outDir: string, bundle: AersRouterBundle): {
  skillMdPath: string;
  catalogPath: string;
} {
  const skillMdPath = join(outDir, 'SKILL.md');
  const catalogPath = join(outDir, 'catalog', 'skills.json');
  mkdirSync(dirname(skillMdPath), { recursive: true });
  mkdirSync(dirname(catalogPath), { recursive: true });
  writeFileSync(skillMdPath, bundle.rootSkillMd, 'utf8');
  writeFileSync(catalogPath, bundle.catalogJson, 'utf8');
  return { skillMdPath, catalogPath };
}

// --- v0.2: Cross-Harness Physical Vault Isolation & 1-Click Lossless Restore ---

function vaultManifestPath(dataDir: string): string {
  return join(dataDir, 'vault-manifest.json');
}

function atomicWriteManifest(filePath: string, manifest: VaultManifest): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  renameSync(tmp, filePath);
}

function moveDirectoryCrossDevice(srcDir: string, destDir: string): void {
  mkdirSync(dirname(destDir), { recursive: true });
  try {
    renameSync(srcDir, destDir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV' || code === 'EPERM') {
      cpSync(srcDir, destDir, { recursive: true, force: true });
      rmSync(srcDir, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

export function readVaultManifest(dataDir: string): VaultManifest {
  const filePath = vaultManifestPath(dataDir);
  if (!existsSync(filePath)) {
    return { version: 1, updatedAt: new Date(0).toISOString(), entries: {} };
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<VaultManifest>;
    return {
      version: 1,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      entries: raw.entries && typeof raw.entries === 'object' ? { ...raw.entries } : {},
    };
  } catch {
    return { version: 1, updatedAt: new Date(0).toISOString(), entries: {} };
  }
}

export interface VaultIsolationResult {
  movedCount: number;
  skippedReadOnlyCount: number;
  vaultedSkillIds: string[];
  totalVaultedCount: number;
  savedPromptTokens: number;
  manifestPath: string;
  vaultRoot: string;
}

/**
 * Physically isolate hidden L2 atomic skills out of Harness auto-discovery roots into
 * `${dataDir}/vault/<packId>/<dirName>/` so Antigravity, Claude Code, Codex, and Cursor
 * truly stop injecting them on turn 1 while SkillWeave retains full graph + `load_skill_body` access.
 */
export function applyVaultIsolation(
  dataDir: string,
  snapshot: SkillGraphSnapshot,
  preview: ContextSlimmingPreview,
): VaultIsolationResult {
  const vaultRoot = join(dataDir, 'vault');
  mkdirSync(vaultRoot, { recursive: true });
  const manifest = readVaultManifest(dataDir);
  const nodeById = new Map<string, SkillNode>();
  for (const n of snapshot.nodes) nodeById.set(n.id, n);

  const movedIds: string[] = [];
  let skippedReadOnlyCount = 0;
  let savedPromptTokens = 0;
  const now = new Date().toISOString();

  for (const skillId of preview.hiddenSkills) {
    if (skillId === 'skill-weave') continue;
    const node = nodeById.get(skillId);
    if (!node || !node.dirPath) continue;
    if (node.vaulted || manifest.entries[skillId]) continue;
    if (node.readOnly || node.scope === 'builtin' || node.scope === 'plugin' || node.scope === 'missing') {
      skippedReadOnlyCount += 1;
      continue;
    }

    const srcDir = resolve(node.dirPath);
    if (!existsSync(srcDir)) continue;
    try {
      // Never physically move symlinked cross-harness skill directories
      if (lstatSync(srcDir).isSymbolicLink()) {
        skippedReadOnlyCount += 1;
        continue;
      }
    } catch {
      continue;
    }

    const safePack = (node.packId || 'standalone').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
    const dirName = basename(srcDir);
    const destDir = resolve(vaultRoot, safePack, dirName);
    if (existsSync(destDir)) {
      // Avoid overwriting an existing unrelated vault entry
      continue;
    }

    moveDirectoryCrossDevice(srcDir, destDir);
    const record: VaultSkillRecord = {
      skillId: node.id,
      packId: node.packId,
      originalDirPath: srcDir,
      vaultDirPath: destDir,
      movedAt: now,
    };
    manifest.entries[node.id] = record;
    movedIds.push(node.id);
    savedPromptTokens += node.tokens.promptTokens;
  }

  manifest.updatedAt = now;
  const manifestPath = vaultManifestPath(dataDir);
  atomicWriteManifest(manifestPath, manifest);

  return {
    movedCount: movedIds.length,
    skippedReadOnlyCount,
    vaultedSkillIds: movedIds,
    totalVaultedCount: Object.keys(manifest.entries).length,
    savedPromptTokens,
    manifestPath,
    vaultRoot,
  };
}

export interface VaultRestoreResult {
  restoredCount: number;
  restoredSkillIds: string[];
  remainingVaultedCount: number;
  manifestPath: string;
}

/**
 * Losslessly restore vaulted skills back to their exact original paths.
 */
export function restoreVaultSkills(
  dataDir: string,
  options?: { skillIds?: string[]; packId?: string },
): VaultRestoreResult {
  const manifest = readVaultManifest(dataDir);
  const filterIds = options?.skillIds ? new Set(options.skillIds) : null;
  const restoredIds: string[] = [];

  for (const [skillId, rec] of Object.entries(manifest.entries)) {
    if (filterIds && !filterIds.has(skillId)) continue;
    if (options?.packId && rec.packId !== options.packId) continue;

    const srcVault = resolve(rec.vaultDirPath);
    const destOrig = resolve(rec.originalDirPath);

    if (existsSync(srcVault)) {
      if (!existsSync(destOrig)) {
        moveDirectoryCrossDevice(srcVault, destOrig);
      }
      // Clean up empty parent pack dir inside vault if empty
      const parentPackDir = dirname(srcVault);
      try {
        if (existsSync(parentPackDir) && readdirSync(parentPackDir).length === 0) {
          rmSync(parentPackDir, { recursive: true, force: true });
        }
      } catch {
        // ignore cleanup errors
      }
      restoredIds.push(skillId);
    }
    delete manifest.entries[skillId];
  }

  manifest.updatedAt = new Date().toISOString();
  const manifestPath = vaultManifestPath(dataDir);
  atomicWriteManifest(manifestPath, manifest);

  return {
    restoredCount: restoredIds.length,
    restoredSkillIds: restoredIds,
    remainingVaultedCount: Object.keys(manifest.entries).length,
    manifestPath,
  };
}

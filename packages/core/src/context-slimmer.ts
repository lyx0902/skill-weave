import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ContextSlimmingPreview, SkillGraphSnapshot, SkillNode } from './types.js';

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

  const nextConfig = {
    ...existing,
    _managedBy: 'skill-weave',
    _managedAt: new Date().toISOString(),
    include_only: preview.exposedSkills,
    exclude: preview.hiddenSkills,
  };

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

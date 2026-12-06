import { existsSync, readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { parseSkillMarkdown, type ParsedSkillDocument } from './ast-parser.js';
import type { ScanSourceConfig, SkillAssetInventory, SkillGraphSnapshot, SkillScope } from './types.js';

export interface DiscoveredSkill {
  id: string;
  dirName: string;
  filePath: string;
  dirPath: string;
  scope: SkillScope;
  sourceLabel: string;
  pluginName?: string;
  readOnly: boolean;
  vaulted?: boolean;
  originalDirPath?: string;
  mtimeMs: number;
  size: number;
  assets: SkillAssetInventory;
  catalogEntryCount?: number;
  parsed: ParsedSkillDocument;
}

interface CacheEntry {
  mtimeMs: number;
  size: number;
  parsed: ParsedSkillDocument;
  assets: SkillAssetInventory;
  catalogEntryCount?: number;
}

export class SkillParseCache {
  private readonly entries = new Map<string, CacheEntry>();
  private snapshotCache: { fingerprint: string; snapshot: SkillGraphSnapshot } | null = null;

  get(filePath: string, mtimeMs: number, size: number): CacheEntry | undefined {
    const cached = this.entries.get(filePath);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
      return cached;
    }
    return undefined;
  }

  set(filePath: string, entry: CacheEntry): void {
    this.entries.set(filePath, entry);
  }

  getSnapshot(fingerprint: string): SkillGraphSnapshot | undefined {
    if (this.snapshotCache && this.snapshotCache.fingerprint === fingerprint) {
      return this.snapshotCache.snapshot;
    }
    return undefined;
  }

  setSnapshot(fingerprint: string, snapshot: SkillGraphSnapshot): void {
    this.snapshotCache = { fingerprint, snapshot };
  }

  clear(): void {
    this.entries.clear();
    this.snapshotCache = null;
  }

  get size(): number {
    return this.entries.size;
  }
}

export const defaultSkillParseCache = new SkillParseCache();

const ASSET_SUBDIRS: Array<keyof SkillAssetInventory> = [
  'references',
  'scripts',
  'templates',
  'data',
  'docs',
];

function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

function collectFilesRecursive(rootDir: string, currentDir: string, maxDepth: number, out: string[]): void {
  if (maxDepth < 0 || !existsSync(currentDir)) return;
  let entries;
  try {
    entries = readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '__pycache__' || entry.name === 'node_modules') {
      continue;
    }
    const full = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(rootDir, full, maxDepth - 1, out);
    } else if (entry.isFile()) {
      out.push(toPosix(relative(rootDir, full)));
    }
  }
}

export function scanSkillAssets(skillDir: string): SkillAssetInventory {
  const inventory: SkillAssetInventory = {
    references: [],
    scripts: [],
    templates: [],
    data: [],
    docs: [],
  };

  for (const key of ASSET_SUBDIRS) {
    const subDir = join(skillDir, key);
    if (existsSync(subDir)) {
      collectFilesRecursive(skillDir, subDir, 3, inventory[key]);
      inventory[key].sort();
    }
  }

  return inventory;
}

interface SkillsJsonFilter {
  includeOnly?: Set<string>;
  exclude?: Set<string>;
  extraPaths: string[];
}

function readSkillsJsonConfig(baseDir: string): SkillsJsonFilter {
  const configPath = join(baseDir, 'skills.json');
  const result: SkillsJsonFilter = { extraPaths: [] };
  if (!existsSync(configPath)) return result;

  try {
    const raw = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>;
    if (Array.isArray(raw.include_only)) {
      result.includeOnly = new Set(raw.include_only.filter((x): x is string => typeof x === 'string'));
    }
    if (Array.isArray(raw.exclude)) {
      result.exclude = new Set(raw.exclude.filter((x): x is string => typeof x === 'string'));
    }
    if (Array.isArray(raw.entries)) {
      for (const entry of raw.entries) {
        if (typeof entry === 'string') {
          result.extraPaths.push(resolve(baseDir, entry));
        } else if (entry && typeof entry === 'object' && typeof (entry as { path?: unknown }).path === 'string') {
          const obj = entry as { path: string; include_only?: unknown; exclude?: unknown };
          result.extraPaths.push(resolve(baseDir, obj.path));
          if (Array.isArray(obj.include_only) && !result.includeOnly) {
            result.includeOnly = new Set(obj.include_only.filter((x): x is string => typeof x === 'string'));
          }
          if (Array.isArray(obj.exclude) && !result.exclude) {
            result.exclude = new Set(obj.exclude.filter((x): x is string => typeof x === 'string'));
          }
        }
      }
    }
    if (Array.isArray(raw.inherits)) {
      for (const inherited of raw.inherits) {
        if (typeof inherited === 'string') {
          result.extraPaths.push(resolve(baseDir, inherited));
        }
      }
    }
  } catch {
    // Ignore malformed skills.json rather than breaking full scan
  }

  return result;
}

function countCatalogEntries(skillDir: string): number | undefined {
  const catalogPath = join(skillDir, 'catalog', 'skills.json');
  if (!existsSync(catalogPath)) return undefined;
  try {
    const raw = JSON.parse(readFileSync(catalogPath, 'utf8')) as unknown;
    if (Array.isArray(raw)) return raw.length;
    if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj.skills)) return obj.skills.length;
      if (Array.isArray(obj.entries)) return obj.entries.length;
      return Object.keys(obj).length;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface RootSpec {
  dir: string;
  scope: SkillScope;
  sourceLabel: string;
  pluginName?: string;
  readOnly: boolean;
  includeOnly?: Set<string>;
  exclude?: Set<string>;
}

function readPluginDisplayName(pluginDir: string): string {
  const manifestPath = join(pluginDir, 'plugin.json');
  if (!existsSync(manifestPath)) return basename(pluginDir);
  try {
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    if (typeof raw.displayName === 'string' && raw.displayName.trim()) return raw.displayName.trim();
    if (typeof raw.name === 'string' && raw.name.trim()) return raw.name.trim();
  } catch {
    // fallback to folder name
  }
  return basename(pluginDir);
}

function collectPluginSkillRoots(pluginsParentDir: string, scope: SkillScope, readOnly: boolean): RootSpec[] {
  const roots: RootSpec[] = [];
  if (!existsSync(pluginsParentDir)) return roots;

  let entries;
  try {
    entries = readdirSync(pluginsParentDir, { withFileTypes: true });
  } catch {
    return roots;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const pluginDir = join(pluginsParentDir, entry.name);
    const skillsDir = join(pluginDir, 'skills');
    if (existsSync(skillsDir)) {
      const pluginName = readPluginDisplayName(pluginDir);
      roots.push({
        dir: skillsDir,
        scope,
        sourceLabel: `${scope}:${entry.name}`,
        pluginName,
        readOnly,
      });
    }
  }

  return roots;
}

function buildScanRoots(config: ScanSourceConfig): RootSpec[] {
  const roots: RootSpec[] = [];
  const includeDefaults = config.includeDefaults ?? true;
  const userHome = config.homeDir ?? homedir();

  if (config.workspaceRoot) {
    const agentsDir = join(config.workspaceRoot, '.agents');
    const filter = readSkillsJsonConfig(agentsDir);
    const wsSkillsDirs = [
      join(config.workspaceRoot, '.agents', 'skills'),
      join(config.workspaceRoot, '.agent', 'skills'),
      ...filter.extraPaths,
    ];
    for (const dir of wsSkillsDirs) {
      roots.push({
        dir,
        scope: 'workspace',
        sourceLabel: 'workspace',
        readOnly: false,
        includeOnly: filter.includeOnly,
        exclude: filter.exclude,
      });
    }
    // Cross-harness workspace skill conventions (Claude Code / Codex / Cursor)
    const crossHarnessWs: Array<[string, string]> = [
      [join(config.workspaceRoot, '.claude', 'skills'), 'workspace:claude'],
      [join(config.workspaceRoot, '.codex', 'skills'), 'workspace:codex'],
      [join(config.workspaceRoot, '.cursor', 'skills'), 'workspace:cursor'],
    ];
    for (const [dir, sourceLabel] of crossHarnessWs) {
      roots.push({
        dir,
        scope: 'workspace',
        sourceLabel,
        readOnly: false,
      });
    }
  }

  if (config.extraRoots) {
    for (const extra of config.extraRoots) {
      roots.push({
        dir: resolve(extra.path),
        scope: extra.scope,
        sourceLabel: extra.sourceLabel,
        readOnly: extra.readOnly ?? false,
      });
    }
  }

  if (includeDefaults) {
    roots.push({
      dir: join(userHome, '.agents', 'skills'),
      scope: 'user-agents',
      sourceLabel: 'user-agents',
      readOnly: false,
    });
    roots.push({
      dir: join(userHome, '.gemini', 'config', 'skills'),
      scope: 'user-gemini',
      sourceLabel: 'user-gemini',
      readOnly: false,
    });
    // Cross-harness user-global skill directories (Claude Code / Codex / Cursor)
    roots.push({
      dir: join(userHome, '.claude', 'skills'),
      scope: 'user-agents',
      sourceLabel: 'user-claude',
      readOnly: false,
    });
    roots.push({
      dir: join(userHome, '.codex', 'skills'),
      scope: 'user-agents',
      sourceLabel: 'user-codex',
      readOnly: false,
    });
    roots.push({
      dir: join(userHome, '.cursor', 'skills'),
      scope: 'user-agents',
      sourceLabel: 'user-cursor',
      readOnly: false,
    });
    roots.push(
      ...collectPluginSkillRoots(join(userHome, '.gemini', 'config', 'plugins'), 'plugin', false),
    );
    roots.push({
      dir: join(userHome, '.gemini', 'antigravity', 'builtin', 'skills'),
      scope: 'builtin',
      sourceLabel: 'builtin',
      readOnly: true,
    });
    roots.push(
      ...collectPluginSkillRoots(
        join(userHome, '.gemini', 'antigravity', 'builtin', 'plugins'),
        'builtin',
        true,
      ),
    );
  }

  return roots;
}

export function normalizeSkillId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/\s+/g, '-');
}

function loadSkillFromDir(
  skillDir: string,
  root: RootSpec,
  cache: SkillParseCache,
  forceRefresh: boolean,
): DiscoveredSkill | null {
  const skillFile = join(skillDir, 'SKILL.md');
  if (!existsSync(skillFile)) return null;

  let stat;
  try {
    stat = statSync(skillFile);
  } catch {
    return null;
  }

  const dirName = basename(skillDir);
  let cached = forceRefresh ? undefined : cache.get(skillFile, stat.mtimeMs, stat.size);

  if (!cached) {
    const raw = readFileSync(skillFile, 'utf8');
    const parsed = parseSkillMarkdown(raw, dirName);
    const assets = scanSkillAssets(skillDir);
    const catalogEntryCount = countCatalogEntries(skillDir);
    cached = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      parsed,
      assets,
      catalogEntryCount,
    };
    cache.set(skillFile, cached);
  }

  const id = normalizeSkillId(cached.parsed.frontmatter.name || dirName);
  if (root.includeOnly && root.includeOnly.size > 0 && !root.includeOnly.has(id) && !root.includeOnly.has(dirName)) {
    return null;
  }
  if (root.exclude && (root.exclude.has(id) || root.exclude.has(dirName))) {
    return null;
  }

  return {
    id,
    dirName,
    filePath: skillFile,
    dirPath: skillDir,
    scope: root.scope,
    sourceLabel: root.sourceLabel,
    pluginName: root.pluginName,
    readOnly: root.readOnly,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    assets: cached.assets,
    catalogEntryCount: cached.catalogEntryCount,
    parsed: cached.parsed,
  };
}

export function scanSkillSources(
  config: ScanSourceConfig = {},
  cache: SkillParseCache = defaultSkillParseCache,
): DiscoveredSkill[] {
  const roots = buildScanRoots(config);
  const forceRefresh = config.forceRefresh ?? false;
  const discoveredById = new Map<string, DiscoveredSkill>();
  const visitedDirs = new Set<string>();

  for (const root of roots) {
    const absRoot = resolve(root.dir);
    if (!existsSync(absRoot)) continue;

    // Case 1: root itself is a single skill directory (e.g., workspace skills.json entry pointing directly to a skill)
    if (existsSync(join(absRoot, 'SKILL.md'))) {
      if (!visitedDirs.has(absRoot)) {
        visitedDirs.add(absRoot);
        const skill = loadSkillFromDir(absRoot, root, cache, forceRefresh);
        if (skill && !discoveredById.has(skill.id)) {
          discoveredById.set(skill.id, skill);
        }
      }
      continue;
    }

    // Case 2: root contains one-level skill subdirectories
    let entries;
    try {
      entries = readdirSync(absRoot, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      if (entry.name.startsWith('.') || entry.name === 'shared-references' || entry.name === 'node_modules') {
        continue;
      }
      const candidateDir = join(absRoot, entry.name);
      if (visitedDirs.has(candidateDir)) continue;
      visitedDirs.add(candidateDir);

      const skill = loadSkillFromDir(candidateDir, root, cache, forceRefresh);
      if (skill && !discoveredById.has(skill.id)) {
        discoveredById.set(skill.id, skill);
      }
    }
  }

  // Also scan SkillWeave managed Vault directory (skills physically isolated from Harness auto-discovery)
  if (config.vaultDir) {
    const absVault = resolve(config.vaultDir);
    if (existsSync(absVault)) {
      const manifestPath = resolve(absVault, '..', 'vault-manifest.json');
      let manifestEntries: Record<string, { originalDirPath?: string; packId?: string }> = {};
      if (existsSync(manifestPath)) {
        try {
          const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
            entries?: Record<string, { originalDirPath?: string; packId?: string }>;
          };
          if (raw.entries && typeof raw.entries === 'object') {
            manifestEntries = raw.entries;
          }
        } catch {
          // ignore malformed manifest
        }
      }

      let packDirs: Dirent[] = [];
      try {
        packDirs = readdirSync(absVault, { withFileTypes: true });
      } catch {
        packDirs = [];
      }

      for (const packEntry of packDirs) {
        if (!packEntry.isDirectory()) continue;
        const packDir = join(absVault, packEntry.name);
        let skillDirs: Dirent[] = [];
        try {
          skillDirs = readdirSync(packDir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const sEntry of skillDirs) {
          if (!sEntry.isDirectory()) continue;
          const skillDir = join(packDir, sEntry.name);
          if (visitedDirs.has(skillDir)) continue;
          visitedDirs.add(skillDir);

          const skill = loadSkillFromDir(
            skillDir,
            {
              dir: packDir,
              scope: 'user-agents',
              sourceLabel: `vault:${packEntry.name}`,
              readOnly: false,
            },
            cache,
            forceRefresh,
          );
          if (skill && !discoveredById.has(skill.id)) {
            skill.vaulted = true;
            skill.originalDirPath = manifestEntries[skill.id]?.originalDirPath;
            discoveredById.set(skill.id, skill);
          }
        }
      }
    }
  }

  return Array.from(discoveredById.values()).sort((a, b) => a.id.localeCompare(b.id));
}

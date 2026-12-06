import type { EdgeKind, EdgeLayer, EdgeOrigin, SkillEdge } from '../types.js';

const SKILL_TOKEN_RE = /^[a-z][a-z0-9_-]{1,63}$/;

const RESERVED_NON_SKILLS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'not',
  'all',
  'any',
  'none',
  'true',
  'false',
  'null',
  'undefined',
  'bash',
  'sh',
  'zsh',
  'cmd',
  'powershell',
  'pwsh',
  'python',
  'python3',
  'node',
  'npm',
  'pnpm',
  'yarn',
  'npx',
  'uv',
  'pip',
  'git',
  'curl',
  'wget',
  'docker',
  'kubectl',
  'json',
  'yaml',
  'yml',
  'toml',
  'xml',
  'md',
  'txt',
  'csv',
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'svg',
  'webp',
  'html',
  'css',
  'js',
  'ts',
  'tsx',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'go',
  'rs',
  'java',
  'cpp',
  'http',
  'https',
  'file',
  'localhost',
  'tmp',
  'usr',
  'bin',
  'etc',
  'var',
  'dev',
  'opt',
  'home',
  'root',
  'src',
  'dist',
  'build',
  'out',
  'docs',
  'data',
  'scripts',
  'references',
  'templates',
  'assets',
  'shared-references',
  'skill',
  'skills',
  'agent',
  'agents',
  'claude',
  'codex',
  'gemini',
  'antigravity',
  'path',
  'dir',
  'name',
  'id',
  'value',
  'args',
  'arguments',
  'input',
  'inputs',
  'output',
  'outputs',
  'paper',
  'project',
  'workspace',
  'repo',
  'config',
  'env',
  'venv',
  'state',
  'runs',
  'logs',
  'test',
  'tests',
  'example',
  'examples',
  'default',
  'custom',
  'optional',
  'required',
  'external',
  'builtin',
  'built-in',
  'local',
  'global',
  'other',
  'next',
  'prev',
  'start',
  'stop',
  'run',
  'help',
  'list',
  'show',
  'read',
  'write',
  'edit',
  'delete',
  'create',
  'update',
  'check',
  'verify',
  'fix',
  'new',
]);

export function normalizeToken(raw: string): string {
  return raw
    .trim()
    .replace(/^[`"'(/]+|[`"'),.;:!?]+$/g, '')
    .toLowerCase();
}

export function isValidSkillToken(raw: string, knownIds?: Set<string>): boolean {
  const token = normalizeToken(raw);
  if (knownIds?.has(token)) return true;
  if (!SKILL_TOKEN_RE.test(token)) return false;
  if (RESERVED_NON_SKILLS.has(token)) return false;
  // Require at least one hyphen or length >= 4 for unknown ghost candidates to avoid English word noise
  if (!token.includes('-') && !token.includes('_') && token.length < 4) return false;
  return true;
}

export function edgeLayerForKind(kind: EdgeKind): EdgeLayer {
  switch (kind) {
    case 'sequence':
    case 'branch':
    case 'route':
      return 'order';
    case 'artifact_flow':
      return 'data';
    case 'requires':
    case 'calls':
      return 'state';
    case 'supersedes':
    case 'conflicts_with':
    case 'similar_to':
    case 'manual':
      return 'relation';
  }
}

export function createEdge(params: {
  source: string;
  target: string;
  kind: EdgeKind;
  origin: EdgeOrigin;
  confidence?: 'high' | 'medium' | 'inferred';
  label?: string;
  order?: number;
  artifact?: string;
}): SkillEdge {
  const suffix = params.artifact ? `::${params.artifact}` : '';
  return {
    id: `${params.source}::${params.kind}::${params.target}${suffix}`,
    source: params.source,
    target: params.target,
    kind: params.kind,
    layer: edgeLayerForKind(params.kind),
    label: params.label,
    order: params.order,
    artifact: params.artifact,
    confidence: params.confidence ?? 'high',
    origin: params.origin,
  };
}

/**
 * Extract valid known /<skill> references from a line, avoiding URLs (https://foo/bar) and filesystem paths (foo/bar).
 */
export function extractSlashSkills(text: string, knownIds: Set<string>, selfId: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /(?:^|[\s(`"'[—–-])\/([a-z][a-z0-9_-]{1,63})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const candidate = match[1].toLowerCase();
    if (candidate === selfId) continue;
    if (!knownIds.has(candidate)) continue;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      found.push(candidate);
    }
  }
  return found;
}

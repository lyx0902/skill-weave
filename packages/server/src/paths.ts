import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ScanSourceConfig } from '@skill-weave/core';

export interface ServerRuntimeConfig {
  dataDir: string;
  appHtmlPath: string;
  appHtmlSource: 'env' | 'arg' | 'bundled';
  defaultWorkspaceRoot?: string;
  scanConfigOverride?: ScanSourceConfig;
}

export function resolveRuntimeConfig(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  moduleUrl: string = import.meta.url,
): ServerRuntimeConfig {
  let argDataDir: string | undefined;
  let argAppHtml: string | undefined;
  let argWorkspace: string | undefined;

  for (const arg of argv) {
    if (arg.startsWith('--data-dir=')) {
      argDataDir = arg.slice('--data-dir='.length);
    } else if (arg.startsWith('--app-html=')) {
      argAppHtml = arg.slice('--app-html='.length);
    } else if (arg.startsWith('--workspace=')) {
      argWorkspace = arg.slice('--workspace='.length);
    }
  }

  const moduleDir = dirname(fileURLToPath(moduleUrl));
  const dataDir = resolve(
    argDataDir || env.SKILL_WEAVE_DATA_DIR || resolve(moduleDir, '.skill-weave-data'),
  );
  const defaultWorkspaceRoot = argWorkspace || env.SKILL_WEAVE_WORKSPACE || undefined;

  if (argAppHtml) {
    return {
      dataDir,
      appHtmlPath: resolve(argAppHtml),
      appHtmlSource: 'arg',
      defaultWorkspaceRoot,
    };
  }

  if (env.SKILL_WEAVE_APP_HTML) {
    return {
      dataDir,
      appHtmlPath: resolve(env.SKILL_WEAVE_APP_HTML),
      appHtmlSource: 'env',
      defaultWorkspaceRoot,
    };
  }

  const candidates = [
    resolve(moduleDir, 'app.html'),
    resolve(moduleDir, '..', '..', '..', 'dist', 'app.html'),
    resolve(moduleDir, '..', '..', 'ui', 'dist', 'app.html'),
  ];
  const existing = candidates.find((candidate) => existsSync(candidate));

  return {
    dataDir,
    appHtmlPath: existing || candidates[0],
    appHtmlSource: 'bundled',
    defaultWorkspaceRoot,
  };
}

/**
 * Cross-platform path -> RFC-8089 file:/// URI (handles Windows drive letters and spaces).
 */
export function toFileUri(filePath: string): string {
  return pathToFileURL(resolve(filePath)).href;
}

function normalizeForCompare(p: string): string {
  const abs = resolve(p);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * Strict boundary check preventing path traversal outside an allowlisted root directory.
 */
export function isPathInsideRoot(targetPath: string, rootDir: string): boolean {
  const normTarget = normalizeForCompare(targetPath);
  const normRoot = normalizeForCompare(rootDir);
  if (normTarget === normRoot) return true;
  const rel = relative(normRoot, normTarget);
  return rel.length > 0 && !rel.startsWith('..') && !isAbsolute(rel);
}

export function assertPathWithinAllowedRoots(targetPath: string, allowedRoots: Iterable<string>): string {
  const absTarget = resolve(targetPath);
  for (const root of allowedRoots) {
    if (isPathInsideRoot(absTarget, root)) {
      return absTarget;
    }
  }
  throw new Error(`Access denied: "${absTarget}" is outside allowed Skill roots.`);
}

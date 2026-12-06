import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outDir = resolve(repoRoot, 'dist');
const uiDir = resolve(repoRoot, 'packages', 'ui');
const coreDir = resolve(repoRoot, 'packages', 'core');

function runNodeScript(scriptPath, args, cwd, label) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    stdio: 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status}`);
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main() {
  const start = Date.now();
  mkdirSync(outDir, { recursive: true });

  console.log('[1/3] Building @skill-weave/core...');
  const tscBin = resolve(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  runNodeScript(tscBin, ['-p', 'tsconfig.json'], coreDir, 'core build');

  console.log('[2/3] Building @skill-weave/ui (single-file HTML)...');
  const viteBin = resolve(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  runNodeScript(viteBin, ['build'], uiDir, 'ui build');

  const uiHtmlSource = resolve(uiDir, 'dist', 'app.html');
  if (!existsSync(uiHtmlSource)) {
    throw new Error(`Expected single-file UI bundle at ${uiHtmlSource}`);
  }
  const distHtmlTarget = resolve(outDir, 'app.html');
  copyFileSync(uiHtmlSource, distHtmlTarget);

  console.log('[3/4] Bundling @skill-weave/server (esbuild ESM)...');
  const serverEntry = resolve(repoRoot, 'packages', 'server', 'src', 'index.ts');
  const serverOutfile = resolve(outDir, 'server.mjs');
  await esbuild.build({
    entryPoints: [serverEntry],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    outfile: serverOutfile,
    sourcemap: process.argv.includes('--sourcemap'),
    logLevel: 'info',
    banner: {
      js: "import { createRequire as __swCreateRequire } from 'node:module'; const require = __swCreateRequire(import.meta.url);",
    },
  });

  console.log('[4/4] Bundling @skill-weave/cli (esbuild ESM)...');
  const cliEntry = resolve(repoRoot, 'packages', 'cli', 'src', 'index.ts');
  const cliOutfile = resolve(outDir, 'cli.mjs');
  await esbuild.build({
    entryPoints: [cliEntry],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    outfile: cliOutfile,
    sourcemap: process.argv.includes('--sourcemap'),
    logLevel: 'info',
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __swCreateRequire } from 'node:module'; const require = __swCreateRequire(import.meta.url);",
    },
  });

  const serverSize = statSync(serverOutfile).size;
  const htmlSize = statSync(distHtmlTarget).size;
  const cliSize = statSync(cliOutfile).size;
  const elapsed = Date.now() - start;

  console.log('');
  console.log(`Build succeeded in ${elapsed}ms:`);
  console.log(`  dist/server.mjs : ${formatBytes(serverSize)}`);
  console.log(`  dist/app.html   : ${formatBytes(htmlSize)}`);
  console.log(`  dist/cli.mjs    : ${formatBytes(cliSize)}`);
  console.log(`  plugin total    : ${formatBytes(serverSize + htmlSize)}`);
}

main().catch((err) => {
  console.error('[build] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});

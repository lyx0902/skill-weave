import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const templateDir = resolve(repoRoot, 'plugin-template');
const distDir = resolve(repoRoot, 'dist');
const releaseDir = resolve(distDir, 'release');

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function copyChecked(src, dest) {
  if (!existsSync(src)) {
    throw new Error(`Missing required file: ${src}. Run "npm run build" first.`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  return statSync(dest).size;
}

function buildInstallPs1() {
  return `$ErrorActionPreference = "Stop"
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetDir = Join-Path $env:USERPROFILE ".gemini\\config\\plugins\\skill-weave"

Write-Host "Installing SkillWeave plugin to: $TargetDir" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

$Items = @("plugin.json", "mcp_config.json", "README.md", "README_EN.md", "assets", "skills", "dist")
foreach ($Item in $Items) {
  $Src = Join-Path $SourceDir $Item
  if (Test-Path $Src) {
    Copy-Item -Path $Src -Destination $TargetDir -Recurse -Force
  }
}

Write-Host ""
Write-Host "SkillWeave installed successfully!" -ForegroundColor Green
Write-Host "Next step: Restart Antigravity (or reload MCP servers in Settings) to activate SkillWeave."
`;
}

function buildInstallSh() {
  return `#!/usr/bin/env sh
set -eu

SOURCE_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
TARGET_DIR="$HOME/.gemini/config/plugins/skill-weave"

echo "Installing SkillWeave plugin to: $TARGET_DIR"
mkdir -p "$TARGET_DIR"

for item in plugin.json mcp_config.json README.md README_EN.md assets skills dist; do
  if [ -e "$SOURCE_DIR/$item" ]; then
    rm -rf "$TARGET_DIR/$item"
    cp -R "$SOURCE_DIR/$item" "$TARGET_DIR/$item"
  fi
done

echo ""
echo "SkillWeave installed successfully!"
echo "Next step: Restart Antigravity (or reload MCP servers in Settings) to activate SkillWeave."
`;
}

function buildUninstallPs1() {
  return `param(
  [switch]$PurgeData
)
$ErrorActionPreference = "Stop"
$PluginDir = Join-Path $env:USERPROFILE ".gemini\\config\\plugins\\skill-weave"
$DataDir = Join-Path $env:USERPROFILE ".gemini\\antigravity\\plugin_data\\skill-weave"

if (Test-Path $PluginDir) {
  Remove-Item -Path $PluginDir -Recurse -Force
  Write-Host "Removed plugin directory: $PluginDir" -ForegroundColor Green
} else {
  Write-Host "Plugin directory not found: $PluginDir"
}

if ($PurgeData -and (Test-Path $DataDir)) {
  Remove-Item -Path $DataDir -Recurse -Force
  Write-Host "Removed plugin data directory: $DataDir" -ForegroundColor Yellow
} elseif (Test-Path $DataDir) {
  Write-Host "Kept user overlays & templates at: $DataDir (pass -PurgeData to remove)."
}

Write-Host "Restart Antigravity to complete uninstall. Original SKILL.md files and chat history are untouched."
`;
}

function buildUninstallSh() {
  return `#!/usr/bin/env sh
set -eu

PURGE_DATA=0
for arg in "$@"; do
  if [ "$arg" = "--purge-data" ]; then
    PURGE_DATA=1
  fi
done

PLUGIN_DIR="$HOME/.gemini/config/plugins/skill-weave"
DATA_DIR="$HOME/.gemini/antigravity/plugin_data/skill-weave"

if [ -d "$PLUGIN_DIR" ]; then
  rm -rf "$PLUGIN_DIR"
  echo "Removed plugin directory: $PLUGIN_DIR"
else
  echo "Plugin directory not found: $PLUGIN_DIR"
fi

if [ "$PURGE_DATA" -eq 1 ] && [ -d "$DATA_DIR" ]; then
  rm -rf "$DATA_DIR"
  echo "Removed plugin data directory: $DATA_DIR"
elif [ -d "$DATA_DIR" ]; then
  echo "Kept user overlays & templates at: $DATA_DIR (pass --purge-data to remove)."
fi

echo "Restart Antigravity to complete uninstall. Original SKILL.md files and chat history are untouched."
`;
}

function createZipArchive(stageRoot, zipPath) {
  if (existsSync(zipPath)) {
    rmSync(zipPath, { force: true });
  }
  if (process.platform === 'win32') {
    const res = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${stageRoot.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`,
      ],
      { stdio: 'inherit' },
    );
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`PowerShell Compress-Archive failed with exit code ${res.status}`);
    }
    return;
  }

  const res = spawnSync('zip', ['-r', '-9', zipPath, 'skill-weave'], {
    cwd: dirname(stageRoot),
    stdio: 'inherit',
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`zip command failed with exit code ${res.status}`);
  }
}

function main() {
  const skipBuild = process.argv.includes('--skip-build');
  const needsBuild =
    !existsSync(resolve(distDir, 'server.mjs')) || !existsSync(resolve(distDir, 'app.html'));

  if (!skipBuild || needsBuild) {
    console.log('[1/3] Running production build...');
    const buildRes = spawnSync(process.execPath, [resolve(repoRoot, 'scripts', 'build.mjs')], {
      cwd: repoRoot,
      stdio: 'inherit',
    });
    if (buildRes.error) throw buildRes.error;
    if (buildRes.status !== 0) {
      throw new Error(`Build failed with exit code ${buildRes.status}`);
    }
  }

  const pluginJson = JSON.parse(readFileSync(resolve(templateDir, 'plugin.json'), 'utf8'));
  const pkgJson = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const version = pluginJson.version || pkgJson.version || '0.1.0';

  const stageDir = resolve(releaseDir, 'skill-weave');
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  console.log('[2/3] Staging standalone Release bundle...');
  const filesToCopy = [
    [resolve(templateDir, 'plugin.json'), join(stageDir, 'plugin.json')],
    [resolve(templateDir, 'mcp_config.json'), join(stageDir, 'mcp_config.json')],
    [resolve(templateDir, 'assets', 'logo.svg'), join(stageDir, 'assets', 'logo.svg')],
    [
      resolve(templateDir, 'skills', 'skill-weave', 'SKILL.md'),
      join(stageDir, 'skills', 'skill-weave', 'SKILL.md'),
    ],
    [resolve(distDir, 'server.mjs'), join(stageDir, 'dist', 'server.mjs')],
    [resolve(distDir, 'app.html'), join(stageDir, 'dist', 'app.html')],
    [resolve(repoRoot, 'README.md'), join(stageDir, 'README.md')],
    [resolve(repoRoot, 'README_EN.md'), join(stageDir, 'README_EN.md')],
  ];

  let stagedBytes = 0;
  for (const [src, dest] of filesToCopy) {
    stagedBytes += copyChecked(src, dest);
  }

  const installPs1Path = join(stageDir, 'install.ps1');
  const installShPath = join(stageDir, 'install.sh');
  const uninstallPs1Path = join(stageDir, 'uninstall.ps1');
  const uninstallShPath = join(stageDir, 'uninstall.sh');

  writeFileSync(installPs1Path, buildInstallPs1(), 'utf8');
  writeFileSync(installShPath, buildInstallSh(), 'utf8');
  writeFileSync(uninstallPs1Path, buildUninstallPs1(), 'utf8');
  writeFileSync(uninstallShPath, buildUninstallSh(), 'utf8');

  if (process.platform !== 'win32') {
    chmodSync(installShPath, 0o755);
    chmodSync(uninstallShPath, 0o755);
  }

  const zipName = `skill-weave-v${version}.zip`;
  const zipPath = resolve(releaseDir, zipName);
  const shaPath = `${zipPath}.sha256`;

  console.log(`[3/3] Creating ${zipName}...`);
  createZipArchive(stageDir, zipPath);

  const zipBuffer = readFileSync(zipPath);
  const sha256 = createHash('sha256').update(zipBuffer).digest('hex');
  writeFileSync(shaPath, `${sha256}  ${zipName}\n`, 'utf8');

  // Remove unpacked staging folder so dist/release contains only final artifacts
  rmSync(stageDir, { recursive: true, force: true });

  console.log('');
  console.log(`Release archive ready:`);
  console.log(`  Archive : ${zipPath} (${formatBytes(zipBuffer.length)}, unpacked ${formatBytes(stagedBytes)})`);
  console.log(`  SHA-256 : ${sha256}`);
  console.log(`  Checksum: ${shaPath}`);
  console.log('Users can unzip and run install.ps1 / install.sh (no npm install or build required).');
}

main();

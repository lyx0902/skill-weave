import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const templateDir = resolve(repoRoot, 'plugin-template');
const distDir = resolve(repoRoot, 'dist');

function parseArgs(argv) {
  let dev = false;
  let targetDir = join(homedir(), '.gemini', 'config', 'plugins', 'skill-weave');

  for (const arg of argv) {
    if (arg === '--dev') {
      dev = true;
    } else if (arg.startsWith('--target=')) {
      targetDir = resolve(arg.slice('--target='.length));
    }
  }
  return { dev, targetDir };
}

function copyChecked(src, dest) {
  if (!existsSync(src)) {
    throw new Error(`Missing required file: ${src}. Run "npm run build" first.`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  return statSync(dest).size;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  const { dev, targetDir } = parseArgs(process.argv.slice(2));

  const filesToCopy = [
    [resolve(templateDir, 'plugin.json'), join(targetDir, 'plugin.json')],
    [resolve(templateDir, 'assets', 'logo.svg'), join(targetDir, 'assets', 'logo.svg')],
    [
      resolve(templateDir, 'skills', 'skill-weave', 'SKILL.md'),
      join(targetDir, 'skills', 'skill-weave', 'SKILL.md'),
    ],
    [resolve(distDir, 'server.mjs'), join(targetDir, 'dist', 'server.mjs')],
    [resolve(distDir, 'app.html'), join(targetDir, 'dist', 'app.html')],
  ];

  let totalBytes = 0;
  for (const [src, dest] of filesToCopy) {
    totalBytes += copyChecked(src, dest);
  }

  const mcpTemplatePath = resolve(templateDir, 'mcp_config.json');
  const mcpConfig = JSON.parse(readFileSync(mcpTemplatePath, 'utf8'));

  if (dev) {
    const devHtmlPath = resolve(repoRoot, 'packages', 'ui', 'dist', 'app.html');
    const serverEntry = mcpConfig.mcpServers?.['skill-weave'];
    if (!serverEntry) {
      throw new Error('Expected mcpServers["skill-weave"] in plugin-template/mcp_config.json');
    }
    serverEntry.env = {
      ...(serverEntry.env ?? {}),
      SKILL_WEAVE_APP_HTML: devHtmlPath,
    };
  }

  const mcpTargetPath = join(targetDir, 'mcp_config.json');
  const mcpSerialized = `${JSON.stringify(mcpConfig, null, 2)}\n`;
  writeFileSync(mcpTargetPath, mcpSerialized, 'utf8');
  totalBytes += Buffer.byteLength(mcpSerialized, 'utf8');

  console.log(`Installed SkillWeave plugin (${dev ? 'dev' : 'prod'} mode):`);
  console.log(`  target : ${targetDir}`);
  console.log(`  size   : ${formatBytes(totalBytes)}`);
  if (dev) {
    console.log(`  dev UI : ${resolve(repoRoot, 'packages', 'ui', 'dist', 'app.html')}`);
  }
  console.log('Next: run "npm run reload:mcp" (or restart the server in Antigravity MCP settings).');
}

main();

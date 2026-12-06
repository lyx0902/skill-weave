import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

function resolveDefaultServerName() {
  const pluginJson = JSON.parse(
    readFileSync(resolve(repoRoot, 'plugin-template', 'plugin.json'), 'utf8'),
  );
  const mcpConfig = JSON.parse(
    readFileSync(resolve(repoRoot, 'plugin-template', 'mcp_config.json'), 'utf8'),
  );
  const pluginName = pluginJson.name || 'skill-weave';
  const serverKey = Object.keys(mcpConfig.mcpServers || {})[0] || 'skill-weave';
  return `${pluginName}_${serverKey}`;
}

function parseArgs(argv) {
  let serverName;
  let verify = false;
  let all = false;
  for (const arg of argv) {
    if (arg === '--verify') {
      verify = true;
    } else if (arg === '--all') {
      all = true;
    } else if (arg.startsWith('--server=')) {
      serverName = arg.slice('--server='.length);
    } else if (!arg.startsWith('-')) {
      serverName = arg;
    }
  }
  return { serverName: serverName || resolveDefaultServerName(), verify, all };
}

async function callLsRpc(method, payload) {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN || '';
  const url = `http://${address}/exa.language_server_pb.LanguageServerService/${method}`;
  const headers = { 'Content-Type': 'application/json' };
  if (csrfToken) {
    headers['x-codeium-csrf-token'] = csrfToken;
  }
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}: ${body}`);
  }
  return { address, data: body ? JSON.parse(body) : {} };
}

function summarizePlugin(p) {
  const pathStr = String(p?.path || '').replace(/\\/g, '/');
  const dir = pathStr.split('/').filter(Boolean).pop() || p?.name;
  return {
    name: p?.name,
    displayName: p?.displayName,
    dir,
    disabled: Boolean(p?.disabled),
    isGlobal: Boolean(p?.isGlobal),
    skills: (p?.skills || []).map((s) => s?.name).filter(Boolean),
    mcpServers: p?.mcpServers ?? [],
    keys: Object.keys(p || {}).filter((k) => k !== 'skills'),
  };
}

async function main() {
  const { serverName, verify, all } = parseArgs(process.argv.slice(2));
  const payload = all ? {} : { serverName };

  console.log(`Calling RefreshMcpServers (${all ? 'all servers' : `server="${serverName}"`})...`);
  const { address, data } = await callLsRpc('RefreshMcpServers', payload);
  console.log(`RefreshMcpServers succeeded at ${address}: ${JSON.stringify(data)}`);

  if (verify) {
    const { data: pluginsResp } = await callLsRpc('GetAllPlugins', {});
    const plugins = Array.isArray(pluginsResp.plugins) ? pluginsResp.plugins : [];
    const target = plugins.find((p) => p?.name === 'skill-weave');
    if (!target) {
      throw new Error('Plugin "skill-weave" was not found in GetAllPlugins response.');
    }
    console.log('Verified plugin inventory entry:');
    console.log(JSON.stringify(summarizePlugin(target), null, 2));

    try {
      const { data: statesResp } = await callLsRpc('GetMcpServerStates', {});
      const states = Array.isArray(statesResp.states) ? statesResp.states : [];
      const getName = (s) => s?.serverName || s?.spec?.serverName || s?.serverId || s?.name || '';
      const swState = states.find((s) => String(getName(s)).includes('skill-weave'));
      console.log('MCP Server state:');
      console.log(
        JSON.stringify(
          swState
            ? {
                serverName: getName(swState),
                status: swState.status,
                error: swState.error,
                toolCount: Array.isArray(swState.tools) ? swState.tools.length : undefined,
                tools: Array.isArray(swState.tools)
                  ? swState.tools.map((t) => ({ name: t?.name, meta: t?._meta ?? t?.meta }))
                  : undefined,
                resourceCount: Array.isArray(swState.resources) ? swState.resources.length : undefined,
              }
            : { found: false, availableServers: states.map((s) => getName(s) || Object.keys(s || {})) },
          null,
          2,
        ),
      );
    } catch (err) {
      console.log('GetMcpServerStates note:', err instanceof Error ? err.message : err);
    }
  }
}

main().catch((err) => {
  console.error('[reload-mcp] Failed:', err instanceof Error ? err.message : err);
  console.error(
    'Ensure this script runs inside an Antigravity environment with ANTIGRAVITY_LS_ADDRESS and ANTIGRAVITY_CSRF_TOKEN set.',
  );
  process.exit(1);
});

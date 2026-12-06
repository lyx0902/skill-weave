import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SKILL_WEAVE_VERSION } from '@skill-weave/core';
import { SkillGraphService } from './graph-service.js';
import { resolveRuntimeConfig, type ServerRuntimeConfig } from './paths.js';
import { registerAppTools } from './tools-app.js';
import { APP_RESOURCE_MIME, APP_RESOURCE_URI, registerModelTools } from './tools-model.js';

export function createSkillWeaveServer(config: ServerRuntimeConfig = resolveRuntimeConfig()): McpServer {
  const server = new McpServer(
    {
      name: 'skill-weave',
      version: SKILL_WEAVE_VERSION,
    },
    {
      capabilities: {
        resources: {},
        tools: {},
      },
    },
  );

  const graphService = new SkillGraphService(config);

  server.registerResource(
    'skill-weave-app',
    APP_RESOURCE_URI,
    {
      title: 'SkillWeave Workbench',
      description: 'Self-contained single-file MCP App UI for SkillWeave.',
      mimeType: APP_RESOURCE_MIME,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async (uri) => {
      const html = readFileSync(config.appHtmlPath, 'utf8');
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: APP_RESOURCE_MIME,
            text: html,
            _meta: {
              ui: {
                prefersBorder: false,
              },
            },
          },
        ],
      };
    },
  );

  registerModelTools(server, config, graphService);
  registerAppTools(server, config, graphService);

  return server;
}

async function main(): Promise<void> {
  const config = resolveRuntimeConfig();
  const server = createSkillWeaveServer(config);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error('[skill-weave] Fatal server error:', err);
    process.exit(1);
  });
}

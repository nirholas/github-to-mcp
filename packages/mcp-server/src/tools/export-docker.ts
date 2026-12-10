/**
 * @fileoverview Export Docker configuration tool for MCP server
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import { TextContent, Tool } from '@modelcontextprotocol/sdk/types.js';
import {
  generateDockerCompose,
  generateDockerfile,
  generateDockerIgnore,
  dockerImageName,
  type OutputLanguage,
} from '@nirholas/github-to-mcp';

const LANGUAGES: OutputLanguage[] = ['typescript', 'python', 'go'];

/** File names a server written by `github-to-mcp` has, per language. */
const SERVER_FILES: Record<OutputLanguage, string> = {
  typescript: 'index.ts and package.json',
  python: 'server.py and requirements.txt',
  go: 'main.go and go.mod',
};

/**
 * Tool definition for exporting Docker configuration
 */
export const exportDockerTool: Tool = {
  name: 'export_docker',
  description: `Generate a Dockerfile, docker-compose.yml and .dockerignore for a server written by github-to-mcp.

The files match what the generator writes (TypeScript: index.ts and package.json, run with Node 22.18 or newer; Python: server.py and requirements.txt; Go: main.go and go.mod, built in a multi-stage image). Generated servers speak MCP over stdio and listen on no port, so the image exposes no port and has no health check. Start it with an open stdin: docker run -i --rm <image>.`,
  inputSchema: {
    type: 'object',
    properties: {
      language: {
        type: 'string',
        enum: LANGUAGES,
        description: 'The language the MCP server was generated in',
      },
      server_name: {
        type: 'string',
        description: 'Name for the Docker service and image (default: mcp-server)',
      },
      env_vars: {
        type: 'object',
        additionalProperties: { type: 'string' },
        description:
          'Environment variables to set, for example API_BASE_URL or GRAPHQL_ENDPOINT. Do not put secrets here: pass them with docker run -e at run time.',
      },
    },
    required: ['language'],
  },
};

/**
 * Handler for export_docker tool
 */
export async function handleExportDocker(args: {
  language: OutputLanguage;
  server_name?: string;
  env_vars?: Record<string, string>;
}): Promise<TextContent> {
  try {
    const { language, env_vars } = args;
    if (!LANGUAGES.includes(language)) {
      throw new Error(`language must be one of ${LANGUAGES.join(', ')}`);
    }
    const serviceName = args.server_name || 'mcp-server';
    const subject = { name: serviceName };
    const image = dockerImageName(serviceName);

    const dockerfile = generateDockerfile(subject, language, { env: env_vars });
    const compose = generateDockerCompose(subject, { env: env_vars });
    const ignore = generateDockerIgnore();

    return {
      type: 'text',
      text: `# Docker Configuration for ${serviceName}

Put these three files next to the generated server (${SERVER_FILES[language]}).

## Dockerfile

\`\`\`dockerfile
${dockerfile}\`\`\`

## docker-compose.yml

\`\`\`yaml
${compose}\`\`\`

## .dockerignore

\`\`\`
${ignore}\`\`\`

## Build and run

The server speaks MCP over stdio, so keep stdin open (-i):

\`\`\`bash
docker build -t ${image} .
docker run -i --rm ${image}
\`\`\`

## Use it from an MCP client

\`\`\`json
{
  "mcpServers": {
    "${serviceName.replace(/[^A-Za-z0-9_.-]/g, '-')}": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "${image}"]
    }
  }
}
\`\`\`
`,
    };
  } catch (error) {
    return {
      type: 'text',
      text: `Error generating Docker config: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Start an MCP server as a child process and list its tools over stdio,
 * exactly the way an MCP client such as Claude Desktop does.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

/**
 * @param {string} command Executable to run, for example `node`.
 * @param {string[]} args Arguments, for example `['./mcp-tools/index.ts']`.
 * @param {{ cwd?: string, env?: Record<string, string> }} [options]
 * @returns {Promise<Array<{ name: string, description?: string }>>}
 */
export async function listToolsOverStdio(command, args, options = {}) {
  const transport = new StdioClientTransport({
    command,
    args,
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'github-to-mcp-example', version: '1.0.0' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    return tools;
  } finally {
    await client.close();
  }
}

/**
 * Call one tool on a running stdio server and return the text it produced.
 */
export async function callToolOverStdio(command, args, toolName, toolArgs, options = {}) {
  const transport = new StdioClientTransport({
    command,
    args,
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'github-to-mcp-example', version: '1.0.0' });
  await client.connect(transport);
  try {
    const result = await client.callTool({ name: toolName, arguments: toolArgs });
    return result.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
  } finally {
    await client.close();
  }
}

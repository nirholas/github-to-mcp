import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { server } from '../index.js';

const petstore = readFileSync(
  fileURLToPath(new URL('../../../../tests/fixtures/openapi/petstore.yaml', import.meta.url)),
  'utf-8'
);

let client: Client;

beforeAll(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'protocol-test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
});

async function callText(name: string, args: Record<string, unknown>): Promise<string> {
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as Array<{ type: string; text: string }>;
  return content.map((c) => c.text).join('\n');
}

describe('github-to-mcp MCP server over the protocol', () => {
  it('lists its tools with input schemas', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'convert_repo',
        'list_extracted_tools',
        'analyze_repo_structure',
        'convert_openapi_to_mcp',
        'validate_mcp_server',
      ])
    );
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  it('convert_openapi_to_mcp turns a real OpenAPI document into tools with title and version', async () => {
    const text = await callText('convert_openapi_to_mcp', { spec: petstore });
    expect(text).toContain('**API Title:** Petstore API');
    expect(text).toContain('**Version:** 1.0.0');
    expect(text).toMatch(/\*\*Tools Extracted:\*\* [1-9]/);
  });

  it('convert_openapi_to_mcp reports a readable error for a document that is not a spec', async () => {
    const text = await callText('convert_openapi_to_mcp', { spec: 'just some prose' });
    expect(text.toLowerCase()).toContain('error');
  });
});

/**
 * Turn an OpenAPI spec into MCP tool definitions. Works offline.
 *
 *   node openapi-to-tools.mjs [path-to-spec]
 *
 * Defaults to the Petstore spec used by the test suite.
 */
import { fileURLToPath } from 'node:url';
import { parseSpec } from '@github-to-mcp/openapi-parser';

const defaultSpec = fileURLToPath(new URL('../tests/fixtures/openapi/petstore.yaml', import.meta.url));

export async function openApiToTools(specPath) {
  const result = await parseSpec(specPath, { format: 'openapi' });
  return result.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    method: tool.metadata.endpoint?.method,
    path: tool.metadata.endpoint?.path,
    parameters: Object.keys(tool.inputSchema.properties),
    required: tool.inputSchema.required ?? [],
  }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const specPath = process.argv[2] ?? defaultSpec;
  const tools = await openApiToTools(specPath);
  console.log(`${tools.length} MCP tools from ${specPath}\n`);
  for (const tool of tools) {
    console.log(`${tool.name}  (${String(tool.method).toUpperCase()} ${tool.path})`);
    console.log(`  parameters: ${tool.parameters.join(', ') || 'none'}  required: ${tool.required.join(', ') || 'none'}`);
  }
}

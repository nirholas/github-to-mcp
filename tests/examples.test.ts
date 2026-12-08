/**
 * The runnable examples in examples/: an OpenAPI spec becomes MCP tools, and a
 * generated server really starts and answers tools/list over stdio.
 * No network: the server files come from the same writer `result.save()` uses.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GithubToMcpGenerator } from '@nirholas/github-to-mcp';
// @ts-expect-error plain ESM example without type declarations
import { openApiToTools } from '../examples/openapi-to-tools.mjs';
// @ts-expect-error plain ESM example without type declarations
import { listToolsOverStdio } from '../examples/lib/stdio.mjs';

const petstore = fileURLToPath(new URL('./fixtures/openapi/petstore.yaml', import.meta.url));
const outDir = join(fileURLToPath(new URL('../examples/out', import.meta.url)), `test-${process.pid}`);

type Writer = {
  generateUniversalTools(owner: string, repo: string): unknown[];
  saveToFiles(tools: unknown[], repo: string, owner: string, dir: string): Promise<void>;
};

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

describe('examples', () => {
  it('openapi-to-tools turns the Petstore spec into tools with their required parameters', async () => {
    const tools = await openApiToTools(petstore);
    const byName = Object.fromEntries(tools.map((t: { name: string }) => [t.name, t]));
    expect(Object.keys(byName).sort()).toEqual(['create_pet', 'delete_pet', 'get_pet', 'list_pets', 'update_pet']);
    expect(byName.get_pet).toMatchObject({ method: 'GET', path: '/pets/{petId}', required: ['petId'] });
    expect(byName.create_pet.required).toEqual(['name']);
  });

  it('a generated server starts and lists its tools over stdio', async () => {
    const generator = new GithubToMcpGenerator() as unknown as Writer;
    await generator.saveToFiles(generator.generateUniversalTools('acme', 'widgets'), 'widgets', 'acme', outDir);

    const tools = await listToolsOverStdio('node', [join(outDir, 'index.ts')]);
    expect(tools.map((t: { name: string }) => t.name).sort()).toEqual(['get_readme', 'list_files', 'read_file', 'search_code']);
    expect(tools.find((t: { name: string }) => t.name === 'read_file').description).toContain('acme/widgets');
  });
});

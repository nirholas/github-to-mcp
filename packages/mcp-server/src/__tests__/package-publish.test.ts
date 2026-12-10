/**
 * @fileoverview The MCP server must install and run from npm (`npx -y @nirholas/github-to-mcp-server`)
 * and match its MCP Registry entry: no dependency that only resolves inside this workspace,
 * the unpublished parser bundled into the build, server.json pointing at this exact package
 * and version, serverInfo reporting the installed version, and a built bin that starts over stdio.
 */

import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { server } from '../index.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const pkg = JSON.parse(read('../../package.json'));
const serverJson = JSON.parse(read('../../../../server.json'));
const tsupConfig = read('../../tsup.config.ts');

describe('@nirholas/github-to-mcp-server package', () => {
  it('has no runtime dependency on an unpublished workspace package', () => {
    // pnpm publish rewrites workspace: ranges to the published version, so only
    // @nirholas/* packages (which are on npm) may use them; @github-to-mcp/* never ships.
    const deps = Object.entries(pkg.dependencies ?? {}) as [string, string][];
    const bad = deps.filter(
      ([name, range]) => name.startsWith('@github-to-mcp/') || (range.startsWith('workspace:') && !name.startsWith('@nirholas/'))
    );
    expect(bad).toEqual([]);
  });

  it('bundles the unpublished parser into the build', () => {
    expect(tsupConfig).toContain('noExternal');
    expect(tsupConfig).toContain('@github-to-mcp/openapi-parser');
  });

  it('is the package server.json registers, at the same version', () => {
    expect(pkg.mcpName).toBe(serverJson.name);
    const npmEntry = serverJson.packages.find((p: { registryType: string }) => p.registryType === 'npm');
    expect(npmEntry.identifier).toBe(pkg.name);
    expect(npmEntry.version).toBe(pkg.version);
    expect(serverJson.version).toBe(pkg.version);
  });

  it('reports the installed package version in serverInfo', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'version-test', version: '1.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      expect(client.getServerVersion()?.version).toBe(pkg.version);
    } finally {
      await client.close();
    }
  });

  it('starts from the built bin and answers over stdio', async () => {
    const pkgDir = fileURLToPath(new URL('../../', import.meta.url));
    execSync('npx tsup', { cwd: pkgDir, stdio: 'ignore' });
    const client = new Client({ name: 'bin-test', version: '1.0.0' });
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../../dist/index.mjs', import.meta.url))], stderr: 'ignore' })
    );
    try {
      expect(client.getServerVersion()?.version).toBe(pkg.version);
      const { tools } = await client.listTools();
      expect(tools.length).toBeGreaterThan(0);
    } finally {
      await client.close();
    }
  }, 60_000);
});

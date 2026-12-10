/**
 * The Go generator writes a handler for every tool that can run: the GitHub tools, the HTTP
 * requests and the GraphQL operations. It used to emit "TODO: Implement" echoes, leave HTTP tools
 * out, and was not reachable from generate() at all.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GoGenerator } from '../go-generator';
import { GithubToMcpGenerator } from '../index';
import { GraphQLExtractor } from '../graphql-extractor';
import { toolWithHttpHandler } from '../openapi-handlers';
import type { ExtractedTool } from '../types';

const gofmt = ['/usr/local/go/bin/gofmt', '/usr/bin/gofmt'].find(existsSync) ?? 'gofmt';
const hasGofmt = spawnSync(gofmt, ['-h']).error === undefined;

const extractor = new GraphQLExtractor();
const graphql = extractor.schemaToTools(
  extractor.parseSchema('type Query {\n  user(id: ID!): User\n}\ntype User { id: ID! }'),
  'https://api.acme.test/graphql',
  'acme',
  'acme',
);

const universal = (name: string): ExtractedTool => ({
  name,
  description: `The ${name} tool`,
  inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'A path' } }, required: [] },
  source: { type: 'universal', file: 'builtin', line: 0 },
});

const request = toolWithHttpHandler(
  {
    name: 'get_widget',
    description: 'Fetch a widget',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    source: { type: 'readme', file: 'README.md', line: 0 },
  },
  { method: 'GET', baseUrl: 'https://api.acme.test', path: '/widgets/{id}', parameters: [{ name: 'id', in: 'path' }] },
  new Set(),
  'http',
);

const readmeOnly: ExtractedTool = {
  name: 'GetWidget',
  description: 'Named in a README bullet list',
  inputSchema: { type: 'object', properties: {}, required: [] },
  source: { type: 'readme', file: 'README.md', line: 0 },
};

const tools = [universal('get_readme'), universal('read_file'), ...graphql, request, readmeOnly];

describe('the Go generator', () => {
  const generator = new GoGenerator();
  let code: string;
  beforeAll(() => {
    code = generator.generateServer(tools, 'acme', 'acme');
  });

  it('registers every tool that can run, HTTP requests included, and none that cannot', () => {
    const registered = [...code.matchAll(/mcp\.NewTool\("([^"]+)"/g)].map(m => m[1]);
    expect(registered.sort()).toEqual(['get_readme', 'get_widget', 'read_file', graphql[0].name].sort());
  });

  it('contains no placeholder text', () => {
    expect(code).not.toMatch(/\bTODO\b|not implemented|example\.com/i);
  });

  it('sends the HTTP request the tool was extracted with', () => {
    expect(code).toContain('callApi(ctx, httpCall{');
    expect(code).toContain('"https://api.acme.test"');
    expect(code).toContain('"/widgets/{id}"');
    expect(code).toContain('API_BASE_URL');
  });

  it('sends the GraphQL query to the endpoint it was extracted with', () => {
    expect(code).toContain('"https://api.acme.test/graphql"');
    expect(code).toContain('http.NewRequestWithContext(ctx, "POST"');
    expect(code).toContain('map[string]interface{}{"query": call.Query, "variables": variables}');
    expect(code).toContain('GRAPHQL_ENDPOINT');
    expect(code).toContain('Variables: []string{"id"}');
  });

  it('declares each argument the tool takes instead of one opaque schema string', () => {
    expect(code).not.toContain('"inputSchema"');
    expect(code).toContain('mcp.WithString("path"');
    expect(code).toContain('mcp.WithString("id"');
  });

  it('reads GITHUB_TOKEN in the GitHub tools', () => {
    expect(code).toContain('GITHUB_TOKEN');
  });

  it('calls NewToolResultError with the message alone', () => {
    expect(code).not.toMatch(/NewToolResultError\(-1/);
  });

  it('imports only what the tool mix uses', () => {
    const only = generator.generateServer([universal('get_readme')], 'acme', 'acme');
    expect(only).not.toContain('"bytes"');
    expect(only).not.toContain('"mime/multipart"');
    expect(only).not.toContain('func callApi');
    expect(only).not.toContain('func callGraphql');
    const http = generator.generateServer([request], 'acme', 'acme');
    expect(http).toContain('func callApi');
    expect(http).not.toContain('func githubGet');
    expect(http).not.toContain('func callGraphql');
  });

  it('writes a go.mod that names the module the code imports', () => {
    const mod = generator.generateGoMod('Acme Shop');
    expect(mod).toContain('module acme-shop-mcp');
    expect(mod).toContain('github.com/mark3labs/mcp-go');
  });

  it.skipIf(!hasGofmt)('is valid Go syntax', () => {
    const result = spawnSync(gofmt, ['-e'], { input: code, encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.skipIf(!hasGofmt)('is valid Go syntax for each kind of tool alone, so no import goes unused', () => {
    for (const mix of [[universal('get_readme')], [request], graphql, [universal('search_code'), request]]) {
      const plain = generator.generateServer(mix, 'acme', 'acme');
      const result = spawnSync(gofmt, ['-e'], { input: plain, encoding: 'utf8' });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    }
  });
});

describe('generate() with the Go output language', () => {
  it('writes main.go, go.mod and a README that tells how to build it', async () => {
    const out = mkdtempSync(join(tmpdir(), 'g2m-go-save-'));
    try {
      const generator = new GithubToMcpGenerator();
      const internals = generator as unknown as {
        generateCode(tools: ExtractedTool[], repo: string, owner: string, language?: string): string;
      };
      const generated = internals.generateCode(tools, 'acme', 'acme', 'go');
      expect(generated).toContain('package main');
      expect(generated).toContain('server.NewMCPServer');

      const saver = generator as unknown as {
        saveToFiles(
          tools: ExtractedTool[],
          repo: string,
          owner: string,
          dir: string,
          skipped: unknown[],
          language: string,
        ): Promise<void>;
      };
      await saver.saveToFiles(tools, 'acme', 'acme', out, [], 'go');
      expect(readdirSync(out).sort()).toEqual(['README.md', 'go.mod', 'main.go']);
      const readme = readFileSync(join(out, 'README.md'), 'utf8');
      expect(readme).toContain('go build');
      expect(readme).toContain('Go 1.23');
      expect(readme).toContain('go mod tidy');
      expect(readme).not.toContain('npm');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

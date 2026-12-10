/**
 * The Go generator writes a handler only for the tools it can run: the universal GitHub tools
 * and GraphQL operations. It used to emit "TODO: Implement" echoes and a "not implemented"
 * result for everything else, and called a mark3labs/mcp-go function with the wrong arguments.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { GoGenerator } from '../go-generator';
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
  { method: 'GET', baseUrl: 'https://api.acme.test', path: '/widgets/{id}', pathParams: ['id'], queryParams: [] },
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

  it('supports the universal and GraphQL tools, and no tool without something to run', () => {
    expect(generator.supports(universal('get_readme'))).toBe(true);
    expect(generator.supports(graphql[0])).toBe(true);
    expect(generator.supports(readmeOnly)).toBe(false);
    expect(generator.supports(request)).toBe(false);
  });

  it('registers only those tools', () => {
    const registered = [...code.matchAll(/mcp\.NewTool\("([^"]+)"/g)].map(m => m[1]);
    expect(registered.sort()).toEqual(['get_readme', 'read_file', graphql[0].name].sort());
  });

  it('contains no placeholder text', () => {
    expect(code).not.toMatch(/\bTODO\b|not implemented/i);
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
  });

  it('calls NewToolResultError with the message alone', () => {
    expect(code).not.toMatch(/NewToolResultError\(-1/);
  });

  it.skipIf(!hasGofmt)('is valid Go syntax', () => {
    const result = spawnSync(gofmt, ['-e'], { input: code, encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.skipIf(!hasGofmt)('is valid Go syntax when there is no GraphQL tool, so no unused import', () => {
    const plain = generator.generateServer([universal('get_readme')], 'acme', 'acme');
    expect(plain).not.toContain('"bytes"');
    expect(plain).not.toContain('"strings"');
    expect(spawnSync(gofmt, ['-e'], { input: plain, encoding: 'utf8' }).status).toBe(0);
  });
});

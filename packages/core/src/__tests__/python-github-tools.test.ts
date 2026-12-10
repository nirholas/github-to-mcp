/**
 * The Python server's four GitHub tools run against a real local HTTP server standing in for
 * api.github.com. They must read GITHUB_TOKEN like the TypeScript and Go servers do (code search
 * needs it) and percent-encode the search query and file paths instead of pasting them into the URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile, spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { GithubToMcpGenerator } from '../index';
import type { ExtractedTool } from '../types';

const run = promisify(execFile);
const hasHttpx = spawnSync('python3', ['-c', 'import httpx']).status === 0;

type Seen = { url: string; headers: Record<string, string> };
type Scenario = { name: string; tool: string; args: Record<string, unknown>; env: Record<string, string> };

const scenarios: Scenario[] = [
  { name: 'search', tool: 'search_code', args: { query: 'a b&c=d#e' }, env: {} },
  { name: 'searchToken', tool: 'search_code', args: { query: 'x' }, env: { GITHUB_TOKEN: 'tok' } },
  { name: 'read', tool: 'read_file', args: { path: 'docs/my file#1.md' }, env: {} },
  { name: 'list', tool: 'list_files', args: { path: 'src/a b' }, env: {} },
  { name: 'readme', tool: 'get_readme', args: {}, env: { GITHUB_TOKEN: 'tok' } },
  { name: 'limited', tool: 'search_code', args: { query: 'limited' }, env: {} },
];

let server: Server;
let dir: string;
let log: Seen[] = [];
let outcomes: Record<string, { ok: boolean; text: string }> = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    log.push({ url: req.url ?? '', headers: req.headers as Record<string, string> });
    if (req.url?.includes('limited')) {
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end('{}');
    } else if (req.url?.startsWith('/search/code')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ items: [{ path: 'a.ts', html_url: 'https://github.test/a.ts' }] }));
    } else if (req.url?.includes('/contents/src')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ name: 'a.ts', type: 'file', path: 'src/a b/a.ts' }]));
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('file body');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  if (!hasHttpx) return;
  dir = await mkdtemp(join(tmpdir(), 'g2m-py-github-'));
  const universal = (name: string): ExtractedTool => ({
    name,
    description: name,
    inputSchema: { type: 'object', properties: {}, required: [] },
    source: { type: 'universal', file: 'generated' },
  });
  const tools = ['get_readme', 'list_files', 'read_file', 'search_code'].map(universal);
  const generator = new GithubToMcpGenerator() as unknown as {
    generateCode(tools: ExtractedTool[], repo: string, owner: string, language: string): string;
  };
  const source = generator.generateCode(tools, 'shop', 'acme', 'python').replaceAll('https://api.github.com', origin);
  await writeFile(join(dir, 'server_under_test.py'), source);
  await writeFile(
    join(dir, 'driver.py'),
    `import asyncio, json, os, sys, types

# The generated server imports the MCP SDK; a stand-in lets it load without that package
class _Server:
    def __init__(self, name): self.name = name
    def list_tools(self): return lambda fn: fn
    def call_tool(self): return lambda fn: fn
class _Text:
    def __init__(self, type, text): self.type, self.text = type, text
class _Tool:
    def __init__(self, **kw): self.__dict__.update(kw)
for name, attrs in {
    "mcp": {}, "mcp.server": {"Server": _Server},
    "mcp.server.stdio": {"stdio_server": None},
    "mcp.types": {"Tool": _Tool, "TextContent": _Text},
}.items():
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module

sys.path.insert(0, ${JSON.stringify(dir)})
import server_under_test as generated

scenarios = json.loads(${JSON.stringify(JSON.stringify(scenarios))})

async def main():
    out = {}
    for s in scenarios:
        os.environ.pop("GITHUB_TOKEN", None)
        os.environ.update(s["env"])
        try:
            result = await generated.call_tool(s["tool"], s["args"])
            out[s["name"]] = {"ok": True, "text": result[0].text}
        except Exception as error:
            out[s["name"]] = {"ok": False, "text": str(error)}
    print(json.dumps(out))

asyncio.run(main())
`,
  );
  const result = await run('python3', [join(dir, 'driver.py')], { encoding: 'utf8' });
  outcomes = JSON.parse(result.stdout);
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe.skipIf(!hasHttpx)('the Python GitHub tools', () => {
  it('percent-encodes the search query and keeps the repository filter', () => {
    expect(log[0].url).toBe('/search/code?q=a%20b%26c%3Dd%23e+repo:acme/shop');
    expect(outcomes.search.ok).toBe(true);
    expect(JSON.parse(outcomes.search.text)).toEqual([{ file: 'a.ts', url: 'https://github.test/a.ts' }]);
  });

  it('percent-encodes file paths and keeps the slashes', () => {
    expect(log[2].url).toBe('/repos/acme/shop/contents/docs/my%20file%231.md');
    expect(log[3].url).toBe('/repos/acme/shop/contents/src/a%20b');
  });

  it('sends GITHUB_TOKEN as a bearer token when it is set, and nothing when it is not', () => {
    expect(log[0].headers.authorization).toBeUndefined();
    expect(log[1].headers.authorization).toBe('Bearer tok');
    expect(log[4].headers.authorization).toBe('Bearer tok');
  });

  it('asks for the raw file body and names GITHUB_TOKEN when GitHub refuses the search', () => {
    expect(log[2].headers.accept).toBe('application/vnd.github.raw');
    expect(outcomes.limited.text).toContain('GITHUB_TOKEN');
  });
});

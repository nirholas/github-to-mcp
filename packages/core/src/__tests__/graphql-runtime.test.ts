/**
 * The generated GraphQL handlers, TypeScript and Python, run against a real local HTTP server
 * that records what it receives. Each request must carry the document the schema produced and the
 * arguments as variables, go to the endpoint the repository states (or the one GRAPHQL_ENDPOINT
 * names), and fail with a configuration error when neither exists.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile, spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { GithubToMcpGenerator } from '../index';
import { PythonGenerator } from '../python-generator';
import { GraphQLExtractor } from '../graphql-extractor';
import type { ExtractedTool } from '../types';
import { SDL } from './graphql-fixture';

const run = promisify(execFile);
const hasHttpx = spawnSync('python3', ['-c', 'import httpx']).status === 0;

type Seen = { method: string; url: string; headers: Record<string, string>; body: { query: string; variables: Record<string, unknown> } };
type Outcome = { ok: boolean; text: string };

type Scenario = { name: string; tool: string; args: Record<string, unknown>; env: Record<string, string>; bare?: boolean };

let server: Server;
let origin: string;
let dir: string;
let stated: ExtractedTool[];
let bare: ExtractedTool[];
let scenarios: Scenario[];
let log: Seen[] = [];
const ts: { seen: Seen[]; outcomes: Record<string, Outcome> } = { seen: [], outcomes: {} };
const py: { seen: Seen[]; outcomes: Record<string, Outcome> } = { seen: [], outcomes: {} };

type Internals = { generateCode(tools: ExtractedTool[], repo: string, owner: string): string };

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw);
      log.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers as Record<string, string>, body });
      if (req.url === '/down') {
        res.writeHead(502, { 'content-type': 'text/plain' });
        res.end('bad gateway');
      } else if (body.query.includes('deleteUser')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: null, errors: [{ message: 'not allowed' }] }));
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: { echoed: body.variables } }));
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const extractor = new GraphQLExtractor();
  const schema = extractor.parseSchema(SDL, 'schema.graphql');
  stated = extractor.schemaToTools(schema, `${origin}/graphql`, 'acme', 'shop');
  bare = extractor.schemaToTools(schema, undefined, 'acme', 'shop');

  scenarios = [
    { name: 'user', tool: 'graphql_user', args: { id: '7' }, env: {} },
    { name: 'users', tool: 'graphql_users', args: { ids: ['1', '2'], limit: 5 }, env: {} },
    { name: 'create', tool: 'graphql_createUser', args: { input: { name: 'Ann', role: 'ADMIN', tags: ['a'], address: { street: '1 Main' } } }, env: {} },
    { name: 'token', tool: 'graphql_user', args: { id: '7' }, env: { GRAPHQL_TOKEN: 'tok' } },
    { name: 'errors', tool: 'graphql_deleteUser', args: { id: '1' }, env: {} },
    { name: 'override', tool: 'graphql_user', args: { id: '7' }, env: { GRAPHQL_ENDPOINT: `${origin}/override` } },
    { name: 'down', tool: 'graphql_user', args: { id: '7' }, env: { GRAPHQL_ENDPOINT: `${origin}/down` } },
    { name: 'unconfigured', tool: 'graphql_user', args: { id: '7' }, env: {}, bare: true },
    { name: 'configured', tool: 'graphql_user', args: { id: '7' }, env: { GRAPHQL_ENDPOINT: `${origin}/graphql` }, bare: true },
  ];

  dir = await mkdtemp(join(tmpdir(), 'g2m-gql-'));
  const generator = new GithubToMcpGenerator() as unknown as Internals;

  // TypeScript: the handlers exactly as the generated server holds them
  for (const [file, tools] of [['stated', stated], ['bare', bare]] as const) {
    const code = generator.generateCode(tools, 'shop', 'acme');
    const body = code.slice(code.indexOf('// Tool functions'), code.indexOf('// Start server'));
    await writeFile(join(dir, `${file}.ts`), `${body}\nexport { ${tools.filter(t => t.graphql).map(t => t.handler).join(', ')} };\n`);
  }
  await writeFile(
    join(dir, 'driver.ts'),
    `import * as stated from './stated.ts';
import * as bare from './bare.ts';
const scenarios = ${JSON.stringify(scenarios)};
const out: Record<string, { ok: boolean; text: string }> = {};
for (const s of scenarios) {
  delete process.env.GRAPHQL_ENDPOINT;
  delete process.env.GRAPHQL_TOKEN;
  Object.assign(process.env, s.env);
  const fn = ((s.bare ? bare : stated) as Record<string, (a: unknown) => Promise<any>>)[s.tool];
  try {
    const result = await fn(s.args);
    out[s.name] = { ok: !result.isError, text: result.content[0].text };
  } catch (error) {
    out[s.name] = { ok: false, text: (error as Error).message };
  }
}
console.log(JSON.stringify(out));
`
  );
  log = [];
  const tsRun = await run(process.execPath, [join(dir, 'driver.ts')], { encoding: 'utf8' });
  ts.outcomes = JSON.parse(tsRun.stdout);
  ts.seen = log;

  if (hasHttpx) {
    // Python: the server's shared GraphQL code, called with the same operations and arguments
    const python = new PythonGenerator().generateServer(stated, 'shop', 'acme');
    const runtime = python.slice(python.indexOf('# GraphQL access for tools'), python.indexOf('@server.list_tools()'));
    const calls = {
      stated: Object.fromEntries(stated.map(t => [t.name, t.graphql])),
      bare: Object.fromEntries(bare.map(t => [t.name, t.graphql])),
    };
    await writeFile(
      join(dir, 'driver.py'),
      `import asyncio, json, os, re
from typing import Any

class TextContent:
    def __init__(self, type, text):
        self.type, self.text = type, text

${runtime}
calls = json.loads(${JSON.stringify(JSON.stringify(calls))})
scenarios = json.loads(${JSON.stringify(JSON.stringify(scenarios))})

async def main():
    out = {}
    for s in scenarios:
        os.environ.pop("GRAPHQL_ENDPOINT", None)
        os.environ.pop("GRAPHQL_TOKEN", None)
        os.environ.update(s["env"])
        call = calls["bare" if s.get("bare") else "stated"][s["tool"]]
        try:
            result = await call_graphql(call, s["args"])
            out[s["name"]] = {"ok": True, "text": result[0].text}
        except Exception as error:
            out[s["name"]] = {"ok": False, "text": str(error)}
    print(json.dumps(out))

asyncio.run(main())
`
    );
    log = [];
    const pyRun = await run('python3', [join(dir, 'driver.py')], { encoding: 'utf8' });
    py.outcomes = JSON.parse(pyRun.stdout);
    py.seen = log;
  }
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

const queryOf = (name: string) => stated.find(t => t.name === name)!.graphql!.query;

function behaves(label: string, result: () => typeof ts, enabled = true) {
  const suite = enabled ? describe : describe.skip;
  suite(label, () => {
    // The unconfigured scenario sends nothing, so request n belongs to scenario n for the first seven, then `configured`
    const at = (name: string) => {
      const order = ['user', 'users', 'create', 'token', 'errors', 'override', 'down', 'configured'];
      return result().seen[order.indexOf(name)];
    };

    it('sends the document the schema produced, with the arguments as variables', () => {
      expect(at('user').method).toBe('POST');
      expect(at('user').url).toBe('/graphql');
      expect(at('user').headers['content-type']).toContain('application/json');
      expect(at('user').body.query).toBe(queryOf('graphql_user'));
      expect(at('user').body.variables).toEqual({ id: '7' });
    });

    it('leaves out an argument the model did not give, and sends lists and input objects whole', () => {
      expect(at('users').body.query).toBe(queryOf('graphql_users'));
      expect(at('users').body.variables).toEqual({ ids: ['1', '2'], limit: 5 });
      expect(at('create').body.query).toBe(queryOf('graphql_createUser'));
      expect(at('create').body.variables).toEqual({
        input: { name: 'Ann', role: 'ADMIN', tags: ['a'], address: { street: '1 Main' } },
      });
    });

    it('sends a bearer token only when GRAPHQL_TOKEN is set', () => {
      expect(at('user').headers.authorization).toBeUndefined();
      expect(at('token').headers.authorization).toBe('Bearer tok');
    });

    it('returns the data of a successful query', () => {
      expect(result().outcomes.user.ok).toBe(true);
      expect(JSON.parse(result().outcomes.user.text)).toEqual({ echoed: { id: '7' } });
    });

    it('reports GraphQL errors as an error result', () => {
      expect(result().outcomes.errors.ok).toBe(false);
      expect(result().outcomes.errors.text).toContain('not allowed');
    });

    it('reports an HTTP failure with its status and body', () => {
      expect(result().outcomes.down.ok).toBe(false);
      expect(result().outcomes.down.text).toContain('502');
      expect(result().outcomes.down.text).toContain('bad gateway');
    });

    it('lets GRAPHQL_ENDPOINT override the endpoint the repository states', () => {
      expect(at('override').url).toBe('/override');
    });

    it('fails with a configuration error, and sends nothing, when no endpoint is known', () => {
      expect(result().outcomes.unconfigured.ok).toBe(false);
      expect(result().outcomes.unconfigured.text).toContain('GRAPHQL_ENDPOINT');
      expect(result().seen).toHaveLength(8);
    });

    it('works against an endpoint supplied only through GRAPHQL_ENDPOINT', () => {
      expect(result().outcomes.configured.ok).toBe(true);
      expect(at('configured').body.query).toBe(queryOf('graphql_user'));
    });
  });
}

behaves('the TypeScript server', () => ts);
behaves('the Python server', () => py, hasHttpx);

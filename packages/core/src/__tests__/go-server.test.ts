/**
 * The Go server is built with the Go toolchain and driven over stdio, as an MCP client would,
 * against a real local HTTP server that records what it receives. The server mixes OpenAPI
 * operations, GraphQL operations and the GitHub tools, so one compile covers every runtime the
 * generator can emit. The test skips itself when Go, or the module download, is not available.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GithubToMcpGenerator } from '../index';
import { GraphQLExtractor } from '../graphql-extractor';
import { toolWithHttpHandler } from '../openapi-handlers';
import type { ExtractedTool } from '../types';
import { SDL } from './graphql-fixture';

const goBinary = ['/usr/local/go/bin/go', '/usr/bin/go', '/usr/lib/go/bin/go'].find(existsSync) ?? 'go';
const hasGo = spawnSync(goBinary, ['version']).status === 0;

type Seen = { method: string; url: string; headers: Record<string, string>; body: string };
type Reply = { ok: boolean; text: string };
type Call = { tool: string; arguments?: Record<string, unknown> };

const responses = { '200': { description: 'ok' } };

function buildSpec(origin: string) {
  return {
    openapi: '3.0.3',
    info: { title: 'Pet shop', version: '1.0.0' },
    servers: [{ url: `${origin}/shop/v1` }],
    components: { securitySchemes: { shopBearer: { type: 'http', scheme: 'bearer' } } },
    paths: {
      '/pets/{petId}': {
        get: {
          operationId: 'getPet',
          security: [{ shopBearer: [] }],
          parameters: [
            { name: 'petId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
            { name: 'tags', in: 'query', schema: { type: 'array', items: { type: 'string' } } },
            { name: 'X-Trace', in: 'header', schema: { type: 'string' } },
          ],
          responses,
        },
      },
      '/pets': {
        post: {
          operationId: 'createPet',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string' },
                    age: { type: 'integer' },
                    vaccinated: { type: 'boolean' },
                    owner: { type: 'object', properties: { id: { type: 'string' } } },
                  },
                },
              },
            },
          },
          responses,
        },
      },
      '/login': {
        post: {
          operationId: 'logIn',
          requestBody: {
            required: true,
            content: {
              'application/x-www-form-urlencoded': {
                schema: {
                  type: 'object',
                  required: ['username'],
                  properties: {
                    username: { type: 'string' },
                    password: { type: 'string' },
                    scope: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
            },
          },
          responses,
        },
      },
      '/files': {
        post: {
          operationId: 'uploadFile',
          requestBody: {
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    title: { type: 'string' },
                    labels: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
            },
          },
          responses,
        },
      },
      '/broken': {
        get: { operationId: 'getBroken', responses },
      },
    },
  };
}

type Internals = {
  github: { findApiSpecs(owner: string, repo: string): Promise<unknown[]> };
  extractFromOpenApi(owner: string, repo: string): Promise<ExtractedTool[]>;
  generateCode(tools: ExtractedTool[], repo: string, owner: string, language?: string): string;
};

let server: Server;
let origin: string;
let dir: string;
let binary: string;
let ready = false;
let tools: ExtractedTool[] = [];
let log: Seen[] = [];
let setup = '';

const goEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  ...process.env,
  GOFLAGS: '-mod=mod',
  GOTOOLCHAIN: 'local',
  PATH: `${process.env.PATH ?? ''}:/usr/local/go/bin`,
  ...extra,
});

function toolFor(name: string): ExtractedTool {
  const tool = tools.find(t => t.name === name);
  if (!tool) throw new Error(`The generated server has no tool ${name}`);
  return tool;
}

/** Start the compiled server, speak MCP to it over stdio, and return one reply per call */
function converse(env: Record<string, string>, calls: Call[]): Promise<Reply[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], { env: goEnv({ GRAPHQL_ENDPOINT: '', API_BASE_URL: '', ...env }), stdio: ['pipe', 'pipe', 'pipe'] });
    const replies: Reply[] = [];
    let buffer = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The Go server gave ${replies.length} of ${calls.length} replies in time. stderr: ${stderr}`));
    }, 30000);
    child.stderr.on('data', chunk => (stderr += chunk));
    child.on('error', reject);
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        if (message.id === 1) {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
          calls.forEach((call, index) =>
            child.stdin.write(
              JSON.stringify({ jsonrpc: '2.0', id: index + 2, method: 'tools/call', params: { name: call.tool, arguments: call.arguments ?? {} } }) + '\n',
            ),
          );
        } else if (message.id >= 2) {
          const result = message.result;
          replies[message.id - 2] = message.error
            ? { ok: false, text: message.error.message }
            : { ok: !result.isError, text: result.content?.[0]?.text ?? '' };
          if (replies.filter(Boolean).length === calls.length) {
            clearTimeout(timer);
            child.kill();
            resolve(replies);
          }
        }
      }
    });
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'g2m-test', version: '1.0.0' } },
      }) + '\n',
    );
  });
}

function listTools(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], { env: goEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    let buffer = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('The Go server did not list its tools in time'));
    }, 30000);
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (message.id === 1) {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
        } else if (message.id === 2) {
          clearTimeout(timer);
          child.kill();
          resolve(message.result.tools.map((t: { name: string }) => t.name));
        }
      }
    });
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'g2m-test', version: '1.0.0' } },
      }) + '\n',
    );
  });
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      log.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers as Record<string, string>, body });
      if (req.url?.startsWith('/shop/v1/broken')) {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end('the shop is closed');
      } else if (req.url?.endsWith('/graphql')) {
        const parsed = JSON.parse(body);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          parsed.query.includes('deleteUser')
            ? JSON.stringify({ data: null, errors: [{ message: 'not allowed' }] })
            : JSON.stringify({ data: { echoed: parsed.variables } }),
        );
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const generator = new GithubToMcpGenerator() as unknown as Internals;
  generator.github.findApiSpecs = async () => [{ type: 'openapi', version: '3.0.3', spec: buildSpec(origin), path: 'openapi.json' }];
  const openapi = await generator.extractFromOpenApi('acme', 'shop');
  const extractor = new GraphQLExtractor();
  const graphql = extractor.schemaToTools(extractor.parseSchema(SDL, 'schema.graphql'), `${origin}/graphql`, 'acme', 'shop');
  const github = ['get_readme', 'list_files', 'read_file', 'search_code'].map(
    (name): ExtractedTool => ({
      name,
      description: `The ${name} tool`,
      inputSchema: { type: 'object', properties: { path: { type: 'string' }, query: { type: 'string' } }, required: [] },
      source: { type: 'universal', file: 'builtin', line: 0 },
    }),
  );
  // A request from a README names a path and no host
  const unconfigured = toolWithHttpHandler(
    {
      name: 'get_unconfigured',
      description: 'A request whose host is not stated anywhere',
      inputSchema: { type: 'object', properties: {}, required: [] },
      source: { type: 'readme', file: 'README.md', line: 0 },
    },
    { method: 'GET', path: '/status', parameters: [] },
    new Set(),
    'http',
  );
  tools = [...github, ...openapi, unconfigured, ...graphql];

  dir = await mkdtemp(join(tmpdir(), 'g2m-go-'));
  if (!hasGo) {
    setup = 'the Go toolchain is not installed';
    return;
  }
  await writeFile(join(dir, 'main.go'), generator.generateCode(tools, 'shop', 'acme', 'go'));
  await writeFile(join(dir, 'go.mod'), new (await import('../go-generator')).GoGenerator().generateGoMod('shop'));
  binary = join(dir, 'server');

  const tidy = spawnSync(goBinary, ['mod', 'tidy'], { cwd: dir, env: goEnv(), encoding: 'utf8', timeout: 240000 });
  if (tidy.status !== 0) {
    setup = `go mod tidy failed (module download unavailable?): ${tidy.stderr.slice(0, 300)}`;
    return;
  }
  const build = spawnSync(goBinary, ['build', '-o', binary, '.'], { cwd: dir, env: goEnv(), encoding: 'utf8', timeout: 240000 });
  if (build.status !== 0) throw new Error(`The generated Go server does not compile:\n${build.stderr}`);
  ready = true;
}, 520000);

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

const after = (before: number) => log.slice(before);

describe('the generated Go server, compiled and driven over stdio', () => {
  it('compiles, and lists every callable tool', async ctx => {
    if (!ready) return ctx.skip(setup);
    const listed = await listTools();
    expect(listed.sort()).toEqual(tools.map(t => t.name).sort());
  });

  it('puts path, query and header arguments where the operation says, with the bearer token from the environment', async ctx => {
    if (!ready) return ctx.skip(setup);
    const auth = toolFor('get_pet').http?.auth;
    expect(auth?.kind).toBe('bearer');
    const before = log.length;
    const [reply] = await converse({ API_BASE_URL: '', [auth!.env]: 'sekret' }, [
      { tool: 'get_pet', arguments: { petId: 'a b/c', limit: 5, tags: ['x', 'y z'], 'X-Trace': 't-1' } },
    ]);
    const seen = after(before)[0];
    expect(reply.ok).toBe(true);
    expect(JSON.parse(reply.text)).toEqual({ ok: true });
    expect(seen.method).toBe('GET');
    expect(seen.url.split('?')[0]).toBe('/shop/v1/pets/a%20b%2Fc');
    const query = new URLSearchParams(seen.url.split('?')[1]);
    expect(query.get('limit')).toBe('5');
    expect(query.getAll('tags')).toEqual(['x', 'y z']);
    expect(seen.headers['x-trace']).toBe('t-1');
    expect(seen.headers.authorization).toBe('Bearer sekret');
  });

  it('sends a JSON body with its types intact, and no credential when none is set', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    const [reply] = await converse({}, [
      { tool: 'create_pet', arguments: { name: 'Rex', age: 3, vaccinated: true, owner: { id: 'o1' } } },
    ]);
    const seen = after(before)[0];
    expect(reply.ok).toBe(true);
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe('/shop/v1/pets');
    expect(seen.headers['content-type']).toContain('application/json');
    expect(JSON.parse(seen.body)).toEqual({ name: 'Rex', age: 3, vaccinated: true, owner: { id: 'o1' } });
    expect(seen.headers.authorization).toBeUndefined();
  });

  it('encodes a form body and a multipart upload the way the operation declares', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    await converse({}, [
      { tool: 'log_in', arguments: { username: 'ann', password: 'p&ss word=1', scope: ['read', 'write'] } },
      { tool: 'upload_file', arguments: { file: 'file bytes', title: 'Q3 report', labels: ['a', 'b'] } },
    ]);
    const seen = after(before);
    const form = seen.find(s => s.url === '/shop/v1/login')!;
    expect(form.headers['content-type']).toContain('application/x-www-form-urlencoded');
    const fields = new URLSearchParams(form.body);
    expect(fields.get('username')).toBe('ann');
    expect(fields.get('password')).toBe('p&ss word=1');
    expect(fields.getAll('scope')).toEqual(['read', 'write']);

    const upload = seen.find(s => s.url === '/shop/v1/files')!;
    expect(upload.headers['content-type']).toContain('multipart/form-data; boundary=');
    expect(upload.body).toContain('name="file"; filename="file"');
    expect(upload.body).toContain('file bytes');
    expect(upload.body).toContain('name="title"');
    expect(upload.body).toContain('Q3 report');
    expect(upload.body.match(/name="labels"/g)).toHaveLength(2);
  });

  it('lets API_BASE_URL override the document server', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    await converse({ API_BASE_URL: `${origin}/mirror/` }, [{ tool: 'create_pet', arguments: { name: 'Rex' } }]);
    expect(after(before)[0].url).toBe('/mirror/pets');
  });

  it('fails with a configuration error, and sends nothing, when a request names no host', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    const [reply] = await converse({}, [{ tool: 'get_unconfigured' }]);
    expect(reply.ok).toBe(false);
    expect(reply.text).toContain('API_BASE_URL');
    expect(after(before)).toHaveLength(0);
  });

  it('reports a missing path argument and an HTTP failure as error results', async ctx => {
    if (!ready) return ctx.skip(setup);
    const [missing, broken] = await converse({}, [{ tool: 'get_pet' }, { tool: 'get_broken' }]);
    expect(missing.ok).toBe(false);
    expect(missing.text).toContain('petId');
    expect(broken.ok).toBe(false);
    expect(broken.text).toContain('500');
    expect(broken.text).toContain('the shop is closed');
  });

  it('sends the GraphQL document the schema produced with the arguments as variables', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    const [user, users, errors] = await converse({ GRAPHQL_TOKEN: 'tok' }, [
      { tool: 'graphql_user', arguments: { id: '7' } },
      { tool: 'graphql_users', arguments: { ids: ['1', '2'], limit: 5 } },
      { tool: 'graphql_deleteUser', arguments: { id: '1' } },
    ]);
    const seen = after(before).filter(s => s.url === '/graphql');
    expect(seen).toHaveLength(3);
    const byQuery = (name: string) => seen.find(s => JSON.parse(s.body).query === toolFor(name).graphql!.query)!;
    expect(byQuery('graphql_user').method).toBe('POST');
    expect(byQuery('graphql_user').headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(byQuery('graphql_user').body).variables).toEqual({ id: '7' });
    expect(JSON.parse(byQuery('graphql_users').body).variables).toEqual({ ids: ['1', '2'], limit: 5 });
    expect(user.ok).toBe(true);
    expect(JSON.parse(user.text)).toEqual({ echoed: { id: '7' } });
    expect(users.ok).toBe(true);
    expect(errors.ok).toBe(false);
    expect(errors.text).toContain('not allowed');
  });

  it('lets GRAPHQL_ENDPOINT override the endpoint the repository states', async ctx => {
    if (!ready) return ctx.skip(setup);
    const before = log.length;
    await converse({ GRAPHQL_ENDPOINT: `${origin}/other/graphql` }, [{ tool: 'graphql_user', arguments: { id: '7' } }]);
    expect(after(before)[0].url).toBe('/other/graphql');
  });

  it('answers a GitHub tool without crashing when GitHub cannot be reached', async ctx => {
    if (!ready) return ctx.skip(setup);
    const [reply] = await converse({ HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: '', no_proxy: '' }, [{ tool: 'get_readme' }]);
    expect(reply.ok).toBe(false);
    expect(reply.text).toContain('README');
  });
});

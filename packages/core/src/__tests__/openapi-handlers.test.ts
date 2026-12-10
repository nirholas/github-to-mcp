/**
 * Servers generated from an OpenAPI document. Every tool the document yields must have
 * working handler code that makes the HTTP request the operation describes.
 * No network to GitHub: the spec lookup is the only seam that is replaced, and the
 * handlers are run against a real local HTTP server.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GithubToMcpGenerator } from '../index';
import { toolWithHttpHandler } from '../openapi-handlers';
import type { ExtractedTool } from '../types';

const petstore = {
  openapi: '3.0.3',
  info: { title: 'Pet shop', version: '1.0.0' },
  servers: [{ url: 'https://{region}.petshop.example.com/v1', variables: { region: { default: 'eu' } } }],
  components: {
    securitySchemes: {
      shopKey: { type: 'apiKey', in: 'header', name: 'X-Shop-Key' },
      shopBearer: { type: 'http', scheme: 'bearer' },
    },
    parameters: {
      PetId: { name: 'petId', in: 'path', required: true, schema: { type: 'string' }, description: 'Pet id' },
    },
    schemas: {
      NewPet: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string' }, tag: { type: 'string' } },
      },
    },
  },
  paths: {
    '/pets': {
      get: {
        operationId: 'listPets',
        summary: 'List pets',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
          { name: 'tags', in: 'query', schema: { type: 'array', items: { type: 'string' } } },
        ],
        responses: { '200': { description: 'ok' } },
      },
      post: {
        operationId: 'createPet',
        summary: 'Create a pet',
        parameters: [{ name: 'X-Request-Id', in: 'header', schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/NewPet' } } },
        },
        security: [{ shopBearer: [] }],
        responses: { '201': { description: 'created' } },
      },
    },
    '/pets/{petId}': {
      parameters: [{ $ref: '#/components/parameters/PetId' }],
      get: {
        operationId: 'getPet',
        summary: 'Get one pet',
        parameters: [{ name: 'verbose', in: 'query', schema: { type: 'boolean' } }],
        responses: { '200': { description: 'ok' } },
      },
      put: {
        operationId: 'replacePet',
        summary: 'Replace a pet',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  tag: { type: 'string' },
                  age: { type: 'integer' },
                  color: { type: 'string' },
                  weight: { type: 'number' },
                  vaccinated: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'ok' } },
      },
      delete: {
        operationId: 'deletePet',
        summary: 'Delete a pet',
        security: [{ shopKey: [] }],
        responses: { '204': { description: 'gone' } },
      },
    },
  },
};

type Internals = {
  github: { findApiSpecs(owner: string, repo: string): Promise<unknown[]> };
  extractFromOpenApi(owner: string, repo: string): Promise<ExtractedTool[]>;
  generateUniversalTools(owner: string, repo: string): ExtractedTool[];
  generateCode(tools: ExtractedTool[], repo: string, owner: string, language?: 'typescript' | 'python'): string;
  saveToFiles(tools: ExtractedTool[], repo: string, owner: string, dir: string): Promise<void>;
};

let generator: Internals;
let tools: ExtractedTool[];
let dir: string;

beforeAll(async () => {
  generator = new GithubToMcpGenerator() as unknown as Internals;
  generator.github.findApiSpecs = async () => [
    { type: 'openapi', version: '3.0.3', spec: petstore, path: 'openapi.json' },
  ];
  tools = await generator.extractFromOpenApi('acme', 'petshop');
  dir = await mkdtemp(join(tmpdir(), 'g2m-openapi-'));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('tools extracted from an OpenAPI document', () => {
  it('yields one tool per operation, with the $ref path parameter resolved', () => {
    expect(tools.map(t => t.name).sort()).toEqual(
      ['create_pet', 'delete_pet', 'get_pet', 'list_pets', 'replace_pet'],
    );
    expect(tools.find(t => t.name === 'get_pet')!.inputSchema.required).toContain('petId');
  });

  it('gives every tool code that implements it', () => {
    for (const tool of tools) {
      expect(tool.implementation, `${tool.name} has no implementation`).toBeTruthy();
    }
  });
});

describe('the generated server', () => {
  let code: string;

  beforeAll(() => {
    code = generator.generateCode([...tools, ...generator.generateUniversalTools('acme', 'petshop')], 'petshop', 'acme');
  });

  it('defines a function for every tool it dispatches to', () => {
    const called = [...code.matchAll(/return await (\w+)\(args\);/g)].map(m => m[1]);
    expect(called.length).toBe(tools.length + 4);
    for (const fn of called) {
      expect(code, `${fn} is called but never defined`).toMatch(new RegExp(`function ${fn}\\(`));
    }
  });

  it('is written as TypeScript that Node can run directly', async () => {
    const server = join(dir, 'server');
    await generator.saveToFiles([...tools, ...generator.generateUniversalTools('acme', 'petshop')], 'petshop', 'acme', server);
    execFileSync(process.execPath, ['--check', join(server, 'index.ts')], { stdio: 'pipe' });
  });

  it('tells the reader how to point it at the API and which credentials it reads', async () => {
    const readme = await readFile(join(dir, 'server', 'README.md'), 'utf8');
    expect(readme).toContain('API_BASE_URL');
    expect(readme).toContain('`SHOPKEY_TOKEN`');
    expect(readme).toContain('`SHOPBEARER_TOKEN`');
  });
});

describe('the generated Python server', () => {
  const hasPython = spawnSync('python3', ['--version']).status === 0;
  let code: string;

  beforeAll(() => {
    code = generator.generateCode(
      [...tools, ...generator.generateUniversalTools('acme', 'petshop')],
      'petshop',
      'acme',
      'python',
    );
  });

  it('makes the HTTP request for every OpenAPI tool', () => {
    for (const tool of tools) {
      const branch = code.slice(code.indexOf(`name == "${tool.name}"`)).split(/\n    (?:elif|else)/)[0];
      expect(branch, `${tool.name} has no handler`).toContain('await call_api(');
      expect(branch).not.toContain('TODO');
      expect(branch).toContain(JSON.stringify(tool.http!.path));
    }
    expect(code).toContain('https://eu.petshop.example.com/v1');
  });

  it.skipIf(!hasPython)('is syntactically valid Python', () => {
    const result = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(sys.stdin.read())'], { input: code, encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('calling the handlers', () => {
  type Seen = { method: string; url: string; headers: Record<string, string>; body: string };
  let results: { seen: Seen[]; out: Record<string, { isError?: boolean; text: string }> };

  beforeAll(async () => {
    const handlers = tools.map(t => ({ tool: t.name, fn: t.handler as string }));
    const runtime = generator.generateCode(tools, 'petshop', 'acme');
    const start = runtime.indexOf('// Tool functions');
    const end = runtime.indexOf('// Start server');
    const body = runtime.slice(start, end);
    await writeFile(join(dir, 'handlers.ts'), `${body}\nexport { ${handlers.map(h => h.fn).join(', ')} };\n`);
    await writeFile(
      join(dir, 'driver.ts'),
      `import { createServer } from 'node:http';
import * as h from './handlers.ts';
const seen: unknown[] = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.url?.startsWith('/v1/pets/404')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"error":"no such pet"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
process.env.API_BASE_URL = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/v1';
process.env.SHOPKEY_TOKEN = 'key-123';
process.env.SHOPBEARER_TOKEN = 'tok-456';
const fns = h as Record<string, (a?: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>>;
const calls = ${JSON.stringify(handlers)};
const args: Record<string, unknown> = {
  list_pets: { limit: 5, tags: ['a', 'b'] },
  get_pet: { petId: 'a b/c', verbose: true },
  create_pet: { name: 'Rex', tag: 'dog', 'X-Request-Id': 'r-1' },
  replace_pet: { petId: '7', body: { name: 'Rex', age: 3 } },
  delete_pet: { petId: '7' },
};
const out: Record<string, unknown> = {};
for (const c of calls) {
  const r = await fns[c.fn](args[c.tool]);
  out[c.tool] = { isError: r.isError, text: r.content[0].text };
}
const missing = await fns[calls.find(c => c.tool === 'get_pet')!.fn]({ petId: '404' });
out.get_pet_404 = { isError: missing.isError, text: missing.content[0].text };
console.log(JSON.stringify({ seen, out }));
server.close();
`,
    );
    results = JSON.parse(execFileSync(process.execPath, [join(dir, 'driver.ts')], { encoding: 'utf8' }));
  });

  const request = (method: string, prefix: string) =>
    results.seen.find(s => s.method === method && s.url.startsWith(prefix))!;

  it('sends query parameters, repeating arrays', () => {
    const r = request('GET', '/v1/pets?');
    const q = new URL(r.url, 'http://x').searchParams;
    expect(q.get('limit')).toBe('5');
    expect(q.getAll('tags')).toEqual(['a', 'b']);
  });

  it('fills path parameters, URL-encoded, and sends the query beside them', () => {
    const r = request('GET', '/v1/pets/a%20b%2Fc');
    expect(r.url).toBe('/v1/pets/a%20b%2Fc?verbose=true');
  });

  it('sends a small request body as JSON, with header parameters and bearer auth', () => {
    const r = request('POST', '/v1/pets');
    expect(JSON.parse(r.body)).toEqual({ name: 'Rex', tag: 'dog' });
    expect(r.headers['content-type']).toBe('application/json');
    expect(r.headers['x-request-id']).toBe('r-1');
    expect(r.headers.authorization).toBe('Bearer tok-456');
  });

  it('sends the body argument as the whole body of a large request, with the path parameter in the URL', () => {
    const r = request('PUT', '/v1/pets/7');
    expect(JSON.parse(r.body)).toEqual({ name: 'Rex', age: 3 });
  });

  it('sends API keys in the header the document names, without a body on DELETE', () => {
    const r = request('DELETE', '/v1/pets/7');
    expect(r.headers['x-shop-key']).toBe('key-123');
    expect(r.body).toBe('');
  });

  it('returns successful responses as text content', () => {
    expect(results.out.list_pets).toEqual({ text: JSON.stringify({ ok: true }, null, 2) });
  });

  it('reports an HTTP error to the model instead of throwing', () => {
    expect(results.out.get_pet_404.isError).toBe(true);
    expect(results.out.get_pet_404.text).toContain('404');
    expect(results.out.get_pet_404.text).toContain('no such pet');
  });
});

describe('where the API lives', () => {
  it('uses the server from the document, with variable defaults filled in', () => {
    const code = generator.generateCode(tools, 'petshop', 'acme');
    expect(code).toContain('https://eu.petshop.example.com/v1');
  });

  it('skips webhooks, which are calls the API makes to you, not calls you make', async () => {
    generator.github.findApiSpecs = async () => [
      {
        type: 'openapi',
        version: '3.1.0',
        path: 'openapi.json',
        spec: {
          openapi: '3.1.0',
          info: { title: 'Hooks', version: '1' },
          servers: [{ url: 'https://api.example.com' }],
          paths: { '/ping': { get: { operationId: 'ping', responses: { '200': { description: 'ok' } } } } },
          webhooks: { newPet: { post: { operationId: 'onNewPet', responses: { '200': { description: 'ok' } } } } },
        },
      },
    ];
    const result = await generator.extractFromOpenApi('acme', 'hooks');
    expect(result.map(t => t.name)).toEqual(['ping']);
  });
});

describe('the configuration error of a server without a base URL', () => {
  it('tells the user to set API_BASE_URL without suggesting a made-up host, in TypeScript and Python', () => {
    const bare = toolWithHttpHandler(
      {
        name: 'get_widget',
        description: 'Fetch a widget',
        inputSchema: { type: 'object', properties: {}, required: [] },
        source: { type: 'readme', file: 'README.md', line: 0 },
      },
      { method: 'GET', path: '/widgets', parameters: [] },
      new Set(),
      'http',
    );
    for (const language of ['typescript', 'python'] as const) {
      const code = generator.generateCode([bare], 'acme', 'acme', language);
      expect(code).toContain('Set API_BASE_URL to the base URL of the API, including any path prefix.');
      expect(code).not.toContain('example.com');
    }
  });
});

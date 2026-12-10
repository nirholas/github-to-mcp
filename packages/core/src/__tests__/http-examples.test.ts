/**
 * Requests a README shows (curl, fetch, axios) become tools whose handlers make that request.
 * The parser is checked on its own, then the generated TypeScript and Python handlers are run
 * against a real local HTTP server and the requests it receives are compared with the README.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile, spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { parseHttpExamples } from '../http-examples';
import { ReadmeExtractor } from '../readme-extractor';
import { GithubToMcpGenerator } from '../index';
import { PythonGenerator } from '../python-generator';
import type { ExtractedTool } from '../types';

const run = promisify(execFile);
const parse = (code: string, lang = 'bash') => parseHttpExamples(code, lang, 'Example');

describe('curl examples', () => {
  it('reads the method, host, path, headers and JSON body', () => {
    const [tool] = parse(`curl -X POST https://api.acme.test/v1/items \\
  -H "Content-Type: application/json" \\
  -d '{"name": "a", "count": 2}'`);
    expect(tool.name).toBe('post_v1_items');
    expect(tool.http).toMatchObject({
      method: 'POST',
      baseUrl: 'https://api.acme.test',
      path: '/v1/items',
      body: { contentType: 'application/json', fields: ['name', 'count'] },
    });
    expect(tool.inputSchema.properties.count.type).toBe('integer');
    expect(tool.inputSchema.required).toEqual(['name', 'count']);
  });

  it('treats -G with -d as query parameters', () => {
    const [tool] = parse('curl -G https://api.acme.test/search -d q=cats -d limit=5');
    expect(tool.http.method).toBe('GET');
    expect(tool.http.parameters).toEqual([
      { name: 'q', in: 'query' },
      { name: 'limit', in: 'query' },
    ]);
    expect(tool.http.body).toBeUndefined();
  });

  it('sends -d name=value pairs as a URL-encoded form and -F pairs as multipart', () => {
    const [login] = parse('curl https://api.acme.test/login -d "user=ann&pass=x"');
    expect(login.http.method).toBe('POST');
    expect(login.http.body).toMatchObject({ contentType: 'application/x-www-form-urlencoded', fields: ['user', 'pass'] });
    const [upload] = parse('curl -X POST https://api.acme.test/up -F name=bob -F tag=a');
    expect(upload.http.body).toMatchObject({ contentType: 'multipart/form-data', fields: ['name', 'tag'] });
  });

  it('turns a bearer token, even a literal one, into an environment variable and never keeps the secret', () => {
    const [env] = parse('curl https://api.acme.test/me -H "Authorization: Bearer $ACME_TOKEN"');
    expect(env.http.auth).toEqual({ kind: 'bearer', env: 'ACME_TOKEN' });
    const [literal] = parse('curl -X DELETE https://api.acme.test/items/42 -H "Authorization: Bearer abc123def"');
    expect(literal.http.auth).toMatchObject({ kind: 'bearer' });
    expect(JSON.stringify(literal)).not.toContain('abc123def');
  });

  it('reads -u as basic auth from the environment', () => {
    const [tool] = parse('curl -u $USER:$PASS https://api.acme.test/me');
    expect(tool.http.auth).toMatchObject({ kind: 'basic' });
  });

  it('leaves out a request the server cannot make: a body read from a file, or a URL held in a variable', () => {
    expect(parse('curl -X POST https://api.acme.test/up -d @data.json')).toEqual([]);
    expect(parse('curl -X POST $BASE_URL/up')).toEqual([]);
  });

  it('ignores a shell block with no curl in it, and blocks in other languages', () => {
    expect(parse('npm install acme')).toEqual([]);
    expect(parse('{"a": 1}', 'json')).toEqual([]);
  });
});

describe('fetch and axios examples', () => {
  it('reads a fetch call with a method, headers and JSON.stringify body', () => {
    const [tool] = parse(
      "await fetch('https://api.acme.test/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'a', count: 2 }) });",
      'js',
    );
    expect(tool.name).toBe('post_items');
    expect(tool.http.body).toMatchObject({ contentType: 'application/json', fields: ['name', 'count'] });
  });

  it('turns a template string URL into a path parameter the model supplies', () => {
    const [tool] = parse('await fetch(`https://api.acme.test/items/${id}`);', 'ts');
    expect(tool.http.path).toBe('/items/{id}');
    expect(tool.inputSchema.required).toContain('id');
  });

  it('reads axios shortcuts, the config form and params', () => {
    const [post] = parse(
      'await axios.post(\'https://api.acme.test/items\', { name: \'a\' }, { headers: { Authorization: `Bearer ${process.env.TOKEN}` } });',
      'ts',
    );
    expect(post.http.auth).toEqual({ kind: 'bearer', env: 'TOKEN' });
    const [get] = parse("await axios.get('https://api.acme.test/items', { params: { page: 2, q: 'x' } });", 'js');
    expect(get.http.parameters).toEqual([
      { name: 'page', in: 'query' },
      { name: 'q', in: 'query' },
    ]);
    const [put] = parse("await axios({ method: 'put', url: 'https://api.acme.test/items/1', data: { done: true } });", 'js');
    expect(put.http).toMatchObject({ method: 'PUT', path: '/items/1' });
    expect(put.inputSchema.properties.done.type).toBe('boolean');
  });

  it('leaves out a request that only sketches the call: a variable URL or a spread in the body', () => {
    expect(parse("await fetch(url, { method: 'POST' });", 'js')).toEqual([]);
    expect(parse("await fetch('https://api.acme.test/items', { method: 'POST', body: JSON.stringify({ ...opts }) });", 'js')).toEqual([]);
  });
});

type Seen = { method: string; url: string; headers: Record<string, string>; body: string };

const hasHttpx = spawnSync('python3', ['-c', 'import httpx']).status === 0;

describe('handlers built from README examples', () => {
  let server: Server;
  let tools: ExtractedTool[];
  let dir: string;
  let seen: Seen[] = [];
  let pythonSeen: Seen[] = [];

  const readme = (origin: string) => `# Acme

## Create a widget

\`\`\`bash
curl -X POST ${origin}/v1/widgets \\
  -H "Authorization: Bearer $ACME_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "sprocket", "size": 3}'
\`\`\`

## Fetch a widget

\`\`\`js
const res = await fetch(\`${origin}/v1/widgets/\${id}\`, { headers: { 'X-Api-Key': process.env.ACME_KEY } });
\`\`\`

## Search

\`\`\`bash
curl -G ${origin}/v1/search -d q=cats -d limit=5
\`\`\`

## Sign in

\`\`\`bash
curl ${origin}/v1/login -d "user=ann&pass=x"
\`\`\`
`;

  const args: Record<string, Record<string, unknown>> = {
    post_v1_widgets: { name: 'gear', size: 7 },
    get_v1_widgets_by_id: { id: 'w 1' },
    get_v1_search: { q: 'dogs & cats', limit: 2 },
    post_v1_login: { user: 'bob', pass: 'p&ss' },
  };
  const env = { ...process.env, ACME_TOKEN: 'tok-123', ACME_KEY: 'key-456', API_BASE_URL: '' };

  beforeAll(async () => {
    const log: Seen[] = [];
    server = createServer((req, res) => {
      let body = '';
      req.on('data', chunk => (body += chunk));
      req.on('end', () => {
        log.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers as Record<string, string>, body });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    tools = await new ReadmeExtractor().extract(readme(origin));
    const generator = new GithubToMcpGenerator() as unknown as {
      generateCode(tools: ExtractedTool[], repo: string, owner: string): string;
    };
    dir = await mkdtemp(join(tmpdir(), 'g2m-readme-http-'));
    const code = generator.generateCode(tools, 'acme', 'acme');
    const body = code.slice(code.indexOf('// Tool functions'), code.indexOf('// Start server'));
    const handlers = tools.map(t => ({ tool: t.name, fn: t.handler as string }));
    await writeFile(join(dir, 'handlers.ts'), `${body}\nexport { ${handlers.map(h => h.fn).join(', ')} };\n`);
    await writeFile(
      join(dir, 'driver.ts'),
      `import * as h from './handlers.ts';
const fns = h as Record<string, (a?: unknown) => Promise<unknown>>;
const args = ${JSON.stringify(args)} as Record<string, unknown>;
for (const c of ${JSON.stringify(handlers)}) await fns[c.fn](args[c.tool]);
`,
    );
    await run(process.execPath, [join(dir, 'driver.ts')], { encoding: 'utf8', env });
    seen = log.slice();

    if (hasHttpx) {
      const python = new PythonGenerator().generateServer(tools, 'acme', 'acme');
      const runtime = python.slice(python.indexOf('# HTTP access for tools'), python.indexOf('@server.list_tools()'));
      await writeFile(
        join(dir, 'driver.py'),
        `import asyncio, base64, json, os, re
from typing import Any
from urllib.parse import quote, urlencode

class TextContent:
    def __init__(self, type, text):
        self.type, self.text = type, text

${runtime}
calls = json.loads(${JSON.stringify(JSON.stringify(tools.map(t => [t.http, args[t.name]])))})

async def main():
    for call, arguments in calls:
        await call_api(call, arguments)

asyncio.run(main())
`,
      );
      const before = log.length;
      await run('python3', [join(dir, 'driver.py')], { encoding: 'utf8', env });
      pythonSeen = log.slice(before);
    }
  });

  afterAll(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  it('are registered for every request the README shows', () => {
    expect(tools.map(t => t.name).sort()).toEqual(['get_v1_search', 'get_v1_widgets_by_id', 'post_v1_login', 'post_v1_widgets']);
    for (const tool of tools) expect(tool.handler, tool.name).toMatch(/^http_/);
  });

  describe.each([
    ['TypeScript', () => seen, true],
    ['Python', () => pythonSeen, hasHttpx],
  ] as const)('the %s handlers', (_language, requests, enabled) => {
    const find = (method: string, prefix: string) => requests().find(r => r.method === method && r.url.startsWith(prefix))!;

    it.skipIf(!enabled)('send the curl JSON example with the token from the environment', () => {
      const r = find('POST', '/v1/widgets');
      expect(r.headers.authorization).toBe('Bearer tok-123');
      expect(r.headers['content-type']).toMatch(/^application\/json/);
      expect(JSON.parse(r.body)).toEqual({ name: 'gear', size: 7 });
    });

    it.skipIf(!enabled)('fill a path parameter and send the header key from the environment', () => {
      const r = find('GET', '/v1/widgets/');
      expect(r.url).toBe('/v1/widgets/w%201');
      expect(r.headers['x-api-key']).toBe('key-456');
    });

    it.skipIf(!enabled)('encode query parameters', () => {
      const r = find('GET', '/v1/search');
      expect(new URL(r.url, 'http://x').searchParams.get('q')).toBe('dogs & cats');
      expect(new URL(r.url, 'http://x').searchParams.get('limit')).toBe('2');
    });

    it.skipIf(!enabled)('send the form example URL-encoded', () => {
      const r = find('POST', '/v1/login');
      expect(r.headers['content-type']).toBe('application/x-www-form-urlencoded');
      expect(new URLSearchParams(r.body).get('pass')).toBe('p&ss');
    });
  });
});

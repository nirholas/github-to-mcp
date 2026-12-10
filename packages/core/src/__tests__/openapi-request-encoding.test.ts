/**
 * Handlers generated from an OpenAPI document must call the host the operation names and send
 * the body in the encoding the operation declares. Per-operation and per-path `servers` override
 * the document's, and a body declared only as a form or multipart upload is not sent as JSON.
 * The handlers run against a real local HTTP server; API_BASE_URL is not set, so the server
 * URLs written in the document are the ones that decide where each request goes.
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
import type { ExtractedTool } from '../types';

const run = promisify(execFile);

type Seen = { method: string; url: string; headers: Record<string, string>; body: string };

const responses = { '200': { description: 'ok' } };

function buildSpec(origin: string) {
  return {
    openapi: '3.0.3',
    info: { title: 'Hosts and forms', version: '1.0.0' },
    servers: [{ url: `${origin}/root` }],
    paths: {
      '/things': {
        get: { operationId: 'listThings', responses },
      },
      '/files': {
        servers: [{ url: `${origin}/files-host/v2` }],
        get: { operationId: 'listFiles', responses },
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
      '/reports': {
        servers: [{ url: `${origin}/path-level-host` }],
        get: {
          operationId: 'getReport',
          servers: [{ url: `${origin}/reports-host/{version}`, variables: { version: { default: 'v9' } } }],
          responses,
        },
        delete: { operationId: 'deleteReport', responses },
      },
      '/relative': {
        get: { operationId: 'getRelative', servers: [{ url: '/not-absolute' }], responses },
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
                  required: ['username', 'password'],
                  properties: {
                    username: { type: 'string' },
                    password: { type: 'string' },
                    scope: { type: 'array', items: { type: 'string' } },
                    remember: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses,
        },
      },
      '/notes': {
        post: {
          operationId: 'createNote',
          requestBody: {
            content: {
              'application/x-www-form-urlencoded': {
                schema: { type: 'object', properties: { text: { type: 'string' } } },
              },
              'application/json': {
                schema: { type: 'object', properties: { text: { type: 'string' } } },
              },
            },
          },
          responses,
        },
      },
    },
  };
}

const hasHttpx = spawnSync('python3', ['-c', 'import httpx']).status === 0;

type Internals = {
  github: { findApiSpecs(owner: string, repo: string): Promise<unknown[]> };
  extractFromOpenApi(owner: string, repo: string): Promise<ExtractedTool[]>;
  generateCode(tools: ExtractedTool[], repo: string, owner: string): string;
};

let server: Server;
let tools: ExtractedTool[];
let dir: string;
let seen: Seen[];
let pythonSeen: Seen[] = [];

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

  const generator = new GithubToMcpGenerator() as unknown as Internals;
  generator.github.findApiSpecs = async () => [
    { type: 'openapi', version: '3.0.3', spec: buildSpec(origin), path: 'openapi.json' },
  ];
  tools = await generator.extractFromOpenApi('acme', 'hosts');

  dir = await mkdtemp(join(tmpdir(), 'g2m-encoding-'));
  const code = generator.generateCode(tools, 'hosts', 'acme');
  const body = code.slice(code.indexOf('// Tool functions'), code.indexOf('// Start server'));
  const handlers = tools.map(t => ({ tool: t.name, fn: t.handler as string }));
  await writeFile(join(dir, 'handlers.ts'), `${body}\nexport { ${handlers.map(h => h.fn).join(', ')} };\n`);
  await writeFile(
    join(dir, 'driver.ts'),
    `import * as h from './handlers.ts';
delete process.env.API_BASE_URL;
const fns = h as Record<string, (a?: unknown) => Promise<unknown>>;
const calls = ${JSON.stringify(handlers)};
const args: Record<string, unknown> = {
  upload_file: { file: 'file bytes', title: 'Q3 report', labels: ['a', 'b'] },
  log_in: { username: 'ann', password: 'p&ss word=1', scope: ['read', 'write'], remember: true },
  create_note: { text: 'a b&c' },
};
for (const c of calls) await fns[c.fn](args[c.tool]);
`,
  );
  await run(process.execPath, [join(dir, 'driver.ts')], { encoding: 'utf8' });
  seen = log.slice();

  if (hasHttpx) {
    // The Python server's shared request code, run with the same arguments against the same server
    const python = new PythonGenerator().generateServer(tools, 'hosts', 'acme');
    const runtime = python.slice(python.indexOf('# HTTP access for tools'), python.indexOf('@server.list_tools()'));
    const byName = Object.fromEntries(tools.map(t => [t.name, t.http]));
    await writeFile(
      join(dir, 'driver.py'),
      `import asyncio, base64, json, os, re
from typing import Any
from urllib.parse import quote, urlencode

class TextContent:
    def __init__(self, type, text):
        self.type, self.text = type, text

${runtime}
calls = json.loads(${JSON.stringify(JSON.stringify([
        [byName.upload_file, { file: 'file bytes', title: 'Q3 report', labels: ['a', 'b'] }],
        [byName.log_in, { username: 'ann', password: 'p&ss word=1', scope: ['read', 'write'], remember: true }],
        [byName.get_report, {}],
      ]))})
os.environ.pop("API_BASE_URL", None)

async def main():
    for call, arguments in calls:
        await call_api(call, arguments)

asyncio.run(main())
`,
    );
    const before = log.length;
    await run('python3', [join(dir, 'driver.py')], { encoding: 'utf8' });
    pythonSeen = log.slice(before);
  }
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

const request = (method: string, prefix: string) => seen.find(s => s.method === method && s.url.startsWith(prefix));

describe('where each operation is sent', () => {
  it('uses the document servers when neither the operation nor its path names one', () => {
    expect(request('GET', '/root/things')).toBeDefined();
  });

  it('sends every operation under a path with its own servers to that host', () => {
    expect(request('GET', '/files-host/v2/files')).toBeDefined();
    expect(request('POST', '/files-host/v2/files')).toBeDefined();
  });

  it('lets an operation override the servers of its path, filling in variable defaults', () => {
    expect(request('GET', '/reports-host/v9/reports')).toBeDefined();
    expect(request('GET', '/path-level-host/reports')).toBeUndefined();
  });

  it('keeps the path servers for a sibling operation that names none', () => {
    expect(request('DELETE', '/path-level-host/reports')).toBeDefined();
  });

  it('ignores a relative server URL, which says nothing about the host, and uses the document servers', () => {
    expect(request('GET', '/root/relative')).toBeDefined();
  });
});

describe('a body declared only as application/x-www-form-urlencoded', () => {
  it('is sent as a form, not as JSON, with every field and repeated array values', () => {
    const r = request('POST', '/root/login')!;
    expect(r.headers['content-type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(r.body);
    expect(form.get('username')).toBe('ann');
    expect(form.get('password')).toBe('p&ss word=1');
    expect(form.getAll('scope')).toEqual(['read', 'write']);
    expect(form.get('remember')).toBe('true');
  });

  it('asks the model for the form fields themselves, as it does for a flat JSON body', () => {
    const tool = tools.find(t => t.name === 'log_in')!;
    expect(Object.keys(tool.inputSchema.properties ?? {}).sort()).toEqual(['password', 'remember', 'scope', 'username']);
    expect(tool.inputSchema.required).toEqual(expect.arrayContaining(['username', 'password']));
  });

  it('prefers JSON when the operation offers both', () => {
    const r = request('POST', '/root/notes')!;
    expect(r.headers['content-type']).toBe('application/json');
    expect(JSON.parse(r.body)).toEqual({ text: 'a b&c' });
  });
});

describe('a body declared only as multipart/form-data', () => {
  it('is sent as multipart with the boundary fetch chose, one part per field', () => {
    const r = request('POST', '/files-host/v2/files')!;
    expect(r.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(r.body).toContain('name="title"\r\n\r\nQ3 report');
    expect(r.body.match(/name="labels"/g)).toHaveLength(2);
  });

  it('sends a binary field as an uploaded file part', () => {
    const r = request('POST', '/files-host/v2/files')!;
    expect(r.body).toMatch(/name="file"; filename="file"\r\n[^]*?\r\n\r\nfile bytes/);
  });

  it('says in the input schema that a file field takes the file content as text', () => {
    const tool = tools.find(t => t.name === 'upload_file')!;
    const file = (tool.inputSchema.properties as Record<string, { description?: string }>).file;
    expect(file.description).toMatch(/uploaded file/i);
  });
});

describe.skipIf(!hasHttpx)('the same requests from the generated Python server', () => {
  const find = (method: string, prefix: string) => pythonSeen.find(s => s.method === method && s.url.startsWith(prefix))!;

  it('sends the URL-encoded form', () => {
    const r = find('POST', '/root/login');
    expect(r.headers['content-type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(r.body);
    expect(form.get('password')).toBe('p&ss word=1');
    expect(form.getAll('scope')).toEqual(['read', 'write']);
    expect(form.get('remember')).toBe('true');
  });

  it('sends the multipart upload, with the binary field as a file part', () => {
    const r = find('POST', '/files-host/v2/files');
    expect(r.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(r.body).toContain('name="title"\r\n\r\nQ3 report');
    expect(r.body.match(/name="labels"/g)).toHaveLength(2);
    expect(r.body).toMatch(/name="file"; filename="file"\r\n[^]*?\r\n\r\nfile bytes/);
  });

  it('sends an operation to its own servers', () => {
    expect(find('GET', '/reports-host/v9/reports')).toBeDefined();
  });
});

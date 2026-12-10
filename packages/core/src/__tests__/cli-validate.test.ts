/**
 * `validate --url` fetches the server file from the URL and checks it like a local file. It used to
 * print "URL validation not yet supported" and exit 1 whatever the URL held.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const VALID = `from mcp.server import Server
server = Server("acme")

@server.list_tools()
async def list_tools(): return []

@server.call_tool()
async def call_tool(name, arguments): return []
`;
const BROKEN = 'print("not a server")\nServer(\n';

let server: Server;
let origin: string;
let dir: string;
let tsconfig: string;

async function validate(...args: string[]): Promise<{ code: number; out: string }> {
  const cli = fileURLToPath(new URL('../cli.ts', import.meta.url));
  const tsx = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));
  try {
    const { stdout, stderr } = await exec(tsx, ['--tsconfig', tsconfig, cli, 'validate', ...args], { encoding: 'utf8' });
    return { code: 0, out: stdout + stderr };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { code: failed.code, out: failed.stdout + failed.stderr };
  }
}

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/valid/server.py') {
      res.writeHead(200, { 'content-type': 'text/x-python' });
      res.end(VALID);
    } else if (req.url === '/broken/server.py') {
      res.writeHead(200, { 'content-type': 'text/x-python' });
      res.end(BROKEN);
    } else {
      res.writeHead(404);
      res.end('nope');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  dir = await mkdtemp(join(tmpdir(), 'g2m-validate-'));
  const parser = fileURLToPath(new URL('../../../openapi-parser/src/index.ts', import.meta.url));
  tsconfig = join(dir, 'tsconfig.json');
  await writeFile(
    tsconfig,
    JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', baseUrl: '/', paths: { '@github-to-mcp/openapi-parser': [parser] } } }),
  );
  await writeFile(join(dir, 'server.py'), VALID);
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

describe('github-to-mcp validate', () => {
  it('validates a server file fetched from --url', async () => {
    const result = await validate('--url', `${origin}/valid/server.py`);
    expect(result.out).toContain('Validation passed');
    expect(result.code).toBe(0);
  }, 60_000);

  it('reports the problems of a server fetched from --url and exits 1', async () => {
    const result = await validate('--url', `${origin}/broken/server.py`);
    expect(result.out).toContain('Missing mcp module import');
    expect(result.code).toBe(1);
  }, 60_000);

  it('says what the server answered when the URL cannot be fetched', async () => {
    const result = await validate('--url', `${origin}/missing.py`);
    expect(result.out).toContain('HTTP 404');
    expect(result.code).toBe(1);
  }, 60_000);

  it('still validates a local file', async () => {
    const result = await validate(join(dir, 'server.py'));
    expect(result.out).toContain('Validation passed');
    expect(result.code).toBe(0);
  }, 60_000);

  it('asks for a file or a URL when given neither', async () => {
    const result = await validate();
    expect(result.out).toContain('--url');
    expect(result.code).toBe(1);
  }, 60_000);
});

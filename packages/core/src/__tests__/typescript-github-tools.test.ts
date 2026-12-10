/**
 * The TypeScript server's GitHub tools run against a real local HTTP server standing in for
 * api.github.com. A file path with a space, '#' or '?' must be percent-encoded (slashes kept), not
 * pasted into the URL, where it would name another file or be cut off at the fragment.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { GithubToMcpGenerator } from '../index';
import type { ExtractedTool } from '../types';

const run = promisify(execFile);

let server: Server;
let dir: string;
const urls: string[] = [];
let outcome: Record<string, string> = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    urls.push(req.url ?? '');
    if (req.url?.includes('/contents/src')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ name: 'a.ts', type: 'file', path: 'src/a b/a.ts' }]));
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('file body');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  dir = await mkdtemp(join(tmpdir(), 'g2m-ts-github-'));
  const generator = new GithubToMcpGenerator() as unknown as {
    generateUniversalTools(owner: string, repo: string): ExtractedTool[];
    generateCode(tools: ExtractedTool[], repo: string, owner: string): string;
  };
  const tools = generator.generateUniversalTools('acme', 'shop');
  const code = generator.generateCode(tools, 'shop', 'acme').replaceAll('https://api.github.com', origin);
  const body = code.slice(code.indexOf('// GitHub API access'), code.indexOf('// Start server'));
  await writeFile(join(dir, 'handlers.ts'), `${body}\nexport { list_files, read_file };\n`);
  await writeFile(
    join(dir, 'driver.ts'),
    `import { list_files, read_file } from './handlers.ts';
const out: Record<string, string> = {};
out.read = (await read_file({ path: 'docs/my file#1.md?raw' })).content[0].text;
out.list = (await list_files({ path: 'src/a b' })).content[0].text;
console.log(JSON.stringify(out));
`,
  );
  const result = await run(process.execPath, [join(dir, 'driver.ts')], { encoding: 'utf8' });
  outcome = JSON.parse(result.stdout);
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('the TypeScript GitHub tools', () => {
  it('percent-encodes file paths and keeps the slashes', () => {
    expect(urls[0]).toBe('/repos/acme/shop/contents/docs/my%20file%231.md%3Fraw');
    expect(urls[1]).toBe('/repos/acme/shop/contents/src/a%20b');
    expect(outcome.read).toBe('file body');
    expect(JSON.parse(outcome.list)).toEqual([{ name: 'a.ts', type: 'file', path: 'src/a b/a.ts' }]);
  });
});

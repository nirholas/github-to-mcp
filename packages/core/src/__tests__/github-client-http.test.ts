/**
 * GithubClient against a real local HTTP server speaking the GitHub contents API.
 * Nothing in the client is mocked: requests go through Octokit over a socket.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GithubClient } from '../github-client';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let handler: Handler;
const seenAuth: Array<string | undefined> = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seenAuth.push(req.headers.authorization);
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

afterEach(() => {
  seenAuth.length = 0;
  delete process.env.GITHUB_TOKEN;
});

/** Octokit omits or keeps the trailing slash and may add ?ref=, so match the root loosely. */
function isRootListing(url: string | undefined): boolean {
  return /\/contents\/?(\?|$)/.test(url ?? '');
}

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function fileBody(path: string, text: string) {
  return {
    type: 'file',
    path,
    sha: 'abc123',
    encoding: 'base64',
    content: Buffer.from(text).toString('base64'),
  };
}

describe('GithubClient over HTTP', () => {
  it('treats a missing file as null and a missing directory as empty', async () => {
    handler = (_req, res) => json(res, 404, { message: 'Not Found' });
    const client = new GithubClient(undefined, { baseUrl });

    expect(await client.getFileContent('acme', 'widgets', 'nope.txt')).toBeNull();
    expect(await client.listDirectory('acme', 'widgets', 'nope')).toEqual([]);
  });

  it('reports an exhausted rate limit instead of pretending the file is missing', async () => {
    handler = (_req, res) =>
      json(
        res,
        403,
        { message: 'API rate limit exceeded for 203.0.113.9.' },
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }
      );
    const client = new GithubClient(undefined, { baseUrl });

    await expect(client.getFileContent('acme', 'widgets', 'README.md')).rejects.toThrow(/rate limit/i);
    await expect(client.listDirectory('acme', 'widgets')).rejects.toThrow(/GITHUB_TOKEN/);
  });

  it('explains a rate limit hit while reading repository metadata', async () => {
    handler = (_req, res) =>
      json(
        res,
        403,
        { message: 'API rate limit exceeded for 203.0.113.9.' },
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }
      );
    const client = new GithubClient(undefined, { baseUrl });

    await expect(client.getRepoMetadata('acme', 'widgets')).rejects.toThrow(/GITHUB_TOKEN/);
  });

  it('keeps a missing repository as a plain not-found error', async () => {
    handler = (_req, res) => json(res, 404, { message: 'Not Found' });
    const client = new GithubClient(undefined, { baseUrl });

    await expect(client.getRepoMetadata('acme', 'nope')).rejects.toThrow(/not found/i);
  });

  it('surfaces server errors instead of swallowing them', async () => {
    handler = (_req, res) => json(res, 500, { message: 'Server Error' });
    const client = new GithubClient(undefined, { baseUrl });

    await expect(client.getFileContent('acme', 'widgets', 'README.md')).rejects.toThrow();
  });

  it('sends the token from GITHUB_TOKEN when none is passed', async () => {
    handler = (_req, res) => json(res, 200, fileBody('README.md', '# hi'));
    process.env.GITHUB_TOKEN = 'env-token';
    const client = new GithubClient(undefined, { baseUrl });

    const file = await client.getFileContent('acme', 'widgets', 'README.md');

    expect(file?.content).toBe('# hi');
    expect(seenAuth[0]).toBe('token env-token');
  });

  it('prefers an explicit token over GITHUB_TOKEN', async () => {
    handler = (_req, res) => json(res, 200, fileBody('README.md', '# hi'));
    process.env.GITHUB_TOKEN = 'env-token';
    const client = new GithubClient('explicit-token', { baseUrl });

    await client.getFileContent('acme', 'widgets', 'README.md');

    expect(seenAuth[0]).toBe('token explicit-token');
  });

  it('finds an OpenAPI spec written in YAML', async () => {
    const yamlSpec = 'openapi: 3.0.3\ninfo:\n  title: Widgets\n  version: 2.1.0\npaths: {}\n';
    handler = (req, res) => {
      if (isRootListing(req.url)) {
        json(res, 200, [{ type: 'file', path: 'openapi.yaml', sha: 'abc123' }]);
      } else if (req.url?.includes('openapi.yaml')) {
        json(res, 200, fileBody('openapi.yaml', yamlSpec));
      } else {
        json(res, 404, { message: 'Not Found' });
      }
    };
    const client = new GithubClient(undefined, { baseUrl });

    const specs = await client.findApiSpecs('acme', 'widgets');

    expect(specs).toHaveLength(1);
    expect(specs[0].path).toBe('openapi.yaml');
    expect(specs[0].type).toBe('openapi');
    expect(specs[0].version).toBe('3.0.3');
    expect((specs[0].spec as { info: { title: string } }).info.title).toBe('Widgets');
  });

  it('spends one request on a repository that has no spec files', async () => {
    let requests = 0;
    handler = (_req, res) => {
      requests += 1;
      json(res, 200, [
        { type: 'file', path: 'README.md', sha: 'a' },
        { type: 'dir', path: 'src', sha: 'b' },
      ]);
    };
    const client = new GithubClient(undefined, { baseUrl });

    expect(await client.findApiSpecs('acme', 'widgets')).toEqual([]);
    expect(requests).toBe(1);
  });

  it('looks inside a spec directory only when the root lists it', async () => {
    const seen: string[] = [];
    handler = (req, res) => {
      seen.push(decodeURIComponent(req.url ?? ''));
      if (isRootListing(req.url)) {
        json(res, 200, [{ type: 'dir', path: 'docs', sha: 'b' }]);
      } else if (decodeURIComponent(req.url ?? '').includes('docs/openapi.json')) {
        json(res, 200, fileBody('docs/openapi.json', '{"openapi":"3.1.0","paths":{}}'));
      } else {
        json(res, 404, { message: 'Not Found' });
      }
    };
    const client = new GithubClient(undefined, { baseUrl });

    const specs = await client.findApiSpecs('acme', 'widgets');

    expect(specs.map((spec) => spec.path)).toEqual(['docs/openapi.json']);
    expect(seen.every((url) => isRootListing(url) || url.includes('/contents/docs/'))).toBe(true);
  });
});

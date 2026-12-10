/**
 * The streaming pipeline registers only tools it can run, reports the rest as skipped in its
 * result, writes them into the saved README, and finds tools in an OpenAPI document (it used to
 * call getFile and map on the wrong values there, so the document yielded no tools at all).
 */
import { describe, it, expect, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { streamToResult } from '../streaming';

const README = `# Acme

## Available Tools

- **GetWidget**: Fetch a widget by id

## Create a widget

\`\`\`bash
curl -X POST https://api.acme.test/v1/widgets -H "Content-Type: application/json" -d '{"name": "sprocket"}'
\`\`\`
`;

const spec = {
  openapi: '3.0.3',
  info: { title: 'Acme', version: '1.0.0' },
  servers: [{ url: 'https://api.acme.test' }],
  paths: { '/pets': { get: { operationId: 'listPets', summary: 'List pets', responses: { '200': { description: 'ok' } } } } },
};

vi.mock('../github-client', () => ({
  GithubClient: class {
    parseGithubUrl() {
      return { owner: 'acme', repo: 'widgets' };
    }
    async getRepoMetadata() {
      return { stars: 1, language: 'TypeScript', license: 'MIT', description: 'Widgets' };
    }
    async getReadme() {
      return README;
    }
    async findApiSpecs() {
      return [{ type: 'openapi', version: '3.0.3', spec, path: 'openapi.json' }];
    }
    async searchCode() {
      return [];
    }
    async getFile() {
      return null;
    }
    async getFileContent() {
      return null;
    }
    async listDirectory() {
      return [];
    }
    async searchFiles() {
      return [];
    }
  },
}));

describe('streamToResult', () => {
  it('registers the OpenAPI and README HTTP tools, and lists the README tool name it cannot run as skipped', async () => {
    const result = await streamToResult('https://github.com/acme/widgets', { sources: ['readme', 'openapi'] });
    expect(result).not.toBeNull();
    expect(result!.tools.map(t => t.name).sort()).toEqual(
      expect.arrayContaining(['list_pets', 'post_v1_widgets', 'get_readme', 'list_files', 'read_file', 'search_code']),
    );
    expect(result!.skipped.map(s => s.name)).toEqual(['GetWidget']);
    expect(result!.skipped[0]).toMatchObject({ source: 'readme', reason: 'no callable implementation' });
  });

  it('writes the skipped tools into the README of the saved server', async () => {
    const result = await streamToResult('https://github.com/acme/widgets', { sources: ['readme', 'openapi'] });
    const dir = await mkdtemp(join(tmpdir(), 'g2m-stream-skipped-'));
    try {
      await result!.save(dir);
      const readme = await readFile(join(dir, 'README.md'), 'utf8');
      expect(readme).toContain('## Not included');
      expect(readme).toContain('`GetWidget`');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

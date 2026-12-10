/**
 * The files written by `generate(...).save(dir)`: package.json, README and the
 * server source. No network: the writer is driven with the universal tools.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GithubToMcpGenerator } from '../index';

type Writer = {
  generateUniversalTools(owner: string, repo: string): unknown[];
  saveToFiles(
    tools: unknown[],
    repo: string,
    owner: string,
    dir: string,
    skipped?: unknown[],
    language?: 'typescript' | 'python' | 'go'
  ): Promise<void>;
  renderFiles(
    tools: unknown[],
    repo: string,
    owner: string,
    skipped?: unknown[],
    language?: 'typescript' | 'python' | 'go'
  ): Record<string, string>;
};

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'g2m-generated-'));
  const generator = new GithubToMcpGenerator() as unknown as Writer;
  await generator.saveToFiles(generator.generateUniversalTools('acme', 'widgets'), 'widgets', 'acme', dir);
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('generated server output', () => {
  it('declares how to start the server and which Node it needs', async () => {
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    expect(pkg.scripts.start).toBe('node index.ts');
    expect(pkg.engines.node).toBe('>=22.18');
    expect(pkg.dependencies['@modelcontextprotocol/sdk']).toBeDefined();
  });

  it('sends GITHUB_TOKEN as a bearer token on every GitHub call', async () => {
    const code = await readFile(join(dir, 'index.ts'), 'utf8');
    expect(code).toContain('process.env.GITHUB_TOKEN');
    expect(code).toContain('Bearer');
    expect(code).not.toMatch(/\bfetch\(`?'?https:\/\/api\.github\.com/);
    expect(code.match(/githubFetch\(/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('is syntactically valid TypeScript that Node can run directly', () => {
    execFileSync(process.execPath, ['--check', join(dir, 'index.ts')], { stdio: 'pipe' });
  });

  it('documents npm start, the Node requirement and GITHUB_TOKEN in the README', async () => {
    const readme = await readFile(join(dir, 'README.md'), 'utf8');
    expect(readme).toContain('npm start');
    expect(readme).toContain('22.18');
    expect(readme).toContain('GITHUB_TOKEN');
    expect(readme).not.toContain('node index.ts');
  });
});

describe('files() matches what save() writes', () => {
  it.each(['typescript', 'python', 'go'] as const)('for the %s server', async (language) => {
    const generator = new GithubToMcpGenerator() as unknown as Writer;
    const tools = generator.generateUniversalTools('acme', 'widgets');
    const out = await mkdtemp(join(tmpdir(), `g2m-files-${language}-`));
    try {
      await generator.saveToFiles(tools, 'widgets', 'acme', out, [], language);
      const rendered = generator.renderFiles(tools, 'widgets', 'acme', [], language);
      expect(Object.keys(rendered).sort()).toEqual((await readdir(out)).sort());
      for (const [name, content] of Object.entries(rendered)) {
        expect(await readFile(join(out, name), 'utf8')).toBe(content);
      }
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});

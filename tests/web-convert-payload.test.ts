/**
 * The JSON that /api/convert and /api/convert/stream answer with: the download files must be
 * the ones the CLI writes (plus Docker files that build them), and the client config entries
 * must start those files the way the generated README says.
 */
import { describe, it, expect } from 'vitest';
import { GithubToMcpGenerator } from '../packages/core/src/index';
import { buildConversionPayload, type GenerationLike } from '../apps/web/lib/convert-payload';

type Writer = {
  generateUniversalTools(owner: string, repo: string): GenerationLike['tools'];
  generateCode(tools: unknown[], repo: string, owner: string, language?: string): string;
  renderFiles(
    tools: unknown[],
    repo: string,
    owner: string,
    skipped: unknown[],
    language: 'typescript' | 'python' | 'go'
  ): Record<string, string>;
};

function generation(): GenerationLike {
  const writer = new GithubToMcpGenerator() as unknown as Writer;
  const tools = writer.generateUniversalTools('acme', 'widgets');
  return {
    name: 'widgets',
    tools,
    sources: [],
    classification: { type: 'library' },
    metadata: { description: 'Widgets for acme' },
    generate: () => writer.generateCode(tools, 'widgets', 'acme'),
    generatePython: () => writer.generateCode(tools, 'widgets', 'acme', 'python'),
    files: (language = 'typescript') => writer.renderFiles(tools, 'widgets', 'acme', [], language),
  };
}

describe('buildConversionPayload files', () => {
  const payload = buildConversionPayload(generation());
  const byName = new Map(payload.files.map((f) => [f.name, f.content]));

  it('carries the server files the CLI writes, so the download runs', () => {
    expect(byName.get('index.ts')).toBe(payload.code);
    const pkg = JSON.parse(byName.get('package.json')!);
    expect(pkg.scripts.start).toBe('node index.ts');
    expect(pkg.dependencies).not.toHaveProperty('zod');
    expect(byName.has('README.md')).toBe(true);
  });

  it('adds Docker files that build those files', () => {
    expect(byName.get('Dockerfile')).toContain('COPY index.ts ./');
    expect(byName.get('Dockerfile')).toContain('CMD ["node", "index.ts"]');
    expect(byName.get('docker-compose.yml')).toContain('stdin_open: true');
    expect(byName.has('.dockerignore')).toBe(true);
  });

  it('puts the Python server and its Dockerfile under python/', () => {
    expect(byName.get('python/server.py')).toBe(payload.pythonCode);
    expect(byName.has('python/requirements.txt')).toBe(true);
    expect(byName.get('python/Dockerfile')).toContain('CMD ["python", "server.py"]');
  });

  it('has no files when the generator cannot list them', () => {
    const { files: _omit, ...withoutFiles } = generation();
    expect(buildConversionPayload(withoutFiles as GenerationLike).files).toEqual([]);
  });
});

describe('buildConversionPayload client configs', () => {
  const payload = buildConversionPayload(generation());

  it('starts the TypeScript server with node, like the generated README', () => {
    const entry = JSON.parse(payload.claudeConfig).mcpServers.widgets;
    expect(entry.command).toBe('node');
    expect(entry.args).toEqual(['/absolute/path/to/this/directory/index.ts']);
    expect(payload.cursorConfig).toBe(payload.claudeConfig);
  });

  it('starts the Python server by file, not as a module that does not exist', () => {
    const entry = JSON.parse(payload.claudePythonConfig).mcpServers.widgets;
    expect(entry.command).toBe('python');
    expect(entry.args).toEqual(['/absolute/path/to/this/directory/python/server.py']);
  });
});

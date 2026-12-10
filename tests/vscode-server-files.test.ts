/**
 * What the VS Code extension keeps from a conversion and writes on export. The server files
 * must be the ones the core generator renders (the same files the CLI writes), the tool
 * parameters must come through (they were always empty), and the client configs must start a
 * file that exists, in the shape the client reads.
 */
import { describe, it, expect } from 'vitest';
import { GithubToMcpGenerator } from '../packages/core/src/index';
import type { GenerationResult, StreamEvent } from '../packages/core/src/index';
import {
  describeEvent,
  parseRepoName,
  toConversionResult,
} from '../apps/vscode/src/utils/convert-repo';
import {
  ENTRY_FILE,
  PLACEHOLDER_DIR,
  clientConfigJson,
  entryPathFor,
  getServerCode,
  launchCommand,
  resolveRuntime,
  serverDirName,
  serverFilesFor,
} from '../apps/vscode/src/utils/server-files';

type Writer = {
  generateUniversalTools(owner: string, repo: string): GenerationResult['tools'];
  renderFiles(
    tools: unknown[],
    repo: string,
    owner: string,
    skipped: unknown[],
    language: 'typescript' | 'python' | 'go'
  ): Record<string, string>;
};

/** A generation result built by the real renderer, with no network. */
function generation(): GenerationResult {
  const writer = new GithubToMcpGenerator() as unknown as Writer;
  const tools = writer.generateUniversalTools('acme', 'widgets');
  return {
    repo: 'acme/widgets',
    name: 'widgets',
    tools,
    skipped: [],
    sources: [],
    classification: { type: 'library', confidence: 0.9, indicators: [] },
    metadata: { stars: 1, language: 'TypeScript' },
    files: (language = 'typescript') => writer.renderFiles(tools, 'widgets', 'acme', [], language),
  } as unknown as GenerationResult;
}

const NOW = new Date('2026-01-02T03:04:05.000Z');

describe('toConversionResult', () => {
  const item = toConversionResult('https://github.com/acme/widgets', generation(), NOW);

  it('keeps the tool parameters (the input schema), not undefined', () => {
    expect(item.tools.length).toBeGreaterThan(0);
    for (const tool of item.tools) {
      expect(tool.parameters).toBeTruthy();
      expect(tool.parameters).toHaveProperty('type', 'object');
    }
    expect(item.toolCount).toBe(item.tools.length);
  });

  it('keeps the TypeScript and Python files the core generator renders', () => {
    expect(Object.keys(item.files!.typescript!)).toEqual(
      expect.arrayContaining(['index.ts', 'package.json'])
    );
    expect(Object.keys(item.files!.python!)).toEqual(
      expect.arrayContaining(['server.py', 'requirements.txt'])
    );
  });

  it('writes no stub handlers and no outdated SDK range', () => {
    const all = [
      ...Object.values(item.files!.typescript!),
      ...Object.values(item.files!.python!),
    ].join('\n');
    expect(all).not.toMatch(/not yet implemented|TODO|implement later/i);
    expect(item.files!.typescript!['package.json']).not.toContain('^0.5.0');
  });

  it('names the repository from the URL, and has no legacy code field', () => {
    expect(item.repoName).toBe('acme/widgets');
    expect(item.code).toBeUndefined();
    expect(item.timestamp).toBe(NOW.toISOString());
  });

  it('refuses a generator that returns no files, instead of saving an empty export', () => {
    const old = { ...generation(), files: undefined } as unknown as GenerationResult;
    expect(() => toConversionResult('https://github.com/acme/widgets', old, NOW)).toThrow(
      /did not return server files/
    );
  });
});

describe('parseRepoName', () => {
  it('reads owner/repo from GitHub URLs', () => {
    expect(parseRepoName('https://github.com/acme/widgets')).toBe('acme/widgets');
    expect(parseRepoName('https://github.com/acme/widgets.git')).toBe('acme/widgets');
    expect(parseRepoName('https://github.com/acme/widgets/tree/main/src')).toBe('acme/widgets');
  });
  it('returns null for anything else', () => {
    expect(parseRepoName('https://example.com/acme/widgets')).toBeNull();
    expect(parseRepoName('nope')).toBeNull();
  });
});

describe('describeEvent', () => {
  it('reports a percent only when the generator reports one', () => {
    const progress = {
      type: 'progress',
      progress: 40,
      message: 'Extracting tools...',
    } as unknown as StreamEvent;
    const extracting = { type: 'extracting', message: 'Reading README' } as unknown as StreamEvent;
    expect(describeEvent(progress)).toEqual({ message: 'Extracting tools...', percent: 40 });
    expect(describeEvent(extracting)).toEqual({ message: 'Reading README' });
  });

  it('says nothing for events that carry nothing to show', () => {
    expect(describeEvent({ type: 'complete' } as unknown as StreamEvent)).toBeNull();
  });
});

describe('export layout and client configs', () => {
  const item = toConversionResult('https://github.com/Acme/Widgets.js', generation(), NOW);

  it('the entry files exist in the file sets they start', () => {
    for (const runtime of ['typescript', 'python'] as const) {
      const { files, entry } = serverFilesFor(item, runtime);
      expect(entry).toBe(ENTRY_FILE[runtime]);
      expect(files).toHaveProperty(entry);
    }
    expect(getServerCode(item)).toBe(item.files!.typescript!['index.ts']);
  });

  it('asks for a new conversion when history has no files (older version)', () => {
    const legacy = { ...item, files: undefined, code: 'old' };
    expect(() => serverFilesFor(legacy, 'typescript')).toThrow(/Convert it again/);
    expect(getServerCode(legacy)).toBe('old');
  });

  it('folder names are lowercase and safe in a path', () => {
    expect(serverDirName('Acme/Widgets.js')).toBe('acme-widgets.js');
    expect(serverDirName('../../etc')).not.toMatch(/\.\.|\//);
    expect(serverDirName('///')).toBe('server');
  });

  it('starts index.ts with node and server.py with python, never a file that is not written', () => {
    expect(launchCommand('typescript', '/s/index.ts')).toEqual({ command: 'node', args: ['/s/index.ts'] });
    expect(launchCommand('python', '/s/server.py')).toEqual({ command: 'python', args: ['/s/server.py'] });
    expect(entryPathFor(item, 'typescript')).toMatch(/index\.ts$/);
    expect(entryPathFor(item, 'python')).toMatch(/server\.py$/);
    expect(entryPathFor(item, 'typescript')).not.toMatch(/index\.js/);
  });

  it('uses the exported folder once there is one, and a path to replace before', () => {
    expect(entryPathFor(item, 'typescript').startsWith(PLACEHOLDER_DIR)).toBe(true);
    const exported = { ...item, exportDir: '/home/me/servers/acme-widgets.js' };
    expect(entryPathFor(exported, 'typescript')).toBe('/home/me/servers/acme-widgets.js/index.ts');
  });

  it('Claude Desktop and Cursor both read mcpServers (Cursor has no mcp.servers key)', () => {
    for (const platform of ['claude', 'cursor'] as const) {
      const parsed = JSON.parse(clientConfigJson('w', '/s/index.ts', 'typescript', platform));
      expect(parsed).toEqual({ mcpServers: { w: { command: 'node', args: ['/s/index.ts'] } } });
    }
    const raw = JSON.parse(clientConfigJson('w', '/s/server.py', 'python', 'json'));
    expect(raw).toEqual({ name: 'w', command: 'python', args: ['/s/server.py'] });
  });

  it('maps the legacy "node" runtime setting to TypeScript', () => {
    expect(resolveRuntime('node')).toBe('typescript');
    expect(resolveRuntime('typescript')).toBe('typescript');
    expect(resolveRuntime('python')).toBe('python');
    expect(resolveRuntime(undefined)).toBe('typescript');
  });
});

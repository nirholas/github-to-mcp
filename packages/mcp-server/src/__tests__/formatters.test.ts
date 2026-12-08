import { describe, it, expect } from 'vitest';
import type { ExtractedTool, GenerationResult } from '@nirholas/github-to-mcp';
import { formatExtractedTools, repoOverview, renderGeneratedCode } from '../formatters.js';

const searchTool: ExtractedTool = {
  name: 'search_issues',
  description: 'Search issues in a repository',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search terms' },
      limit: { type: 'number' },
    },
    required: ['query'],
  },
  source: { type: 'openapi', file: 'openapi.yaml' },
};

const noArgsTool: ExtractedTool = {
  name: 'get_readme',
  description: 'Read the README',
  inputSchema: { type: 'object', properties: {} },
  source: { type: 'universal', file: 'universal' },
};

function resultWith(overrides: Partial<GenerationResult> = {}): GenerationResult {
  return {
    repo: 'https://github.com/acme/widgets',
    name: 'widgets',
    tools: [searchTool],
    sources: [],
    classification: { type: 'api-sdk', confidence: 0.9, indicators: [] },
    metadata: { stars: 1234, language: 'TypeScript', license: 'MIT', description: 'Widgets' },
    generate: () => 'typescript source',
    generatePython: () => 'python source',
    save: async () => undefined,
    download: () => undefined,
    ...overrides,
  };
}

describe('formatExtractedTools', () => {
  it('lists each parameter from the tool inputSchema and marks required ones', () => {
    const text = formatExtractedTools([searchTool]);
    expect(text).toContain('`query` (string, required): Search terms');
    expect(text).toContain('`limit` (number): No description');
  });

  it('says None for a tool without parameters', () => {
    expect(formatExtractedTools([noArgsTool])).toContain('**Parameters:**\n  None');
  });
});

describe('repoOverview', () => {
  it('reports the repository name and star count from the generation result', () => {
    const overview = repoOverview(resultWith());
    expect(overview.name).toBe('widgets');
    expect(overview.stars).toBe(1234);
    expect(overview.language).toBe('TypeScript');
  });
});

describe('renderGeneratedCode', () => {
  it('renders TypeScript by default and Python on request', () => {
    expect(renderGeneratedCode(resultWith())).toBe('typescript source');
    expect(renderGeneratedCode(resultWith(), 'python')).toBe('python source');
  });

  it('throws a clear error when Python is requested but the result has no Python generator', () => {
    const result = resultWith({ generatePython: undefined });
    expect(() => renderGeneratedCode(result, 'python')).toThrow(/python/i);
  });
});

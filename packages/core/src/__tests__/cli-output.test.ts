/**
 * The CLI writes every result it generates, whatever the output format and however many
 * repositories it was given. A quiet batch run used to skip the save and still print "Saved all".
 */
import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveAll, saveResult } from '../cli-output';
import type { GenerationResult } from '../types';

function resultNamed(name: string, saved: string[]): GenerationResult {
  return {
    repo: `acme/${name}`,
    name,
    tools: [{ name: 'get_readme', description: 'Read', inputSchema: { type: 'object', properties: {}, required: [] }, source: { type: 'universal', file: 'generated' } }],
    skipped: [{ name: 'GetWidget', source: 'readme', reason: 'no callable implementation', detail: 'The README names it but shows no request.' }],
    sources: [{ type: 'universal', count: 1, files: [] }],
    classification: { type: 'library', confidence: 1, indicators: [] },
    metadata: { stars: 0, language: 'TypeScript' },
    generate: () => '',
    save: async dir => {
      saved.push(dir);
    },
  } as GenerationResult;
}

describe('saveResult', () => {
  it('has the result write its server into <dir>/<name>', async () => {
    const saved: string[] = [];
    const line = await saveResult(resultNamed('widgets', saved), './out', 'typescript');
    expect(saved).toEqual(['./out/widgets']);
    expect(line).toBe('Saved to ./out/widgets');
  });

  it('writes tools.json, with the skipped tools and sources, for the json format', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'g2m-cli-out-'));
    try {
      const saved: string[] = [];
      const line = await saveResult(resultNamed('widgets', saved), dir, 'json');
      expect(saved).toEqual([]);
      expect(await readdir(join(dir, 'widgets'))).toEqual(['tools.json']);
      const json = JSON.parse(await readFile(join(dir, 'widgets', 'tools.json'), 'utf8'));
      expect(json.tools.map((t: { name: string }) => t.name)).toEqual(['get_readme']);
      expect(json.skipped[0].name).toBe('GetWidget');
      expect(json.sources).toHaveLength(1);
      expect(line).toBe(`Saved JSON to ${dir}/widgets/tools.json`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('saveAll', () => {
  it('writes every result of a batch, so a quiet run saves as much as a verbose one', async () => {
    const saved: string[] = [];
    const lines = await saveAll([resultNamed('one', saved), resultNamed('two', saved)], './out', 'python');
    expect(saved).toEqual(['./out/one', './out/two']);
    expect(lines).toEqual(['Saved to ./out/one', 'Saved to ./out/two']);
  });

  it('honours the json format for every result', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'g2m-cli-out-'));
    try {
      await saveAll([resultNamed('one', []), resultNamed('two', [])], dir, 'json');
      expect((await readdir(dir)).sort()).toEqual(['one', 'two']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

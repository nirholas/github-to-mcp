/**
 * @fileoverview Writes a generation result to disk for the CLI
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import type { GenerationResult } from './types';

/**
 * Write one result into `<dir>/<name>`: `tools.json` for the `json` format, otherwise the server
 * the result was generated as (TypeScript, Python or Go, set when it was generated).
 * Returns a line telling where it went.
 */
export async function saveResult(result: GenerationResult, parentDir: string, format: string): Promise<string> {
  const outputDir = `${parentDir}/${result.name}`;
  if (format !== 'json') {
    await result.save(outputDir);
    return `Saved to ${outputDir}`;
  }

  await fs.mkdir(outputDir, { recursive: true });
  const jsonOutput = {
    name: result.name,
    tools: result.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
    skipped: result.skipped,
    classification: result.classification,
    sources: result.sources,
  };
  await fs.writeFile(path.join(outputDir, 'tools.json'), JSON.stringify(jsonOutput, null, 2));
  return `Saved JSON to ${outputDir}/tools.json`;
}

/** Write every result of a batch run. Returns the lines telling where each went. */
export async function saveAll(results: GenerationResult[], parentDir: string, format: string): Promise<string[]> {
  const lines: string[] = [];
  for (const result of results) {
    lines.push(await saveResult(result, parentDir, format));
  }
  return lines;
}

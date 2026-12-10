/**
 * @fileoverview Runs the core generator on a repository and turns its result into a history
 * entry. This is the one conversion path in the extension: every command goes through it, so
 * the files kept for export are the files the CLI would write. Imports no `vscode`.
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { GenerationResult, StreamEvent } from '@nirholas/github-to-mcp';
import type { ConversionResult, ServerRuntime } from './types';

const GITHUB_URL = /github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/;

/** `owner/repo` from a GitHub URL, or null when it is not one. */
export function parseRepoName(url: string): string | null {
  const match = GITHUB_URL.exec(url);
  return match ? `${match[1]}/${match[2]}` : null;
}

/** A progress report taken from a real generator event. `percent` is set only when the generator gave one. */
export interface ConversionProgress {
  message: string;
  percent?: number;
}

/** What the generator said it is doing. Events with nothing to show return null. */
export function describeEvent(event: StreamEvent): ConversionProgress | null {
  switch (event.type) {
    case 'start':
      return { message: `Reading ${event.owner}/${event.repo}` };
    case 'metadata':
      return { message: 'Repository details read' };
    case 'classifying':
    case 'extracting':
      return { message: event.message };
    case 'tool-found':
      return { message: `${event.totalFound} tool${event.totalFound === 1 ? '' : 's'} found` };
    case 'generating':
      return { message: `Writing the server (${event.toolCount} tools)` };
    case 'progress':
      return { message: event.message, percent: event.progress };
    default:
      return null;
  }
}

/** The history entry for a finished generation. Keeps the server files of each language. */
export function toConversionResult(
  url: string,
  result: GenerationResult,
  now: Date = new Date()
): ConversionResult {
  if (!result.files) {
    throw new Error('The generator did not return server files. Update @nirholas/github-to-mcp.');
  }
  const runtimes: ServerRuntime[] = ['typescript', 'python'];
  const files: ConversionResult['files'] = {};
  for (const runtime of runtimes) {
    files[runtime] = result.files(runtime);
  }

  return {
    id: now.getTime().toString(),
    repoUrl: url,
    repoName: parseRepoName(url) ?? result.repo,
    toolCount: result.tools.length,
    timestamp: now.toISOString(),
    classification: result.classification,
    files,
    tools: result.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    })),
  };
}

export interface ConvertOptions {
  githubToken?: string;
  signal?: AbortSignal;
  onProgress?: (progress: ConversionProgress) => void;
}

/**
 * Convert a repository. Progress is reported from the generator's own events; a failure
 * throws with the generator's message (rate limit, repository not found, ...).
 */
export async function convertRepo(url: string, options: ConvertOptions = {}): Promise<ConversionResult> {
  const { StreamingGenerator } = await import('@nirholas/github-to-mcp');
  const generator = new StreamingGenerator({
    sources: ['readme', 'openapi', 'code'],
    githubToken: options.githubToken || undefined,
    emitProgress: true,
    abortSignal: options.signal,
  });

  for await (const event of generator.generate(url)) {
    if (event.type === 'error') {
      throw event.error;
    }
    if (event.type === 'complete') {
      return toConversionResult(url, event.result);
    }
    const progress = describeEvent(event);
    if (progress) {
      options.onProgress?.(progress);
    }
  }

  throw new Error(options.signal?.aborted ? 'Conversion cancelled' : 'The generator ended without a result');
}

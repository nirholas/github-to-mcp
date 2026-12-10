/**
 * @fileoverview Reads a repository's source files and turns the tools they define into tools
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { ExtractedTool } from './types';
import type { CodeExtractor } from './code-extractor';
import type { McpIntrospector } from './mcp-introspector';
import type { TextFile } from './graphql-endpoint';

/** The part of the GitHub client that source discovery needs */
export interface SourceRepoReader {
  searchFiles(owner: string, repo: string, pattern: RegExp, maxDepth?: number): Promise<TextFile[]>;
}

const SOURCE_FILE = /\.(ts|js|py)$/;

/** Paths that hold tests, configuration or build output rather than the tools a repository ships */
const SKIPPED_PATHS = [/test/i, /spec/i, /\.config\./, /\.setup\./, /node_modules/, /dist/, /build/];

/** Whether a source file is a test, a config file or build output */
export function shouldSkipFile(filepath: string): boolean {
  return SKIPPED_PATHS.some(pattern => pattern.test(filepath));
}

/**
 * Find the tools defined in the repository's source files (TypeScript, JavaScript and Python,
 * two directories deep), leaving out tests, configuration and build output.
 */
export async function extractCodeTools(
  reader: SourceRepoReader,
  extractor: Pick<CodeExtractor, 'extract'>,
  owner: string,
  repo: string
): Promise<ExtractedTool[]> {
  const tools: ExtractedTool[] = [];
  const files = await reader.searchFiles(owner, repo, SOURCE_FILE, 2);
  for (const file of files) {
    if (shouldSkipFile(file.path)) continue;
    tools.push(...(await extractor.extract(file.content, file.path)));
  }
  return tools;
}

/**
 * Read the tool definitions out of an existing MCP server's source: every TypeScript, JavaScript
 * or Python file (three directories deep) that registers MCP tools.
 */
export async function introspectMcpTools(
  reader: SourceRepoReader,
  introspector: Pick<McpIntrospector, 'isLikelyMcpServer' | 'extractFromPython' | 'extractFromTypeScript'>,
  owner: string,
  repo: string
): Promise<ExtractedTool[]> {
  const tools: ExtractedTool[] = [];
  const files = await reader.searchFiles(owner, repo, SOURCE_FILE, 3);
  for (const file of files) {
    if (!introspector.isLikelyMcpServer(file.content)) continue;
    tools.push(
      ...(file.path.endsWith('.py')
        ? introspector.extractFromPython(file.content, file.path)
        : introspector.extractFromTypeScript(file.content, file.path))
    );
  }
  return tools;
}

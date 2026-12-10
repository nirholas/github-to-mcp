/**
 * @fileoverview Reads a repository's GraphQL schema files and turns their operations into tools
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { ExtractedTool, GraphQLSchema } from './types';
import type { GraphQLExtractor } from './graphql-extractor';
import { findGraphqlEndpoint, GRAPHQL_CONFIG_FILE, type TextFile } from './graphql-endpoint';

/** The parts of the GitHub client that discovery needs */
export interface GraphqlRepoReader {
  searchFiles(owner: string, repo: string, pattern: RegExp, maxDepth?: number): Promise<TextFile[]>;
  getReadme(owner: string, repo: string): Promise<string | null>;
  listDirectory(owner: string, repo: string, path?: string): Promise<Array<{ path: string; type: string }>>;
  getFileContent(owner: string, repo: string, path: string): Promise<TextFile | null>;
}

/** The files that can state the endpoint, found with a single listing of the repository root */
async function readConfigFiles(reader: GraphqlRepoReader, owner: string, repo: string): Promise<TextFile[]> {
  let root: Array<{ path: string; type: string }>;
  try {
    root = await reader.listDirectory(owner, repo, '');
  } catch {
    return [];
  }
  const found: TextFile[] = [];
  for (const entry of root) {
    if (entry.type !== 'file' || !GRAPHQL_CONFIG_FILE.test(entry.path)) continue;
    const file = await reader.getFileContent(owner, repo, entry.path);
    if (file) found.push({ path: file.path, content: file.content });
  }
  return found;
}

/**
 * Find the repository's GraphQL schema files and build a tool for each query and mutation.
 *
 * Types are resolved across all the schema files together, so an operation in one file may return
 * a type declared in another. The endpoint is the one the repository states (see
 * `findGraphqlEndpoint`); when it states none the tools are still built and the generated server
 * reads `GRAPHQL_ENDPOINT` when a tool is called.
 */
export async function extractGraphqlTools(
  reader: GraphqlRepoReader,
  extractor: GraphQLExtractor,
  owner: string,
  repo: string
): Promise<ExtractedTool[]> {
  const files = (await reader.searchFiles(owner, repo, /\.(graphql|gql)$/, 3)).filter(
    file => !file.path.includes('node_modules')
  );
  if (files.length === 0) return [];

  const schemas: GraphQLSchema[] = [];
  const parsedFiles: TextFile[] = [];
  for (const file of files) {
    const schema = extractor.parseSchema(file.content, file.path);
    schemas.push(schema);
    parsedFiles.push({ path: file.path, content: file.content });
  }
  const merged = extractor.mergeSchemas(schemas);
  if (merged.queries.length + merged.mutations.length === 0) return [];

  const readme = await reader.getReadme(owner, repo).catch(() => null);
  const endpoint = findGraphqlEndpoint({
    config: await readConfigFiles(reader, owner, repo),
    schemas: parsedFiles,
    readme: readme ? { path: 'README.md', content: readme } : null,
  });

  return extractor.schemaToTools(merged, endpoint?.url, owner, repo);
}

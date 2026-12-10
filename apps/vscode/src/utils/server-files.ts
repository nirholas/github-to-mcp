/**
 * @fileoverview What an exported MCP server looks like on disk and how an MCP client starts it.
 * The file contents come from the core generator (the same one the CLI uses); this module only
 * decides where they go and the client config that launches them. It imports no `vscode`.
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as path from 'path';
import type { ConversionResult, ServerFileSet, ServerRuntime } from './types';

export type ConfigPlatform = 'claude' | 'cursor' | 'json';

/** The file an MCP client starts, per language. Matches what `github-to-mcp` writes. */
export const ENTRY_FILE: Record<ServerRuntime, string> = {
  typescript: 'index.ts',
  python: 'server.py',
};

/** Shown in copied configs when the server has not been exported yet. */
export const PLACEHOLDER_DIR = '/absolute/path/to';

/**
 * The runtime setting to a language. `node` was the name of the TypeScript option before the
 * generator wrote one file set for both, so it still means TypeScript.
 */
export function resolveRuntime(setting: string | undefined): ServerRuntime {
  return setting === 'python' ? 'python' : 'typescript';
}

/** Folder name for an exported server: `owner-repo`, lowercase, safe in a path. */
export function serverDirName(repoName: string): string {
  const name = repoName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return name || 'server';
}

/** The `index.ts` source of a conversion, from the file set or from an old history entry. */
export function getServerCode(item: ConversionResult): string | undefined {
  return item.files?.typescript?.[ENTRY_FILE.typescript] ?? item.code;
}

/**
 * The files to write for a conversion in the given language.
 * Throws a message the user can act on when the entry has none (history from an older version).
 */
export function serverFilesFor(
  item: ConversionResult,
  runtime: ServerRuntime
): { files: ServerFileSet; entry: string } {
  const files = item.files?.[runtime];
  if (!files || !files[ENTRY_FILE[runtime]]) {
    throw new Error(
      `${item.repoName} was converted by an older version that did not keep the ${runtime} server files. Convert it again to export it.`
    );
  }
  return { files, entry: ENTRY_FILE[runtime] };
}

/** The command and arguments an MCP client runs to start the server at `entryPath`. */
export function launchCommand(
  runtime: ServerRuntime,
  entryPath: string
): { command: string; args: string[] } {
  return runtime === 'python'
    ? { command: 'python', args: [entryPath] }
    : { command: 'node', args: [entryPath] };
}

/** The entry file path of a conversion: where it was exported, or a placeholder to replace. */
export function entryPathFor(item: ConversionResult, runtime: ServerRuntime): string {
  const dir = item.exportDir ?? path.posix.join(PLACEHOLDER_DIR, serverDirName(item.repoName));
  return path.join(dir, ENTRY_FILE[runtime]);
}

/** The JSON an MCP client reads for one server. Claude Desktop and Cursor both use `mcpServers`. */
export function clientConfigJson(
  serverName: string,
  entryPath: string,
  runtime: ServerRuntime,
  platform: ConfigPlatform
): string {
  const entry = launchCommand(runtime, entryPath);
  const body =
    platform === 'json' ? { name: serverName, ...entry } : { mcpServers: { [serverName]: entry } };
  return JSON.stringify(body, null, 2);
}

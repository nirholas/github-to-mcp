/**
 * @fileoverview Decides which extracted tools a generated server can actually run
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { ExtractedTool, SkippedTool } from './types';

/** The short reason shown next to every skipped tool */
export const SKIP_REASON = 'no callable implementation';

/** Tools the generators implement themselves, against the GitHub API */
export const UNIVERSAL_TOOLS: ReadonlySet<string> = new Set(['get_readme', 'list_files', 'read_file', 'search_code']);

/**
 * A tool is callable when the generated server holds code for it that runs on its own:
 * a request described by `http`, one of the universal GitHub tools, or a GraphQL operation
 * that carries its query (`graphql`). Tool names found in a README, or methods found in source code, are
 * not callable on their own: the server has no way to reach the code behind them.
 */
export function isCallable(tool: ExtractedTool): boolean {
  if (tool.http || tool.graphql) return true;
  if (tool.source.type === 'universal') return UNIVERSAL_TOOLS.has(tool.name);
  return false;
}

function detailFor(tool: ExtractedTool): string {
  switch (tool.source.type) {
    case 'readme':
      return `The README describes ${tool.name} but shows no HTTP request (a curl command, or fetch or axios with a URL) to make for it.`;
    case 'code':
      return `The source defines ${tool.name}, but it is not an HTTP call the generated server can make.`;
    case 'graphql':
      return `${tool.name} cannot be sent to a server: ${tool.unavailable || 'the schema gave no query to send'}.`;
    case 'mcp-introspect':
      return `${tool.name} belongs to a running MCP server, and that server's code is not part of the generated one.`;
    default:
      return `Nothing executable was extracted for ${tool.name}.`;
  }
}

/**
 * Split tools into those the server registers and those it cannot run.
 * Do this before removing duplicates, so that a tool nobody can call never hides a duplicate that can be.
 *
 * @param supports Narrows the callable set further, for an output language that cannot run every kind of tool
 */
export function partitionCallable(
  tools: ExtractedTool[],
  supports: (tool: ExtractedTool) => boolean = () => true
): { callable: ExtractedTool[]; skipped: SkippedTool[] } {
  const callable: ExtractedTool[] = [];
  const skipped: SkippedTool[] = [];
  for (const tool of tools) {
    if (isCallable(tool) && supports(tool)) {
      callable.push(tool);
    } else {
      skipped.push({
        name: tool.name,
        source: tool.source.type,
        reason: SKIP_REASON,
        detail: isCallable(tool)
          ? `${tool.name} is ${tool.graphql ? 'a GraphQL' : 'an HTTP'} operation, which the selected output language does not implement.`
          : detailFor(tool),
      });
    }
  }
  return { callable, skipped };
}

/** One line for the end of a run, for example "12 tools found, 5 skipped: no callable implementation" */
export function summarizeSkipped(found: number, skipped: number): string {
  return skipped === 0
    ? `${found} tool${found === 1 ? '' : 's'} found`
    : `${found} tool${found === 1 ? '' : 's'} found, ${skipped} skipped: ${SKIP_REASON}`;
}

/** "Generated 6 tools from acme", with how many tools were found and left out when any were */
export function describeGenerated(name: string, registered: number, skipped: number): string {
  const base = `Generated ${registered} tools from ${name}`;
  return skipped === 0 ? base : `${base} (${summarizeSkipped(registered + skipped, skipped)})`;
}

/** The lines that name each skipped tool and why, for the end of a CLI run; empty when nothing was skipped */
export function skippedLines(skipped: SkippedTool[]): string[] {
  if (skipped.length === 0) return [];
  return [
    `Skipped ${skipped.length} (${skipped[0].reason}):`,
    ...skipped.map(entry => `  ${entry.name} [${entry.source}]: ${entry.detail}`),
  ];
}

/**
 * Report each skipped tool once, and not at all when the server registers a tool of that name
 * from another source (a README bullet for `get_pet` is covered by the OpenAPI `get_pet`).
 */
export function reconcileSkipped(skipped: SkippedTool[], registered: ExtractedTool[]): SkippedTool[] {
  const taken = new Set(registered.map(tool => tool.name.toLowerCase()));
  const unique: SkippedTool[] = [];
  for (const entry of skipped) {
    const key = entry.name.toLowerCase();
    if (taken.has(key)) continue;
    taken.add(key);
    unique.push(entry);
  }
  return unique;
}

/**
 * Everything a pipeline does between extraction and code generation: keep the callable tools,
 * remove duplicates among them, and report what was left out.
 */
export function selectTools(
  tools: ExtractedTool[],
  dedupe: (tools: ExtractedTool[]) => ExtractedTool[],
  supports?: (tool: ExtractedTool) => boolean
): { tools: ExtractedTool[]; skipped: SkippedTool[] } {
  const { callable, skipped } = partitionCallable(tools, supports);
  const unique = dedupe(callable);
  return { tools: unique, skipped: reconcileSkipped(skipped, unique) };
}

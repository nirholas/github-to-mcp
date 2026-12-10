/**
 * @fileoverview Pure text formatters shared by the MCP tool handlers.
 * Kept free of server start-up code so they can be imported and tested directly.
 * @license MIT
 */

import type { ExtractedTool, GenerationResult } from '@nirholas/github-to-mcp';

/** Render the extracted tools of a repository as a markdown list. */
export function formatExtractedTools(tools: ExtractedTool[]): string {
  return tools
    .map((tool, index) => {
      const properties: Record<string, { type?: string; description?: string }> =
        tool.inputSchema?.properties ?? {};
      const required: string[] = tool.inputSchema?.required ?? [];
      const params = Object.entries(properties)
        .map(
          ([name, schema]) =>
            `  - \`${name}\` (${schema.type ?? 'any'}${required.includes(name) ? ', required' : ''}): ${schema.description || 'No description'}`
        )
        .join('\n');

      return `### ${index + 1}. ${tool.name}

**Source:** ${tool.source.type} (${tool.source.file})
**Description:** ${tool.description}

**Parameters:**
${params || '  None'}
`;
    })
    .join('\n---\n\n');
}

/**
 * Tell the reader which tools were found but not registered, and why, so that a count of
 * registered tools is never mistaken for a count of everything the repository describes.
 * Empty when every tool found was registered.
 */
export function skippedNote(result: Pick<GenerationResult, 'tools' | 'skipped'>): string {
  if (result.skipped.length === 0) return '';
  const found = result.tools.length + result.skipped.length;
  const lines = result.skipped.map(entry => `- \`${entry.name}\` (${entry.source}): ${entry.detail}`);
  return `**Skipped:** ${result.skipped.length} of ${found} tools found, ${result.skipped[0].reason}\n${lines.join('\n')}\n`;
}

/** Repository facts shown by analyze_repo_structure. */
export function repoOverview(result: GenerationResult) {
  return {
    name: result.name,
    description: result.metadata.description,
    language: result.metadata.language,
    stars: result.metadata.stars,
    license: result.metadata.license,
  };
}

/** Generate the server source in the requested language. */
export function renderGeneratedCode(result: GenerationResult, language?: string): string {
  if (language !== 'python') {
    return result.generate();
  }
  if (!result.generatePython) {
    throw new Error('This conversion result has no Python generator');
  }
  return result.generatePython();
}

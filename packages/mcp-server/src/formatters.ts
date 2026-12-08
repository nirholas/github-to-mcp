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

/**
 * Builds the JSON body that `/api/convert` and `/api/convert/stream` return for a
 * finished generation, so both routes answer with the same shape.
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

export interface GeneratedToolLike {
  name: string;
  description: string;
  inputSchema: unknown;
  source: unknown;
}

export interface GenerationLike {
  name: string;
  tools: GeneratedToolLike[];
  sources: unknown[];
  classification: unknown;
  metadata?: { description?: string; stars?: number; language?: string; license?: string };
  generate(): string;
  generatePython?(): string;
}

export interface ConversionPayload {
  name: string;
  description: string;
  tools: GeneratedToolLike[];
  sources: unknown[];
  classification: unknown;
  code: string;
  pythonCode: string;
  claudeConfig: string;
  cursorConfig: string;
  claudePythonConfig: string;
}

export function buildConversionPayload(result: GenerationLike): ConversionPayload {
  const repoName = result.name;
  const nodeConfig = JSON.stringify(
    {
      mcpServers: {
        [repoName]: { command: 'npx', args: ['tsx', `${repoName}-mcp/index.ts`] },
      },
    },
    null,
    2,
  );
  const pythonConfig = JSON.stringify(
    {
      mcpServers: {
        [repoName]: { command: 'python', args: ['-m', `${repoName.replace(/-/g, '_')}_mcp`] },
      },
    },
    null,
    2,
  );

  return {
    name: repoName,
    description: result.metadata?.description ?? '',
    tools: result.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      source: t.source,
    })),
    sources: result.sources,
    classification: result.classification,
    code: result.generate(),
    pythonCode: result.generatePython ? result.generatePython() : '',
    claudeConfig: nodeConfig,
    cursorConfig: nodeConfig,
    claudePythonConfig: pythonConfig,
  };
}

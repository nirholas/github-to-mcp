/**
 * Builds the JSON body that `/api/convert` and `/api/convert/stream` return for a
 * finished generation, so both routes answer with the same shape.
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

import { generateDockerCompose, generateDockerIgnore, generateDockerfile } from '@nirholas/github-to-mcp';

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
  files?(language?: 'typescript' | 'python' | 'go'): Record<string, string>;
}

export interface ConversionFile {
  name: string;
  content: string;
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
  /** The files of the download: the server as the CLI writes it, plus Docker files. */
  files: ConversionFile[];
}

/**
 * The download: the TypeScript server exactly as `github-to-mcp <url> -o dir` writes it,
 * a Dockerfile, .dockerignore and docker-compose.yml for it, and, when the generator produced
 * one, the Python server (with its own Dockerfile) under python/.
 */
function buildFiles(result: GenerationLike): ConversionFile[] {
  if (!result.files) return [];
  const subject = { name: result.name, metadata: { description: result.metadata?.description } };
  const toList = (record: Record<string, string>, prefix: string): ConversionFile[] =>
    Object.entries(record).map(([name, content]) => ({ name: `${prefix}${name}`, content }));

  const typescript = toList(
    {
      ...result.files('typescript'),
      Dockerfile: generateDockerfile(subject, 'typescript'),
      '.dockerignore': generateDockerIgnore(),
      'docker-compose.yml': generateDockerCompose(subject),
    },
    '',
  );
  if (!result.generatePython) return typescript;
  const python = toList(
    {
      ...result.files('python'),
      Dockerfile: generateDockerfile(subject, 'python'),
      '.dockerignore': generateDockerIgnore(),
    },
    'python/',
  );
  return [...typescript, ...python];
}

export function buildConversionPayload(result: GenerationLike): ConversionPayload {
  const repoName = result.name;
  // The path is the user's own: the generated README gives the same placeholder.
  const nodeConfig = JSON.stringify(
    {
      mcpServers: {
        [repoName]: { command: 'node', args: ['/absolute/path/to/this/directory/index.ts'] },
      },
    },
    null,
    2,
  );
  const pythonConfig = JSON.stringify(
    {
      mcpServers: {
        [repoName]: { command: 'python', args: ['/absolute/path/to/this/directory/python/server.py'] },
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
    files: buildFiles(result),
  };
}

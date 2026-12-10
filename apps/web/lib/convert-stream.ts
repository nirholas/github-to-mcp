/**
 * Server-Sent Events protocol for `/api/convert/stream`.
 *
 * The server turns the real events of the core `StreamingGenerator` into the wire
 * events below, and the browser folds those wire events into a list of steps.
 * Nothing here is timed: a step moves only when the generator reports it.
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

export type StepStatus = 'pending' | 'in-progress' | 'complete' | 'error';

export interface StreamingStep {
  id: string;
  label: string;
  description: string;
  status: StepStatus;
  detail?: string;
}

export type WireEvent =
  | { event: 'step'; data: { step: string; label: string; description: string; status: 'in-progress' | 'complete'; detail?: string } }
  | { event: 'progress'; data: { progress: number; message: string } }
  | { event: 'found'; data: { total: number } }
  | { event: 'result'; data: unknown }
  | { event: 'error'; data: { error: string; code: string } }
  | { event: 'done'; data: { success: boolean } };

/** The subset of core stream events this module reads. Mirrors `StreamEvent` in the core package. */
export type CoreStreamEvent =
  | { type: 'start'; url: string; owner: string; repo: string }
  | { type: 'metadata'; metadata: { stars: number; language: string } }
  | { type: 'classifying'; message: string }
  | { type: 'classified'; classification: { type: string; confidence: number } }
  | { type: 'extracting'; source: string; message: string }
  | { type: 'tool-found'; totalFound: number }
  | { type: 'source-complete'; source: string; toolCount: number; files: string[] }
  | { type: 'generating'; language: string; toolCount: number }
  | { type: 'progress'; phase: string; progress: number; message: string }
  | { type: 'complete'; totalTools: number; duration: number }
  | { type: 'error'; error: Error; phase: string };

interface StepMeta {
  label: string;
  description: string;
}

export const STEP_META: Record<string, StepMeta> = {
  fetch: { label: 'Fetching repository', description: 'Reading repository metadata from GitHub' },
  classify: { label: 'Classifying repository', description: 'Detecting what kind of project this is' },
  openapi: { label: 'Scanning for OpenAPI specs', description: 'Looking for API definitions' },
  readme: { label: 'Analyzing README', description: 'Extracting documented commands and endpoints' },
  code: { label: 'Analyzing code', description: 'Extracting exported functions and routes' },
  graphql: { label: 'Scanning for GraphQL schemas', description: 'Looking for schema files and operations' },
  'mcp-introspect': { label: 'Reading existing MCP tools', description: 'Introspecting the MCP server this repository ships' },
  generate: { label: 'Generating server code', description: 'Writing the MCP server' },
};

/** Steps shown before any extraction event arrives. `mcp-introspect` is added only when the generator runs it. */
export const DEFAULT_STEP_IDS = ['fetch', 'classify', 'openapi', 'readme', 'code', 'graphql', 'generate'] as const;

function stepEvent(
  step: string,
  status: 'in-progress' | 'complete',
  detail?: string,
): WireEvent {
  const meta = STEP_META[step];
  return {
    event: 'step',
    data: { step, label: meta.label, description: meta.description, status, ...(detail ? { detail } : {}) },
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * Maps one core generator event to the wire events it should produce.
 * `result` and `done` are built by the route, which owns the generation result.
 */
export function toWireEvents(ev: CoreStreamEvent): WireEvent[] {
  switch (ev.type) {
    case 'start':
      return [stepEvent('fetch', 'in-progress', `${ev.owner}/${ev.repo}`)];
    case 'metadata': {
      const parts = [ev.metadata.language, `${ev.metadata.stars.toLocaleString('en-US')} stars`].filter(Boolean);
      return [stepEvent('fetch', 'complete', parts.join(', '))];
    }
    case 'classifying':
      return [stepEvent('classify', 'in-progress')];
    case 'classified':
      return [
        stepEvent(
          'classify',
          'complete',
          `${ev.classification.type} (${Math.round(ev.classification.confidence * 100)}% confidence)`,
        ),
      ];
    case 'extracting':
      return STEP_META[ev.source] ? [stepEvent(ev.source, 'in-progress', ev.message)] : [];
    case 'source-complete': {
      if (!STEP_META[ev.source]) return [];
      const detail =
        ev.toolCount === 0
          ? 'No tools found'
          : `${plural(ev.toolCount, 'tool')} from ${plural(ev.files.length, 'file')}`;
      return [stepEvent(ev.source, 'complete', detail)];
    }
    case 'tool-found':
      return [{ event: 'found', data: { total: ev.totalFound } }];
    case 'generating':
      return [stepEvent('generate', 'in-progress', `${plural(ev.toolCount, 'tool')} to ${ev.language}`)];
    case 'progress':
      return [{ event: 'progress', data: { progress: ev.progress, message: ev.message } }];
    case 'complete':
      return [stepEvent('generate', 'complete', `${plural(ev.totalTools, 'tool')} in ${(ev.duration / 1000).toFixed(1)}s`)];
    case 'error':
      return [];
  }
}

export function formatSse(wire: WireEvent): string {
  return `event: ${wire.event}\ndata: ${JSON.stringify(wire.data)}\n\n`;
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

/**
 * Splits buffered SSE text into complete events. Anything after the last blank line
 * is returned as `rest` so the caller can prepend it to the next network chunk.
 */
export function parseSseBuffer(buffer: string): { events: ParsedSseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    }
    if (dataLines.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(dataLines.join('\n')) });
    } catch {
      // A block that is not JSON is not one of ours; skip it rather than abort the stream.
    }
  }

  return { events, rest };
}

export function initialSteps(): StreamingStep[] {
  return DEFAULT_STEP_IDS.map((id) => ({
    id,
    label: STEP_META[id].label,
    description: STEP_META[id].description,
    status: 'pending' as const,
  }));
}

export interface StepEventData {
  step: string;
  label: string;
  description: string;
  status: 'in-progress' | 'complete';
  detail?: string;
}

/** Applies one `step` wire event to the step list. An unknown step is inserted before `generate`. */
export function applyStepEvent(steps: StreamingStep[], data: StepEventData): StreamingStep[] {
  const next: StreamingStep = {
    id: data.step,
    label: data.label,
    description: data.description,
    status: data.status,
    detail: data.detail,
  };
  const index = steps.findIndex((s) => s.id === data.step);
  if (index >= 0) {
    return steps.map((s, i) => (i === index ? { ...s, status: data.status, detail: data.detail ?? s.detail } : s));
  }
  const generateIndex = steps.findIndex((s) => s.id === 'generate');
  const at = generateIndex >= 0 ? generateIndex : steps.length;
  return [...steps.slice(0, at), next, ...steps.slice(at)];
}

/** Marks every step that is still running as failed. */
export function failActiveSteps(steps: StreamingStep[]): StreamingStep[] {
  return steps.map((s) => (s.status === 'in-progress' ? { ...s, status: 'error' as const } : s));
}

/** Classifies a generator failure for the client. */
export function errorCodeFor(message: string): 'RATE_LIMIT' | 'NOT_FOUND' | 'CONVERSION_ERROR' {
  const lower = message.toLowerCase();
  if (lower.includes('rate limit')) return 'RATE_LIMIT';
  if (lower.includes('not found') || lower.includes('404')) return 'NOT_FOUND';
  return 'CONVERSION_ERROR';
}

export type ConversionErrorCode = ReturnType<typeof errorCodeFor>;

/** The message a person should read for a failed conversion, with what to do next. */
export function describeConversionError(message: string): { code: ConversionErrorCode; error: string; status: number } {
  const code = errorCodeFor(message);
  if (code === 'RATE_LIMIT') {
    return {
      code,
      status: 429,
      error: 'GitHub API rate limit exceeded. Try again in a few minutes, or run the CLI with GITHUB_TOKEN set.',
    };
  }
  if (code === 'NOT_FOUND') {
    return {
      code,
      status: 404,
      error: 'GitHub could not find that repository. Check the spelling, and note that private repositories need a token.',
    };
  }
  return { code, status: 500, error: message };
}

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  applyStepEvent,
  describeConversionError,
  failActiveSteps,
  formatSse,
  initialSteps,
  parseSseBuffer,
  toWireEvents,
  type StepEventData,
  type WireEvent,
} from '../apps/web/lib/convert-stream';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function stepOf(wire: WireEvent): StepEventData {
  if (wire.event !== 'step') throw new Error(`expected a step event, got ${wire.event}`);
  return wire.data;
}

describe('toWireEvents', () => {
  it('moves a step only when the generator reports it', () => {
    expect(toWireEvents({ type: 'start', url: 'u', owner: 'o', repo: 'r' }).map(stepOf)).toMatchObject([
      { step: 'fetch', status: 'in-progress', detail: 'o/r' },
    ]);
    expect(toWireEvents({ type: 'classifying', message: 'x' }).map(stepOf)).toMatchObject([
      { step: 'classify', status: 'in-progress' },
    ]);
    expect(
      toWireEvents({ type: 'classified', classification: { type: 'api-sdk', confidence: 0.7 } }).map(stepOf),
    ).toMatchObject([{ step: 'classify', status: 'complete', detail: 'api-sdk (70% confidence)' }]);
  });

  it('reports what each source found, from the real counts', () => {
    expect(
      toWireEvents({ type: 'source-complete', source: 'openapi', toolCount: 12, files: ['a.yaml', 'b.yaml'] }).map(stepOf),
    ).toMatchObject([{ step: 'openapi', status: 'complete', detail: '12 tools from 2 files' }]);
    expect(
      toWireEvents({ type: 'source-complete', source: 'graphql', toolCount: 0, files: [] }).map(stepOf),
    ).toMatchObject([{ step: 'graphql', status: 'complete', detail: 'No tools found' }]);
    expect(
      toWireEvents({ type: 'source-complete', source: 'code', toolCount: 1, files: ['x.ts'] }).map(stepOf),
    ).toMatchObject([{ detail: '1 tool from 1 file' }]);
  });

  it('forwards the generator percentage and running tool count unchanged', () => {
    expect(toWireEvents({ type: 'progress', phase: 'extracting', progress: 42, message: 'm' })).toEqual([
      { event: 'progress', data: { progress: 42, message: 'm' } },
    ]);
    expect(toWireEvents({ type: 'tool-found', totalFound: 7 })).toEqual([{ event: 'found', data: { total: 7 } }]);
  });

  it('has no step for the fallback "universal" source, so it does not invent one', () => {
    expect(toWireEvents({ type: 'extracting', source: 'universal', message: 'x' })).toEqual([]);
  });
});

describe('parseSseBuffer', () => {
  it('keeps an event that arrives split across network chunks', () => {
    const wire = formatSse({ event: 'step', data: { step: 'fetch', label: 'l', description: 'd', status: 'complete' } });
    const cut = Math.floor(wire.length / 2);

    const first = parseSseBuffer(wire.slice(0, cut));
    expect(first.events).toEqual([]);

    const second = parseSseBuffer(first.rest + wire.slice(cut));
    expect(second.events).toHaveLength(1);
    expect(second.events[0].event).toBe('step');
    expect(second.rest).toBe('');
  });

  it('parses several events from one chunk and carries the unfinished tail', () => {
    const a = formatSse({ event: 'progress', data: { progress: 5, message: 'a' } });
    const b = formatSse({ event: 'done', data: { success: true } });
    const parsed = parseSseBuffer(a + b + 'event: progress\ndata: {"prog');
    expect(parsed.events.map((e) => e.event)).toEqual(['progress', 'done']);
    expect(parsed.rest).toBe('event: progress\ndata: {"prog');
  });

  it('accepts CRLF framing', () => {
    const parsed = parseSseBuffer('event: found\r\ndata: {"total":3}\r\n\r\n');
    expect(parsed.events).toEqual([{ event: 'found', data: { total: 3 } }]);
  });
});

describe('step list', () => {
  it('inserts a step the generator adds (MCP introspection) before generation', () => {
    const steps = applyStepEvent(initialSteps(), {
      step: 'mcp-introspect',
      label: 'Reading existing MCP tools',
      description: 'd',
      status: 'in-progress',
    });
    const ids = steps.map((s) => s.id);
    expect(ids.indexOf('mcp-introspect')).toBe(ids.indexOf('generate') - 1);
  });

  it('updates a known step in place and keeps its earlier detail when none is sent', () => {
    let steps = applyStepEvent(initialSteps(), {
      step: 'code', label: 'l', description: 'd', status: 'in-progress', detail: 'scanning',
    });
    steps = applyStepEvent(steps, { step: 'code', label: 'l', description: 'd', status: 'complete' });
    expect(steps.find((s) => s.id === 'code')).toMatchObject({ status: 'complete', detail: 'scanning' });
    expect(steps).toHaveLength(initialSteps().length);
  });

  it('marks only the running step as failed', () => {
    let steps = applyStepEvent(initialSteps(), { step: 'fetch', label: 'l', description: 'd', status: 'complete' });
    steps = applyStepEvent(steps, { step: 'classify', label: 'l', description: 'd', status: 'in-progress' });
    const failed = failActiveSteps(steps);
    expect(failed.find((s) => s.id === 'fetch')?.status).toBe('complete');
    expect(failed.find((s) => s.id === 'classify')?.status).toBe('error');
    expect(failed.find((s) => s.id === 'code')?.status).toBe('pending');
  });
});

describe('describeConversionError', () => {
  it('turns a rate limit into a 429 with the next step', () => {
    const out = describeConversionError('API rate limit exceeded for 1.2.3.4');
    expect(out.status).toBe(429);
    expect(out.code).toBe('RATE_LIMIT');
    expect(out.error).toContain('GITHUB_TOKEN');
  });

  it('turns a missing repository into a 404, not a 500', () => {
    expect(describeConversionError('Not Found').status).toBe(404);
  });

  it('passes other failures through as 500', () => {
    expect(describeConversionError('boom')).toMatchObject({ status: 500, code: 'CONVERSION_ERROR', error: 'boom' });
  });
});

describe('convert flow has no timer-driven progress', () => {
  const strict = [
    'apps/web/app/api/convert/stream/route.ts',
    'apps/web/components/convert/LoadingSteps.tsx',
    'apps/web/hooks/use-streaming-conversion.ts',
  ];
  const batch = ['apps/web/hooks/useBatchConversion.ts', 'apps/web/components/batch/BatchConvert.tsx'];

  it.each(strict)('%s does not fake progress with timers or random numbers', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/Math\.random\(\)/);
    expect(source).not.toMatch(/setInterval\(/);
    expect(source).not.toMatch(/setTimeout\(/);
  });

  it.each(batch)('%s does not advance a progress value on a timer', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/setInterval\(/);
    expect(source).not.toMatch(/progress[^\n]*Math\.random\(\)/);
  });
});

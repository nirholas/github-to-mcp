/**
 * Streaming Convert API - progress as Server-Sent Events.
 *
 * Every event is a real event from the core StreamingGenerator, forwarded as it
 * happens. There are no timers and no replayed steps: if the generator is waiting
 * on GitHub, the stream is quiet.
 *
 * GET /api/convert/stream?url=<github url>
 *   event: step      { step, label, description, status, detail? }
 *   event: progress  { progress, message }
 *   event: found     { total }
 *   event: result    the same body POST /api/convert returns
 *   event: error     { error, code }
 *   event: done      { success }
 *
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

import { NextRequest } from 'next/server';
import { StreamingGenerator, type StreamEvent } from '@nirholas/github-to-mcp';
import { buildConversionPayload } from '@/lib/convert-payload';
import {
  describeConversionError,
  formatSse,
  toWireEvents,
  type CoreStreamEvent,
  type WireEvent,
} from '@/lib/convert-stream';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GITHUB_URL_PATTERN = /^https?:\/\/(www\.)?github\.com\/[\w-]+\/[\w.-]+/;

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');

  if (!url) return jsonError('GitHub URL is required', 400);
  if (!GITHUB_URL_PATTERN.test(url)) return jsonError('Invalid GitHub URL format', 400);

  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener('abort', () => abort.abort());

  const stream = new ReadableStream({
    async start(controller) {
      const send = (wire: WireEvent) => {
        try {
          controller.enqueue(encoder.encode(formatSse(wire)));
        } catch {
          // The client went away; the abort signal stops the generator.
        }
      };

      try {
        const generator = new StreamingGenerator({
          sources: ['openapi', 'readme', 'code'],
          githubToken: process.env.GITHUB_TOKEN,
          emitProgress: true,
          abortSignal: abort.signal,
        });

        let finished = false;
        for await (const ev of generator.generate(url) as AsyncGenerator<StreamEvent>) {
          if (ev.type === 'error') {
            const { code, error } = describeConversionError(ev.error.message);
            send({ event: 'error', data: { error, code } });
            finished = true;
            break;
          }
          for (const wire of toWireEvents(ev as unknown as CoreStreamEvent)) send(wire);
          if (ev.type === 'complete') {
            send({ event: 'result', data: buildConversionPayload(ev.result) });
            send({ event: 'done', data: { success: true } });
            finished = true;
          }
        }

        if (!finished) {
          send({ event: 'error', data: { error: 'The generator ended without a result', code: 'CONVERSION_ERROR' } });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Conversion failed';
        const { code, error: text } = describeConversionError(message);
        send({ event: 'error', data: { error: text, code } });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a client disconnect.
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

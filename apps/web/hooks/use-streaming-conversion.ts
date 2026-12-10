/**
 * useStreamingConversion Hook - converts a repository and reports the generator's real progress
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { ConversionResult, ConversionStatus, ConversionHistory, ApiError } from '@/types';
import { useLocalStorage } from './use-local-storage';
import { generateId, parseGitHubUrl } from '@/lib/utils';
import { MAX_HISTORY_ITEMS } from '@/lib/constants';
import {
  applyStepEvent,
  failActiveSteps,
  initialSteps,
  parseSseBuffer,
  type StepEventData,
  type StreamingStep,
} from '@/lib/convert-stream';

export type { StreamingStep } from '@/lib/convert-stream';

const NO_HISTORY: ConversionHistory[] = [];

interface UseStreamingConversionReturn {
  status: ConversionStatus;
  result: ConversionResult | null;
  error: ApiError | null;
  steps: StreamingStep[];
  currentStep: string | null;
  /** Percent reported by the generator, or null until it reports one. Never estimated. */
  progress: number | null;
  /** Tools found so far, as counted by the generator. */
  toolsFound: number;
  convert: (url: string) => Promise<void>;
  reset: () => void;
  cancel: () => void;
  history: ConversionHistory[];
  clearHistory: () => void;
}

interface ResultBody {
  name: string;
  description?: string;
  tools: ConversionResult['tools'];
  sources: ConversionResult['sources'];
  classification: ConversionResult['classification'];
  code: string;
  pythonCode?: string;
  claudeConfig: string;
  cursorConfig: string;
  claudePythonConfig?: string;
  files?: ConversionResult['files'];
}

export function useStreamingConversion(): UseStreamingConversionReturn {
  const [status, setStatus] = useState<ConversionStatus>('idle');
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [steps, setSteps] = useState<StreamingStep[]>(initialSteps);
  const [progress, setProgress] = useState<number | null>(null);
  const [toolsFound, setToolsFound] = useState(0);
  const [history, setHistory, clearHistoryStorage] = useLocalStorage<ConversionHistory[]>(
    'conversion-history',
    NO_HISTORY,
  );
  const abortRef = useRef<AbortController | null>(null);
  // The storage setter changes identity with every stored value; read it through a ref so
  // `convert` stays stable and a finished conversion cannot retrigger the page's auto-convert.
  const setHistoryRef = useRef(setHistory);
  setHistoryRef.current = setHistory;

  useEffect(() => () => abortRef.current?.abort(), []);

  const convert = useCallback(
    async (url: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus('loading');
      setError(null);
      setResult(null);
      setSteps(initialSteps());
      setProgress(null);
      setToolsFound(0);

      const startedAt = performance.now();
      let finished = false;

      const fail = (apiError: ApiError) => {
        finished = true;
        setError(apiError);
        setSteps((prev) => failActiveSteps(prev));
        setStatus('error');
      };

      try {
        const response = await fetch(`/api/convert/stream?url=${encodeURIComponent(url)}`, {
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const body = (await response.json().catch(() => ({}))) as Partial<ApiError>;
          fail({
            error: body.error || `The server answered ${response.status}`,
            code: body.code || 'REQUEST_FAILED',
          });
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const handle = (event: string, data: unknown) => {
          switch (event) {
            case 'step':
              setSteps((prev) => applyStepEvent(prev, data as StepEventData));
              break;
            case 'progress': {
              const value = (data as { progress: number }).progress;
              setProgress((prev) => Math.max(prev ?? 0, value));
              break;
            }
            case 'found':
              setToolsFound((data as { total: number }).total);
              break;
            case 'result': {
              const body = data as ResultBody;
              const parsed = parseGitHubUrl(url);
              const owner = parsed?.owner ?? '';
              const files = new Set(body.sources.flatMap((s) => s.files));
              const converted: ConversionResult = {
                ...body,
                description: body.description ?? '',
                version: '1.0.0',
                stats: {
                  totalTools: body.tools.length,
                  filesAnalyzed: files.size,
                  processingTimeMs: Math.round(performance.now() - startedAt),
                  cacheHit: false,
                },
                repository: {
                  owner,
                  name: body.name,
                  fullName: owner ? `${owner}/${body.name}` : body.name,
                  url,
                },
                generatedAt: new Date().toISOString(),
              };
              setResult(converted);
              setHistoryRef.current((prev) => {
                const entry: ConversionHistory = {
                  id: generateId(),
                  url,
                  name: converted.name,
                  toolCount: converted.tools.length,
                  classification: converted.classification.type,
                  convertedAt: converted.generatedAt,
                };
                return [entry, ...prev.filter((h) => h.url !== url)].slice(0, MAX_HISTORY_ITEMS);
              });
              break;
            }
            case 'error':
              fail(data as ApiError);
              break;
            case 'done':
              finished = true;
              setProgress(100);
              setStatus('success');
              break;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(buffer);
          buffer = parsed.rest;
          for (const ev of parsed.events) handle(ev.event, ev.data);
        }

        if (!finished) {
          fail({
            error: 'The connection closed before the conversion finished.',
            code: 'STREAM_CLOSED',
            details: 'Try again. If it keeps happening, the server may have restarted mid-conversion.',
          });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        fail({
          error: err instanceof Error ? err.message : 'Network error',
          code: 'NETWORK_ERROR',
          details: 'Could not reach the server. Check your connection and try again.',
        });
      }
    },
    [],
  );

  const reset = useCallback(() => {
    setStatus('idle');
    setResult(null);
    setError(null);
    setSteps(initialSteps());
    setProgress(null);
    setToolsFound(0);
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    reset();
  }, [reset]);

  const clearHistory = useCallback(() => clearHistoryStorage(), [clearHistoryStorage]);

  const currentStep = steps.find((s) => s.status === 'in-progress')?.id ?? null;

  return {
    status,
    result,
    error,
    steps,
    currentStep,
    progress,
    toolsFound,
    convert,
    reset,
    cancel,
    history,
    clearHistory,
  };
}

/**
 * Asks the host what the playground can do (see lib/playground-policy.ts), so the UI can say up
 * front that tools cannot run here instead of failing on the first Run.
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

'use client';

import { useEffect, useState } from 'react';

export interface PlaygroundCapabilities {
  localExecution: boolean;
  transports: Array<'http' | 'sse' | 'stdio'>;
  privateNetworks: boolean;
  message: string | null;
}

export interface UsePlaygroundCapabilitiesReturn {
  /** null while loading, or when the host could not be asked (the connect call then reports the reason). */
  capabilities: PlaygroundCapabilities | null;
  isLoading: boolean;
}

export function usePlaygroundCapabilities(): UsePlaygroundCapabilitiesReturn {
  const [capabilities, setCapabilities] = useState<PlaygroundCapabilities | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/playground/capabilities', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PlaygroundCapabilities>) : null))
      .then((data) => setCapabilities(data))
      .catch(() => setCapabilities(null))
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, []);

  return { capabilities, isLoading };
}

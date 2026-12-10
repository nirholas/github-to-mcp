/**
 * useUrlState Hook - Sync playground state with URL parameters
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import type { TransportConfig, McpTool, PlaygroundTab } from '@/hooks/types';
import { buildPlaygroundQuery, readPlaygroundQuery } from '@/lib/playground-url';

// ============================================================================
// Types
// ============================================================================

export interface UseUrlStateOptions {
  /** Current transport configuration */
  transportConfig: TransportConfig | null;
  /** Function to update transport config */
  setTransportConfig: (config: TransportConfig) => void;
  /** Current active tab */
  activeTab: PlaygroundTab;
  /** Function to update active tab */
  setActiveTab: (tab: PlaygroundTab) => void;
  /** Currently selected tool name */
  selectedToolName?: string;
  /** List of available tools (for lookup) */
  tools: McpTool[];
  /** Function to set selected tool */
  setSelectedTool: (tool: McpTool | null) => void;
}

// ============================================================================
// Hook Implementation
// ============================================================================

export function useUrlState(options: UseUrlStateOptions): void {
  const {
    transportConfig,
    setTransportConfig,
    activeTab,
    setActiveTab,
    selectedToolName,
    tools,
    setSelectedTool,
  } = options;

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  // Ref to track if we're initializing from URL
  const initializingRef = useRef(true);
  // Ref to track previous values to avoid unnecessary updates
  const prevValuesRef = useRef({
    transportConfig: null as TransportConfig | null,
    activeTab: '' as PlaygroundTab,
    selectedToolName: '' as string | undefined,
  });

  // ============================================================================
  // Initialize from URL on mount
  // ============================================================================

  useEffect(() => {
    if (!initializingRef.current) return;
    initializingRef.current = false;

    // Parse transport config from URL. Headers are never read from a link.
    const shared = readPlaygroundQuery(searchParams);
    if (shared.transport) {
      setTransportConfig(shared.transport);
    }

    // Parse active tab from URL
    if (shared.tab) {
      setActiveTab(shared.tab);
    }

    // Store initial values
    prevValuesRef.current = {
      transportConfig,
      activeTab,
      selectedToolName,
    };
  }, [searchParams, setTransportConfig, setActiveTab, transportConfig, activeTab, selectedToolName]);

  // ============================================================================
  // Handle selected tool from URL when tools load
  // ============================================================================

  useEffect(() => {
    const toolParam = searchParams.get('tool');
    if (toolParam && tools.length > 0) {
      const tool = tools.find((t) => t.name === toolParam);
      if (tool) {
        setSelectedTool(tool);
      }
    }
  }, [searchParams, tools, setSelectedTool]);

  // ============================================================================
  // Update URL when state changes
  // ============================================================================

  const updateUrl = useCallback(() => {
    // Skip if values haven't changed
    if (
      prevValuesRef.current.transportConfig === transportConfig &&
      prevValuesRef.current.activeTab === activeTab &&
      prevValuesRef.current.selectedToolName === selectedToolName
    ) {
      return;
    }

    prevValuesRef.current = {
      transportConfig,
      activeTab,
      selectedToolName,
    };

    const query = buildPlaygroundQuery({
      transport: transportConfig,
      tab: activeTab,
      tool: selectedToolName,
    });

    // Update URL without navigation
    const newUrl = query ? `${pathname}?${query}` : pathname;
    router.replace(newUrl, { scroll: false });
  }, [transportConfig, activeTab, selectedToolName, pathname, router]);

  // Debounced URL update
  useEffect(() => {
    const timeoutId = setTimeout(updateUrl, 500);
    return () => clearTimeout(timeoutId);
  }, [updateUrl]);
}

export default useUrlState;

/**
 * Playground V2 Layout - Metadata and layout wrapper
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

import type { Metadata, Viewport } from 'next';
import { ReactNode } from 'react';
import { PlaygroundV2Providers } from './providers';

export const metadata: Metadata = {
  title: 'MCP Playground (v2)',
  description: 'Connect to an MCP server over Streamable HTTP or SSE (and stdio when you run the app yourself), then call its tools and read its resources and prompts. Results come from the server.',
  keywords: [
    'MCP',
    'Model Context Protocol',
    'playground',
    'testing',
    'tools',
    'resources',
    'prompts',
    'AI',
    'LLM',
  ],
  openGraph: {
    title: 'MCP Playground (v2) | GitHub to MCP',
    description: 'Connect to an MCP server and call its tools, resources and prompts. Results come from the server.',
    type: 'website',
    siteName: 'GitHub to MCP',
    url: '/playground/v2',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MCP Playground (v2) | GitHub to MCP',
    description: 'Connect to an MCP server and call its tools, resources and prompts. Results come from the server.',
  },
  alternates: { canonical: '/playground/v2' },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#000000',
};

interface PlaygroundV2LayoutProps {
  children: ReactNode;
}

export default function PlaygroundV2Layout({ children }: PlaygroundV2LayoutProps) {
  return (
    <PlaygroundV2Providers>
      {children}
    </PlaygroundV2Providers>
  );
}

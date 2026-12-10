import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const title = 'Convert a GitHub Repository to an MCP Server';
const description = 'Paste a GitHub repository URL and generate a Model Context Protocol server. Tools are extracted from OpenAPI specs, GraphQL schemas, source code and the README.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/convert' },
  openGraph: {
    type: 'website',
    siteName: 'GitHub to MCP',
    title: `${title} | GitHub to MCP`,
    description,
    url: '/convert',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${title} | GitHub to MCP`,
    description,
  },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

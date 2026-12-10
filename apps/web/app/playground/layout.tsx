import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const title = 'MCP Playground: Test Generated Tools';
const description = 'Inspect the tools of a generated MCP server and their schemas, and call them against a running server. Nothing is simulated: results come from the server you connect.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/playground' },
  openGraph: {
    type: 'website',
    siteName: 'GitHub to MCP',
    title: `${title} | GitHub to MCP`,
    description,
    url: '/playground',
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

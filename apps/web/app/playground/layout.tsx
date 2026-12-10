import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const title = 'MCP Playground: Test Generated Tools';
const description = 'Try out generated MCP tools with an interactive testing interface. Execute tools, view responses and explore their schemas.';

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

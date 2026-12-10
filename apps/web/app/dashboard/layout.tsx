import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const title = 'Dashboard: Deployed MCP Servers';
const description = 'Manage the MCP servers you deployed with GitHub to MCP.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/dashboard' },
  openGraph: {
    type: 'website',
    siteName: 'GitHub to MCP',
    title: `${title} | GitHub to MCP`,
    description,
    url: '/dashboard',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${title} | GitHub to MCP`,
    description,
  },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}

/**
 * ExecutionUnavailable - says plainly that this host cannot run tools, and what to do instead
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

'use client';

import Link from 'next/link';
import { Terminal } from 'lucide-react';

interface ExecutionUnavailableProps {
  /** Name of the converted server, used in the command to run it. */
  serverName?: string;
  className?: string;
}

export default function ExecutionUnavailable({ serverName, className = '' }: ExecutionUnavailableProps) {
  const file = `${serverName || '<name>'}-mcp-server.ts`;

  return (
    <div
      role="status"
      className={`p-4 rounded-lg border border-neutral-700 bg-neutral-800/50 ${className}`}
    >
      <div className="flex items-start gap-3">
        <Terminal className="w-5 h-5 text-neutral-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex-1 min-w-0 text-sm">
          <p className="font-medium text-neutral-200">Tools cannot run on this host</p>
          <p className="mt-1 text-neutral-400">
            Running a tool means starting the generated server, and this host does not run code for
            visitors. The tool list below is real; to run the tools, use one of these:
          </p>
          <ul className="mt-3 space-y-3 text-neutral-400">
            <li>
              <span className="text-neutral-300">Run the generated server yourself.</span> Download it from the
              result page, then:
              <pre className="mt-1 p-2 rounded bg-black/40 text-xs text-neutral-200 overflow-x-auto">
                {`npm install @modelcontextprotocol/sdk zod\nnpx tsx ${file}`}
              </pre>
            </li>
            <li>
              <span className="text-neutral-300">Run this app locally</span>, where the playground starts the
              server for you:
              <pre className="mt-1 p-2 rounded bg-black/40 text-xs text-neutral-200 overflow-x-auto">
                pnpm --filter @github-to-mcp/web dev
              </pre>
            </li>
            <li>
              <span className="text-neutral-300">Connect to a server that is already running.</span>{' '}
              <Link
                href="/playground/v2"
                className="underline hover:text-white focus-visible:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded"
              >
                Playground v2
              </Link>{' '}
              connects to any public HTTP or SSE MCP server URL and runs its tools.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

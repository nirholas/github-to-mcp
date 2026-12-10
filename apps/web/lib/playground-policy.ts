/**
 * Playground execution policy.
 *
 * The playground can only run a tool by talking to a real MCP server. Two of the ways to reach one
 * are safe on a public host and one is not:
 *
 * - connecting to an HTTP or SSE server somebody already runs (a URL) is allowed everywhere, with a
 *   guard that refuses addresses on the host's own network;
 * - starting a process on the machine that runs this app (a stdio command, or the generated code the
 *   v1 sandbox writes to a file and runs) lets any visitor run code there, so it is allowed only in
 *   development or when the operator opts in with PLAYGROUND_ALLOW_LOCAL_EXECUTION=true.
 *
 * @copyright 2024-2026 nirholas
 * @license MIT
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

type Env = Record<string, string | undefined>;

export const LOCAL_EXECUTION_DISABLED_CODE = 'LOCAL_EXECUTION_DISABLED';

export const PRIVATE_ADDRESS_CODE = 'PRIVATE_ADDRESS';

export const LOCAL_EXECUTION_DISABLED_MESSAGE =
  'This host does not start MCP servers. Run the generated server on your machine ' +
  '("npm install" then "node index.ts" in the downloaded zip), start this app locally ' +
  '("pnpm --filter @github-to-mcp/web dev", where tools run for real), or connect Playground v2 ' +
  'to an HTTP or SSE server you already run.';

/** Thrown when a connection needs a process started on this host and the host does not allow it. */
export class LocalExecutionDisabledError extends Error {
  readonly code = LOCAL_EXECUTION_DISABLED_CODE;
  constructor(what: string) {
    super(`${what} ${LOCAL_EXECUTION_DISABLED_MESSAGE}`);
    this.name = 'LocalExecutionDisabledError';
  }
}

export interface PlaygroundCapabilities {
  /** Starting a process (stdio command, generated code) is allowed on this host. */
  localExecution: boolean;
  /** Transports a connection may use here. */
  transports: Array<'http' | 'sse' | 'stdio'>;
  /** HTTP and SSE URLs on the host's own network (localhost, 10.x, 192.168.x) are allowed. */
  privateNetworks: boolean;
}

function flag(env: Env, name: string): boolean {
  return env[name]?.trim().toLowerCase() === 'true';
}

/** True in development or when the operator set PLAYGROUND_ALLOW_LOCAL_EXECUTION=true. */
export function isLocalExecutionAllowed(env: Env = process.env): boolean {
  return env.NODE_ENV === 'development' || flag(env, 'PLAYGROUND_ALLOW_LOCAL_EXECUTION');
}

export function getPlaygroundCapabilities(env: Env = process.env): PlaygroundCapabilities {
  const local = isLocalExecutionAllowed(env);
  return {
    localExecution: local,
    transports: local ? ['http', 'sse', 'stdio'] : ['http', 'sse'],
    privateNetworks: local,
  };
}

// ---------------------------------------------------------------------------
// Address guard for HTTP and SSE connections
// ---------------------------------------------------------------------------

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? parts : null;
}

/** True for loopback, private, link-local, carrier-grade NAT, multicast and unspecified addresses. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, '').toLowerCase();

  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]);

  const v4 = ipv4Parts(ip);
  if (v4) {
    const [a, b] = v4;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }

  if (isIP(ip) === 6) {
    return (
      ip === '::' ||
      ip === '::1' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      /^fe[89ab]/.test(ip) ||
      ip.startsWith('ff')
    );
  }
  return false;
}

export class PrivateAddressError extends Error {
  readonly code = PRIVATE_ADDRESS_CODE;
  constructor(host: string) {
    super(
      `${host} is on this host's own network, so it is not reachable from here. ` +
        'Use a public URL, or run this app locally to reach servers on your machine.'
    );
    this.name = 'PrivateAddressError';
  }
}

export interface ResolveOptions {
  allowPrivate?: boolean;
  resolve?: (host: string) => Promise<string[]>;
}

async function resolveAll(host: string): Promise<string[]> {
  const records = await lookup(host, { all: true, verbatim: true });
  return records.map((r) => r.address);
}

/**
 * Throws PrivateAddressError when the URL's host is, or resolves to, an address on the host's own
 * network. A URL that does not resolve is left to fail at connect time with the network's own error.
 */
export async function assertReachablePublicUrl(url: string, options: ResolveOptions = {}): Promise<void> {
  if (options.allowPrivate) return;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');

  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new PrivateAddressError(host);
    return;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new PrivateAddressError(host);
  }

  let addresses: string[];
  try {
    addresses = await (options.resolve ?? resolveAll)(host);
  } catch {
    return;
  }
  if (addresses.some(isPrivateAddress)) throw new PrivateAddressError(host);
}

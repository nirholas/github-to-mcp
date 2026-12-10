/**
 * Playground URL state. Builds and reads the query string that makes a
 * Playground session shareable.
 *
 * Request headers (Authorization tokens, API keys) and stdio env values are
 * deliberately never written to the URL: a share link, an embed snippet, the
 * address bar history and server access logs would all keep them.
 *
 * @license MIT
 */

export type PlaygroundTabName = 'tools' | 'resources' | 'prompts';

export interface ShareableTransport {
  type: string;
  url?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, string>;
  env?: Record<string, string>;
}

export interface PlaygroundQueryState {
  transport?: ShareableTransport | null;
  tab?: string | null;
  tool?: string | null;
}

export interface ReadPlaygroundState {
  transport: { type: 'stdio'; command: string; args?: string[] } | { type: 'sse' | 'http'; url: string } | null;
  tab: PlaygroundTabName | null;
  tool: string | null;
}

const TABS: readonly string[] = ['tools', 'resources', 'prompts'];

/** `streamable-http` (the share dialog's name) and `http` (the hook's name) are the same transport. */
function wireType(type: string): string {
  return type === 'streamable-http' ? 'http' : type;
}

export function buildPlaygroundQuery(state: PlaygroundQueryState): string {
  const params = new URLSearchParams();
  const transport = state.transport;

  if (transport) {
    params.set('transport', wireType(transport.type));
    if (transport.type === 'stdio') {
      if (transport.command) params.set('command', transport.command);
      if (transport.args?.length) params.set('args', transport.args.join(','));
    } else if (transport.url) {
      params.set('url', transport.url);
    }
  }

  if (state.tab && state.tab !== 'tools') params.set('tab', state.tab);
  if (state.tool) params.set('tool', state.tool);

  return params.toString();
}

export function readPlaygroundQuery(params: URLSearchParams): ReadPlaygroundState {
  const type = params.get('transport');
  const url = params.get('url');
  const command = params.get('command');
  const args = params.get('args');
  let transport: ReadPlaygroundState['transport'] = null;

  if (type === 'stdio' && command) {
    transport = { type: 'stdio', command, ...(args ? { args: args.split(',') } : {}) };
  } else if ((type === 'sse' || type === 'http' || type === 'streamable-http') && url) {
    transport = { type: wireType(type) as 'sse' | 'http', url };
  }

  const tab = params.get('tab');
  return {
    transport,
    tab: tab && TABS.includes(tab) ? (tab as PlaygroundTabName) : null,
    tool: params.get('tool'),
  };
}

/**
 * @fileoverview Where each MCP client keeps its server list, and the JSON shape it reads.
 */

import * as path from 'path';

export type ClientPlatform = 'claude' | 'cursor' | 'vscode';

export interface ServerEntry {
  command: string;
  args: string[];
}

export interface ConfigPathEnv {
  home: string;
  os: NodeJS.Platform;
  appData?: string;
}

export function getClientConfigPath(platform: string, env: ConfigPathEnv): string {
  const { home, os } = env;
  const isWindows = os === 'win32';
  const isMac = os === 'darwin';

  switch (platform) {
    case 'claude':
      if (isMac) return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
      if (isWindows) return path.join(env.appData || '', 'Claude', 'claude_desktop_config.json');
      return path.join(home, '.config', 'Claude', 'claude_desktop_config.json');
    case 'cursor':
      return path.join(home, '.cursor', 'mcp.json');
    case 'vscode': {
      const base = isMac
        ? path.join(home, 'Library', 'Application Support')
        : isWindows
          ? env.appData || ''
          : path.join(home, '.config');
      return path.join(base, 'Code', 'User', 'globalStorage', 'rooveterinaryinc.roo-cline', 'settings', 'mcp_settings.json');
    }
    default:
      return '';
  }
}

export function addServerToConfig(
  config: Record<string, unknown>,
  _platform: ClientPlatform,
  name: string,
  entry: ServerEntry,
): Record<string, unknown> {
  const next = structuredClone(config);
  const servers = (next.mcpServers ?? {}) as Record<string, unknown>;
  servers[name] = entry;
  next.mcpServers = servers;
  return next;
}

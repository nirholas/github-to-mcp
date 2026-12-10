/**
 * @fileoverview The `install` command writes MCP client config files. Each
 * client documents its own file location and JSON shape; these tests pin them.
 * Cursor: https://cursor.com/docs/context/mcp (`~/.cursor/mcp.json`, `mcpServers`)
 * Claude Desktop: https://modelcontextprotocol.io/docs/develop/connect-local-servers
 * Roo Code: https://docs.roocode.com/features/mcp/using-mcp-in-roo (`mcpServers`)
 */

import { describe, it, expect } from 'vitest';
import { addServerToConfig, getClientConfigPath } from '../client-config';

const entry = { command: 'npx', args: ['tsx', '/srv/repo-mcp/index.ts'] };

describe('addServerToConfig', () => {
  it('writes Cursor servers under mcpServers, the key Cursor reads', () => {
    const config = addServerToConfig({}, 'cursor', 'repo', entry);
    expect(config).toEqual({ mcpServers: { repo: entry } });
    expect(config).not.toHaveProperty('mcp');
  });

  it.each(['claude', 'cursor', 'vscode'] as const)('keeps existing servers and unrelated keys for %s', (platform) => {
    const existing = { theme: 'dark', mcpServers: { other: { command: 'node', args: ['x.js'] } } };
    const config = addServerToConfig(existing, platform, 'repo', entry);
    expect(config.theme).toBe('dark');
    expect(config.mcpServers).toEqual({ other: { command: 'node', args: ['x.js'] }, repo: entry });
  });

  it('does not mutate the config it was given', () => {
    const existing = { mcpServers: {} };
    addServerToConfig(existing, 'claude', 'repo', entry);
    expect(existing).toEqual({ mcpServers: {} });
  });
});

describe('getClientConfigPath', () => {
  it('uses ~/.cursor/mcp.json for Cursor on every platform', () => {
    expect(getClientConfigPath('cursor', { home: '/home/u', os: 'linux' })).toBe('/home/u/.cursor/mcp.json');
    expect(getClientConfigPath('cursor', { home: '/Users/u', os: 'darwin' })).toBe('/Users/u/.cursor/mcp.json');
  });

  it('uses the documented Claude Desktop location per OS, with the capital C on Linux', () => {
    expect(getClientConfigPath('claude', { home: '/Users/u', os: 'darwin' })).toBe(
      '/Users/u/Library/Application Support/Claude/claude_desktop_config.json',
    );
    expect(getClientConfigPath('claude', { home: '/home/u', os: 'linux' })).toBe(
      '/home/u/.config/Claude/claude_desktop_config.json',
    );
    expect(getClientConfigPath('claude', { home: 'C:\\Users\\u', os: 'win32', appData: 'C:\\Users\\u\\AppData\\Roaming' })).toContain(
      'Claude',
    );
  });

  it('uses the Roo Code global settings file under VS Code globalStorage', () => {
    expect(getClientConfigPath('vscode', { home: '/home/u', os: 'linux' })).toBe(
      '/home/u/.config/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json',
    );
  });

  it('returns an empty string for an unknown platform', () => {
    expect(getClientConfigPath('emacs', { home: '/home/u', os: 'linux' })).toBe('');
  });
});

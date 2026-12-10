import { describe, it, expect } from 'vitest';
import {
  buildPlaygroundQuery,
  readPlaygroundQuery,
} from '../apps/web/lib/playground-url';

const SECRET = 'Bearer sk-live-very-secret-token';

describe('playground share URL', () => {
  it('never writes request headers into the query string', () => {
    const query = buildPlaygroundQuery({
      transport: {
        type: 'sse',
        url: 'https://mcp.example.com/sse',
        headers: { Authorization: SECRET },
      },
    });
    expect(query).not.toContain('headers');
    expect(query).not.toContain('sk-live');
    expect(decodeURIComponent(query)).not.toContain('sk-live');
    expect(query).toContain('url=https%3A%2F%2Fmcp.example.com%2Fsse');
  });

  it('never writes env values for stdio servers', () => {
    const query = buildPlaygroundQuery({
      transport: {
        type: 'stdio',
        command: 'npx',
        args: ['tsx', 'server.ts'],
        env: { API_KEY: 'abc123' },
      },
    });
    expect(query).not.toContain('abc123');
    expect(query).toContain('command=npx');
    expect(query).toContain('args=tsx%2Cserver.ts');
  });

  it('ignores a headers parameter in an old shared link', () => {
    const params = new URLSearchParams({
      transport: 'sse',
      url: 'https://mcp.example.com/sse',
      headers: encodeURIComponent(JSON.stringify({ Authorization: SECRET })),
    });
    const state = readPlaygroundQuery(params);
    expect(state.transport).toEqual({ type: 'sse', url: 'https://mcp.example.com/sse' });
    expect(JSON.stringify(state)).not.toContain('sk-live');
  });

  it('reads streamable-http links written by the share dialog as http', () => {
    const state = readPlaygroundQuery(
      new URLSearchParams('transport=streamable-http&url=https%3A%2F%2Fa.example%2Fmcp'),
    );
    expect(state.transport).toEqual({ type: 'http', url: 'https://a.example/mcp' });
  });

  it('round-trips tab and tool and rejects unknown tabs', () => {
    const query = buildPlaygroundQuery({
      transport: { type: 'http', url: 'https://a.example/mcp' },
      tab: 'resources',
      tool: 'add',
    });
    const state = readPlaygroundQuery(new URLSearchParams(query));
    expect(state).toEqual({
      transport: { type: 'http', url: 'https://a.example/mcp' },
      tab: 'resources',
      tool: 'add',
    });
    expect(readPlaygroundQuery(new URLSearchParams('tab=admin')).tab).toBeNull();
  });

  it('returns no transport when the link has none', () => {
    expect(readPlaygroundQuery(new URLSearchParams('')).transport).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionManager } from '../apps/web/lib/api/session-manager';

const transport = { type: 'stdio' as const, command: 'node', args: ['server.js'] };

describe('SessionManager session ids', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('issues a random UUID per session, not a guessable timestamp and Math.random value', async () => {
    const manager = SessionManager.getInstance();
    const { id } = await manager.createSession(transport);

    expect(id).toMatch(/^session_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    await manager.deleteSession(id);
  });

  it('does not derive the id from Math.random or the clock', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const manager = SessionManager.getInstance();

    const first = await manager.createSession(transport);
    const second = await manager.createSession(transport);

    expect(first.id).not.toBe(second.id);
    expect(first.id).not.toContain('1700000000000');
    await manager.deleteSession(first.id);
    await manager.deleteSession(second.id);
  });
});

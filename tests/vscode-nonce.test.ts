import { describe, it, expect, vi, afterEach } from 'vitest';
import { getNonce } from '../apps/vscode/src/utils/nonce';

describe('webview CSP nonce', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is 128 bits rendered as 32 hex characters', () => {
    expect(getNonce()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('does not repeat across many calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(getNonce());
    expect(seen.size).toBe(1000);
  });

  it('does not depend on Math.random', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(getNonce()).not.toBe(getNonce());
  });
});

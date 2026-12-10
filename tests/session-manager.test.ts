import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionManager } from '../apps/web/lib/api/session-manager';
import {
  assertReachablePublicUrl,
  getPlaygroundCapabilities,
  isLocalExecutionAllowed,
  isPrivateAddress,
  LocalExecutionDisabledError,
  PrivateAddressError,
} from '../apps/web/lib/playground-policy';

const fixture = fileURLToPath(new URL('./fixtures/mcp-server/server.mjs', import.meta.url));
const manager = SessionManager.getInstance();

async function freePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as { port: number };
  probe.close();
  await once(probe, 'close');
  return port;
}

describe('playground policy', () => {
  it('allows starting processes only in development or when the operator opts in', () => {
    expect(isLocalExecutionAllowed({ NODE_ENV: 'production' })).toBe(false);
    expect(isLocalExecutionAllowed({ NODE_ENV: 'development' })).toBe(true);
    expect(isLocalExecutionAllowed({ NODE_ENV: 'production', PLAYGROUND_ALLOW_LOCAL_EXECUTION: 'true' })).toBe(true);
    expect(isLocalExecutionAllowed({ NODE_ENV: 'production', PLAYGROUND_ALLOW_LOCAL_EXECUTION: 'yes' })).toBe(false);
  });

  it('reports the transports a host offers', () => {
    expect(getPlaygroundCapabilities({ NODE_ENV: 'production' })).toEqual({
      localExecution: false,
      transports: ['http', 'sse'],
      privateNetworks: false,
    });
    expect(getPlaygroundCapabilities({ NODE_ENV: 'development' }).transports).toContain('stdio');
  });

  it.each([
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.16.0.1', true],
    ['172.32.0.1', false],
    ['192.168.1.1', true],
    ['169.254.169.254', true],
    ['100.64.0.1', true],
    ['::1', true],
    ['fd00::1', true],
    ['fe80::1', true],
    ['::ffff:127.0.0.1', true],
    ['93.184.216.34', false],
    ['2606:4700:4700::1111', false],
  ])('classifies %s as private: %s', (address, expected) => {
    expect(isPrivateAddress(address)).toBe(expected);
  });

  it('refuses a name that resolves to a private address and accepts a public one', async () => {
    await expect(
      assertReachablePublicUrl('https://sneaky.example/mcp', { resolve: async () => ['93.184.216.34', '10.0.0.5'] })
    ).rejects.toBeInstanceOf(PrivateAddressError);
    await expect(
      assertReachablePublicUrl('https://fine.example/mcp', { resolve: async () => ['93.184.216.34'] })
    ).resolves.toBeUndefined();
    await expect(assertReachablePublicUrl('http://localhost:3000/mcp')).rejects.toBeInstanceOf(PrivateAddressError);
    await expect(assertReachablePublicUrl('http://[::1]:3000/mcp')).rejects.toBeInstanceOf(PrivateAddressError);
    await expect(assertReachablePublicUrl('http://127.0.0.1/mcp', { allowPrivate: true })).resolves.toBeUndefined();
  });
});

describe('SessionManager on a host that does not allow local execution', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PLAYGROUND_ALLOW_LOCAL_EXECUTION', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to start a stdio process', async () => {
    await expect(
      manager.createSession({ type: 'stdio', command: process.execPath, args: [fixture] })
    ).rejects.toBeInstanceOf(LocalExecutionDisabledError);
    expect(await manager.getActiveSessionCount()).toBe(0);
  });

  it('refuses an HTTP URL on the host network', async () => {
    await expect(
      manager.createSession({ type: 'http', url: 'http://127.0.0.1:9/mcp' })
    ).rejects.toBeInstanceOf(PrivateAddressError);
  });
});

describe('SessionManager against a real MCP server', () => {
  let httpServer: ChildProcess;
  let url: string;

  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const port = await freePort();
    url = `http://127.0.0.1:${port}/mcp`;
    httpServer = spawn(process.execPath, [fixture, '--http', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.stdout!.on('data', (d: Buffer) => d.toString().includes('listening') && resolve());
    });
  });

  afterAll(async () => {
    await manager.deleteAllSessions();
    httpServer.kill();
    vi.unstubAllEnvs();
  });

  it('issues a random UUID per session', async () => {
    const first = await manager.createSession({ type: 'http', url });
    const second = await manager.createSession({ type: 'http', url });

    expect(first.id).toMatch(/^session_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(first.id).not.toBe(second.id);
    await manager.deleteSession(first.id);
    await manager.deleteSession(second.id);
  });

  it('reports the server the connection reached and the tools it really offers', async () => {
    const session = await manager.createSession({ type: 'http', url });

    expect(session.serverInfo).toMatchObject({ name: 'fixture-server', version: '2.3.4' });
    expect(session.capabilities).toMatchObject({ tools: {}, resources: {}, prompts: {} });
    expect(session.tools.map((t) => t.name)).toEqual(['add', 'shout', 'fail']);
    expect(session.tools[0].inputSchema.required).toEqual(['a', 'b']);
    await manager.deleteSession(session.id);
  });

  it('runs a tool and returns what the server computed, not a canned answer', async () => {
    const { id } = await manager.createSession({ type: 'http', url });

    const sum = await manager.executeTool(id, 'add', { a: 19, b: 23 });
    expect(sum.result.content).toEqual([{ type: 'text', text: '42' }]);

    const other = await manager.executeTool(id, 'add', { a: 1, b: 2 });
    expect(other.result.content[0].text).toBe('3');

    const failed = await manager.executeTool(id, 'fail', {});
    expect(failed.result.isError).toBe(true);
    await manager.deleteSession(id);
  });

  it('says a tool is not found when the server has no such tool', async () => {
    const { id } = await manager.createSession({ type: 'http', url });
    await expect(manager.executeTool(id, 'get_weather', {})).rejects.toThrow('Tool not found: get_weather');
    await manager.deleteSession(id);
  });

  it('lists and reads resources and prompts from the server', async () => {
    const { id } = await manager.createSession({ type: 'http', url });

    const { resources, resourceTemplates } = await manager.listResources(id);
    expect(resources).toEqual([
      { uri: 'test://greeting', name: 'greeting', description: 'A greeting', mimeType: 'text/plain' },
    ]);
    expect(resourceTemplates).toEqual([{ uriTemplate: 'test://items/{id}', name: 'item' }]);

    expect(await manager.readResource(id, 'test://items/7')).toEqual([
      { uri: 'test://items/7', mimeType: 'text/plain', text: 'item 7' },
    ]);

    expect((await manager.listPrompts(id)).map((p) => p.name)).toEqual(['greet']);
    const prompt = await manager.getPrompt(id, 'greet', { name: 'Ada' });
    expect(prompt.messages).toEqual([{ role: 'user', content: { type: 'text', text: 'Say hello to Ada' } }]);
    await manager.deleteSession(id);
  });

  it('closes the connection when a session is deleted', async () => {
    const { id } = await manager.createSession({ type: 'http', url });
    expect(await manager.deleteSession(id)).toBe(true);
    expect(await manager.getSession(id)).toBeNull();
    await expect(manager.executeTool(id, 'add', { a: 1, b: 1 })).rejects.toThrow('Session not found');
    expect(await manager.deleteSession(id)).toBe(false);
  });

  it('reports a connection to something that is not an MCP server as an error', async () => {
    const port = await freePort();
    await expect(manager.createSession({ type: 'http', url: `http://127.0.0.1:${port}/mcp` })).rejects.toThrow();
  });

  it('runs a stdio server and returns what it wrote to stderr during the call', async () => {
    const { id } = await manager.createSession({ type: 'stdio', command: process.execPath, args: [fixture] });

    const { result, logs } = await manager.executeTool(id, 'shout', { text: 'hi there' });
    expect(result.content).toEqual([{ type: 'text', text: 'HI THERE' }]);
    expect(logs).toEqual(['shouting hi there']);

    const quiet = await manager.executeTool(id, 'add', { a: 2, b: 2 });
    expect(quiet.logs).toEqual([]);
    await manager.deleteSession(id);
  });
});

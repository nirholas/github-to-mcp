/**
 * Session Manager
 *
 * Holds one live connection to a real MCP server per playground session, using the official
 * @modelcontextprotocol/sdk client. Every tool, resource and prompt answer comes from the server
 * the session is connected to; nothing is simulated.
 *
 * Transports:
 * - http (streamable HTTP) and sse connect to a URL. A URL on the host's own network is refused
 *   unless the host allows local execution (see lib/playground-policy.ts).
 * - stdio starts a process on this machine, so it is refused unless the host allows local execution.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

import {
  assertReachablePublicUrl,
  isLocalExecutionAllowed,
  LocalExecutionDisabledError,
} from '../playground-policy';
import type {
  McpCapabilities,
  McpServerInfo,
  McpTool,
  McpResource,
  McpResourceTemplate,
  McpResourceContents,
  McpPrompt,
  McpPromptMessage,
  McpToolResult,
  McpToolResultContent,
  SessionInfo,
} from './types';
import type { TransportConfig } from './validation';

// ============================================================================
// Types
// ============================================================================

interface InternalSession {
  id: string;
  transport: TransportConfig;
  client: Client;
  capabilities: McpCapabilities;
  serverInfo: McpServerInfo;
  tools: McpTool[];
  resourceCount: number;
  promptCount: number;
  /** Lines the server wrote to stderr (stdio only), oldest first. */
  stderr: string[];
  /** Total stderr lines ever seen, so a caller can ask for the lines since a point in time. */
  stderrSeen: number;
  createdAt: Date;
  lastActivityAt: Date;
  status: 'active' | 'disconnected' | 'error';
}

interface CreateSessionResult {
  id: string;
  capabilities: McpCapabilities;
  serverInfo: McpServerInfo;
  tools: McpTool[];
}

interface ToolExecutionResult {
  result: McpToolResult;
  logs: string[];
}

interface PromptResult {
  description?: string;
  messages: McpPromptMessage[];
}

// ============================================================================
// Limits
// ============================================================================

const sessions = new Map<string, InternalSession>();
const serverStartTime = Date.now();

const SESSION_TIMEOUT = 30 * 60 * 1000;
const CLEANUP_INTERVAL = 5 * 60 * 1000;
const CONNECT_TIMEOUT = 20 * 1000;
const REQUEST_TIMEOUT = 60 * 1000;
const MAX_SESSIONS = 25;
const MAX_STDERR_LINES = 500;

let cleanupTimer: NodeJS.Timeout | null = null;

function startCleanupTimer(): void {
  if (cleanupTimer) return;

  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions.entries()) {
      if (now - session.lastActivityAt.getTime() > SESSION_TIMEOUT) {
        sessions.delete(id);
        void session.client.close().catch(() => undefined);
      }
    }
  }, CLEANUP_INTERVAL);

  if (cleanupTimer.unref) {
    cleanupTimer.unref();
  }
}

// ============================================================================
// Mapping from SDK results to the playground API types
// ============================================================================

function mapContents(contents: Array<Record<string, unknown>>): McpResourceContents[] {
  return contents.map((c) => ({
    uri: String(c.uri),
    ...(typeof c.mimeType === 'string' ? { mimeType: c.mimeType } : {}),
    ...(typeof c.text === 'string' ? { text: c.text } : {}),
    ...(typeof c.blob === 'string' ? { blob: c.blob } : {}),
  }));
}

/** Content types the API has no field for (audio, resource links) are passed through as their JSON. */
function mapToolContent(item: Record<string, unknown>): McpToolResultContent {
  switch (item.type) {
    case 'text':
      return { type: 'text', text: String(item.text ?? '') };
    case 'image':
      return { type: 'image', data: String(item.data ?? ''), mimeType: String(item.mimeType ?? '') };
    case 'resource': {
      const [resource] = mapContents([item.resource as Record<string, unknown>]);
      return { type: 'resource', resource };
    }
    default:
      return { type: 'text', text: JSON.stringify(item, null, 2) };
  }
}

function mapPromptContent(content: Record<string, unknown>): McpPromptMessage['content'] {
  const mapped = mapToolContent(content);
  return { ...mapped };
}

function describeConnectError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ============================================================================
// Session Manager Implementation
// ============================================================================

class SessionManagerImpl {
  private static instance: SessionManagerImpl;

  private constructor() {
    startCleanupTimer();
  }

  static getInstance(): SessionManagerImpl {
    if (!SessionManagerImpl.instance) {
      SessionManagerImpl.instance = new SessionManagerImpl();
    }
    return SessionManagerImpl.instance;
  }

  /**
   * Connects to the MCP server the transport describes and keeps the connection as a session.
   * Rejects when the server cannot be reached or does not speak MCP, or when the host does not
   * allow the transport (see lib/playground-policy.ts).
   */
  async createSession(transport: TransportConfig): Promise<CreateSessionResult> {
    if (sessions.size >= MAX_SESSIONS) {
      throw new Error(
        `This host already holds ${MAX_SESSIONS} playground connections. Disconnect one and try again.`
      );
    }

    const stderrLines: string[] = [];
    let stderrSeen = 0;
    const sdkTransport = await this.buildTransport(transport, (line) => {
      stderrSeen += 1;
      stderrLines.push(line);
      if (stderrLines.length > MAX_STDERR_LINES) stderrLines.shift();
    });

    const client = new Client({ name: 'github-to-mcp-playground', version: '1.0.0' });
    try {
      await client.connect(sdkTransport, { timeout: CONNECT_TIMEOUT });
    } catch (error) {
      await client.close().catch(() => undefined);
      const detail = stderrLines.length ? ` Server output: ${stderrLines.slice(-5).join(' | ')}` : '';
      throw new Error(`${describeConnectError(error)}${detail}`);
    }

    const serverCapabilities = client.getServerCapabilities() ?? {};
    const version = client.getServerVersion();
    const capabilities: McpCapabilities = {
      ...(serverCapabilities.tools ? { tools: { listChanged: !!serverCapabilities.tools.listChanged } } : {}),
      ...(serverCapabilities.resources
        ? {
            resources: {
              subscribe: !!serverCapabilities.resources.subscribe,
              listChanged: !!serverCapabilities.resources.listChanged,
            },
          }
        : {}),
      ...(serverCapabilities.prompts ? { prompts: { listChanged: !!serverCapabilities.prompts.listChanged } } : {}),
      ...(serverCapabilities.logging ? { logging: {} } : {}),
      ...(serverCapabilities.experimental ? { experimental: serverCapabilities.experimental } : {}),
    };
    const serverInfo: McpServerInfo = {
      name: version?.name ?? 'unknown',
      version: version?.version ?? 'unknown',
      ...(sdkTransport instanceof StreamableHTTPClientTransport && sdkTransport.protocolVersion
        ? { protocolVersion: sdkTransport.protocolVersion }
        : {}),
    };

    const tools = serverCapabilities.tools ? await this.fetchTools(client) : [];
    const resourceCount = serverCapabilities.resources ? await this.countResources(client) : 0;
    const promptCount = serverCapabilities.prompts ? await this.countPrompts(client) : 0;

    const id = `session_${crypto.randomUUID()}`;
    const session: InternalSession = {
      id,
      transport,
      client,
      capabilities,
      serverInfo,
      tools,
      resourceCount,
      promptCount,
      stderr: stderrLines,
      get stderrSeen() {
        return stderrSeen;
      },
      createdAt: new Date(),
      lastActivityAt: new Date(),
      status: 'active',
    };
    client.onclose = () => {
      session.status = 'disconnected';
    };
    sessions.set(id, session);

    return { id, capabilities, serverInfo, tools };
  }

  private async buildTransport(
    config: TransportConfig,
    onStderr: (line: string) => void
  ): Promise<Transport> {
    const allowLocal = isLocalExecutionAllowed();

    if (config.type === 'stdio') {
      if (!allowLocal) {
        throw new LocalExecutionDisabledError('stdio connections are disabled on this host.');
      }
      const stdio = new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: config.env,
        cwd: config.cwd,
        stderr: 'pipe',
      });
      let partial = '';
      stdio.stderr?.on('data', (chunk: Buffer) => {
        const lines = (partial + chunk.toString('utf8')).split('\n');
        partial = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) onStderr(line);
      });
      return stdio;
    }

    await assertReachablePublicUrl(config.url, { allowPrivate: allowLocal });
    const url = new URL(config.url);
    const requestInit = config.headers ? { headers: config.headers } : undefined;
    return config.type === 'sse'
      ? new SSEClientTransport(url, { requestInit })
      : new StreamableHTTPClientTransport(url, { requestInit });
  }

  private async fetchTools(client: Client): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor ? { cursor } : undefined, { timeout: REQUEST_TIMEOUT });
      for (const t of page.tools) {
        tools.push({
          name: t.name,
          ...(t.description ? { description: t.description } : {}),
          inputSchema: t.inputSchema as McpTool['inputSchema'],
        });
      }
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  }

  private async countResources(client: Client): Promise<number> {
    try {
      return (await client.listResources(undefined, { timeout: REQUEST_TIMEOUT })).resources.length;
    } catch {
      return 0;
    }
  }

  private async countPrompts(client: Client): Promise<number> {
    try {
      return (await client.listPrompts(undefined, { timeout: REQUEST_TIMEOUT })).prompts.length;
    } catch {
      return 0;
    }
  }

  private require(sessionId: string): InternalSession {
    const session = sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }
    session.lastActivityAt = new Date();
    return session;
  }

  /**
   * Gets a session by ID
   */
  async getSession(sessionId: string): Promise<InternalSession | null> {
    const session = sessions.get(sessionId);
    if (session) {
      session.lastActivityAt = new Date();
    }
    return session || null;
  }

  /**
   * Closes the connection and forgets the session
   */
  async deleteSession(sessionId: string): Promise<boolean> {
    const session = sessions.get(sessionId);
    if (!session) return false;
    sessions.delete(sessionId);
    await session.client.close().catch(() => undefined);
    return true;
  }

  /**
   * Lists all active sessions
   */
  async listSessions(): Promise<SessionInfo[]> {
    return Array.from(sessions.values()).map((s) => ({
      id: s.id,
      transport: s.transport,
      capabilities: s.capabilities,
      serverInfo: s.serverInfo,
      createdAt: s.createdAt.toISOString(),
      lastActivityAt: s.lastActivityAt.toISOString(),
      status: s.status,
      toolCount: s.tools.length,
      resourceCount: s.resourceCount,
      promptCount: s.promptCount,
    }));
  }

  /**
   * Closes every connection
   */
  async deleteAllSessions(): Promise<number> {
    const all = Array.from(sessions.values());
    sessions.clear();
    await Promise.all(all.map((s) => s.client.close().catch(() => undefined)));
    return all.length;
  }

  /**
   * Gets the number of active sessions
   */
  async getActiveSessionCount(): Promise<number> {
    return sessions.size;
  }

  /**
   * Lists the tools the server offers now
   */
  async listTools(sessionId: string): Promise<McpTool[]> {
    const session = this.require(sessionId);
    if (!session.capabilities.tools) return [];
    session.tools = await this.fetchTools(session.client);
    return session.tools;
  }

  /**
   * Calls a tool on the connected server. The result is what the server returned; `logs` holds the
   * lines the server wrote to stderr during the call (stdio only, empty over HTTP and SSE).
   */
  async executeTool(
    sessionId: string,
    toolName: string,
    params: Record<string, unknown>
  ): Promise<ToolExecutionResult> {
    const session = this.require(sessionId);

    if (!session.tools.some((t) => t.name === toolName)) {
      session.tools = session.capabilities.tools ? await this.fetchTools(session.client) : [];
      if (!session.tools.some((t) => t.name === toolName)) {
        throw new Error(`Tool not found: ${toolName}`);
      }
    }

    const seenBefore = session.stderrSeen;
    const response = await session.client.callTool(
      { name: toolName, arguments: params },
      undefined,
      { timeout: REQUEST_TIMEOUT }
    );

    const content = Array.isArray(response.content)
      ? (response.content as Array<Record<string, unknown>>).map(mapToolContent)
      : [{ type: 'text' as const, text: JSON.stringify(response.structuredContent ?? response, null, 2) }];
    const result: McpToolResult = { content, ...(response.isError ? { isError: true } : {}) };

    const fresh = Math.min(session.stderrSeen - seenBefore, session.stderr.length);
    const logs = fresh > 0 ? session.stderr.slice(-fresh) : [];
    return { result, logs };
  }

  /**
   * Lists the server's resources and resource templates
   */
  async listResources(
    sessionId: string
  ): Promise<{ resources: McpResource[]; resourceTemplates: McpResourceTemplate[] }> {
    const session = this.require(sessionId);
    if (!session.capabilities.resources) {
      return { resources: [], resourceTemplates: [] };
    }

    const resources: McpResource[] = [];
    let cursor: string | undefined;
    do {
      const page = await session.client.listResources(cursor ? { cursor } : undefined, { timeout: REQUEST_TIMEOUT });
      for (const r of page.resources) {
        resources.push({
          uri: r.uri,
          name: r.name,
          ...(r.description ? { description: r.description } : {}),
          ...(r.mimeType ? { mimeType: r.mimeType } : {}),
        });
      }
      cursor = page.nextCursor;
    } while (cursor);

    const resourceTemplates: McpResourceTemplate[] = [];
    try {
      cursor = undefined;
      do {
        const page = await session.client.listResourceTemplates(cursor ? { cursor } : undefined, {
          timeout: REQUEST_TIMEOUT,
        });
        for (const t of page.resourceTemplates) {
          resourceTemplates.push({
            uriTemplate: t.uriTemplate,
            name: t.name,
            ...(t.description ? { description: t.description } : {}),
            ...(t.mimeType ? { mimeType: t.mimeType } : {}),
          });
        }
        cursor = page.nextCursor;
      } while (cursor);
    } catch {
      // Templates are optional: a server may list resources and not implement templates/list.
    }

    session.resourceCount = resources.length;
    return { resources, resourceTemplates };
  }

  /**
   * Reads a resource from the connected server
   */
  async readResource(sessionId: string, uri: string): Promise<McpResourceContents[]> {
    const session = this.require(sessionId);
    const response = await session.client.readResource({ uri }, { timeout: REQUEST_TIMEOUT });
    return mapContents(response.contents as Array<Record<string, unknown>>);
  }

  /**
   * Lists the server's prompts
   */
  async listPrompts(sessionId: string): Promise<McpPrompt[]> {
    const session = this.require(sessionId);
    if (!session.capabilities.prompts) return [];

    const prompts: McpPrompt[] = [];
    let cursor: string | undefined;
    do {
      const page = await session.client.listPrompts(cursor ? { cursor } : undefined, { timeout: REQUEST_TIMEOUT });
      for (const p of page.prompts) {
        prompts.push({
          name: p.name,
          ...(p.description ? { description: p.description } : {}),
          ...(p.arguments ? { arguments: p.arguments } : {}),
        });
      }
      cursor = page.nextCursor;
    } while (cursor);

    session.promptCount = prompts.length;
    return prompts;
  }

  /**
   * Gets a prompt, filled with the arguments, from the connected server
   */
  async getPrompt(
    sessionId: string,
    name: string,
    args?: Record<string, string>
  ): Promise<PromptResult> {
    const session = this.require(sessionId);
    const response = await session.client.getPrompt({ name, arguments: args }, { timeout: REQUEST_TIMEOUT });
    return {
      ...(response.description ? { description: response.description } : {}),
      messages: response.messages.map((m) => ({
        role: m.role,
        content: mapPromptContent(m.content as Record<string, unknown>),
      })),
    };
  }

  /**
   * Gets server uptime in seconds
   */
  getUptime(): number {
    return Math.floor((Date.now() - serverStartTime) / 1000);
  }
}

// Export singleton
export const SessionManager = SessionManagerImpl;
export type { CreateSessionResult, ToolExecutionResult, PromptResult, InternalSession };

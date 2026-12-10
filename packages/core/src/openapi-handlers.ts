/**
 * @fileoverview Handler code for tools generated from OpenAPI operations
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { McpToolDefinition } from '@github-to-mcp/openapi-parser';
import type { ExtractedTool, HttpCall } from './types';

type ToolAuth = NonNullable<McpToolDefinition['metadata']['auth']>;

function authKind(auth: ToolAuth | undefined): HttpCall['auth'] {
  if (!auth) return undefined;
  const env = auth.envVar || 'API_TOKEN';
  if (auth.type === 'http') {
    const scheme = (auth.scheme || 'bearer').toLowerCase();
    if (scheme === 'basic') return { kind: 'basic', env };
    if (scheme === 'bearer') return { kind: 'bearer', env };
    return undefined;
  }
  if (auth.type === 'oauth2' || auth.type === 'openIdConnect') return { kind: 'bearer', env };
  if (auth.type === 'apiKey' && auth.headerName) {
    if (auth.in === 'query') return { kind: 'query', name: auth.headerName, env };
    if (auth.in === 'cookie') return { kind: 'cookie', name: auth.headerName, env };
    return { kind: 'header', name: auth.headerName, env };
  }
  return undefined;
}

/** A function name that is a valid identifier and cannot collide with the server's own helpers. */
function handlerName(toolName: string, taken: Set<string>): string {
  const base = `api_${toolName.replace(/[^A-Za-z0-9_]/g, '_')}`;
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = `${base}_${n}`;
  taken.add(candidate);
  return candidate;
}

/**
 * Turn one converted OpenAPI operation into a tool with working handler code.
 * Returns null for webhooks: those are requests the API sends to you, so there is nothing to call.
 *
 * @param taken Handler names already in use, so that two operations never share a function.
 */
export function toolFromOpenApiOperation(
  tool: McpToolDefinition,
  file: string,
  taken: Set<string>
): ExtractedTool | null {
  const { endpoint, request, isWebhook } = tool.metadata;
  if (isWebhook || !request) return null;

  const http: HttpCall = {
    method: endpoint.method.toUpperCase(),
    path: endpoint.path,
    baseUrl: request.baseUrl,
    parameters: request.parameters,
    body: request.body,
    auth: authKind(tool.metadata.auth),
  };
  const handler = handlerName(tool.name, taken);

  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    handler,
    http,
    implementation: `async function ${handler}(args: Record<string, unknown> = {}) {
  return await callApi(${JSON.stringify(http, null, 2).replace(/\n/g, '\n  ')}, args);
}`,
    source: { type: 'openapi', file }
  };
}

/**
 * Shared code that every OpenAPI handler in a generated TypeScript server calls.
 * Emitted once, only when the server has at least one such handler.
 */
export const OPENAPI_RUNTIME_TS = `// HTTP access for tools generated from OpenAPI documents.
// Set API_BASE_URL to point every call at another host (a staging server, a local copy).
interface HttpCall {
  method: string;
  path: string;
  baseUrl?: string;
  parameters: { name: string; in: 'path' | 'query' | 'header' }[];
  body?: { contentType: string; fields?: string[] };
  auth?: { kind: 'bearer' | 'basic' | 'header' | 'query' | 'cookie'; name?: string; env: string };
}

async function callApi(call: HttpCall, args: Record<string, unknown>) {
  const base = (process.env.API_BASE_URL || call.baseUrl || '').replace(/\\/+$/, '');
  if (!/^https?:\\/\\//i.test(base)) {
    throw new Error('This API document does not name an absolute server URL. Set API_BASE_URL, for example https://api.example.com/v1');
  }

  const headers: Record<string, string> = { 'Accept': 'application/json' };
  const query = new URLSearchParams();
  let path = call.path;

  for (const param of call.parameters) {
    const value = args[param.name];
    if (value === undefined || value === null) continue;
    if (param.in === 'path') {
      path = path.split('{' + param.name + '}').join(encodeURIComponent(String(value)));
    } else if (param.in === 'header') {
      headers[param.name] = String(value);
    } else {
      for (const item of Array.isArray(value) ? value : [value]) {
        query.append(param.name, typeof item === 'object' ? JSON.stringify(item) : String(item));
      }
    }
  }

  const unfilled = path.match(/\\{[^}]+\\}/);
  if (unfilled) {
    throw new Error('Missing required path parameter ' + unfilled[0].slice(1, -1));
  }

  let body: string | undefined;
  if (call.body) {
    const payload = call.body.fields
      ? Object.fromEntries(call.body.fields.filter(field => args[field] !== undefined).map(field => [field, args[field]]))
      : args.body;
    if (payload !== undefined) {
      headers['Content-Type'] = call.body.contentType;
      body = JSON.stringify(payload);
    }
  }

  const secret = call.auth ? process.env[call.auth.env] : undefined;
  if (call.auth && secret) {
    if (call.auth.kind === 'bearer') headers['Authorization'] = 'Bearer ' + secret;
    else if (call.auth.kind === 'basic') headers['Authorization'] = 'Basic ' + Buffer.from(secret).toString('base64');
    else if (call.auth.kind === 'header') headers[call.auth.name as string] = secret;
    else if (call.auth.kind === 'cookie') headers['Cookie'] = call.auth.name + '=' + secret;
    else query.set(call.auth.name as string, secret);
  }

  const queryString = query.toString();
  const response = await fetch(base + path + (queryString ? '?' + queryString : ''), {
    method: call.method,
    headers,
    body
  });

  const raw = await response.text();
  let text = raw;
  if ((response.headers.get('content-type') || '').includes('json') && raw) {
    try {
      text = JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      text = raw;
    }
  }

  if (!response.ok) {
    const hint = call.auth && !secret && (response.status === 401 || response.status === 403)
      ? '\\nThis operation needs credentials. Set ' + call.auth.env + ' and restart the server.'
      : '';
    return {
      isError: true,
      content: [{ type: 'text', text: 'HTTP ' + response.status + ' ' + response.statusText + '\\n' + text + hint }]
    };
  }
  return { content: [{ type: 'text', text: text || 'HTTP ' + response.status + ' (no content)' }] };
}`;

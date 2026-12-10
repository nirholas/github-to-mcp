# Playground developer guide

How the Playground in `apps/web` is put together. For what the app does and how to run it, see [README.md](./README.md).

## Two Playgrounds

- `/playground`: opens the server of a conversion you just made (kept in the browser's localStorage as `playground-result` and `playground-code`) and runs its tools.
- `/playground/v2`: connects to any MCP server by transport (Streamable HTTP, SSE, or stdio where the host allows it), with tabs for tools, resources and prompts, an execution log and share links.

Both talk to a real MCP server through the MCP SDK client in `lib/api/session-manager.ts`. Nothing is simulated: no sample tools, no demo mode, no canned results. If there is no server to talk to, the page shows an empty state that says what to do.

## What a host may run

`lib/playground-policy.ts` decides, and `GET /api/playground/capabilities` reports it so the UI can say so before the first Run.

| Connection                                                                       | Allowed                   |
| -------------------------------------------------------------------------------- | ------------------------- |
| HTTP or SSE URL of a public server                                               | Everywhere                |
| HTTP or SSE URL on the host's own network (loopback, private ranges, link-local) | Only with local execution |
| stdio command, or the v1 sandbox running generated code                          | Only with local execution |

Local execution is on when `NODE_ENV` is `development` or the operator sets `PLAYGROUND_ALLOW_LOCAL_EXECUTION=true`. Do not set it on a host that serves strangers: it lets any visitor run a command there. When it is off, `connect` answers 403 with code `LOCAL_EXECUTION_DISABLED` (or `PRIVATE_ADDRESS` for a refused address) and `components/playground/ExecutionUnavailable.tsx` tells the visitor to download the zip and run `npm install` then `node index.ts`, to run the app locally, or to connect Playground v2 to a server that is already running.

## Pieces

| File                                                        | Role                                                                                                                                                                                                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `components/Playground.tsx`                                 | The `/playground` workspace: tool search, tool list, tester, execution log, resizable split. Props: `initialResult?: ConversionResult \| null`, `className?`.                                                                                    |
| `components/PlaygroundToolTester.tsx`                       | Form generated from a tool's JSON schema (strings, numbers, booleans, arrays, objects, enums, required fields). `onExecute` runs the tool on the connected server. Without it, Execute is off and `unavailableReason` is shown under the button. |
| `components/SplitView.tsx`                                  | Resizable two-panel layout: `left`, `right`, `defaultSplit`, `minLeftWidth`, `minRightWidth`, `orientation`, `showResizer`.                                                                                                                      |
| `components/ToolList.tsx`, `components/ToolFilter.tsx`      | Expandable tool cards with source filters (README, code, OpenAPI, GraphQL, MCP introspection).                                                                                                                                                   |
| `components/playground/*`                                   | The v2 panels: transport configurator, tools, resources, prompts, execution log, JSON viewer, status, share button.                                                                                                                              |
| `hooks/use-mcp-execution.ts`                                | Connects, lists tools, runs a tool, and records the real result or error.                                                                                                                                                                        |
| `hooks/use-playground-capabilities.ts`                      | Reads the capabilities route.                                                                                                                                                                                                                    |
| `hooks/use-playground-store.ts`, `lib/playground-store.tsx` | Playground state, errors and sharing.                                                                                                                                                                                                            |
| `lib/playground-url.ts`                                     | Builds and reads the share-link query string.                                                                                                                                                                                                    |
| `lib/api/session-manager.ts`                                | Server side: one MCP SDK client per session, with timeouts and cleanup.                                                                                                                                                                          |

## Share links

A link carries the transport type, URL or command, arguments, selected tab and tool. It never carries request headers, tokens or stdio environment values, because links end up in history, logs and chat. Someone opening a link re-enters credentials themselves. Covered by `tests/web-playground-url.test.ts`.

## Types

`Tool` and `ConversionResult` are in `types/index.ts`. A tool is `{ name, description, inputSchema, source? }` where `source.type` is `readme`, `code`, `openapi`, `graphql`, `mcp-introspect` or `universal`.

## Tests

The Playground's logic is tested from the repository root, not from this folder:

```bash
npx vitest run tests/web-playground-url.test.ts packages/*/src/__tests__ tests/session-manager.test.ts
```

`tests/session-manager.test.ts` starts a real MCP server (`tests/fixtures/mcp-server`) and drives it through the session manager, and covers the policy refusals.

## Common problems

- **Execute is disabled.** The host does not allow local execution, or no server is connected. The reason is printed under the button.
- **Connect answers 403.** The policy above. Run the app locally, or use an HTTP or SSE URL.
- **No tools appear.** The server answered `tools/list` with an empty list, or the connection failed: the execution log shows the error the server gave.
- **GitHub rate limit while converting.** Set `GITHUB_TOKEN` for the app.

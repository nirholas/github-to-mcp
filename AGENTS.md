# github-to-mcp: agent guide

github-to-mcp converts a GitHub repository into a Model Context Protocol (MCP) server. It reads the repo's OpenAPI specs, GraphQL schemas, README and `.ts`/`.js`/`.py` source, then generates a runnable TypeScript, Python or Go MCP server. See [README.md](README.md) for the user documentation.

## Layout

| Path | Package | Purpose |
|------|---------|---------|
| `packages/core` | `@nirholas/github-to-mcp` | Extraction engine, generators and the `github-to-mcp` CLI (`src/cli.ts`, built to `dist/cli.mjs`) |
| `packages/mcp-server` | `@nirholas/github-to-mcp-server` | The converter exposed as an MCP server (14 tools) |
| `packages/openapi-parser` | `@github-to-mcp/openapi-parser` | OpenAPI parsing and the `mcp-convert` CLI. Core imports it, so build it first |
| `packages/registry` | `@github-to-mcp/registry` | Registry of generated servers |
| `apps/web` | `@github-to-mcp/web` | Next.js 15 web app (deployed to Cloud Run) |
| `apps/vscode` | `github-to-mcp` | VS Code extension |
| `mkdocs/` | none | MkDocs Material documentation site (Cloudflare Pages) |
| `tests/` | none | Vitest suites run from the repo root |

## Commands

Requires Node `^22.20.0 || >=24.5.0` and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build   # parser first, then core
node packages/core/dist/cli.mjs https://github.com/octocat/Hello-World               # try the CLI
pnpm test                          # vitest run, from the repo root
pnpm typecheck                     # pnpm -r typecheck
pnpm lint                          # pnpm -r lint
pnpm --filter @github-to-mcp/web dev      # web app on http://localhost:3000
pnpm --filter @github-to-mcp/web build    # production build of the web app
```

Generated servers need Node 22.18 or newer (they run `node index.ts` directly) and an optional `GITHUB_TOKEN` for private repos and higher rate limits.

## Rules for changes

- The CLI is published: document it as `npx -y @nirholas/github-to-mcp <url>`. Bump the version in `packages/core` and `packages/mcp-server` together with `server.json`.
- Only `.ts`, `.js` and `.py` files are scanned for tools. Do not document other languages as supported.
- Follow the existing code style. Add or update tests in `tests/` or the package's own suite, and update docs when behavior changes.
- See [CONTRIBUTING.md](CONTRIBUTING.md) for the full guidelines.

## Terminal management

- Use background terminals for every command so a terminal ID is returned
- Kill the terminal after the command completes, whether it succeeds or fails
- Do not reuse foreground shell sessions. Stale sessions block future terminal operations in Codespaces
- In GitHub Codespaces, agent-spawned terminals may be hidden but still work
- If a terminal appears unresponsive, kill it and create a new one rather than retrying in the same terminal
